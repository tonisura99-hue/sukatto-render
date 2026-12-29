// v3 の配置とカメラの計算（純粋な関数＝React も Remotion も使わない）。改善① 3つ目・段①（2026-11-27）
// ShortV3.tsx が描くときに使い、tools/test_layout_v3.ts が数字で検査する。v2（layoutV2.ts）は読むだけ＝変えない。
// 設計＝非公開のノート（改善① 設計 §3-2 の P1・P6）。v2 との違い：
//   P1 顔を大きく・上へ：頭の幅 1人 70%（v2 55%）・頭の中心 y1085（v2 は絵の下端そろえ＝約1400）。
//      いらすとやの上半身の絵は体が短く、下端をそろえると頭が下がる（v2 の顔の中心が画面の 0.71〜0.77 だった理由）
//      → 頭の位置を先に決め、足りない体は「絵の下の帯（体の縦の線の所）を下へ引き伸ばして」画面の下端まで届かせる。
//   2人の並び：横並び（頭 40%ずつ）をやめ、奥の人（大きく・左上）と手前の人（小さく・右下）の奥行きの並びに。
//      ＝v2 の「手前に2人目（add … front）」と同じ形なので、行の途中で足しても同じ位置に落ち着く。
//   P6 字幕 92px（キメ 104px）＝字幕の箱（下端）をここで計算し、門番と描画が同じ数を使う。
import type { CharSlot, CamV2, ShotV2, ShotState } from "./sukattoTypes";
import {
  W, H, DEFAULT_HEAD, CLOSE_HEAD, FRONT_SHIFT_FRAMES, IDENT, VIS_C,
  segAt, evalCam, clampCam, bounceAt, easeOut,
} from "./layoutV2";
import type { Layout, CamSt, Pt } from "./layoutV2";

// ---------- P1 人物の箱 ----------
// 段②（粗4 の直し）：2人の並びの奥の人を 62% → 56%・少し右へ（62% は頭の左の端が x11＝寄りと揺れで顔の左が切れた）。
//   手前の人は y1500 → 1440（顔の中心 0.81 → 0.78）。門番 G3（左の切れ）は髪の端で見るように替えた
export const HEAD_FRAC3: Record<number, number> = { 1: 0.7, 2: 0.56 }; // 頭の幅÷画面の幅（2人＝奥の人・3人以上は 0.34）
export const HEAD_X3: Record<number, number[]> = { 1: [0.5], 2: [0.335], 3: [0.17, 0.5, 0.83] };
export const HEAD_Y3: Record<number, number> = { 1: 1085, 2: 1070 }; // 頭の中心（3人以上は 1240）
export const HEAD_Y3_MANY = 1240;
// 手前の人（2人の並びの2人目・ビート add … front）：小さく・右下
//   6つ目（K10 の直し）：y1440 → 1340・幅 0.46 → 0.44・x0.665 → 0.674（口が画面の下 12〜15% にあった＝ショートの題と
//   チャンネル名の帯に近い）。上げると奥の人の目・口に近づく（門番 G4）・右へ寄せると目が右のボタンの列に入る（門番 G2。
//   x0.693・y1320 は G2 が 14件）＝両方の門番が通る中で、いちばん上
export const FRONT_FRAC3 = 0.44;
export const FRONT_X3 = 0.674;
export const FRONT_Y3 = 1340;
// 体の引き伸ばし：絵の高さの STRETCH_A〜STRETCH_B の細い帯（体の下の端のすぐ上の数行。不透明＝絵の下端は 0.954 以上・
//   analysis/_tools/char_geom.py）を、画面の下端＋BOTTOM_PAD3 まで縦に伸ばす＝「下の端の切り口をまっすぐ下へ押し出す」。
//   帯を細くするのは、帯の中の横の線（ポケット・手）が縦に間延びして見えないように。全身の絵（絵が画面の下まで届く）は伸ばさない
export const STRETCH_A = 0.94;
export const STRETCH_B = 0.946;
// 弾み・揺れ・傾きで下にすき間が出ないように。6つ目（K1）：80 → 140（80 では、ふだんの揺れだけで下の端の角が
//   画面の下の端まで 1px だった＝計算。入場の守り（charMotion3 の guard）がふだんは働かない余白にする）
export const BOTTOM_PAD3 = 140;
// P2 振り子の揺れ：胸のあたり（頭の中心から 頭の幅×PEND3 下）を軸に ±SWAY_DEG3 度＝頭が左右に動く。
//   いらすとやの髪は縦のしま＝上下の弾みでは画素が変わらず、左右の動きで初めて「動いて見える」（r2 の採点で分かった）。
//   swayMax3＝頭の中心が左右に動く幅（px）。門番（目が右のボタンの列に入らない）はこの分を足して見る
export const SWAY_DEG3 = 2.4;
export const PEND3 = 0.8;
export const swayMax3 = (headPx: number) => Math.sin((SWAY_DEG3 * Math.PI) / 180) * PEND3 * headPx;
export const EXT_MAX3 = 640; // 押し出す長さの上限（px）。越える分は頭を下げる（6つ目：余白を 60 増やした分 560 → 640）

export type Layout3 = Layout & { ext: number; stripTop: number; stripH: number };

const box = (slot: CharSlot, headPx: number, cx: number, cy: number, extMax = EXT_MAX3): Layout3 => {
  const head = slot.head ?? DEFAULT_HEAD;
  const h = headPx / (head.w * head.ar);
  const w = h * head.ar;
  const hx = (slot.flip ? 1 - head.x : head.x) * w;
  const hy = head.y * h;
  let top = cy - hy;
  const stripH = (STRETCH_B - STRETCH_A) * h;
  const need = H + BOTTOM_PAD3; // 体をここまで届かせる
  let stripTop = STRETCH_A * h; // 絵の箱の中の y
  let ext = Math.max(0, need - (top + stripTop + stripH)); // 帯の下に足す長さ
  if (ext > extMax) {
    top += ext - extMax; // 伸ばしきれない分は頭を下げる
    ext = extMax;
  }
  return { left: cx - hx, top, w, h, hx, hy, headPx, ext, stripTop, stripH };
};
export const box3 = box; // v4（場面を組む・layoutV4.ts）も同じ箱を使う
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

// 奥の人たち（手前でない人）。count＝奥の人数・withFront＝手前の人が入った割合（0〜1）
//   奥が1人で手前がいる時は「2人の並びの奥の人」の位置と大きさへ（入場の6コマでなめらかに）
export const charLayout3 = (slot: CharSlot, count: number, index: number, withFront: boolean | number = false): Layout3 => {
  const n = Math.max(1, count);
  const mix = typeof withFront === "number" ? clamp01(withFront) : withFront ? 1 : 0;
  let frac = HEAD_FRAC3[n] ?? 0.34;
  let x = (HEAD_X3[n] ?? Array.from({ length: n }, (_, k) => (k + 0.5) / n))[Math.min(index, n - 1)];
  let y = HEAD_Y3[n] ?? HEAD_Y3_MANY;
  if (n === 1 && mix > 0) {
    frac = lerp(frac, HEAD_FRAC3[2], mix);
    x = lerp(x, HEAD_X3[2][0], mix);
    y = lerp(y, HEAD_Y3[2], mix);
  }
  if (n >= 3) frac = 0.34;
  return box(slot, frac * W * (slot.scale ?? 1), x * W, y);
};
export const frontLayout3 = (slot: CharSlot): Layout3 =>
  box(slot, FRONT_FRAC3 * W * (slot.scale ?? 1), FRONT_X3 * W, FRONT_Y3);

// ---------- 6つ目（K1）人物の動き（描画と門番が同じ数を使う。ばねの値だけ外からもらう＝ここは Remotion を読まない） ----------
//   K1＝入場のとき体の下の端が宙に見えた（頭を中心に 0→1 へ拡大＝下の端が頭へ向かって縮む）。直し：
//   ① 拡大の入場（entrance pop・anim pop・burstin）は半分の大きさから。② どの動きでも、体の下の端（箱の下の辺の左右の角）が
//   画面の下の端 ＋GUARD3 より上に来たら、足りない分だけ下へ下げる（guard）＝小さいうちは下の端に根を下ろしたまま伸び上がる
export const TALK_HZ3 = [1.5, 2.2, 3]; // 1秒あたりの弾みの回数（0＝聞いている人・1＝語られている人・2＝話している人）
export const TALK_AMP3 = [10, 15, 17]; // 弾みの高さ（px）
export const TREMBLE3 = 8; // 怒りの顔の震え（v2 は ±4px）
export const GUARD3 = 20;
export const POP_FROM3 = 0.6; // 拡大の入場の始まりの大きさ（1周目の 0.5 は、最初の2コマが「小さい頭＋長い柱」に見えた）
// v2 のせり上がり（ShortV2.tsx の RISE と同じ数。ShortV2 は React を読むので、門番から読めるようここに写す）
export const RISE3: Record<string, [number[], number[]]> = {
  rise: [[0, 2, 4, 6], [1013, 608, 225, 0]],
  rise2: [[0, 1, 2], [1000, 500, 0]],
};
const interp = (x: number, xs: number[], ys: number[]) => {
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + ((ys[i] - ys[i - 1]) * (x - xs[i - 1])) / (xs[i] - xs[i - 1]);
  return ys[ys.length - 1];
};
export type Springs3 = { boing: number; smooth: number; fall: number }; // Remotion の spring（減衰 9／16／落ちる 13）
export type Motion3 = { tx: number; ty: number; rot: number; sx: number; sy: number; guard: number };
// 体の下の端（箱の中の y）。押し出した絵は帯の下の端・押し出さない絵は絵の不透明な下の端（0.954）
export const bodyBottom3 = (L: Layout3) => (L.ext > 0.5 ? L.stripTop + L.stripH + L.ext : L.h * 0.954);
// 下の端の左右の角の、世界の y の小さい方（m の ty は guard を足す前でも後でもよい）
export const bottomEdgeY3 = (L: Layout3, m: { ty: number; rot: number; sx: number; sy: number }) => {
  const D = bodyBottom3(L) - L.hy;
  const r = (m.rot * Math.PI) / 180;
  return Math.min(...[-L.hx, L.w - L.hx].map((dx) => L.top + L.hy + m.ty + Math.sin(r) * dx * m.sx + Math.cos(r) * D * m.sy));
};
export const SLIDE3 = 340; // 横すべりの入りの距離（v4 の手と物も同じ数を使う）
export const charMotion3 = (
  slot: { anim?: string; entrance?: string; expression?: string; fall?: boolean },
  L: Layout3, index: number, talk: number, frame: number, sp: Springs3,
): Motion3 => {
  // 常時の動き：ゆっくりの上下と傾き（v2 と同じ波）＋話している人の小さく速い弾み
  const bob = Math.sin(frame / 8 + index * 2) * (talk === 2 ? 8 : 16);
  // 振り子の揺れ：胸を軸に傾く＝頭が左右に動く（全員が同じ波＝2人の並びで互いに寄らない）
  const swayRot = Math.sin(frame / 8) * SWAY_DEG3;
  const pend = Math.sin((swayRot * Math.PI) / 180) * PEND3 * L.headPx;
  const breathe = 1 + 0.03 * Math.sin(frame / 6 + index);
  const ph = (frame * Math.PI * TALK_HZ3[talk]) / 30 + index * 1.3;
  const hop = -Math.abs(Math.sin(ph)) * TALK_AMP3[talk];
  let tx = pend, ty = bob + hop, rot = swayRot + (talk === 2 ? Math.sin(ph * 2) * 0.9 : 0), sc = 1, sx = 1, sy = 1;
  {
    // 着地で少しつぶれ、上で少し伸びる
    const sq = (talk ? 0.016 : 0.008) * Math.cos(ph * 2);
    sx += sq;
    sy -= sq;
  }
  const dir = index % 2 === 0 ? -1 : 1;
  const anim = slot.anim;
  const entrance = slot.entrance ?? "slide";
  const popIn = (v: number) => POP_FROM3 + (1 - POP_FROM3) * v;
  if (anim === "zoom") {
    sc *= interp(frame, [0, 6], [1.45, 1.0]);
  } else if (anim === "rise" || anim === "rise2") {
    const [fr, px] = RISE3[anim];
    ty += interp(frame, fr, px);
  } else if (anim === "lunge") {
    tx += dir * 480 * (1 - sp.boing);
    rot += interp(frame, [0, 8, 18], [dir * 12, -dir * 4, 0]);
    sc *= interp(frame, [0, 8], [1.22, 1.0]);
  } else if (anim === "pop") {
    sc *= popIn(sp.boing);
  } else if (anim === "burstin") {
    sc *= 0.45 + 0.55 * sp.boing;
    tx += dir * 260 * (1 - sp.boing);
    rot += interp(frame, [0, 8, 16], [dir * 9, -dir * 3, 0]);
  } else if (anim === "shakebody") {
    tx += Math.sin(frame * 2.6) * 12;
    rot += Math.sin(frame * 3.1) * 3.2;
    sc *= 1.04;
  } else if (anim === "recoil") {
    tx += interp(frame, [0, 5, 22], [0, dir * -150, 0]);
    rot += interp(frame, [0, 5, 22], [0, dir * 18, 0]);
  } else if (entrance === "slide") {
    // 6つ目（K18）：横すべりの行きすぎ（ばねが 1 を越えた分＝約 68px）と振り子の最初の一振りが同じ向きに重なり、
    //   1人のショットの頭が右へ 95〜100px 寄った（髪の端が画面の端まで 5〜15px）→ 行きすぎを半分に
    tx += dir * SLIDE3 * (1 - (sp.boing > 1 ? 1 + (sp.boing - 1) * 0.5 : sp.boing));
  } else if (entrance === "pop") {
    sc *= popIn(sp.smooth);
  }
  if (/^(rage|angry)/.test(slot.expression ?? "")) {
    tx += Math.sin(frame * 9.7 + index * 3) * TREMBLE3;
    ty += Math.cos(frame * 7.9 + index) * TREMBLE3 * 0.6;
  }
  sc *= breathe;
  if (slot.fall) {
    rot += sp.fall * -dir * 65;
    ty += sp.fall * -120;
    const sq = interp(frame, [3, 9, 17], [0, 1, 0]);
    sx += sq * 0.22;
    sy -= sq * 0.22;
  }
  const m = { tx, ty, rot, sx: sc * sx, sy: sc * sy, guard: 0 };
  // guard：体が画面の下まで届く絵だけ（全身の絵・倒れる人は対象の外）
  if (!slot.fall && L.top + bodyBottom3(L) >= H) {
    m.guard = Math.max(0, H + GUARD3 - bottomEdgeY3(L, m));
    m.ty += m.guard;
  }
  return m;
};

// ---------- 6つ目（K7）小物の寄りの大きさ（描画と門番が同じ数を使う） ----------
//   K7＝縦長の小物（終わりの絵＝振袖の私・幅÷高さ 0.5）が幅 300px＝画面の 28% だった（高さを決めて幅は成り行き）。
//   直し：幅が画面の INSERT_MIN_W3 に届かない小物は、届くまで大きく（高さは INSERT_MAX_H3 まで）。上がはみ出す分は中心を下げる
//   ar＝絵の幅÷高さ（tools/shots_v3.py が小物に書く。無ければ今までどおり）
export const INSERT_H3 = 1100; // 小物の高さ（×台本の拡大）
export const INSERT_CY3 = 1130;
export const INSERT_MIN_W3 = 0.46; // 画面の幅に対して
export const INSERT_MAX_H3 = 1140; // 上の端 y700 に置いて、寄りきった時（×1.14）に下の端がちょうど画面の下の端（1周目の 1060 は still でまだ小さく見えた）
export const INSERT_TOP3 = 700; // 小物の上の端はここより下（2段の字幕の下の端 y696）
//   k＝絵（高さ INSERT_H3）に掛ける拡大率。大きくしない小物は台本の拡大（d.scale）そのまま＝今までの絵とバイトまで同じ
//   （3周目：大きさを絵の高さに入れる形に替えたら、影の大きさが変わって全部の小物の絵が変わった → 掛け方は変えない）
export const insertBox3 = (d: { scale?: number; ar?: number }): { k: number; h: number; w: number | null; cy: number } => {
  const k0 = d.scale ?? 1;
  const h0 = INSERT_H3 * k0;
  if (!d.ar || h0 * d.ar >= INSERT_MIN_W3 * W) return { k: k0, h: h0, w: d.ar ? h0 * d.ar : null, cy: INSERT_CY3 };
  const h = Math.min(INSERT_MAX_H3, (INSERT_MIN_W3 * W) / d.ar);
  return { k: h / INSERT_H3, h, w: h * d.ar, cy: Math.max(INSERT_CY3, INSERT_TOP3 + h / 2) };
};

// 寄りの絵の弾み：ばねの減り方 10＝1.23倍まで行き過ぎてから戻る。画面の幅いっぱいの絵は、その3コマほど、絵の中の字が画面の外・字幕の下へ出た（ep110 の『ぷいっ』『暖房は』）
//   → 行き過ぎた時に画面の幅を超える絵だけ 14（1.10倍まで）にする。小さい絵は今までと同じ
export const INSERT_OVER3 = 1.23;
export const insertDamp3 = (w: number | null): number => (w !== null && w * INSERT_OVER3 > W ? 14 : 10);

// 顔の大写し：頭の幅 95%・頭の中心 y1130（v2 は 1200）。v3 は髪が字幕の下に入ってよい＝行ごとの縮小（scale<1）は使わない
export const CLOSE_Y3 = 1130;
export const closeLayout3 = (slot: CharSlot): Layout3 =>
  box(slot, CLOSE_HEAD * W * Math.max(1, slot.scale ?? 1), W / 2, CLOSE_Y3);

// 2人の並び（奥が2人・手前なし）は、2人目を手前の人として描く
export type Staged = { slot: ShotState["chars"][number]; front: boolean; L: Layout3; index: number };
export const stageOf = (seg: ShotState, frontMix: number = 1): { stage: Staged[]; hidden: boolean; pulled?: ShotState["chars"][number] } => {
  const chars = seg.chars ?? [];
  const sk = seg.shot;
  if (sk === "closeup" || sk === "insert" || sk === "grid" || sk === "circle" || seg.phone) return { stage: [], hidden: true };
  const base0 = chars.filter((c) => !c.front);
  const fronts0 = chars.filter((c) => c.front);
  const pullLast = (sk === "ots" || sk === "anchor") && base0.length >= 2;
  let base = pullLast ? base0.slice(0, -1) : base0;
  let fronts = fronts0;
  let mix = fronts0.length ? frontMix : 0;
  if (base.length === 2 && fronts.length === 0) {
    fronts = [base[1]];
    base = [base[0]];
    mix = 1; // はじめから2人＝動かさない
  }
  const out: Staged[] = base.map((c, i) => ({ slot: c, front: false, index: i, L: charLayout3(c, base.length, i, mix) }));
  fronts.forEach((c, k) => out.push({ slot: c, front: true, index: base.length + k, L: frontLayout3(c) }));
  return { stage: out, hidden: false, pulled: pullLast ? base0[base0.length - 1] : undefined };
};
export const frontMixAt3 = (seg: ShotState, frame: number): number => {
  const fronts = (seg.chars ?? []).filter((c) => c.front);
  if (!fronts.length) return 0;
  const t0 = Math.min(...fronts.map((c) => c.t0 ?? 0));
  if (t0 <= 0) return 1;
  return easeOut((frame - t0) / FRONT_SHIFT_FRAMES);
};

// ---------- カメラ（v2 の evalCam を使う。焦点の頭だけ v3 の配置で） ----------
export type HeadPos3 = { label: string; x: number; y: number; w: number; front?: boolean };
export const stageHeads3 = (seg: ShotState): HeadPos3[] => {
  const chars = seg.chars ?? [];
  if (seg.shot === "closeup") {
    return chars[0] ? [{ label: chars[0].label, x: W / 2, y: CLOSE_Y3, w: closeLayout3(chars[0]).headPx }] : [];
  }
  return stageOf(seg, 1).stage.map((s) => ({
    label: s.slot.label, x: s.L.left + s.L.hx, y: s.L.top + s.L.hy, w: s.L.headPx, front: s.front,
  }));
};
// 焦点：配役名ならその頭・座標ならその点・書かなければ「全員の頭の中ほど」（v2 は奥の人だけ。v3 は手前の人の目を
//   右のボタンの列へ押し出さないため全員の中ほど）
export const focusHead3 = (cam: CamV2, seg: ShotState): { P: Pt; w: number } => {
  if (Array.isArray(cam.to)) return { P: [cam.to[0] * W, cam.to[1] * H], w: CLOSE_HEAD * W };
  const heads = stageHeads3(seg);
  if (typeof cam.to === "string") {
    const hit = heads.find((h) => h.label === cam.to);
    if (hit) return { P: [hit.x, hit.y], w: hit.w };
  }
  if (!heads.length) return { P: VIS_C, w: CLOSE_HEAD * W };
  const avg = (k: "x" | "y" | "w") => heads.reduce((a, h) => a + h[k], 0) / heads.length;
  return { P: [avg("x"), avg("y")], w: heads.filter((h) => !h.front).reduce((a, h) => Math.max(a, h.w), 0) || avg("w") };
};
export const camAt3 = (shot: ShotV2, frame: number): CamSt => {
  const cams: CamV2[] = shot.cams && shot.cams.length ? shot.cams : [{ f: 0, kind: "push" }];
  let st = IDENT;
  for (let k = 0; k < cams.length; k++) {
    const c = cams[k];
    if (c.f > frame) break;
    const next = k + 1 < cams.length ? cams[k + 1].f : Infinity;
    const fh = focusHead3(c, segAt(shot, c.f));
    st = evalCam(c, st, Math.min(frame, next) - c.f, shot.dur - c.f, fh.P, fh.w);
  }
  st = clampCam(st);
  let b = 1;
  for (const bf of shot.bounce ?? []) b *= bounceAt(frame - bf);
  if (b !== 1) st = { s: st.s * b, dx: VIS_C[0] * (1 - b) + b * st.dx, dy: VIS_C[1] * (1 - b) + b * st.dy };
  return st;
};

// ---------- P6 字幕の箱（描画と門番が同じ数を使う） ----------
export const SUB_TOP3 = 447;
export const SUB_INNER3 = 8;
export const SUB_OUTER3 = 12;
export const SUB_FS3 = { normal: 92, punch: 104, near: 78 };
export const SUB_MIN_FS3 = 70; // 長い行で字を縮める下限（これより長い行は字の幅を詰める）
export const textUnits3 = (s: string) => [...s].reduce((n, ch) => n + (/[ -~｡-ﾟ]/.test(ch) ? 0.55 : 1), 0);
export type SubGeom = { fs: number; ring: number; pitch: number; base0: number; maxW: number; rows: string[]; bottom: number };
export const subGeom3 = (text: string, punch?: boolean, near?: "l" | "r"): SubGeom => {
  const rows = text.split("\n");
  const ring = SUB_INNER3 + SUB_OUTER3;
  const maxW = (near ? 900 : W) - 2 * ring - 8;
  const fs0 = near ? SUB_FS3.near : punch ? SUB_FS3.punch : SUB_FS3.normal;
  const units = Math.max(1, ...rows.map(textUnits3));
  // 1段が長い行（v2 の台本＝13字まで）は、字の形をつぶさずに字の大きさを下げる（v3 の台本＝11字までは下がらない）
  const fs = Math.max(SUB_MIN_FS3, Math.min(fs0, Math.floor(maxW / units)));
  const pitch = Math.round(fs * 1.25);
  const base0 = SUB_TOP3 + ring + Math.round(fs * 0.88);
  const bottom = base0 + pitch * (rows.length - 1) + Math.round(fs * 0.14) + ring; // 最後の段の字の下端＋縁
  return { fs, ring, pitch, base0, maxW, rows, bottom };
};

// ---------- 門番に使う顔の中の位置（頭の幅を1として・頭の中心から。ep092 の13枚の実測の外側＝char_geom.py） ----------
//   eyeBot＝目の下の端・mouthTop／mouthHalf＝口の箱（上の端・半分の幅）は絵（okaasan/normal.png）からの目測
export const FACE3 = {
  brow: -0.16, mouth: 0.48, eyeL: -0.38, eyeR: 0.32, eyeBot: 0.14, mouthTop: 0.24, mouthHalf: 0.17, skinCy: 0.12, skinW: 0.72,
};
export const BUTTON_X = 940; // YouTube の右のボタンの列

// ---------- 首の動き（場面の印 "kubi"："tate"＝うなずく・"yoko"＝首を横にふる・"rei"＝ゆっくり頭を下げて、下げたまま） ----------
//   y0＝あご・y1＝肩（頭の中心から下へ・頭の幅の倍。tools/scene_v4.py が、人の台帳から書く）。描く側は ShortV3.tsx の KubiWarp
export type Kubi = { k: "tate" | "yoko" | "rei"; y0: number; y1: number };
type KubiSlot = { kubi?: Kubi; t0?: number };
const kubiAt = (k: Kubi["k"], f: number): number => {
  const t = f - 5; // 入ってくる動きと重ねない
  if (t <= 0) return 0;
  if (k === "rei") { const u = Math.min(1, t / 12); return u * u * (3 - 2 * u); }
  if (k === "tate") { // うん・うん（2回目は少し小さく）→ ひと休み → くり返す
    const u = t % 40;
    return u < 26 ? ((1 - Math.cos((u / 13) * Math.PI * 2)) / 2) * (u < 13 ? 1 : 0.8) : 0;
  }
  const u = t % 46; // いや・いや → ひと休み → くり返す
  return u < 36 ? Math.sin((u / 18) * Math.PI * 2) * (u < 18 ? 1 : 0.85) : 0;
};
// 頭の動き。大きさは、あごから肩までがせまい人（首の短い絵）では小さく＝つなぐ帯が折れ返らない（いちばん急な所でも、元の1割はのこる）・服の前が折れて見えない
export const kubiMove = (kubi: Kubi, headPx: number, f: number): { v: number; dx: number; dy: number } => {
  const v = kubiAt(kubi.k, f), haba = Math.min(0.09, 0.6 * (kubi.y1 - kubi.y0)) * headPx;
  return kubi.k === "yoko" ? { v, dx: v * haba, dy: 0 } : { v, dx: 0, dy: v * haba };
};
// 場面の頭からのコマ（前の場面から続く人は、人の時計が先へ進んでいる）
export const kubiF = (slot: object, frame: number): number => frame + Math.min(0, Math.round((slot as KubiSlot).t0 ?? 0));
// 気持ちの印（汗・怒り）を付ける頭の中心＝首の動きについて行く
export const kubiAtama = (slot: object, L: Layout3, frame: number): { hx: number; hy: number } => {
  const kubi = (slot as KubiSlot).kubi;
  const m = kubi ? kubiMove(kubi, L.headPx, kubiF(slot, frame)) : { dx: 0, dy: 0 };
  return { hx: L.hx + m.dx, hy: L.hy + m.dy };
};
export const SUB_GAP = 20; // 目・口は字幕の下端よりこれ以上、下

// ---------- 段② P8 口の開け閉め（同じ人の別の表情の口を、頭の位置を合わせて重ねる） ----------
//   口のまわり＝頭の幅を1として 中心 (0, MOUTH3.cy)・だ円の半径 rx×ry（mouth_test.py で3組を見て、つなぎ目が見えない大きさ）
export const MOUTH3 = { cy: 0.36, rx: 0.22, ry: 0.15 };
// 上下を返す口（rage＋laugh の口）は、口だけを小さく切る。広いだ円のまま返すと、あごの線と襟が鼻の下へ来た（1回目の still）。
//   laugh の口＝頭の中心から 0.25〜0.38 下・半分の幅 0.09（okaasan の実測）→ 中心 0.315 で返す
export const MOUTH3F = { cy: 0.315, rx: 0.14, ry: 0.085 };
// 6つ目（K6）：box＝この組（元の絵の口＋もらう口）を絵から測った口のまわり（頭の幅を1として・頭の中心から。tools/shots_v3.py が書く）。
//   決まった大きさ（MOUTH3）では、口が低い配役（店員＝頭の中心から 0.499 下まで）で、下の絵の口のふちが だ円の下に残った
export type MouthAlt = {
  asset: string; head: { x: number; y: number; w: number }; ar: number; flipV?: boolean; open: boolean;
  box?: { cx: number; cy: number; rx: number; ry: number };
};
export const MOUTH_PAD3 = 1.12; // だ円の外に、ぼかしの分
export const MOUTH_SOLID3 = 0.8; // だ円の半径のうち、ぼかさずに塗る割合（描画の radial-gradient と同じ数）
// 重ねる絵の箱（人物の箱の中の座標）。頭の幅と頭の中心を、元の絵にそろえる
export const mouthBox3 = (L: Layout3, alt: MouthAlt, flip?: boolean) => {
  const w = L.headPx / alt.head.w;
  const h = w / alt.ar;
  const hxAlt = (flip ? 1 - alt.head.x : alt.head.x) * w;
  const M = alt.flipV ? { cx: 0, ...MOUTH3F } : alt.box ?? { cx: 0, ...MOUTH3 };
  return {
    left: L.hx - hxAlt, top: L.hy - alt.head.y * h, w, h,
    cx: L.hx + (flip ? -1 : 1) * M.cx * L.headPx, cy: L.hy + M.cy * L.headPx, rx: M.rx * L.headPx, ry: M.ry * L.headPx,
  };
};
// 口が開いているコマ（話している人だけ）。3コマごとに決める＝1秒に約5回の開け閉め（むらを付ける）
export const mouthOpen3 = (frame: number, seed: number) => {
  const k = Math.floor(frame / 3);
  const r = Math.sin(k * 12.9898 + seed * 78.233) * 43758.5453;
  return r - Math.floor(r) > 0.42;
};

// ---------- 段② P9 動作の寄り（act）：手＋小物の動き（描画と門番が同じ数を使う） ----------
export type ActKind = "sasu" | "dasu" | "tataku" | "toru";
// 手の絵（いらすとや。3枚とも指が上・手首が下・高さ 800px）
export const ACT_HAND: Record<ActKind, { img: string; ar: number }> = {
  sasu: { img: "assets/hand/yubisashi2.png", ar: 617 / 800 }, // 指す＝人差し指を立てた手（甲の側）
  dasu: { img: "assets/hand/tenohira.png", ar: 660 / 800 }, // 差し出す＝手のひら（小物の後ろ・下から支える）
  tataku: { img: "assets/hand/tenohira.png", ar: 660 / 800 }, // 叩く＝手のひら（小物の右下へ打ちつける）
  toru: { img: "assets/hand/tenohira.png", ar: 660 / 800 }, // 取る・奪う＝手のひら（右から入って、小物ごと右へ引く）
};
export const ACT_C: Pt = [W / 2, 1130]; // 小物の中心
export type ActPose = {
  hx: number; hy: number; hrot: number; hsc: number; hh: number; behind: boolean; // 手（中心・傾き・拡大・高さ px・小物の後ろか）
  px: number; py: number; prot: number; psc: number; // 小物（中心からのずれ・傾き・拡大）
  hit: number; // 当たった瞬間からの経過（コマ。当たっていなければ -1）＝とげの星を出す
  clipTop?: number; // 手の絵の上から、この割合は描かない（差し出す＝指は小物の後ろ）
};
const lerpc = (f: number, a: number, b: number, v0: number, v1: number) => v0 + (v1 - v0) * clamp01((f - a) / Math.max(1e-6, b - a));
export const actPose3 = (kind: ActKind, f: number, dur: number): ActPose => {
  const eo = (t: number) => easeOut(clamp01(t));
  if (kind === "sasu") {
    // 右下から入り、指先（絵の中心から (-91,-401)＝-40度に傾けた時）を小物の右下へ。1秒に約2.6回つつく
    const inn = 1 - eo(f / 7);
    const jab = f >= 7 ? Math.abs(Math.sin(((f - 7) * Math.PI * 2.6) / 30)) : 1;
    const k = (1 - jab) * 52; // つついた深さ（px）
    return {
      hx: 751 + inn * 330 - 0.22 * k, hy: 1671 + inn * 430 - 0.975 * k, hrot: -40, hsc: 1, hh: 760, behind: false,
      px: -k * 0.12, py: -k * 0.35, prot: -k * 0.04, psc: 1 + 0.1 * clamp01(f / Math.max(1, dur)) + k * 0.0006, hit: -1,
    };
  }
  if (kind === "dasu") {
    // 手のひらに載せて、奥から手前へ突き出す（小さい → 行きすぎ → 戻る）。そのあと小さく上下に
    const t = eo(f / 9);
    const over = f < 16 ? Math.sin(clamp01(f / 16) * Math.PI) * 0.09 : 0;
    const sc = 0.5 + 0.5 * t + over;
    const bobY = Math.sin(f / 5) * 14;
    // 5周目（通しの帯）：出はじめの2〜3コマは手が小さく、手首の切り口が画面の下の端より上に来た（f534 で y1884）
    //   → 手の下の端が画面の下の端＋40px に届かない間は、小物ごと下げる（＝下から持ち上がりながら大きくなる）
    const lift = Math.max(0, H + 40 + 14 - (1130 + (443 + 500) * sc));
    // 6つ目（K5）：手を小物の右下に傾けて置くと、指が1本だけ小物の右から突き出た（f545）。
    //   → 手をまっすぐ・小物の真下へ（4本の指は小物の後ろに隠れ、下に手のひらと親指と手首が見える＝手に載せて出す）
    //   1周目の still：小物の絵の透明な所（人物の左右）から指の先がのぞいた → 指の所（手の絵の上 38%）は描かない（clipTop）。
    //   切り口は小物の下の端の 40px 上（2周目の still：小物の高さの 30% 下では、机の上の辺が狭く、小指の切り口が右にのぞいた）。
    //   手首は画面の下の外へ出る大きさ。傾きは小さく（傾くと切り口が左右へ動く）
    return {
      hx: W / 2 - 62 * sc, hy: 1130 + 443 * sc + bobY + lift, hrot: -2 + Math.sin(f / 7) * 1.5, hsc: sc, hh: 1000, behind: true, clipTop: 0.38,
      px: 0, py: bobY + lift, prot: Math.sin(f / 7) * 2.2, psc: sc * (1 + 0.06 * clamp01(f / Math.max(1, dur))), hit: -1,
    };
  }
  if (kind === "tataku") {
    // 小物の右下へ、手前（カメラ側）から打ちつける。18コマごとに1回（バン・バン）
    const T = 18;
    const c = f % T;
    const hsc = c < 4 ? lerpc(c, 0, 4, 1.5, 1) : 1 + 0.03 * Math.sin(f * 2.1) * Math.exp(-(c - 4) / 5);
    const hit = c >= 4 ? c - 4 : -1;
    const shake = hit >= 0 ? Math.exp(-hit / 3.5) : 0;
    return {
      hx: W / 2 + 215, hy: 1385, hrot: 22, hsc, hh: 640, behind: false,
      px: Math.sin(f * 2.9) * 18 * shake, py: 14 * shake + Math.cos(f * 3.3) * 10 * shake, prot: Math.sin(f * 2.4) * 3 * shake,
      psc: 1 - 0.05 * shake, hit,
    };
  }
  // toru：右から入ってつかみ（〜30%）、小物ごと右へ引く（45〜75%）。引いたあとは引っぱり合いのように震える
  const a = Math.max(5, dur * 0.3);
  const b0 = Math.max(a + 3, dur * 0.45);
  const b1 = Math.max(b0 + 6, dur * 0.75);
  const reach = eo(f / a); // 手が届く
  const pull = eo((f - b0) / (b1 - b0)); // 引く
  const tug = f >= b0 ? Math.sin(f * 2.2) * 9 : 0;
  const dx = pull * 400 + tug;
  return {
    hx: W / 2 + 250 + (1 - reach) * 620 + dx, hy: 1150 + pull * 30, hrot: -90 - pull * 8, hsc: 1, hh: 700, behind: false,
    px: dx, py: pull * 30, prot: pull * 13 + tug * 0.2, psc: 1 - pull * 0.04, hit: -1,
  };
};
// 手の箱の上の端（傾けた長方形の外接）。門番＝手が字幕の段に入らない
export const actHandTop3 = (kind: ActKind, f: number, dur: number) => {
  const p = actPose3(kind, f, dur);
  const h = p.hh * p.hsc;
  const w = h * ACT_HAND[kind].ar;
  const r = (p.hrot * Math.PI) / 180;
  // 描かない所（clipTop）は上の端から引く（手の中心から上へ h/2 − clipTop×h）
  return p.hy - (Math.abs((w / 2) * Math.sin(r)) + Math.abs((h / 2 - (p.clipTop ?? 0) * h) * Math.cos(r)));
};

// ---------- 段② P10 状態の背景（mood） ----------
export type MoodKind = "shock" | "ikari" | "fuan" | "hotto";
export const MOODS: MoodKind[] = ["shock", "ikari", "fuan", "hotto"];
