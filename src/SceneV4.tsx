// 場面を組む映像 v4（改善②・2026-12-24）の描画。位置と動きは layoutV4.ts（門番と同じ数）。
// v3 の部品（人物の絵・口の開け閉め・印）は ShortV3.tsx から受け取る＝v3 の描き方は変えない。
import React from "react";
import { AbsoluteFill, Img, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import type { ShotChar, ShotState } from "./sukattoTypes";
import { W, H } from "./layoutV2";
import type { Pt } from "./layoutV2";
import { MarksV2, markView, useCharSrc } from "./ShortV2";
import type { CamView } from "./ShortV2";
import { SLIDE3, box3, charMotion3, kubiAtama, mouthOpen3 } from "./layoutV3";
import type { Layout3 } from "./layoutV3";
import { BACK_CALM, EXT_MAX4, PHOTO_PAD, SCENE_CALM, SCENE_MARK, TE_K, TE_MAX, TE_MIN, TE_Y, cutX, komaAt, sceneShake, scenePose } from "./layoutV4";
import type { ArmPose, Hand, HeadSpec, PersonMeta, PropPose, SceneIn, ScenePose } from "./layoutV4";

type CharImg = React.FC<{ slot: ShotChar; L: Layout3; src: string; onError?: () => void; mouthOn?: boolean; plain?: boolean }>;

const SHADOW = "drop-shadow(0 10px 14px rgba(0,0,0,0.30))";
// 稲妻の背景（紺色の夜）では、黒い影は見えず、黒い髪が背景に溶ける（髪と背景の明るさの比 1.09＝ep104 No.10）
//   → 影の代わりに、稲光に照らされた青白いふちを付ける
const RIM = "drop-shadow(0 0 4px rgba(190,212,255,0.90)) drop-shadow(0 0 16px rgba(120,160,255,0.40))";
const RIM_MARK = "drop-shadow(0 0 3px rgba(255,240,236,0.95))"; // 気持ちの印（怒りの暗い赤）も、紺色に沈む
const Shade = React.createContext(SHADOW);
// 包むのは稲妻の場面だけ（いつも包むと、ほかの場面の紙や印のふちのにじみまで少し変わる＝検品の「変わった絵」が増える）
const Marks: React.FC<{ slot: ShotChar; L: Layout3; view: React.ComponentProps<typeof MarksV2>["view"]; rim: boolean }> = ({ slot, L, view, rim }) => {
  const marks = <MarksV2 marks={slot.marks ?? []} mt0={slot.mt0} {...kubiAtama(slot, L, useCurrentFrame())} headPx={L.headPx} view={view} />;
  return rim ? <div style={{ position: "absolute", left: 0, top: 0, width: L.w, height: L.h, filter: RIM_MARK }}>{marks}</div> : marks;
};

// 紙の粒と、ふちのゆらぎ（いらすとやの塗りに合わせる）
export const SceneDefs: React.FC = () => (
  <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden>
    <defs>
      <filter id="v4-paper" x="-0.05" y="-0.05" width="1.1" height="1.1" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.16" numOctaves={2} seed={4} result="e" />
        <feDisplacementMap in="SourceGraphic" in2="e" scale={4} xChannelSelector="R" yChannelSelector="G" result="d" />
        <feTurbulence type="fractalNoise" baseFrequency="0.35" numOctaves={2} seed={9} result="n" />
        <feColorMatrix in="n" type="matrix" values="1 0 0 0 0  1 0 0 0 0  1 0 0 0 0  0 0 0 0 1" result="g" />
        <feComposite in="d" in2="g" operator="arithmetic" k1={0.12} k2={0.94} k3={0} k4={0} />
      </filter>
    </defs>
  </svg>
);

// 2次のベジェの途中 t で切った、前半の制御点
const splitQ = (s: Pt, e: Pt, h: Pt, t: number): [Pt, Pt] => {
  const m = (a: Pt, b: Pt): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const q0 = m(s, e);
  return [q0, m(q0, m(e, h))];
};
// 色を暗くする（"#rrggbb" × k）
const dark = (hex: string, k: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, "0")).join("")}`;
const FUCHI = 0.66; // 同じ服の色どうしが重なる所の、境の線の暗さ（いらすとやのスーツの絵の線は 0.5〜0.7）
const LINE_K = 0.075; // 描き足す腕のふちの線の太さ（片側・腕の幅の倍＝約6px）＝元の絵の、反対の腕の線と同じ見た目
// 体の前に重ねる腕（rim）の、肩の丸の外がわを回る線。そでの外のふちの線と同じ太さで始まり、肩の上で細くなって、体の輪郭へつながる。
// 無いと、ふちの線が肩の途中でぷつんと始まった（ep101 f1384）。t＝そでの外へはみ出す太さ（px）
const shoulderRim = (a: ArmPose, t: number): string => {
  const dx = a.e[0] - a.s[0], dy = a.e[1] - a.s[1], n = Math.hypot(dx, dy) || 1, k = -dy * a.side > 0 ? 1 : -1;
  const d: Pt = [dx / n, dy / n], o: Pt = [(-dy / n) * k, (dx / n) * k]; // d＝腕の向き・o＝腕の外がわの向き
  const pts = Array.from({ length: 27 }, (_, i) => {
    const deg = -6 + i * 6, th = (deg * Math.PI) / 180, g = deg <= 90 ? 1 : Math.cos((((deg - 90) / 60) * Math.PI) / 2) ** 2;
    const r = a.w / 2 + t * g;
    return `${a.s[0] + (o[0] * Math.cos(th) - d[0] * Math.sin(th)) * r},${a.s[1] + (o[1] * Math.cos(th) - d[1] * Math.sin(th)) * r}`;
  });
  return `M${a.s[0]},${a.s[1]}L${pts.join("L")}Z`;
};
// part＝折った腕（fold）の片方だけ：upper＝上腕（体の後ろに描く）・fore＝前腕（体の前に描く）。1本で前に描くと、肩が玉になってエプロンに重なる
const ArmsSvg: React.FC<{ arms: ArmPose[]; people: (who: ArmPose["who"]) => PersonMeta | undefined; part?: "upper" | "fore" }> = ({ arms, people, part }) => (
  <svg width={W} height={H + 400} style={{ position: "absolute", left: 0, top: 0, overflow: "visible", filter: "url(#v4-paper)" }}>
    {arms.map((a, i) => {
      const m = people(a.who);
      if (!m || (part === "upper" && !a.fold)) return null;
      const d = `M${a.s[0]},${a.s[1]}Q${a.e[0]},${a.e[1]} ${a.h[0]},${a.h[1]}`;
      const lc = m.line ?? (a.rim ? dark(m.sleeve, FUCHI) : undefined);
      const lw = lc ? a.w * LINE_K * 2 : 0; // ふちの線＝そでより両側に LINE_K ずつ太い線を、そでの下に敷く
      const lineCap = lw && !a.rim ? <circle cx={a.s[0]} cy={a.s[1]} r={(a.w + lw) / 2} fill={lc} /> : null; // 体の前に重ねる腕（rim）の肩は、体とつなげる＝丸い線を付けない
      if (a.fold) { // ひじで折った腕：上腕（そで）→ 前腕の順に重ねる
        const at = (p: Pt, q: Pt, t: number): Pt => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
        const ln = (p: Pt, q: Pt) => `M${p[0]},${p[1]}L${q[0]},${q[1]}`;
        const el = a.e, nude = m.sleeve === m.skin, up = part !== "fore", fore = part !== "upper";
        if (m.bare || nude) {
          return (
            <g key={i} fill="none">
              {up ? <path d={ln(a.s, el)} stroke={m.skin} strokeWidth={a.w * 0.78} strokeLinecap="round" /> : null}
              {nude || !up || !lw ? null : <>{lineCap}<path d={ln(a.s, at(a.s, el, 0.56))} stroke={lc} strokeWidth={a.w * 1.04 + lw} /></>}
              {nude || !up ? null : <path d={ln(a.s, at(a.s, el, 0.56))} stroke={m.cuff} strokeWidth={a.w * 1.04} />}
              {nude || !up ? null : <path d={ln(a.s, at(a.s, el, 0.46))} stroke={m.sleeve} strokeWidth={a.w} />}
              {up ? <circle cx={a.s[0]} cy={a.s[1]} r={(a.w / 2) * (nude ? 0.78 : 1)} fill={m.sleeve} /> : null}
              {fore ? <path d={ln(el, a.h)} stroke={m.skin} strokeWidth={a.w * 0.78} strokeLinecap="round" /> : null}
            </g>
          );
        }
        return (
          <g key={i} fill="none">
            {up && lw ? <path d={ln(a.s, el)} stroke={lc} strokeWidth={a.w + lw} strokeLinecap="round" /> : null}
            {fore && lw ? <path d={ln(el, a.h)} stroke={lc} strokeWidth={a.w * 0.92 + lw} strokeLinecap="round" /> : null}
            {up ? <path d={ln(a.s, el)} stroke={m.sleeve} strokeWidth={a.w} strokeLinecap="round" /> : null}
            {fore ? <path d={ln(at(el, a.h, 0.12), a.h)} stroke={m.cuff} strokeWidth={a.w * 0.92 + 7} /> : null}
            {fore ? <path d={ln(el, a.h)} stroke={m.sleeve} strokeWidth={a.w * 0.92} strokeLinecap="round" /> : null}
          </g>
        );
      }
      if (m.sleeve === m.skin) { // 袖なし＝腕ぜんぶが肌（太さも1本でそろえる）
        return <path key={i} d={d} fill="none" stroke={m.skin} strokeWidth={a.w * 0.88} strokeLinecap="round" />;
      }
      const cut = m.bare ? 0.46 : 0.93;
      const [q, p] = splitQ(a.s, a.e, a.h, cut);
      const [cq, cp] = splitQ(a.s, a.e, a.h, m.bare ? 0.38 : 0.84);
      const line = lw ? <>{lineCap}{a.rim ? <path d={shoulderRim(a, a.w * 0.02 + lw / 2)} fill={lc} stroke="none" /> : null}<path d={`M${a.s[0]},${a.s[1]}Q${q[0]},${q[1]} ${p[0]},${p[1]}`} stroke={lc} strokeWidth={a.w * 1.04 + lw} strokeLinecap="butt" /></> : null;
      const cuff = <path d={`M${a.s[0]},${a.s[1]}Q${q[0]},${q[1]} ${p[0]},${p[1]}`} stroke={m.cuff} strokeWidth={a.w * 1.04} strokeLinecap="butt" />;
      const sleeve = <path d={`M${a.s[0]},${a.s[1]}Q${cq[0]},${cq[1]} ${cp[0]},${cp[1]}`} stroke={m.sleeve} strokeWidth={a.w} strokeLinecap="butt" />;
      const cap = <circle cx={a.s[0]} cy={a.s[1]} r={a.w / 2} fill={m.sleeve} />;
      if (m.bare) { // 半そで＝そでを先に、前腕をその上に（前へ折り返した腕が、そでの下に隠れて玉に見えない）
        const t = 0.45, [, fs] = splitQ(a.s, a.e, a.h, t);
        const fq: Pt = [a.e[0] + (a.h[0] - a.e[0]) * t, a.e[1] + (a.h[1] - a.e[1]) * t];
        return (
          <g key={i} fill="none">
            {line}{cuff}{sleeve}{cap}
            <path d={`M${fs[0]},${fs[1]}Q${fq[0]},${fq[1]} ${a.h[0]},${a.h[1]}`} stroke={m.skin} strokeWidth={a.w * 0.78} strokeLinecap="butt" />
            <circle cx={a.h[0]} cy={a.h[1]} r={a.w * 0.39} fill={m.skin} />
          </g>
        );
      }
      return (
        <g key={i} fill="none" strokeLinecap="round">
          <path d={d} stroke={m.skin} strokeWidth={a.w * 0.78} />
          {line}{cuff}{sleeve}{cap}
        </g>
      );
    })}
  </svg>
);
const YUBI_AR = 617 / 800;
const HandImg: React.FC<{ hand: Hand; m?: PersonMeta }> = ({ hand, m }) => {
  if (hand.kind === "none" || !m) return null;
  // 指さす手は、手のひら側の絵（yubisashi1＝親指が上に来る）。甲の側の絵（yubisashi2）を裏返して使うと、右うでの先に左手が付く。
  // 　2枚の外の形は、左右に返すと同じ＝手の置き場・指の先（yubiTip）・当たりの線は変えず、絵の返しだけを反対にする
  const yubi = hand.kind === "yubi", src = yubi ? "assets/hand/yubisashi1.png" : m.grip, w = yubi ? hand.size * YUBI_AR : hand.size;
  return (
    <Img src={staticFile(src)} style={{
      position: "absolute", left: hand.x, top: hand.y, width: w,
      transform: `translate(-50%,-50%) rotate(${hand.rot}deg) scale(${hand.flip !== yubi ? -1 : 1},1)`,
      clipPath: yubi ? "inset(0 0 19% 0)" : undefined, // 手の絵の手首（四角い切り口）は使わない＝腕の先の丸でつなぐ
    }} />
  );
};
const PropImg: React.FC<{ p: PropPose }> = ({ p }) => {
  // lay＝台に寝かせる（手前へ倒す）。影は短く＝台に付いて見える
  const tf = `translate(-50%,-50%)${p.lay ? ` perspective(1300px) rotateX(${p.lay}deg)` : ""} rotate(${p.rot}deg) scale(${p.sc})`;
  const shade = React.useContext(Shade);
  const filter = p.lay ? "drop-shadow(0 9px 5px rgba(60,35,10,0.42))" : shade;
  if (p.photo) {
    return (
      <div style={{
        position: "absolute", left: p.x, top: p.y, width: p.w + PHOTO_PAD * 2, height: p.h + PHOTO_PAD * 2, boxSizing: "border-box",
        border: `${PHOTO_PAD}px solid #fffdf8`, background: "linear-gradient(#cfe6f4 0%, #e9f3ef 62%, #e6dcc3 62.5%, #efe7d3 100%)", transform: tf, filter,
      }}>
        <Img src={staticFile(p.img)} style={{ width: "100%", height: "100%", display: "block" }} />
      </div>
    );
  }
  return <Img src={staticFile(p.img)} style={{ position: "absolute", left: p.x, top: p.y, width: p.w, height: p.h, transform: tf, filter }} />;
};

// 新しい腕を付ける側だけ、元の絵の腕を消す（肩より下で、肩の点より外を切る）。消さないと腕が4本に見える
// 横に切る線は、新しい腕の肩の高さ（cut）と同じ＝肩を下げた腕でも、切り口の段が肩の丸に隠れる
// x＝切る縦の線（書かなければ cutX）。to＝腕が体の後ろにある時、腕と胴の境の線を引く下の端（場面の y＝手の高さ）
type ArmSide = { side: number; cut: number; x?: number; to?: number };
const CUT_SOFT = 24; // 切り口をぼかす幅（px）。硬い線だと、そでの途中に横一文字の段が見える
const armMask = (L: Layout3, m: PersonMeta | undefined, flip: boolean, sides: ArmSide[]): React.CSSProperties => {
  if (!m || !sides.length) return {};
  const l = sides.find((s) => s.side < 0), r = sides.find((s) => s.side > 0);
  const x0 = l ? L.hx + (l.x ?? cutX(m, -1, flip)) * L.headPx : 0;
  const x1 = r ? L.hx + (r.x ?? cutX(m, 1, flip)) * L.headPx : L.w;
  const g = "linear-gradient(#000,#000)";
  const soft = `linear-gradient(#000 calc(100% - ${CUT_SOFT}px),rgba(0,0,0,0))`;
  const yOf = (s?: ArmSide) => (s ? L.hy + s.cut * L.headPx + CUT_SOFT : 0); // 線の下でぼかす＝線の上にある髪の先は、はっきり残る
  // 左の外がわ（切る線まで）・右の外がわ（切る線まで）・真ん中（下まで全部）
  const o = {
    // 重ね代 3px＝1px だと、置き方しだいで顔の真ん中に縦の細い線が出る（ep100 の1コマ目・検品 No.6）
    image: `${soft},${soft},${g}`, size: `${x0 + 3}px ${yOf(l)}px,${L.w - x1 + 3}px ${yOf(r)}px,${x1 - x0}px 100%`,
    position: `0 0,${x1 - 3}px 0,${x0}px 0`, repeat: "no-repeat",
  };
  return {
    maskImage: o.image, maskSize: o.size, maskPosition: o.position, maskRepeat: o.repeat,
    WebkitMaskImage: o.image, WebkitMaskSize: o.size, WebkitMaskPosition: o.position, WebkitMaskRepeat: o.repeat,
  };
};
// 描き足さない側の、下げたままの腕：手首の高さで終わらせて、手を付ける。元の絵は胸までなので、体を下へのばすと、
// 腕まで画面の下へのびる＝腕のない筒・手のない肌色の柱に見えた（ep101 No.2・No.7・ep102 の申し送り2）
// 手首の高さ・手の長さの数字（TE_…）は layoutV4.ts に置く＝渡す場面の計算と、門番も同じ数字を使う
// 画面の左 -1／右 1 の腕の［外がわの端, 内がわの端］（頭の中心から・頭の幅の倍）。flip＝絵が左右逆の人
const udeOf = (m: PersonMeta, side: number, flip: boolean): number[] | undefined => {
  const u = (flip ? -side : side) < 0 ? m.udeL : m.udeR;
  return u && (flip ? u.map((v) => -v) : u);
};
// 台がある場面で、手が台に掛かる時は、腕を台の後ろまで通す（cut を画面の外へ）＝手が台のふちで半分だけのぞかない。
// 手前の紙・札（cover）に手首が隠れる時は、手を描かない（te=false）＝紙の下から指の先だけがのぞき、その人が持っているように見えた（ep102 L22）。
// その腕は、紙の下のふちより上で切る＝紙が動いている間も、手の無いそで口が紙の下に出ない（同 f1413〜1416）
type Hang = ArmSide & { x: number; te: boolean };
const hangSides = (m: PersonMeta | undefined, flip: boolean, sides: ArmSide[], expression: string, head: HeadSpec, daiY?: number, cover?: PropPose): Hang[] => {
  if (!m || m.armsNg?.includes(expression)) return [];
  const y = head.y + (m.shY + TE_Y) * head.w, back = daiY !== undefined && y + TE_MAX * head.w > daiY;
  const dy = cover ? y - cover.y : 0, ch = cover ? (cover.h * cover.sc) / 2 : 0;
  return [-1, 1].filter((side) => !sides.some((s) => s.side === side) && udeOf(m, side, flip)).map((side) => {
    const [o, i] = udeOf(m, side, flip)!, cx = head.x + ((o + i) / 2) * head.w;
    const hid = !!cover?.card && Math.abs(cx - cover.x) < (cover.w * cover.sc) / 2 && dy > -ch && dy < ch + 0.12 * head.w; // そで口が見えない＝手だけのぞく
    const r = ((cover?.rot ?? 0) * Math.PI) / 180, half = (Math.abs(o - i) / 2) * head.w;
    const under = hid ? cover!.y + ch / Math.cos(r) + (cx - cover!.x) * Math.tan(r) - half * Math.abs(Math.tan(r)) - CUT_SOFT - 8 : 1e9; // その腕の所の、紙の下のふち
    return { side, cut: back ? 9 : Math.min(m.shY + TE_Y, (under - head.y) / head.w), x: i, te: !back && !hid };
  });
};
// 手より下の体。胸までの絵を下へのばすと、腕を切ったあとは細い柱（頭の幅の3割）になる人（sode）だけ、手首の高さから
// 下へ、もとの体の幅まで広げる＝すそ。いらすとやの全身の絵の腰は、頭の幅の 0.8 倍
const SUSO = 0.5; // 広がりきるまでの高さ（頭の幅の倍）
const susoClip = (L: Layout3, m: PersonMeta, flip: boolean, s: Hang): string => {
  const [o, i] = udeOf(m, s.side, flip)!, hp = L.headPx, y0 = L.hy + (s.cut - 0.06) * hp;
  const pts = Array.from({ length: 9 }, (_, k) => {
    const t = k / 8;
    return `${L.hx + (i + (o - i) * Math.sin((t * Math.PI) / 2)) * hp},${y0 + t * SUSO * hp}`;
  });
  const xi = L.hx + i * hp - s.side * 3;
  return `M${[`${xi},${y0}`, ...pts, `${L.hx + o * hp},${H * 2}`, `${xi},${H * 2}`].join("L")}Z`;
};
const HangHands: React.FC<{ L: Layout3; m: PersonMeta; flip: boolean; sides: Hang[] }> = ({ L, m, flip, sides }) => (
  <>
    {sides.filter((s) => s.te).map((s) => {
      const [o, i] = udeOf(m, s.side, flip)!, hp = L.headPx;
      const x0 = L.hx + Math.min(o, i) * hp, x1 = L.hx + Math.max(o, i) * hp, y = L.hy + s.cut * hp;
      const size = Math.min(TE_MAX * hp, Math.max(TE_MIN * hp, (x1 - x0) * TE_K));
      return (
        <React.Fragment key={s.side}>
          <Img src={staticFile(m.grip)} style={{
            position: "absolute", left: (x0 + x1) / 2, top: y + size * (m.bare ? 0.36 : 0.46), width: size,
            transform: `translate(-50%,-50%) rotate(90deg) scale(1,${s.side})`, // 指を下へ・左右の手は鏡うつし。長いそで＝手の上の端を、そで口の帯の下にかくす
          }} />
          {m.bare ? null : (
            <svg width={L.w} height={y + 40} style={{ position: "absolute", left: 0, top: 0, overflow: "visible", filter: "url(#v4-paper)" }}>
              <path d={`M${x0 - 2},${y}L${x1 + 2},${y}`} stroke={m.cuff} strokeWidth={hp * 0.045} />
            </svg>
          )}
        </React.Fragment>
      );
    })}
  </>
);
// 腕と胴の境の線（元の絵に線が無い人だけ＝meta.sode）。わきの高さから手首まで・体の後ろから腕を出す側は手の高さまで
// （体の前に重ねる腕は、自分のふちの線を持つ＝引かない）。スーツの絵の線と同じ＝まっすぐ・端は丸い・頭の幅の 1.6%
const SodeLines: React.FC<{ L: Layout3; m?: PersonMeta; flip: boolean; sides: ArmSide[]; headY: number }> = ({ L, m, flip, sides, headY }) => {
  if (!m?.sode || !m.udeL || !m.udeR) return null;
  const y0 = L.hy + (m.shY + 0.17) * L.headPx;
  const end = (s: ArmSide) => (s.x !== undefined ? L.hy + s.cut * L.headPx : s.to === undefined ? 0 : s.to - headY + L.hy);
  const at = (side: number) => L.hx + udeOf(m, side, flip)![1] * L.headPx;
  return (
    <svg width={L.w} height={H} style={{ position: "absolute", left: 0, top: 0, overflow: "visible", filter: "url(#v4-paper)" }}>
      {sides.filter((s) => end(s) > y0).map((s) => (
        <path key={s.side} d={`M${at(s.side) - s.side * L.headPx * 0.008},${y0}L${at(s.side)},${end(s)}`}
          fill="none" stroke={m.line ?? dark(m.sleeve, FUCHI)} strokeWidth={L.headPx * 0.016} strokeLinecap="round" />
      ))}
    </svg>
  );
};
// 横から入る間（はじめの6コマほど）は、体の外に描く手と、手に持った物も、人といっしょに入れる（r6：手だけ先に決まった場所にいて、腕がゴムのように伸びた）。
// 行きすぎ（ばねの戻り）は人だけ＝手は決まった場所で止まる
const BOING = { damping: 9, stiffness: 130 };
const enterX = (slot: ShotChar | undefined, index: number, frame: number, fps: number): number =>
  slot && (slot.entrance ?? "slide") === "slide" ? (index % 2 === 0 ? -1 : 1) * SLIDE3 * Math.max(0, 1 - spring({ frame, fps, config: BOING })) : 0;
const shiftArm = (q: ArmPose, dx: number): ArmPose => (dx ? { ...q, e: [q.e[0] + dx / 2, q.e[1]], h: [q.h[0] + dx, q.h[1]], hand: { ...q.hand, x: q.hand.x + dx } } : q);
// 人物の動き（v3 と同じ）。人物の絵（Rig）と、体の外に描く腕の肩（shoulderMove）が同じ数を使う
const rigMove = (
  slot: ShotChar, head: HeadSpec, index: number, talk: number, flip: boolean, frame: number, fps: number, calm: number, recoil: number, isBack?: boolean, noOver?: boolean,
) => {
  const L = box3({ ...slot, flip }, head.w, head.x, head.y, EXT_MAX4);
  const boing = spring({ frame, fps, config: BOING });
  const sp = {
    boing: noOver ? Math.min(1, boing) : boing,
    smooth: spring({ frame, fps, config: { damping: 16, stiffness: 150 } }), fall: 0,
  };
  const m = charMotion3({ ...slot, entrance: isBack ? "none" : slot.entrance, anim: slot.anim === "shakebody" ? undefined : slot.anim }, L, index, talk, frame, sp);
  return {
    L, tx: m.tx * calm, ty: (m.ty - m.guard) * calm + m.guard - recoil * 26, rot: m.rot * calm,
    sx: 1 + (m.sx - 1) * calm - recoil * 0.05, sy: 1 + (m.sy - 1) * calm - recoil * 0.05,
  };
};
// 頭を中心に動いた人の、肩の点。ひじは半分だけ付いて行く（手は物に付いたまま）
const shoulderMove = (a: ArmPose, hd: HeadSpec, m: ReturnType<typeof rigMove>): ArmPose => {
  const th = (m.rot * Math.PI) / 180;
  const mv = ([x, y]: Pt): Pt => {
    const u = (x - hd.x) * m.sx, v = (y - hd.y) * m.sy;
    return [hd.x + u * Math.cos(th) - v * Math.sin(th) + m.tx, hd.y + u * Math.sin(th) + v * Math.cos(th) + m.ty];
  };
  const e = mv(a.e);
  return { ...a, s: mv(a.s), e: [(a.e[0] + e[0]) / 2, (a.e[1] + e[1]) / 2] };
};
// 体の後ろから腕を出す型：腕と体で1枚の切り絵にして、影も1つ。別々に影を付けると、体の影が腕に落ちて、そでの色が途中で変わる
const CutOut: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, filter: React.useContext(Shade) }}>{children}</div>
);
// 人物1人。behind＝体の後ろ（影は体と1つ）・front＝体の前に、いっしょに動く物を重ねる。part＝体だけ・気持ちの印だけを描く（CutOut に入れる時）
const sceneMark = (v: ReturnType<typeof markView>) => (v ? { ...v, low: SCENE_MARK } : v);
const Rig: React.FC<{
  slot: ShotChar; head: HeadSpec; index: number; talk: number; flip: boolean; CharImg: CharImg; view?: CamView;
  recoil?: number; tremble?: number; calm?: number; behind?: React.ReactNode; front?: React.ReactNode; isBack?: boolean;
  meta?: PersonMeta; armSides?: ArmSide[]; noOver?: boolean; part?: "body" | "marks"; daiY?: number; cover?: PropPose;
}> = ({ slot, head, index, talk, flip, CharImg, view, recoil = 0, tremble = 0, calm = SCENE_CALM, behind, front, isBack, meta, armSides = [], noOver, part, daiY, cover }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const shade = React.useContext(Shade);
  const s2: ShotChar = { ...slot, flip };
  const m = rigMove(slot, head, index, talk, flip, frame, fps, calm, recoil, isBack, noOver);
  const L = m.L;
  const { src, onError } = useCharSrc(slot.asset, "normal.png");
  const alt = (slot as ShotChar & { mouth?: { open: boolean } }).mouth;
  const mouthOn = !!alt && talk === 2 && mouthOpen3(frame, index) === alt.open;
  const tx = m.tx + Math.sin(frame * 2.2) * tremble;
  const ty = m.ty + Math.cos(frame * 2.7) * tremble * 0.5;
  const inner: React.CSSProperties = { position: "absolute", left: -L.left, top: -L.top, width: W, height: H };
  const hang = isBack || L.ext <= 0.5 ? [] : hangSides(meta, flip, armSides, slot.expression, head, daiY, cover);
  const sides = [...armSides, ...hang];
  const suso = hang.filter((s) => s.cut < 9 && (meta?.sode || !s.te)); // 紙に手がかくれる人は、だれでも広げる（腕を紙の下で切るので、細い柱だけが残る＝ep104 No.10）
  return (
    <div style={{
      position: "absolute", left: L.left, top: L.top, width: L.w, height: L.h, transformOrigin: `${L.hx}px ${L.hy}px`,
      transform: `translate(${tx}px,${ty}px) rotate(${m.rot}deg) scale(${m.sx},${m.sy})`,
    }}>
      {part === "marks" ? null : (
        <div style={{ filter: part ? undefined : shade, position: "absolute", left: 0, top: 0, width: L.w, height: L.h }}>
          {behind ? <div style={inner}>{behind}</div> : null}
          {meta && suso.length && src ? (
            <div style={{ position: "absolute", left: 0, top: 0, width: L.w, height: H * 2, clipPath: `path("${suso.map((s) => susoClip(L, meta, flip, s)).join("")}")` }}>
              <CharImg slot={s2} L={L} src={src} onError={onError} mouthOn={false} plain />
            </div>
          ) : null}
          <div style={{ position: "absolute", left: 0, top: 0, width: L.w, height: H * 2, ...armMask(L, meta, flip, sides) }}>
            {src ? <CharImg slot={s2} L={L} src={src} onError={onError} mouthOn={mouthOn} plain /> : null}
          </div>
          <SodeLines L={L} m={meta} flip={flip} sides={sides} headY={head.y} />
          {meta && hang.length ? <HangHands L={L} m={meta} flip={flip} sides={hang} /> : null}
        </div>
      )}
      {front ? <div style={inner}>{front}</div> : null}
      {part !== "body" && slot.marks?.length ? <Marks slot={slot} L={L} view={sceneMark(markView(view, L.left, L.top, slot, flip))} rim={shade === RIM} /> : null}
    </div>
  );
};

// 当たった瞬間の線（叩いた・貼った・突きつけた）：8コマで外へ走って消える。光らせない＝点滅の線に触れない
const HitLines: React.FC<{ hit: number; at: Pt; r?: number; color?: string; dir?: number; wide?: number; noUp?: boolean }> = ({ hit, at, r = 330, color = "#ffd21f", dir, wide = 0.1, noUp }) => {
  if (hit < 0 || hit >= 9) return null;
  const t = hit / 9;
  const n = 14;
  const seg: React.ReactNode[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.2;
    if (dir !== undefined && Math.cos(a - dir) < wide) continue; // 指さし＝指の先の側だけ（手の上に線を引かない）
    if (noUp && Math.sin(a) < -0.3) continue; // 突きつけた物の上に相手の顔がある時は、上へ線を出さない
    const r0 = r * (0.86 + t * 0.5), r1 = r0 + 90 * (1 - t);
    seg.push(<line key={i} x1={at[0] + Math.cos(a) * r0} y1={at[1] + Math.sin(a) * r0 * 0.9} x2={at[0] + Math.cos(a) * r1} y2={at[1] + Math.sin(a) * r1 * 0.9} />);
  }
  return (
    <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
      <g stroke="#1a1a1a" strokeWidth={24 * (1 - t) + 6} strokeLinecap="round">{seg}</g>
      <g stroke={color} strokeWidth={13 * (1 - t) + 3} strokeLinecap="round">{seg}</g>
    </svg>
  );
};

const DAI_AR = 1320 / 620;
const Dai: React.FC<{ y: number }> = ({ y }) => (
  <Img src={staticFile("assets/scene/dai_ki2.png")} style={{ position: "absolute", left: -120, top: y, width: 1320, height: 1320 / DAI_AR, filter: "drop-shadow(0 -8px 14px rgba(0,0,0,0.22))" }} />
);

export const SceneV4: React.FC<{
  scene: SceneIn; seg: ShotState; dur: number; talkOf: (label: string) => number; view?: CamView; CharImg: CharImg;
}> = ({ scene, seg, dur, talkOf, view, CharImg }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p0: ScenePose = scenePose(scene, frame, dur);
  // 続きの絵（koma）がある物は、場面の時計で、いまの1枚を先に決める（人の時計の中で決めると、前の場面から続く人が持つ物は、途中の絵から始まる）
  const ima = (q?: PropPose) => (q?.koma ? { ...q, img: komaAt(q, frame) } : q);
  const p: ScenePose = { ...p0, prop: ima(p0.prop), daiProp: ima(p0.daiProp) };
  const [shx, shy] = sceneShake(p, scene);
  const flip = !!scene.flip;
  const slotOf = (label?: string) => seg.chars.find((c) => c.label === label);
  const metaOf = (who: ArmPose["who"]) => scene.people[(who === "a" ? scene.a : who === "b" ? scene.b : scene.c) ?? ""];
  const layer = (who: ArmPose["who"], l: ArmPose["layer"]) => p.arms.filter((a) => a.who === who && a.layer === l);
  const arms = (list: ArmPose[], part?: "upper" | "fore") => (list.length ? <ArmsSvg arms={list} people={metaOf} part={part} /> : null);
  const hands = (list: ArmPose[]) => list.map((a, i) => <HandImg key={i} hand={a.hand} m={metaOf(a.who)} />);
  const sidesOf = (who: ArmPose["who"]): ArmSide[] => [
    ...p.arms.filter((a) => a.who === who).map((a) => ({ side: a.side, cut: a.cut, to: scene.kind === "watasu" && a.layer === "behind" ? a.hand.y : undefined })),
    ...(p.cuts ?? []).filter((c) => c.who === who).map((c) => ({ side: c.side, cut: c.cut })),
  ];
  const aSlot = slotOf(scene.a);
  const cSlot = slotOf(scene.c);
  // 人は自分のいる側から入る（flip＝a が右）。渡す場面は、内がわへ行きすぎない（2人の頭が重なる）
  const ia = flip ? 1 : 0, ic = 1 - ia;
  const noOver = scene.kind === "watasu";
  const t0Of = (sl?: ShotChar) => Math.min(0, Math.round(sl?.t0 ?? 0));
  const enter = { a: enterX(aSlot, ia, frame - t0Of(aSlot), fps), b: 0, c: enterX(cSlot, ic, frame - t0Of(cSlot), fps) };
  const outside = scene.kind === "dai" || scene.kind === "suteru" || scene.kind === "watasu"; // 腕を体の外に描く型
  const armsIn = outside ? p.arms.map((q) => shiftArm(q, enter[q.who])) : p.arms;
  const withA = scene.kind === "suteru" || scene.kind === "watasu"; // はじめは a が手に持っている物
  const prop = p.prop ? <PropImg p={withA && enter.a ? { ...p.prop, x: p.prop.x + enter.a } : p.prop} /> : null;
  const clock = (slot: ShotChar | undefined, key: string, node: React.ReactNode) =>
    slot ? <Sequence key={key} from={Math.min(0, Math.round(slot.t0 ?? 0))} layout="none">{node}</Sequence> : null;

  const bMeta = scene.b ? scene.people[scene.b] : undefined;
  const bSlot: ShotChar | undefined = scene.b && bMeta
    ? { asset: bMeta.back, label: scene.b, expression: "back", x: 0.5, head: bMeta.backHead, entrance: "none" } : undefined;
  // 体の外に描く腕（台を叩く・渡す・見せる・貼る・捨てる）は、肩の点を人物の動きに合わせる
  const slotFor = { a: aSlot, b: bSlot, c: cSlot };
  const outArms = (list: ArmPose[]) => arms(list.map((q) => {
    const sl = slotFor[q.who], hd = p[q.who];
    if (!sl || !hd) return q;
    const t0 = q.who === "b" ? 0 : t0Of(sl);
    return shoulderMove(q, hd, rigMove(sl, hd, q.who === "a" ? ia : q.who === "c" ? ic : 1, q.who === "b" ? 0 : talkOf(sl.label), q.who === "c" ? !flip : flip, frame - t0, fps,
      q.who === "b" ? BACK_CALM : SCENE_CALM, q.who === "a" ? p.aRecoil : 0, q.who === "b", noOver));
  }));
  const heldByA = scene.kind === "motsu";
  // 指さしの線は、a の体の中に描く＝話す人の揺れ・傾きで手が動いても、いつも指の先から出る（外に描いていた時は、手と最大 50px ずれて指先に重なった）
  const kataHit = scene.kind === "kata" && p.hitAt ? <HitLines hit={p.hit} at={p.hitAt} r={82} dir={p.hitDir} wide={0.4} /> : null;
  const aRig = (part?: "body" | "marks") => (aSlot && p.a ? clock(aSlot, `a-${scene.a}-${part ?? ""}`, (
    <Rig slot={aSlot} head={p.a} index={ia} talk={talkOf(aSlot.label)} flip={flip} CharImg={CharImg} view={view} recoil={p.aRecoil} noOver={noOver} part={part}
      meta={metaOf("a")} armSides={sidesOf("a")} daiY={p.daiY} cover={p.prop}
      behind={scene.kind === "kata" && layer("a", "behind").length ? <>{arms(layer("a", "behind"))}{hands(layer("a", "behind"))}{kataHit}</> : heldByA ? arms(layer("a", "front"), "upper") : null}
      front={heldByA && part !== "marks" ? <>{arms(layer("a", "front"), "fore")}{prop}{hands(layer("a", "front"))}</> : null} />
  )) : null);
  const cRig = (part?: "body" | "marks") => (cSlot && p.c ? clock(cSlot, `c-${scene.c}-${part ?? ""}`, (
    <Rig slot={cSlot} head={p.c} index={ic} talk={talkOf(cSlot.label)} flip={!flip} CharImg={CharImg} view={view} noOver={noOver} part={part} meta={metaOf("c")} armSides={sidesOf("c")} daiY={p.daiY} cover={p.prop} />
  )) : null);
  const aNode = aRig();
  // 腕を体の後ろから出す人（台・捨てる・渡す）
  const armed = (who: "a" | "c") => {
    const rig = who === "a" ? aRig : cRig;
    const mine = armsIn.filter((q) => q.who === who);
    return <><CutOut>{outArms(mine.filter((q) => !q.rim))}{rig("body")}{outArms(mine.filter((q) => q.rim))}</CutOut>{rig("marks")}</>;
  };
  const bNode = bSlot && p.b ? (
    <div key="b" style={{ position: "absolute", left: 0, top: 0, width: W, height: H, filter: scene.kind === "kata" ? "blur(1.2px)" : undefined }}>
      <Rig slot={bSlot} head={p.b} index={1} talk={0} flip={flip} CharImg={CharImg} tremble={p.bTremble} calm={BACK_CALM} isBack />
    </div>
  ) : null;
  // 台を叩いた時は、両手のそれぞれ外がわに小さく（人の体の上に線を引かない）
  const hit = !p.hitAt || scene.kind === "kata" ? null : scene.kind === "dai"
    ? <>{p.arms.map((q, i) => <HitLines key={i} hit={p.hit} at={[q.hand.x, q.hand.y]} r={112} dir={q.side < 0 ? Math.PI : 0} />)}</>
    // 捨てた時は、ごみ箱の上の外がわだけ（a の服の上に線を引かない）
    : scene.kind === "suteru" ? <HitLines key="hit" hit={p.hit} at={p.hitAt} r={250} dir={flip ? -Math.PI * 0.68 : -Math.PI * 0.32} wide={0.55} />
      : <HitLines key="hit" hit={p.hit} at={p.hitAt} r={330}
        noUp={scene.kind === "miseru" && !!scene.a} />;
  const daiNode = p.daiY !== undefined ? <Dai key="dai" y={p.daiY} /> : null;

  let body: React.ReactNode;
  if (scene.kind === "motsu") body = <>{aNode}{daiNode}</>;
  else if (scene.kind === "kata") body = <>{aNode}{daiNode}{p.daiProp ? <PropImg p={p.daiProp} /> : null}{bNode}</>;
  else if (scene.kind === "miseru") body = <>{aNode}{daiNode}{hit}{prop}{outArms(p.arms)}{hands(p.arms)}{bNode}</>;
  else if (scene.kind === "miru") body = <>{hit}{prop}{outArms(p.arms)}{hands(p.arms)}{bNode}</>;
  else if (scene.kind === "dai") {
    // 腕は体の後ろから出す（前に重ねると、肩が玉に見える＝検品 No.21）。台の手前へ出た所だけ、同じ腕をもう一度、台の上に描く
    body = (
      <>
        {armed("a")}{daiNode}{hit}{prop}
        <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H + 400, clipPath: `inset(${p.daiY ?? 0}px -200px 0 -200px)` }}>{outArms(armsIn)}</div>
        {hands(armsIn)}
      </>
    );
  }
  else if (scene.kind === "suteru") {
    const b = p.bin!;
    const bs: React.CSSProperties = { position: "absolute", left: b.x - b.w / 2, top: b.y, width: b.w, height: b.h };
    body = (
      <>
        {armed("a")}
        <Img src={staticFile("assets/scene/gomibako_ushiro.png")} style={bs} />
        {prop}{hands(armsIn)}
        <Img src={staticFile("assets/scene/gomibako_mae.png")} style={{ ...bs, filter: SHADOW }} />
        {hit}
      </>
    );
  } else if (scene.kind === "watasu") body = <>{armed("a")}{armed("c")}{daiNode}{prop}{hands(armsIn)}</>;
  else body = scene.oku ? <>{prop}{aNode}{daiNode}</> : <>{aNode}{prop}{daiNode}</>; // narabu
  return (
    <Shade.Provider value={seg.bg === "abstract:lightning" ? RIM : SHADOW}>
      <AbsoluteFill style={{ transform: shx || shy ? `translate(${shx}px,${shy}px)` : undefined }}>{body}</AbsoluteFill>
    </Shade.Provider>
  );
};
