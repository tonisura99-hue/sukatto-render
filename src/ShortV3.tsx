// 縦型ショート v3（改善①・段①＝P1〜P7。2026-11-27）。cuts.json の "style": "v3" の回だけに効く（切り替え式）。
// v2（ShortV2.tsx・layoutV2.ts）の描き方は変えない＝v2 の部品は読み込んで使い、替える所だけここに書く。
// 設計＝非公開のノート（改善① 設計 §3-2）。段①で入れた物：
//   P1 顔を大きく・上へ（layoutV3.ts）＋体の引き伸ばし（頭を上げた分、絵の下の帯を画面の下端まで伸ばす）
//   P2 人物が止まらない：話している人（cut.talker）は約3回/秒の小さな弾み・語られている人（cut.lead）はゆっくりの弾み・怒りの震え ±8px
//   P3 背景が止まらない：写真は寄り続ける＋横の流れ＋流れる光／集中線は白地に黒い線を2コマごとに描き直す／
//      白黒の放射は回る／稲妻は雨の線が流れ続ける／ほかの柄はゆっくり脈打つ。カメラの寄りは tools/shots_v3.py が 11% に
//   P4 衝撃の重ねがけ（cut.impact）：爆発の全画面（2コマ）→ 絵のぶれ（寄り戻し＋ぼかし）→ 白いとげの輪 → 揺れ → 赤いぎざぎざ印
//   P5 小物の寄りを動かす：寄り続ける＋回る光の筋＋小さく弾む＋きらめき
//   P6 字幕 92px（キメ 104px）
//   P7 音：効果音は cut.se（tools/shots_v3.py が衝撃の行に足す）。BGM の大きさは回の bgm_vol.txt（映像の外）
// 段②で入れた物（2026-11-27・設計 §3-6）：
//   P8 口の開け閉め：話している人だけ、同じ人の別の表情の口を頭の位置で合わせて重ねる（char.mouth）
//   P9 動作の寄り（shot.act）：小物の寄りに手が入る＝指す・差し出す・叩く・取る。後ろは色つきの集中線／横に流れる線
//   P10 状態の背景（shot.mood）：ショック・怒り・不安・ほっとした＝背景を計算で描き、人物の色も替える
//   粗の直し：体の押し出しの輪郭と紙の粒／写真の背景は片方へ流れ続ける／2人の並びの数は layoutV3.ts
import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  Sequence,
  interpolate,
  random,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { Cut, ShotChar, ShotDeco, ShotV2 } from "./sukattoTypes";
import type { ShortBannerInfo } from "./SukattoVideo";
import {
  FPS,
  Background,
  ThoughtBubble,
  ShortCircle,
  PhoneChat,
  OnomatopoeiaText,
  ParticleOverlay,
  TINT_STYLE,
  SpeedLines,
  ShortAnchor,
  ShortOccluder,
} from "./SukattoVideo";
import { W, H, VIS_C, segAt, easeOut } from "./layoutV2";
import type { Pt } from "./layoutV2";
import {
  OutlineDefs,
  charFilterV2,
  useCharSrc,
  useV2Fonts,
  SUB_FONT,
  SUB_FILL,
  MarksV2,
  markView,
  isAngry,
  ShortGridV2,
  GiantMarkV2,
  DecoItemV2,
  PunchLetteringV2,
  ShortBannerV2,
  withClock,
  shotsFromLines,
  shotsTile,
  BG_OVERSCAN,
  SukattoShortEntry,
} from "./ShortV2";
import type { CamView } from "./ShortV2";
import {
  camAt3, closeLayout3, frontMixAt3, stageOf, subGeom3, SUB_INNER3, SWAY_DEG3, PEND3,
  mouthBox3, mouthOpen3, actPose3, ACT_HAND, ACT_C,
  charMotion3, insertBox3, insertDamp3, TALK_HZ3 as TALK_HZ, TALK_AMP3 as TALK_AMP, TREMBLE3, MOUTH_PAD3, MOUTH_SOLID3, INSERT_H3, INSERT_CY3,
} from "./layoutV3";
import { kubiAtama, kubiF, kubiMove } from "./layoutV3";
import type { Layout3, MouthAlt, ActKind, MoodKind, Kubi } from "./layoutV3";
import { SceneDefs, SceneV4 } from "./SceneV4"; // 改善②：場面を組む（shot.scene がある時だけ）
import { komaAt, MIRU_NAGARE, miruKabe, sceneFocus } from "./layoutV4";
import type { SceneIn } from "./layoutV4";

// v3 で行に足す印（tools/shots_v3.py が書く）。talker＝その行で話している人の配役名／lead＝語りの行で主に映っている人／
// impact＝衝撃の重ねがけをする行（1本に3〜4回）
export type CutV3 = Cut & { talker?: string; lead?: string; impact?: boolean };
// 段②（P8〜P10）でショットと人物に足す印（tools/shots_v3.py が書く）
//   shot.act＝動作の寄り（小物の寄りに手が入る）／shot.mood＝状態の背景／char.mouth＝口の開け閉めに重ねる別の表情の口
export type ShotV3 = ShotV2 & { act?: { kind: ActKind; hand: string }; mood?: MoodKind; scene?: SceneIn };
// sode＝腕と胴の境の線を足す人（元の絵に線が無い人の、顔の寄り。y＝肩の高さ・l／r＝左右の境（頭の中心から・頭の幅の倍）・c＝線の色。tools/scene_v4.py が書く）
type CharV3 = ShotChar & { mouth?: MouthAlt; sode?: { y: number; l: number; r: number; c: string }; kubi?: Kubi };
// 場面（SceneV4.tsx の SodeLines）と同じ線。寄りでは手首が画面の下に出る＝体の下の端まで引く
const SodeKao: React.FC<{ s: { y: number; l: number; r: number; c: string }; L: Layout3; flip?: boolean }> = ({ s, L, flip }) => (
  <svg width={L.w} height={L.h} style={{ position: "absolute", left: 0, top: 0, overflow: "visible", filter: "url(#v4-paper)" }}>
    {[s.l, s.r].map((v) => {
      const x = L.hx + (flip ? -v : v) * L.headPx, d = Math.sign(flip ? -v : v) * L.headPx * 0.008;
      return <path key={v} d={`M${x - d},${L.hy + (s.y + 0.17) * L.headPx}L${x},${L.stripTop + L.stripH + L.ext}`} fill="none" stroke={s.c} strokeWidth={L.headPx * 0.016} strokeLinecap="round" />;
    })}
  </svg>
);

const BAN_H3 = 400;
const FACE_C: Pt = [W / 2, 1100]; // 効果の中心（顔の高さ）
const TAU = Math.PI * 2;

// ---------- P6 字幕（92px・キメ 104px。箱の計算は layoutV3.ts の subGeom3＝門番と同じ数） ----------
const ShortSubV3: React.FC<{ text: string; punch?: boolean; speaker?: string; emph?: boolean; near?: "l" | "r" }> = ({
  text, punch, speaker, emph, near,
}) => {
  useV2Fonts();
  const g = subGeom3(text, punch, near);
  const spFill = SUB_FILL[speaker ?? ""] ?? SUB_FILL.narration;
  const fill = punch ? "#fff" : emph ? "#d99a00" : spFill;
  const rim = punch ? spFill : "#fff";
  const anchor = near === "l" ? "start" : near === "r" ? "end" : "middle";
  const x = near === "l" ? 30 + g.ring : near === "r" ? W - 30 - g.ring : W / 2;
  return (
    <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0, overflow: "visible", pointerEvents: "none" }}>
      {g.rows.map((row, i) => {
        const units = [...row].reduce((n, ch) => n + (/[ -~｡-ﾟ]/.test(ch) ? 0.55 : 1), 0);
        const fit = units * g.fs > g.maxW ? { textLength: g.maxW, lengthAdjust: "spacingAndGlyphs" as const } : {};
        const common = {
          x, y: g.base0 + g.pitch * i, textAnchor: anchor as "start" | "end" | "middle",
          fontFamily: SUB_FONT, fontWeight: 900, fontSize: g.fs, ...fit,
        };
        return (
          <g key={i}>
            <text {...common} fill="#000" stroke="#000" strokeWidth={g.ring * 2} strokeLinejoin="round">{row}</text>
            <text {...common} fill={rim} stroke={rim} strokeWidth={SUB_INNER3 * 2} strokeLinejoin="round">{row}</text>
            <text {...common} fill={fill}>{row}</text>
          </g>
        );
      })}
    </svg>
  );
};

// ---------- P1 人物の絵＋体の引き伸ばし ----------
// 絵の下の端のすぐ上の細い帯をもう1枚、切り抜いて縦に伸ばして重ねる（切り口をまっすぐ下へ押し出す）。
// 帯の上端は元の絵と同じ行＝つなぎ目は見えない。白フチと影は「絵＋帯」をまとめた箱に1回だけ掛ける（フィルタは重い＝2回掛けない）
// 段② P10：人物の色（状態の背景といっしょに替わる）。絵の不透明な所だけに色を重ねるフィルタ（外の絵を読まない＝毎コマ同じ結果）。
//   shock＝額に青い影と縦の線（青ざめ）／ikari＝顔が赤い／fuan＝全体に紫の影／hotto＝上から暖かい光
const MoodTintDefs: React.FC<{ id: string; kind: MoodKind; L: Layout3 }> = ({ id, kind, L }) => {
  const hp = L.headPx;
  const P = {
    shock: { y0: 0, y1: L.hy - 0.12 * hp, color: "#3c58b4", op: 0.5, blur: 0.08, mode: "multiply" as const },
    ikari: { y0: L.hy - 0.42 * hp, y1: L.hy + 0.4 * hp, color: "#ff3a14", op: 0.4, blur: 0.13, mode: "multiply" as const },
    fuan: { y0: 0, y1: L.hy + 0.5 * hp, color: "#5a5296", op: 0.36, blur: 0.16, mode: "multiply" as const },
    // 6つ目（K4）：screen の .34 は、暗い髪の上半分を灰色にあせさせた（f1025）→ .13（肌はほとんど変わらない＝光は背景で見せる）
    hotto: { y0: 0, y1: L.hy - 0.05 * hp, color: "#fff0a8", op: 0.13, blur: 0.18, mode: "screen" as const },
  }[kind];
  // 6つ目（K3）：ショックの縦すじ。乱数の模様（feTurbulence）はぼけた太いすじが2〜3本＝額の灰色の汚れに見えた（f30・f650）
  //   → 細い青い線を等間隔に13本、長さをふぞろいに（漫画の「青ざめ」の線）。四角を塗って並べる＝毎コマ同じ・外の絵を読まない
  const SHOCK_N = 13;
  const shockLen = [0.3, 0.16, 0.25, 0.12, 0.28, 0.18, 0.1, 0.22, 0.14, 0.27, 0.17, 0.24, 0.13]; // 線の下の端（頭の中心から上へ・頭の幅を1として）
  const shockBars = kind === "shock" ? Array.from({ length: SHOCK_N }, (_, i) => {
    const x = L.hx + ((i - (SHOCK_N - 1) / 2) / (SHOCK_N - 1)) * 0.84 * hp;
    const wd = (i % 3 === 0 ? 0.013 : 0.009) * hp;
    return { x: x - wd / 2, w: wd, y1: L.hy - shockLen[i] * hp };
  }) : [];
  return (
    <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden>
      <defs>
        <filter id={id} x="0" y="0" width="1" height="1" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
          <feFlood x={0} y={P.y0} width={L.w} height={Math.max(1, P.y1 - P.y0)} floodColor={P.color} floodOpacity={P.op} result="f" />
          {/* ぼかしの範囲は絵の箱いっぱいに書く（書かないと「塗った四角」の中だけ＝下の端がまっすぐな線で残る。1回目の still） */}
          <feGaussianBlur in="f" x={0} y={0} width={L.w} height={L.h} stdDeviation={`0 ${(P.blur * hp).toFixed(1)}`} result="fb" />
          {kind === "shock" ? (
            <>
              {shockBars.map((b, i) => (
                <feFlood key={i} x={b.x} y={0} width={b.w} height={Math.max(1, b.y1)} floodColor="#1c348f" floodOpacity={0.78} result={`b${i}`} />
              ))}
              <feMerge result="bars">{shockBars.map((_, i) => <feMergeNode key={i} in={`b${i}`} />)}</feMerge>
              {/* 線の下の端だけ少しやわらげる（横にはぼかさない＝線は細いまま） */}
              <feGaussianBlur in="bars" x={0} y={0} width={L.w} height={L.h} stdDeviation={`0.6 ${(0.012 * hp).toFixed(1)}`} result="st2" />
              <feMerge result="tint"><feMergeNode in="fb" /><feMergeNode in="st2" /></feMerge>
            </>
          ) : <feMerge result="tint"><feMergeNode in="fb" /></feMerge>}
          <feComposite in="tint" in2="SourceAlpha" operator="in" result="tm" />
          <feBlend in="tm" in2="SourceGraphic" mode={P.mode} />
        </filter>
      </defs>
    </svg>
  );
};
// ---------- 首の動き（場面の印 "kubi"："tate"＝うなずく・"yoko"＝首を横にふる） ----------
//   頭（あごより上）は形のまま動かし、あごから肩までの帯だけを横じまに分けて、布のように伸び縮みさせてつなぐ＝長い髪でも切れ目が出ない。腕・手・持つ物は動かさない。動きの計算は layoutV3.ts の kubiMove
const KUBI_OBI = 14; // 帯の横じまの本数
const KubiWarp: React.FC<{ kubi: Kubi; L: Layout3; f: number; children: React.ReactNode }> = ({ kubi, L, f, children }) => {
  const { v, dx, dy } = kubiMove(kubi, L.headPx, f), hp = L.headPx, tate = kubi.k !== "yoko";
  const ya = L.hy + kubi.y0 * hp, yb = L.hy + kubi.y1 * hp;
  const sq = 1 - (kubi.k === "rei" ? 0.09 : 0.045) * Math.abs(v); // 頭のちぢみ（うなずく・頭を下げる＝たて・横にふる＝よこ）
  const w = (y: number) => { const u = Math.min(1, Math.max(0, (y - ya) / (yb - ya))); return 1 - u * u * (3 - 2 * u); }; // 頭 1 → 肩 0
  // 横じま1本（y0〜y1）。上のはしと下のはしの動きを合わせるので、となりとつながる。下へ、焼いた絵で 2px 重ねて、すき間の線を出さない（ちぢんだ横じま d＝たての倍率 は、その分だけ長く重ねる）
  const obi = (key: string, y0: number, y1: number, m: string, d = 1) => (
    <div key={key} style={{ position: "absolute", left: -L.w, top: y0, width: L.w * 3, height: y1 - y0 + 2 / d, overflow: "hidden", transformOrigin: "0 0", transform: m }}>
      <div style={{ position: "absolute", left: L.w, top: -y0, width: L.w, height: L.h }}>{children}</div>
    </div>
  );
  const cx = L.w + L.hx, out = [obi("karada", yb, L.h, "none")];
  for (let i = KUBI_OBI - 1; i >= 0; i--) {
    const y0 = ya + ((yb - ya) * i) / KUBI_OBI, y1 = ya + ((yb - ya) * (i + 1)) / KUBI_OBI, w0 = w(y0), w1 = w(y1), h = y1 - y0;
    const a = tate ? 1 : 1 - (1 - sq) * ((w0 + w1) / 2), d = Math.max(0.1, 1 + (dy * (w1 - w0)) / h);
    out.push(obi(`o${i}`, y0, y1, `matrix(${a},0,${(dx * (w1 - w0)) / h},${d},${dx * w0 + (1 - a) * cx},${dy * w0})`, d));
  }
  const y0 = -0.5 * hp;
  out.push(obi("atama", y0, ya, tate ? `matrix(1,0,0,${sq},0,${(ya - y0) * (1 - sq) + dy})` : `matrix(${sq},0,0,1,${(1 - sq) * cx + dx},0)`));
  return <>{out}</>;
};
const CharImg3: React.FC<{ slot: ShotChar; L: Layout3; src: string; onError?: () => void; mood?: MoodKind; mouthOn?: boolean; plain?: boolean }> = ({
  slot, L, src, onError, mood, mouthOn, plain,
}) => {
  const img: React.CSSProperties = {
    position: "absolute", left: 0, top: 0, width: L.w, height: L.h, objectFit: "contain",
    transform: slot.flip ? "scaleX(-1)" : undefined,
  };
  const on = L.ext > 0.5;
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, "");
  const alt = (slot as CharV3).mouth;
  const mb = alt && mouthOn ? mouthBox3(L, alt, slot.flip) : null;
  const pad = MOUTH_PAD3; // 口のだ円の外に、ぼかしの分
  const kubi = (slot as CharV3).kubi, f = kubiF(slot, useCurrentFrame());
  const e = (
    <>
        <Img src={staticFile(src)} onError={onError} style={img} />
        {mb && alt ? (
          // P8 口の開け閉め：別の表情の口のまわり（だ円・端はぼかす）を、頭の位置を合わせて重ねる
          <div style={{
            position: "absolute", left: mb.cx - mb.rx * pad, top: mb.cy - mb.ry * pad, width: mb.rx * pad * 2, height: mb.ry * pad * 2,
            overflow: "hidden",
            WebkitMaskImage: `radial-gradient(ellipse closest-side, #000 ${MOUTH_SOLID3 * 100}%, rgba(0,0,0,0) 100%)`,
            maskImage: `radial-gradient(ellipse closest-side, #000 ${MOUTH_SOLID3 * 100}%, rgba(0,0,0,0) 100%)`,
          }}>
            <Img src={staticFile(alt.asset)} style={{
              position: "absolute", left: mb.left - (mb.cx - mb.rx * pad), top: mb.top - (mb.cy - mb.ry * pad), width: mb.w, height: mb.h,
              transformOrigin: `50% ${mb.cy - mb.top}px`,
              transform: `scale(${slot.flip ? -1 : 1},${alt.flipV ? -1 : 1})`,
            }} />
          </div>
        ) : null}
    </>
  );
  return (
    <div style={{
      position: "absolute", left: 0, top: 0, width: L.w, height: on ? L.stripTop + L.stripH + L.ext : L.h,
      filter: plain ? undefined : charFilterV2(slot), // plain＝場面を組むショット（白フチも影も付けない。影は組の側で1回）
    }}>
      {mood ? <MoodTintDefs id={`v3mt${uid}`} kind={mood} L={L} /> : null}
      <div style={{ position: "absolute", left: 0, top: 0, width: L.w, height: L.h, filter: mood ? `url(#v3mt${uid})` : undefined }}>
        {kubi ? <KubiWarp kubi={kubi} L={L} f={f}>{e}</KubiWarp> : e}
      </div>
      {on ? (
        // 段②（粗3 の直し）：伸ばした帯の外側の箱に、紙の粒のフィルタ（伸ばす前の座標で掛ける＝粒が縦に伸びない）
        <div style={{ position: "absolute", left: 0, top: L.stripTop, width: L.w, height: L.stripH + L.ext, filter: "url(#v3-grain)" }}>
          <div style={{
            position: "absolute", left: 0, top: 0, width: L.w, height: L.stripH, overflow: "hidden",
            transformOrigin: "50% 0", transform: `scaleY(${(L.stripH + L.ext) / L.stripH})`,
            filter: "url(#v3-hblur)", // 横にだけぼかす＝クレヨンの質感の1行を伸ばした縦すじをならす（r1 の still）
          }}>
            <Img src={staticFile(src)} style={{ ...img, top: -L.stripTop }} />
          </div>
        </div>
      ) : null}
    </div>
  );
};

// ---------- P2 人物（止まらない） ----------
// 弾みの速さ・高さ・怒りの震え（TALK_HZ・TALK_AMP・TREMBLE3）と、人物の動きの計算は layoutV3.ts（6つ目：門番と同じ数にするため移した）
// 1回目の試し焼き（r1）：聞いている人が弾まない・語りの行がゆっくりだと、写真の背景のカットが動き 1.7〜2.9 で残った → 全員を弾ませる
//   r2・r3：弾みと振り子を足しても、写真の背景のカットは動き 2.0〜3.4 のまま（物差しは 180×320 に縮めて測る＝1コマに数 px の
//   動きは 1px 未満になり、効きが小さい）。カットの中央の値は小物の寄り（3.47）だった → 寄りの光の筋と弾みも速くする
const ShortCharV3: React.FC<{ slot: ShotChar; L: Layout3; index: number; view?: CamView; talk: number; mood?: MoodKind }> = ({
  slot, L, index, view, talk, mood,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const boing = spring({ frame, fps, config: { damping: 9, stiffness: 130 } });
  const smooth = spring({ frame, fps, config: { damping: 16, stiffness: 150 } });
  const fall = slot.fall ? spring({ frame: frame - 3, fps, config: { damping: 13, stiffness: 90 } }) : 0;
  // 動きの計算は layoutV3.ts（6つ目・K1：体の下の端が画面の下の端より上に来ない守りもそこ）
  const m = charMotion3(slot, L, index, talk, frame, { boing, smooth, fall });
  const isFull = !!slot.asset && /\/full_[^/]+\.png$/.test(slot.asset);
  const { src, onError } = useCharSrc(slot.asset, isFull ? "full_normal.png" : "normal.png");
  const origin = slot.fall ? "50% 60%" : `${L.hx}px ${L.hy}px`;
  // P8 口の開け閉め：話している人だけ。重ねる口が「開いた口」なら開くコマに、「閉じた口」なら閉じるコマに出す
  const alt = (slot as CharV3).mouth;
  const mouthOn = !!alt && talk === 2 && mouthOpen3(frame, index) === alt.open;
  return (
    <div style={{
      position: "absolute", left: L.left, top: L.top, width: L.w, height: L.h,
      transformOrigin: origin,
      transform: `translate(${m.tx}px,${m.ty}px) rotate(${m.rot}deg) scale(${m.sx},${m.sy})`,
    }}>
      {src ? <CharImg3 slot={slot} L={L} src={src} onError={onError} mood={mood} mouthOn={mouthOn} /> : null}
      {src && (slot as CharV3).sode ? <SodeKao s={(slot as CharV3).sode!} L={L} flip={slot.flip} /> : null}
      {slot.marks?.length ? (
        <MarksV2 marks={slot.marks} mt0={slot.mt0} {...kubiAtama(slot, L, frame)} headPx={L.headPx} view={markView(view, L.left, L.top, slot)} />
      ) : null}
      {slot.thought ? (
        <div style={{ position: "absolute", left: L.hx - L.headPx * 0.62, top: L.hy - L.headPx * 0.55 }}>
          <ThoughtBubble icon={slot.thought} />
        </div>
      ) : null}
    </div>
  );
};

// 顔の大写し：頭の幅 95%・頭の中心 y1130。寄りはカメラに任せ、ここでは弾みと震えだけ
const ShortCloseupV3: React.FC<{ slot: ShotChar; view?: CamView; talk: number; mood?: MoodKind }> = ({ slot, view, talk, mood }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame, fps, config: { damping: 15, stiffness: 160 } });
  const L = closeLayout3(slot);
  const { src, onError } = useCharSrc(slot.asset, "normal.png");
  if (!src) return null;
  const ph = (frame * Math.PI * TALK_HZ[talk]) / FPS;
  const hop = -Math.abs(Math.sin(ph)) * TALK_AMP[talk] * 0.8 + Math.sin(frame / 8) * 6;
  const swayRot = Math.sin(frame / 8) * SWAY_DEG3 * 0.6;
  const ax = (isAngry(slot) ? Math.sin(frame * 9.7) * TREMBLE3 : 0) + Math.sin((swayRot * Math.PI) / 180) * PEND3 * L.headPx;
  const ay = isAngry(slot) ? Math.cos(frame * 7.9) * TREMBLE3 * 0.6 : 0;
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <div style={{
        position: "absolute", left: L.left, top: L.top, width: L.w, height: L.h,
        transformOrigin: `${L.hx}px ${L.hy}px`,
        transform: `translate(${ax}px,${ay + hop}px) rotate(${swayRot}deg) scale(${0.94 + 0.06 * s})`,
      }}>
        <CharImg3 slot={slot} L={L} src={src} onError={onError} mood={mood}
          mouthOn={!!(slot as CharV3).mouth && talk === 2 && mouthOpen3(frame, 0) === (slot as CharV3).mouth!.open} />
        {slot.marks?.length ? (
          <MarksV2 marks={slot.marks} mt0={slot.mt0} {...kubiAtama(slot, L, frame)} headPx={L.headPx}
            view={markView(view ? { ...view, big: true } : undefined, L.left, L.top)} />
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

// ---------- P3 背景（止まらない） ----------
// 回る放射（色の違う扇を交互に）。flutter＝扇の幅を毎コマ揺らす（手描きがばたつく質感）
const RaysV3: React.FC<{ c: Pt; n: number; base: string; ray: string; spin: number; flutter?: number; opacity?: number }> = ({
  c, n, base, ray, spin, flutter = 0, opacity = 1,
}) => {
  const frame = useCurrentFrame();
  const R = 2400;
  let d = "";
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + (spin * frame * Math.PI) / 180;
    const wd = (Math.PI / n) * (0.8 + (i % 3) * 0.14 + flutter * 0.3 * Math.sin(frame / 2 + i * 3));
    d += `M${c[0]},${c[1]}L${(c[0] + Math.cos(a - wd / 2) * R).toFixed(0)},${(c[1] + Math.sin(a - wd / 2) * R).toFixed(0)}`
      + `L${(c[0] + Math.cos(a + wd / 2) * R).toFixed(0)},${(c[1] + Math.sin(a + wd / 2) * R).toFixed(0)}Z`;
  }
  return (
    <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0, opacity }}>
      {base !== "none" ? <rect width={W} height={H} fill={base} /> : null}
      <path d={d} fill={ray} />
    </svg>
  );
};
// 白黒の放射（abstract:burst_bw）：回る＋ばたつく＋中心の白い光
const BurstBWV3: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: "#0a0a0a", overflow: "hidden" }}>
      <RaysV3 c={FACE_C} n={24} base="#0a0a0a" ray="#f2f2f2" spin={0.7} flutter={1} />
      <AbsoluteFill style={{
        background: `radial-gradient(circle at ${FACE_C[0]}px ${FACE_C[1]}px, rgba(255,255,255,${0.9 + 0.08 * Math.sin(frame / 2)}) 0%, rgba(255,255,255,0) 34%)`,
      }} />
    </AbsoluteFill>
  );
};
// 集中線（abstract:focus）：白地に、外から中心へ向かう黒いくさび。2コマごとに描き直す（漫画の集中線）
//   段②：動作の寄り（act）の後ろにも使う＝中心・地の色・線の色・内側の半径を替えられる（書かなければ今までの絵）
//   steady（場面 v4）：線の太さと長さは1本ごとに決めて、描き直しは少しだけ揺らす。人が小さく写る場面では線の地が広く見え、
//   太さを毎回引き直すと、ますの明るさが1秒に4回ゆれた（r8 の L18・点滅の上限3）
const FocusV3: React.FC<{ c?: Pt; bg?: string; line?: string; rIn?: number; steady?: boolean }> = ({ c = FACE_C, bg, line = "#151515", rIn = 400, steady }) => {
  const frame = useCurrentFrame();
  const k = Math.floor(frame / 2);
  const R = 1800;
  const N = 72;
  let d = "";
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU + (random(`f3a-${i}-${k}`) - 0.5) * 0.07;
    const r0 = rIn + (steady ? random(`f3r-${i}`) * 260 + random(`f3r-${i}-${k}`) * 60 : random(`f3r-${i}-${k}`) * 320);
    const hw = steady ? (0.008 + random(`f3w-${i}`) * 0.024) * (0.88 + random(`f3w-${i}-${k}`) * 0.24) : 0.008 + random(`f3w-${i}-${k}`) * 0.024;
    d += `M${(c[0] + Math.cos(a) * r0).toFixed(0)},${(c[1] + Math.sin(a) * r0).toFixed(0)}`
      + `L${(c[0] + Math.cos(a - hw) * R).toFixed(0)},${(c[1] + Math.sin(a - hw) * R).toFixed(0)}`
      + `L${(c[0] + Math.cos(a + hw) * R).toFixed(0)},${(c[1] + Math.sin(a + hw) * R).toFixed(0)}Z`;
  }
  return (
    <AbsoluteFill style={{
      background: bg ?? `radial-gradient(circle at ${c[0]}px ${c[1]}px, #ffffff 0%, #ffffff 30%, #dfe6f2 100%)`, overflow: "hidden",
    }}>
      <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0 }}>
        <path d={d} fill={line} />
      </svg>
    </AbsoluteFill>
  );
};
// 稲妻（abstract:lightning）：縦型用。雨の線が流れ続け、稲妻は約0.5秒ごとに場所を替えて光る（光は稲妻のまわりだけ＝全画面の光にしない）
const LightningV3: React.FC = () => {
  const frame = useCurrentFrame();
  const cycle = 16;
  const t = frame % cycle;
  const seed = Math.floor(frame / cycle);
  const bx = 140 + random(`l3x-${seed}`) * 800;
  const streaks: React.ReactNode[] = [];
  for (let i = 0; i < 44; i++) {
    const x = ((i * 173 - frame * 20) % 1500 + 1500) % 1500 - 200;
    const y = ((i * 97 + frame * 52) % 2300) - 180;
    streaks.push(
      <div key={i} style={{
        position: "absolute", left: x, top: y, width: 150 + (i % 4) * 70, height: 5 + (i % 3) * 2,
        background: "linear-gradient(90deg, transparent, rgba(175,205,255,0.55), transparent)",
        transform: "rotate(111deg)", transformOrigin: "0 50%",
      }} />,
    );
  }
  let pts = `${bx},${BAN_H3 - 20}`;
  let px = bx;
  for (let i = 1; i <= 9; i++) {
    px += (i % 2 === 0 ? 1 : -1) * (50 + random(`l3z-${seed}-${i}`) * 90);
    pts += ` ${px.toFixed(0)},${BAN_H3 - 20 + i * 175}`;
  }
  const glow = t < 4 ? interpolate(t, [0, 1, 4], [0.2, 0.42, 0]) : 0;
  return (
    <AbsoluteFill style={{ background: "linear-gradient(180deg, #080b12 0%, #151c33 100%)", overflow: "hidden" }}>
      {streaks}
      {t < 4 ? (
        <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0 }}>
          <polyline points={pts} fill="none" stroke="#8fb8ff" strokeWidth={34} opacity={0.35} strokeLinejoin="round" />
          <polyline points={pts} fill="none" stroke="#eef4ff" strokeWidth={11} opacity={0.95} strokeLinejoin="round" />
        </svg>
      ) : null}
      {glow > 0 ? (
        <AbsoluteFill style={{ background: `radial-gradient(ellipse 34% 60% at ${bx}px 1100px, rgba(200,220,255,${glow}) 0%, rgba(200,220,255,0) 100%)` }} />
      ) : null}
    </AbsoluteFill>
  );
};
// 写真の背景：行の間ずっと寄り続ける＋ゆっくり横に流れる＋斜めの光が流れる（v2 は横に ±12px だけ）
//   段②（粗1 の直し）：横の流れを「行ったり来たり ±40px」から「片方へ流れ続ける（1コマ 約4px・ショットごとに向きを替える）」へ。
//   r4 の採点で、写真の背景＋人物のカットだけ動きが 2.4〜3.5 で残った（寄りと ±40px では、縮めた物差しの上で 1px に届かない）
const KenBurnsV3: React.FC<{ bg: string; seed?: number; scene?: "flow" | "wall"; muki?: number; kabe?: number }> = ({ bg, seed = 0, scene, muki, kabe }) => {
  const frame = useCurrentFrame();
  // 改善②：場面を組むショット。flow＝奥の部屋だけを流す（主役と台は止まったまま＝カメラが回り込む動き。scene.dir が 1 なら右へ＝手前の後ろ姿〈layoutV4 の near〉と逆）
  //   wall＝壁の貼り紙を見る場面：貼り紙と壁がずれないように、背景は貼り紙と同じだけ動かす（kabe＝layoutV4 の miruKabe。前の回の表では無し＝止まったまま、寄りだけ）
  if (scene) {
    const k = scene === "wall" ? (kabe === undefined ? 1.16 : MIRU_NAGARE.k) : Math.min(1.42, 1.3 + frame * 0.0014);
    const t = Math.abs(((frame * 2.9) % 460) - 230) - 115;
    return (
      <AbsoluteFill style={{ background: "#f6f1e7", overflow: "hidden" }}>
        <Img src={staticFile(bg)} style={{
          width: "100%", height: "100%", objectFit: "cover", transform: `scale(${k}) translate(${scene === "wall" ? (kabe ?? 0) / k : (muki ? -muki : seed % 2 === 0 ? -1 : 1) * t}px,0px)`,
        }} />
      </AbsoluteFill>
    );
  }
  const sc = Math.min(1.44, 1.34 + frame * 0.0014);
  const dir = seed % 2 === 0 ? 1 : -1;
  // sc 1.34 の余白は左右 183px＝128×1.34 まで。端まで行ったら折り返す（長いショットで止まらない）
  const tri = Math.abs(((frame * 3.8) % 512) - 256) - 128; // -128 → 128 → -128 …（frame 0 は 128 から＝dir で向きが決まる）
  const panX = -dir * tri;
  const panY = Math.cos(frame / 31) * 20;
  return (
    <AbsoluteFill style={{ background: "#f6f1e7", overflow: "hidden" }}>
      <Img src={staticFile(bg)} style={{
        width: "100%", height: "100%", objectFit: "cover", transform: `scale(${sc}) translate(${panX}px,${panY}px)`,
      }} />
      <AbsoluteFill style={{
        backgroundImage: "linear-gradient(105deg, rgba(255,255,255,0) 36%, rgba(255,255,255,0.28) 50%, rgba(255,255,255,0) 64%)",
        backgroundSize: "720px 100%", backgroundPositionX: -frame * 18,
      }} />
    </AbsoluteFill>
  );
};
// ---------- 段② P10 状態の背景（絵は計算で描く。全画面の明るさは脈を小さく・ゆっくり＝光の点滅にしない） ----------
// ショック：紺の地に、上から降る線（速い）
const MoodShockV3: React.FC = () => {
  const frame = useCurrentFrame();
  const bars: React.ReactNode[] = [];
  // r5 の採点：34本・細い・うすい線では動きが 2.8（写真の背景なみ）→ 本数・太さ・明るさを上げる
  for (let i = 0; i < 64; i++) {
    const sp = 38 + (i % 5) * 11;
    const len = 260 + ((i * 53) % 7) * 90;
    const y = ((i * 197 + frame * sp) % (H + len)) - len;
    bars.push(<div key={i} style={{
      position: "absolute", left: (i * 131) % W, top: y, width: 8 + (i % 4) * 7, height: len,
      background: "linear-gradient(180deg, rgba(205,220,255,0) 0%, rgba(205,220,255,0.85) 100%)",
    }} />);
  }
  return (
    <AbsoluteFill style={{ background: "linear-gradient(180deg, #0b1030 0%, #1c2a66 55%, #3a4a8c 100%)", overflow: "hidden" }}>
      {bars}
      <AbsoluteFill style={{
        background: `radial-gradient(ellipse 70% 45% at 50% ${FACE_C[1]}px, rgba(120,150,255,${(0.2 + 0.06 * Math.sin(frame / 4)).toFixed(3)}) 0%, rgba(120,150,255,0) 100%)`,
      }} />
    </AbsoluteFill>
  );
};
// 怒り：暗い赤の地に、下から上がる炎（ゆれる）と火の粉
const MoodIkariV3: React.FC = () => {
  const frame = useCurrentFrame();
  const flame = (n: number, hBase: number, wd: number, sp: number, ph: number) => {
    let d = "";
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n) * (W + 200) - 100;
      const hgt = hBase * (0.62 + 0.38 * Math.sin(frame / sp + i * 2.1 + ph)) + (i % 3) * 110;
      const wob = Math.sin(frame / (sp * 0.6) + i * 1.3 + ph) * 60;
      d += `M${(x - wd).toFixed(0)},${H + 40}Q${(x - wd * 0.7 + wob * 0.4).toFixed(0)},${(H - hgt * 0.5).toFixed(0)} ${(x + wob).toFixed(0)},${(H - hgt).toFixed(0)}`
        + `Q${(x + wd * 0.7 + wob * 0.4).toFixed(0)},${(H - hgt * 0.5).toFixed(0)} ${(x + wd).toFixed(0)},${H + 40}Z`;
    }
    return d;
  };
  const sparks: React.ReactNode[] = [];
  for (let i = 0; i < 26; i++) {
    const y = H - ((i * 211 + frame * (16 + (i % 5) * 5)) % (H - 300));
    const x = (i * 149) % W + Math.sin(frame / 6 + i) * 34;
    sparks.push(<rect key={i} x={x} y={y} width={9 + (i % 3) * 5} height={9 + (i % 3) * 5} fill="#ffd24a" opacity={0.85}
      transform={`rotate(${frame * 9 + i * 40} ${x} ${y})`} />);
  }
  return (
    <AbsoluteFill style={{ background: "radial-gradient(circle at 50% 58%, #7a1010 0%, #3a0606 70%, #1c0303 100%)", overflow: "hidden" }}>
      <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0 }}>
        <path d={flame(7, 1250, 190, 3.2, 0)} fill="#c21a0c" />
        <path d={flame(9, 960, 150, 2.6, 1.7)} fill="#ff5a1a" />
        <path d={flame(11, 620, 110, 2.1, 3.1)} fill="#ffb21a" />
        {sparks}
      </svg>
      <AbsoluteFill style={{
        background: `radial-gradient(circle at 50% ${FACE_C[1]}px, rgba(255,90,40,${(0.2 + 0.07 * Math.sin((frame * TAU * 1.5) / FPS)).toFixed(3)}) 0%, rgba(255,90,40,0) 60%)`,
      }} />
    </AbsoluteFill>
  );
};
// 不安：くすんだ紫の地に、上がっていく煙のかたまりと、波打って流れる暗い帯
const MoodFuanV3: React.FC = () => {
  const frame = useCurrentFrame();
  const blobs: React.ReactNode[] = [];
  for (let i = 0; i < 9; i++) {
    const r = 380 + (i % 4) * 80;
    const x = ((i * 263) % W) + Math.sin(frame / 17 + i) * 160;
    const y = H + r - ((i * 331 + frame * 7) % (H + 2 * r));
    blobs.push(<div key={i} style={{
      position: "absolute", left: x - r, top: y - r, width: 2 * r, height: 2 * r, borderRadius: "50%",
      background: "radial-gradient(circle, rgba(205,195,235,0.42) 0%, rgba(205,195,235,0) 68%)",
    }} />);
  }
  const bands: React.ReactNode[] = [];
  for (let k = 0; k < 8; k++) {
    const y0 = ((k * 270 + frame * 19) % (H + 270)) - 135;
    let d = `M-60,${y0.toFixed(0)}`;
    for (let x = 30; x <= W + 60; x += 90) d += `L${x},${(y0 + Math.sin(x / 170 + frame / 4 + k) * 56).toFixed(0)}`;
    bands.push(<path key={k} d={d} fill="none" stroke="rgba(22,16,44,0.62)" strokeWidth={30 + (k % 3) * 14} strokeLinecap="round" strokeLinejoin="round" />);
  }
  return (
    <AbsoluteFill style={{ background: "linear-gradient(180deg, #3d3856 0%, #655d86 55%, #2f2a44 100%)", overflow: "hidden" }}>
      {blobs}
      <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0 }}>{bands}</svg>
    </AbsoluteFill>
  );
};
// ほっとした：暖かい色の地に、ゆっくり回る光の筋と、上がっていく泡
const MoodHottoV3: React.FC = () => {
  const frame = useCurrentFrame();
  const bubbles: React.ReactNode[] = [];
  // r5 の採点：明るい地に白い泡と光では動きが 2.96 → 地を濃く・光を白く速く・泡を多く速く
  for (let i = 0; i < 38; i++) {
    const r = 26 + ((i * 7) % 5) * 13;
    const x = ((i * 97) % W) + Math.sin(frame / 12 + i) * 36;
    const y = H + 80 - ((i * 173 + frame * (15 + (i % 4) * 4)) % (H - 240));
    bubbles.push(<circle key={i} cx={x} cy={y} r={r} fill="rgba(255,255,255,0.5)" stroke="#ffffff" strokeWidth={7} />);
  }
  return (
    <AbsoluteFill style={{ background: "linear-gradient(180deg, #ff9d4a 0%, #ff8a72 55%, #ffb04a 100%)", overflow: "hidden" }}>
      <RaysV3 c={FACE_C} n={14} base="none" ray="#fffdf2" spin={1.5} flutter={0.7} opacity={0.72} />
      <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0 }}>{bubbles}</svg>
    </AbsoluteFill>
  );
};
const MoodBgV3: React.FC<{ kind: MoodKind }> = ({ kind }) => (
  <AbsoluteFill style={{ transform: `scale(${BG_OVERSCAN})`, transformOrigin: `${VIS_C[0]}px ${VIS_C[1]}px`, overflow: "hidden" }}>
    {kind === "shock" ? <MoodShockV3 /> : kind === "ikari" ? <MoodIkariV3 /> : kind === "fuan" ? <MoodFuanV3 /> : <MoodHottoV3 />}
  </AbsoluteFill>
);

// ---------- 段② P9 動作の寄り（act）の後ろ：流れる背景 ----------
const ACT_BG: Record<ActKind, { bg: string; line: string }> = {
  // 線の色は地より十分に暗く（r5 の採点：明るい地に中間の色の線では、動きが 2.95〜3.32＝写真の背景なみだった）
  sasu: { bg: `radial-gradient(circle at ${ACT_C[0]}px ${ACT_C[1]}px, #fffbe0 0%, #ffe26a 62%, #ffb21a 100%)`, line: "#6e2a00" },
  dasu: { bg: `radial-gradient(circle at ${ACT_C[0]}px ${ACT_C[1]}px, #ffffff 0%, #c4e8ff 62%, #5cb8ff 100%)`, line: "#0b2f6b" },
  tataku: { bg: `radial-gradient(circle at ${ACT_C[0]}px ${ACT_C[1]}px, #ffffff 0%, #ffb9a8 60%, #ff5a3c 100%)`, line: "#5a0606" },
  toru: { bg: "linear-gradient(180deg, #2a1840 0%, #5a2a6a 60%, #2a1840 100%)", line: "rgba(255,255,255,0.8)" },
};
// 横に流れる線（取る・奪う＝引く向きへ流れる）
const FlowLinesV3: React.FC<{ bg: string; line: string }> = ({ bg, line }) => {
  const frame = useCurrentFrame();
  const bars: React.ReactNode[] = [];
  for (let i = 0; i < 40; i++) {
    const wd = 220 + ((i * 37) % 6) * 70;
    const x = ((i * 211 + frame * (58 + (i % 4) * 14)) % (W + wd + 200)) - wd - 100;
    bars.push(<div key={i} style={{
      position: "absolute", left: x, top: BAN_H3 + ((i * 139) % (H - BAN_H3)), width: wd, height: 6 + (i % 4) * 4,
      background: `linear-gradient(90deg, rgba(255,255,255,0), ${line})`, borderRadius: 8,
    }} />);
  }
  return <AbsoluteFill style={{ background: bg, overflow: "hidden" }}>{bars}</AbsoluteFill>;
};
const ActBgV3: React.FC<{ kind: ActKind }> = ({ kind }) => (
  <AbsoluteFill style={{ transform: `scale(${BG_OVERSCAN})`, transformOrigin: `${VIS_C[0]}px ${VIS_C[1]}px`, overflow: "hidden" }}>
    {kind === "toru" ? <FlowLinesV3 {...ACT_BG.toru} /> : (
      <>
        <FocusV3 c={ACT_C} bg={ACT_BG[kind].bg} line={ACT_BG[kind].line} rIn={390} />
        <RaysV3 c={ACT_C} n={16} base="none" ray="#ffffff" spin={1.6} flutter={0.8} opacity={0.42} />
      </>
    )}
  </AbsoluteFill>
);

const BackgroundV3: React.FC<{ bg: string; seed?: number; scene?: "flow" | "wall"; muki?: number; kabe?: number }> = ({ bg, seed, scene, muki, kabe }) => {
  const frame = useCurrentFrame();
  let inner: React.ReactNode;
  if (bg.startsWith("plain:")) inner = <AbsoluteFill style={{ background: bg.slice(6) }} />;
  else if (bg === "abstract:focus") inner = <FocusV3 steady={!!scene} />;
  else if (bg === "abstract:burst_bw") inner = <BurstBWV3 />;
  else if (bg === "abstract:lightning") inner = <LightningV3 />;
  else if (bg.startsWith("assets/")) inner = <KenBurnsV3 bg={bg} seed={seed} scene={scene} muki={muki} kabe={kabe} />;
  else {
    // ほかの柄（共用の Background）はそのまま描き、ゆっくり脈打たせる
    inner = (
      <AbsoluteFill style={{
        transform: `scale(${1.1 + 0.035 * Math.sin(frame / 9)}) translate(${Math.sin(frame / 13) * 14}px,${Math.cos(frame / 11) * 10}px)`,
        transformOrigin: `${FACE_C[0]}px ${FACE_C[1]}px`,
      }}>
        <Background bg={bg} />
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ transform: `scale(${BG_OVERSCAN})`, transformOrigin: `${VIS_C[0]}px ${VIS_C[1]}px`, overflow: "hidden" }}>
      {inner}
    </AbsoluteFill>
  );
};

// ---------- 降る雨・降る雪（場面の表の "fx": "ame"・"yuki"） ----------
//   背景の絵に描いた雨の線は、動画では止まって見える（ep111）。奥（人の後ろ・細く遅い）と手前（mae＝人の前・太く速い）の2枚を重ねる。
//   寄りの絵は、四角い写真の中だけに降らせる（InsertV3 の furu。写真のふちの内がわは tools/scene_v4.py が測る）
type FuruKind = "ame" | "yuki";
const isFuru = (k?: string): k is FuruKind => k === "ame" || k === "yuki";
const FURU_KATAMUKI = 7.5; // 雨のかたむき（度）
const FuruV3: React.FC<{ kind: FuruKind; mae?: boolean; w?: number; h?: number }> = ({ kind, mae, w = W, h = H }) => {
  const frame = useCurrentFrame();
  const ame = kind === "ame", span = h + 340, nagare = ame ? Math.tan((FURU_KATAMUKI * Math.PI) / 180) : 0;
  const n = Math.round((ame ? (mae ? 26 : 46) : mae ? 15 : 50) * ((w * h) / (W * H)));
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: w, height: h, overflow: "hidden", pointerEvents: "none" }}>
      {Array.from({ length: n }, (_, i) => {
        const r = (s: string) => random(`furu-${kind}-${mae ? "m" : "o"}-${i}-${s}`);
        const v = ame ? (mae ? 90 + r("v") * 24 : 54 + r("v") * 16) : mae ? 9 + r("v") * 5 : 4.5 + r("v") * 3.5; // 1コマに落ちる px
        const d = r("y") * span + v * frame, mawari = Math.floor(d / span), y = d - mawari * span - 300;
        const x = random(`furu-${kind}-${mae ? "m" : "o"}-${i}-x${mawari}`) * (w + h * nagare) - y * nagare;
        if (ame) {
          const len = mae ? 130 + r("l") * 100 : 60 + r("l") * 60;
          return <div key={i} style={{
            position: "absolute", left: x, top: y, width: mae ? 5 : 3, height: len, borderRadius: 3, transform: `rotate(${FURU_KATAMUKI}deg)`,
            background: `linear-gradient(180deg, rgba(224,236,250,0) 0%, rgba(224,236,250,${mae ? 0.62 : 0.42}) 100%)`,
          }} />;
        }
        const s = mae ? 17 + r("l") * 11 : 8 + r("l") * 8;
        return <div key={i} style={{
          position: "absolute", left: x + Math.sin(frame / (13 + r("s") * 9) + i) * (mae ? 24 : 12), top: y, width: s, height: s, borderRadius: "50%",
          background: `rgba(255,255,255,${mae ? 0.92 : 0.8})`, boxShadow: "0 0 5px rgba(110,140,185,0.5)", filter: mae ? "blur(0.8px)" : undefined,
        }} />;
      })}
    </div>
  );
};

// ---------- ただよう煙（場面の表の "fx"："kemuri"＝濃い・"kemuri_deru"＝出はじめ・"kemuri_usui"＝うすい） ----------
//   背景に描いた煙は、動画では止まって見える（雨と同じ）。奥（人の後ろ・画面いっぱい）と手前（mae＝左右の下のすみだけ＝顔・手・物にかけない）の2枚で、
//   白いもやが、ふくらみながらゆっくり上へ流れて消える。出はじめと消えぎわは、すき通っている＝ちらつかない
//   1つのもやは、大小4つのやわらかい丸の集まり（もくもく）。どの丸も、うすい灰色のかげを通って、箱の中で必ず 0 になる
//   ＝ふちで濃さが残ると、しゃぼん玉のような丸い線が見える（ep113 の検品で見つかった）
const MOKU = [[0.32, 0.45, 0.27], [0.67, 0.41, 0.29], [0.49, 0.3, 0.26], [0.5, 0.52, 0.45]]; // 横・たて・半径（箱の幅の割合）。前の物ほど上に重なる
type KemuriKind = "kemuri" | "kemuri_deru" | "kemuri_usui";
const isKemuri = (k?: string): k is KemuriKind => k === "kemuri" || k === "kemuri_deru" || k === "kemuri_usui";
const KemuriV3: React.FC<{ kind: KemuriKind; mae?: boolean }> = ({ kind, mae }) => {
  const frame = useCurrentFrame();
  const usui = kind === "kemuri_usui", deru = kind === "kemuri_deru";
  const n = mae ? (usui ? 6 : 14) : usui ? 11 : 32;
  const made = (from: number, len: number) => (deru ? Math.min(1, Math.max(0, (frame - from) / len)) : 1); // 出はじめ＝下からふえる
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {!mae ? <AbsoluteFill style={{ background: "#eef1f6", opacity: (usui ? 0.2 : 0.62) * made(8, 40) }} /> : null}
      {Array.from({ length: n }, (_, i) => {
        const r = (s: string) => random(`kemuri-${mae ? "m" : "o"}-${i}-${s}`);
        const life = 80 + r("life") * 56, t = frame + r("t") * life, mawari = Math.floor(t / life), p = t / life - mawari; // p＝1つの玉の、出てから消えるまで 0→1
        const rr = (s: string) => r(`${s}${mawari}`);
        const e = made(i * (mae ? 3 : 1.4), 14);
        const size = ((mae ? 360 : 440) + rr("s") * (mae ? 200 : 360)) * (mae ? 1.1 : 1.3); // 見える大きさは、箱の約9割。手前は小さめ（札や手にかけない）
        const x = mae ? (i % 2 ? W : 0) + (rr("x") - 0.5) * 420 : rr("x") * (W + 160) - 80 + (rr("d") - 0.5) * 240 * p;
        const y = (mae ? 1760 + rr("y") * 260 - 110 * p : 560 + rr("y") * 1380 - 260 * p) + (1 - e) * 420;
        return <div key={i} style={{
          position: "absolute", left: x - size / 2, top: y - size / 2, width: size, height: size,
          transform: `scale(${0.7 + 0.5 * p})`, opacity: Math.sin(Math.PI * p) * (mae ? 0.85 : 0.95) * (usui ? 0.6 : 1) * e,
          background: MOKU.map(([mx, my, mr], k) => `radial-gradient(circle ${Math.round(size * mr)}px at ${Math.round(size * (mx + (rr(`mx${k}`) - 0.5) * 0.08))}px ${Math.round(size * (my + (rr(`my${k}`) - 0.5) * 0.08))}px, rgba(255,255,255,0.96) 0%, rgba(253,254,255,0.92) 40%, rgba(226,232,241,0.7) 66%, rgba(208,217,230,0.34) 84%, rgba(206,215,229,0) 100%)`).join(","),
        }} />;
      })}
    </AbsoluteFill>
  );
};

// ---------- P5 小物の寄り（動き続ける） ----------
const star4 = (cx: number, cy: number, r: number) => {
  const q = r * 0.22;
  return `M${cx},${cy - r}L${cx + q},${cy - q}L${cx + r},${cy}L${cx + q},${cy + q}L${cx},${cy + r}L${cx - q},${cy + q}L${cx - r},${cy}L${cx - q},${cy - q}Z`;
};
const INSERT_C: Pt = [W / 2, INSERT_CY3];
// 小物の高さ INSERT_H3＝1100（×台本の拡大）は layoutV3.ts。v2 は 780。r1 の 900 は still で小さく見えた（左右に背景が広く残る）
const INSERT_TILT3 = [-9, 7, -4, 10, -7, 3, -11, 5];
const InsertV3: React.FC<{ decos: ShotDeco[]; dur: number; furu?: FuruKind }> = ({ decos, dur, furu }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const grow = 1 + 0.14 * Math.min(1, frame / Math.max(1, dur)); // 寄り続ける
  const hop = -Math.abs(Math.sin((frame * Math.PI * 2.2) / FPS)) * 20; // 小さく弾む
  const sway = Math.sin(frame / 8) * 4;
  const many = decos.length >= 2;
  const stars: React.ReactNode[] = [];
  const hoshi = decos.every((d) => (d as ShotDeco & { hoshi?: boolean }).hoshi !== false); // 決め手の行より前の寄りは、星を出さない（熱の子・ぬれた原稿に星が出た＝ep110・ep111。印は tools/scene_v4.py が付ける）
  for (let i = 0; hoshi && i < 9; i++) {
    const a = (i / 9) * TAU + 0.4;
    const rr = 430 + (i % 3) * 70;
    const tw = Math.max(0, Math.sin(frame / 3.5 + i * 1.9));
    stars.push(<path key={i} d={star4(INSERT_C[0] + Math.cos(a) * rr, INSERT_C[1] + Math.sin(a) * rr * 1.12, 26 + tw * 34)}
      fill="#fff8c8" opacity={0.25 + tw * 0.75} />);
  }
  return (
    <AbsoluteFill>
      <RaysV3 c={INSERT_C} n={18} base="none" ray="#ffffff" spin={1.5} flutter={0.8} opacity={0.4} />
      <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0 }}>{stars}</svg>
      {decos.map((d, i) => {
        const cx = many ? d.x * W : INSERT_C[0];
        // 6つ目（K7）：1つだけの小物は、幅が足りなければ届くまで大きく（insertBox3 の k＝絵に掛ける拡大率。足りていれば d.scale のまま）
        const ib = many ? null : insertBox3(d as ShotDeco & { ar?: number });
        const pop = spring({ frame: frame - (many ? 2 + i : d.t0 ?? 2), fps, config: { damping: ib ? insertDamp3(ib.w) : 10, stiffness: 140 } });
        const cy = ib ? ib.cy : d.y * H;
        const hgt = many ? 420 : INSERT_H3;
        const tilt = many ? INSERT_TILT3[i % INSERT_TILT3.length] : 0;
        const fd = d as ShotDeco & { ar?: number; furu?: [number, number, number, number]; koma?: string[]; loop?: boolean }; // furu＝写真のふちの内がわ（左・上・右・下を、絵の幅と高さの割合で）
        return (
          <div key={`${i}-${d.img}`} style={{
            position: "absolute", left: cx, top: cy,
            transform: `translate(-50%,-50%) translateY(${hop}px) rotate(${tilt + sway}deg) scale(${pop * grow * (ib ? ib.k : d.scale ?? 1)})`,
          }}>
            <Img src={staticFile(komaAt(fd, frame - 5))} style={{ height: hgt, filter: "drop-shadow(0 22px 40px rgba(0,0,0,0.5))" }} />
            {furu && !many && fd.furu && fd.ar ? (
              <div style={{ position: "absolute", left: fd.furu[0] * hgt * fd.ar, top: fd.furu[1] * hgt }}>
                <FuruV3 kind={furu} w={(fd.furu[2] - fd.furu[0]) * hgt * fd.ar} h={(fd.furu[3] - fd.furu[1]) * hgt} />
                <FuruV3 kind={furu} mae w={(fd.furu[2] - fd.furu[0]) * hgt * fd.ar} h={(fd.furu[3] - fd.furu[1]) * hgt} />
              </div>
            ) : null}
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

// ---------- 段② P9 動作の寄り（act）：小物の寄りに、手が入ってきて動かす ----------
//   指す（sasu）・差し出す（dasu）・叩く（tataku）・取る/奪う（toru）。位置と動きは layoutV3.ts の actPose3（門番と同じ数）
const HAND_RIM = "drop-shadow(5px 0 0 #fff) drop-shadow(-5px 0 0 #fff) drop-shadow(0 5px 0 #fff) drop-shadow(0 -5px 0 #fff) drop-shadow(0 20px 30px rgba(0,0,0,0.45))";
const ActInsertV3: React.FC<{ decos: ShotDeco[]; dur: number; act: { kind: ActKind; hand: string } }> = ({ decos, dur, act }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = actPose3(act.kind, frame, dur);
  const d = decos[0];
  const pop = act.kind === "dasu" ? 1 : spring({ frame: frame - 1, fps, config: { damping: 10, stiffness: 160 } });
  const hh = p.hh;
  const hand = (
    <Img key="hand" src={staticFile(act.hand)} style={{
      position: "absolute", left: p.hx, top: p.hy, height: hh, width: hh * ACT_HAND[act.kind].ar,
      transform: `translate(-50%,-50%) rotate(${p.hrot}deg) scale(${p.hsc})`, filter: HAND_RIM,
      // 6つ目（K5）：差し出す手は、指の所を描かない（小物の絵の透明な所から指の先がのぞかないように）
      clipPath: p.clipTop ? `inset(${(p.clipTop * 100).toFixed(1)}% -40px -40px -40px)` : undefined,
    }} />
  );
  const prop = d ? (
    <div key="prop" style={{
      position: "absolute", left: ACT_C[0] + p.px, top: ACT_C[1] + p.py,
      transform: `translate(-50%,-50%) rotate(${p.prot}deg) scale(${pop * p.psc * (d.scale ?? 1)})`,
    }}>
      <Img src={staticFile(d.img)} style={{ height: INSERT_H3, filter: "drop-shadow(0 22px 40px rgba(0,0,0,0.5))" }} />
    </div>
  ) : null;
  // 叩いた瞬間のとげの星（手の後ろ＝とげだけが手のまわりにはみ出す。1回目の still は手の上に置いて小物の字を隠した）
  const hitT = p.hit >= 0 && p.hit < 7 ? p.hit / 7 : -1;
  const star = hitT >= 0 ? (
    <svg key="star" width={W} height={H} style={{ position: "absolute", left: 0, top: 0, pointerEvents: "none" }}>
      <path d={spike(p.hx, p.hy - 30, 330 + hitT * 190, 330 + hitT * 190, 11, 0.62, 0.3)} fill="#fff36a" stroke="#ff5a1c"
        strokeWidth={14 * (1 - hitT) + 4} strokeLinejoin="round" opacity={0.9 * (1 - hitT * hitT)} />
    </svg>
  ) : null;
  return <AbsoluteFill>{p.behind ? [hand, prop] : [prop, star, hand]}</AbsoluteFill>;
};

// ---------- ショットの絵（絵の世界の層。カメラで動く） ----------
const ShotViewV3: React.FC<{ shot: ShotV3; cuts: CutV3[]; starts: number[] }> = ({ shot, cuts, starts }) => {
  const frame = useCurrentFrame(); // ショットの頭が0
  const seg = segAt(shot, frame);
  // 改善②：場面を組むショット。カメラの寄りの中心は、場面の型が決める
  const scene = shot.scene;
  const sceneTo = scene ? sceneFocus(scene, shot.dur) : undefined;
  const cam = camAt3(sceneTo ? { ...shot, cams: (shot.cams ?? []).map((c) => ({ ...c, to: sceneTo })) } : shot, frame);
  const chars = seg.chars ?? [];
  const sk = seg.shot;
  const mix = frontMixAt3(seg, frame);
  const { stage, hidden, pulled } = stageOf(seg, mix);
  // 今の行（話している人を決める）
  const abs = shot.from + frame;
  let li = 0;
  while (li + 1 < starts.length && starts[li + 1] <= abs) li++;
  const line = cuts[li];
  const talkOf = (label: string) => (line?.talker === label ? 2 : line?.lead === label ? 1 : 0);
  const bg = seg.bg ?? "abstract:dots";
  // 段②：動作の寄り（小物の寄りのショットだけ）と状態の背景。どちらも背景を計算の絵に替える
  const act = sk === "insert" && seg.deco?.length === 1 ? shot.act : undefined;
  const mood = act ? undefined : shot.mood;
  const dof = !mood && bg.startsWith("assets/") && sk !== "insert" && !seg.phone && chars.length > 0;
  const whip = shot.trans === "whip";
  const whipBlur = whip ? interpolate(frame, [0, 7], [16, 0], { extrapolateRight: "clamp" }) : 0;
  const whipX = whip ? interpolate(frame, [0, 7], [-260, 0], { extrapolateRight: "clamp" }) : 0;
  const daze = seg.tint === "daze";
  const worldFilter = [
    whipBlur > 0.2 ? `blur(${whipBlur}px)` : "",
    daze ? "blur(7px) brightness(1.06)" : "",
    seg.tint === "kaisou" ? "sepia(0.5) saturate(0.85) brightness(1.06)" : "", // 改善②：回想
    seg.bw === "all" ? "grayscale(1)" : "",
  ].join(" ").trim();
  // 写真の背景のぼかしは v2 の 7px から 3px へ（動きが見えるように）。小物の寄りの後ろは少し暗く
  const bgFilter = act || mood ? "" : [
    dof ? "blur(3px) saturate(1.1)" : "",
    sk === "insert" && bg.startsWith("assets/") ? "blur(5px) brightness(0.82)" : "",
    seg.bw === "bg" ? "grayscale(1)" : "",
  ].join(" ").trim();
  const blackN = shot.trans && typeof shot.trans === "object" ? shot.trans.black : 0;
  const otsShift = sk === "ots" && pulled ? (pulled.x < 0.5 ? 190 : -190) : 0;
  const big = sk === "closeup" || (shot.cams ?? []).some((c) => c.kind === "crash" && c.f <= frame);
  const camView: CamView = { s: cam.s, dx: cam.dx, dy: cam.dy, big };
  // 手前の人がいる間は、奥の人の印を頭の左上へ折り返す（v2 ㉑ と同じ）。はじめから2人の並びは折り返したまま・行の途中で入る時は入場に合わせて
  const hasFront = stage.some((s) => s.front);
  const realFront = chars.some((c) => c.front);
  const backView: CamView = {
    ...(otsShift ? { ...camView, dx: cam.dx + cam.s * otsShift } : camView), fold: hasFront ? (realFront ? mix : 1) : 0,
  };
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ transform: whipX ? `translateX(${whipX}px)` : undefined, filter: worldFilter || undefined }}>
        <AbsoluteFill style={{ transformOrigin: "0 0", transform: `matrix(${cam.s},0,0,${cam.s},${cam.dx},${cam.dy})` }}>
          <AbsoluteFill style={{ filter: bgFilter || undefined }}>
            {act ? <ActBgV3 kind={act.kind} /> : mood ? <MoodBgV3 kind={mood} /> : <BackgroundV3 bg={bg} seed={shot.from} scene={scene ? (scene.kind === "miru" ? "wall" : "flow") : undefined} muki={scene?.dir} kabe={scene?.nagare ? miruKabe(scene, frame) : undefined} />}
          </AbsoluteFill>
          {/* 端の暗がり。四方へ 40px 広く塗る（揺れで画面が少し縮んだコマに、端に明るい線が出た＝ep100 の検品 No.20）。中心と半径は px＝濃さは前と同じ */}
          {dof ? <div style={{ position: "absolute", left: -40, top: -40, width: W + 80, height: H + 80, background: `radial-gradient(${(W / 2) * Math.SQRT2}px ${H * 0.56 * Math.SQRT2}px at ${W / 2 + 40}px ${H * 0.56 + 40}px, rgba(0,0,0,0) 52%, rgba(0,0,0,0.42) 100%)` }} /> : null}
          {isFuru(seg.fx) && sk !== "insert" ? <FuruV3 kind={seg.fx} /> : isKemuri(seg.fx) ? <KemuriV3 kind={seg.fx} /> : null}
          {sk === "closeup" && chars[0]
            ? withClock(chars[0], `cl-${chars[0].label}`,
              <ShortCloseupV3 slot={chars[0]} view={camView} talk={talkOf(chars[0].label)} mood={mood} />)
            : null}
          {sk === "circle" && chars[0] ? <ShortCircle slot={chars[0]} /> : null}
          {sk === "grid" ? <ShortGridV2 chars={chars} /> : null}
          {sk === "insert" && seg.deco?.length
            ? (act ? <ActInsertV3 decos={seg.deco} dur={shot.dur} act={act} /> : <InsertV3 decos={seg.deco} dur={shot.dur} furu={isFuru(seg.fx) ? seg.fx : undefined} />)
            : null}
          {seg.phone ? <PhoneChat phone={seg.phone} /> : null}
          {scene ? <SceneV4 scene={scene} seg={seg} dur={shot.dur} talkOf={talkOf} view={camView} CharImg={CharImg3} /> : null}
          {!scene && !hidden && stage.length > 0 ? (
            <AbsoluteFill style={{ transform: otsShift ? `translateX(${otsShift}px)` : undefined }}>
              {stage.filter((s) => !s.front).map((s) =>
                withClock(s.slot, `c-${s.slot.label}-${s.slot.t0 ?? 0}`,
                  <ShortCharV3 slot={s.slot} L={s.L} index={s.index} view={backView} talk={talkOf(s.slot.label)} mood={mood} />))}
            </AbsoluteFill>
          ) : null}
          {!scene && !hidden ? stage.filter((s) => s.front).map((s) =>
            withClock(s.slot, `f-${s.slot.label}-${s.slot.t0 ?? 0}`,
              <ShortCharV3 slot={s.slot} L={s.L} index={s.index} view={camView} talk={talkOf(s.slot.label)} mood={mood} />)) : null}
          {!scene && sk !== "insert" ? (seg.deco ?? []).map((d, i) => <DecoItemV2 key={`d${i}-${d.img}`} deco={d} index={i} />) : null}
          {sk === "ots" && pulled ? <ShortOccluder slot={pulled} /> : null}
          {sk === "anchor" && pulled ? <ShortAnchor slot={pulled} /> : null}
          {seg.tint && seg.tint !== "daze" ? <AbsoluteFill style={TINT_STYLE[seg.tint]} /> : null}
          {isFuru(seg.fx) ? (sk !== "insert" ? <FuruV3 kind={seg.fx} mae /> : null) : isKemuri(seg.fx) ? <KemuriV3 kind={seg.fx} mae />
            : seg.fx && seg.fx !== "speedlines" ? <ParticleOverlay kind={seg.fx} /> : null}
        </AbsoluteFill>
      </AbsoluteFill>
      {blackN > 0 && frame < blackN ? <AbsoluteFill style={{ background: "#000" }} /> : null}
    </AbsoluteFill>
  );
};

// ---------- P4 衝撃の重ねがけ（行の頭 約0.5秒） ----------
const spike = (cx: number, cy: number, rx: number, ry: number, n: number, inner: number, rot = 0) => {
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (i * Math.PI) / n - Math.PI / 2 + rot;
    const r = i % 2 === 0 ? 1 : inner;
    pts.push(`${(cx + Math.cos(a) * rx * r).toFixed(1)},${(cy + Math.sin(a) * ry * r).toFixed(1)}`);
  }
  return `M${pts.join("L")}Z`;
};
export const IMPACT_BOOM = 2; // 爆発の全画面のコマ数（＝全画面の光1回）
// ① 爆発の全画面（2コマ）。帯の下だけ（帯は一度も動かない）。字幕はこの上に出る
const BoomV3: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame >= IMPACT_BOOM + 1) return null;
  const o = frame < IMPACT_BOOM ? 1 : 0.45;
  const k = 0.92 + frame * 0.16;
  return (
    <AbsoluteFill style={{ top: BAN_H3, height: H - BAN_H3, opacity: o, pointerEvents: "none" }}>
      {/* 四方へ 40px 広く塗る＝揺れの間に、画面の端へ切れ目を出さない（帯はこの上に描かれる） */}
      <svg width={W} height={H - BAN_H3} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
        <rect x={-40} y={-40} width={W + 80} height={H - BAN_H3 + 80} fill="#ffe83a" />
        <path d={spike(W / 2, 700, 820 * k, 1050 * k, 15, 0.56, frame * 0.2)} fill="#ff3a1c" />
        <path d={spike(W / 2, 700, 560 * k, 720 * k, 13, 0.6, 0.12 + frame * 0.2)} fill="#ffffff" />
      </svg>
    </AbsoluteFill>
  );
};
// ③ 白いとげの輪が広がる（2本・少しずらす）
const SpikeRingV3: React.FC = () => {
  const frame = useCurrentFrame();
  const rings = [
    { t0: IMPACT_BOOM, len: 15, color: "#ffffff", w0: 54 },
    { t0: IMPACT_BOOM + 4, len: 15, color: "#ff5a3c", w0: 26 },
  ];
  return (
    <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0, overflow: "visible", pointerEvents: "none" }}>
      {rings.map((r, i) => {
        const t = (frame - r.t0) / r.len;
        if (t < 0 || t >= 1) return null;
        const e = easeOut(t);
        const rad = 180 + e * 900;
        return (
          <path key={i} d={spike(FACE_C[0], FACE_C[1], rad, rad * 1.15, 16, 0.78, i * 0.2)} fill="none" stroke={r.color}
            strokeWidth={r.w0 * (1 - e) + 6} strokeLinejoin="miter" opacity={1 - t * t} />
        );
      })}
    </svg>
  );
};
// ⑤ 赤いぎざぎざ印（行の間ずっと震える）。置き場＝字幕の下・画面の左上（目にかからない所・右のボタンの列の外）
//   高さは字幕の下端から決める（r2 の帯：キメの字幕 104px は下端が y721＝固定の y808 では印の上のとげが字幕の左下にかかった）
const JAG0 = { cx: 158, r: 108 };
const JagMarkV3: React.FC<{ subBottom: number }> = ({ subBottom }) => {
  useV2Fonts();
  const JAG = { ...JAG0, cy: subBottom + JAG0.r * 1.08 + 8 };
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t0 = IMPACT_BOOM + 3;
  if (frame < t0) return null;
  const pop = spring({ frame: frame - t0, fps, config: { damping: 8, stiffness: 190 } });
  const jx = (random(`jagx-${frame}`) - 0.5) * 12;
  const jy = (random(`jagy-${frame}`) - 0.5) * 12;
  const rot = -14 + (random(`jagr-${Math.floor(frame / 2)}`) - 0.5) * 10;
  const pulse = 1 + 0.07 * Math.sin(frame / 2.2);
  return (
    <div style={{
      position: "absolute", left: JAG.cx - JAG.r, top: JAG.cy - JAG.r, width: JAG.r * 2, height: JAG.r * 2, zIndex: 5,
      transform: `translate(${jx}px,${jy}px) rotate(${rot}deg) scale(${pop * pulse})`, pointerEvents: "none",
    }}>
      <svg width={JAG.r * 2} height={JAG.r * 2} style={{ overflow: "visible" }}>
        <path d={spike(JAG.r, JAG.r, JAG.r, JAG.r, 11, 0.6)} fill="#e8141e" stroke="#2a0505" strokeWidth={9} strokeLinejoin="round" />
        <path d={spike(JAG.r, JAG.r, JAG.r * 0.6, JAG.r * 0.6, 11, 0.62, 0.28)} fill="#ffd21a" />
        <text x={JAG.r} y={JAG.r + 40} textAnchor="middle" fontFamily={SUB_FONT} fontWeight={900} fontSize={112}
          fill="#ffffff" stroke="#2a0505" strokeWidth={12} strokeLinejoin="round" paintOrder="stroke">!!</text>
      </svg>
    </div>
  );
};

// ---------- 行の字幕と飾り（画面に固定の層） ----------
const FlashOverlayV3: React.FC = () => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, 2, 9], [0.85, 0.6, 0], { extrapolateRight: "clamp" });
  return <AbsoluteFill style={{ background: "#fff", opacity: o, pointerEvents: "none" }} />;
};
// first＝動画の1コマ目から始まる行。この行だけは、画面をおおう物（爆発の全画面・白い光）を出さない＝1コマ目は人と物を見せる絵
//   （ep103：1行目が敵の第一声で、f0・f1 が爆発の模様と字幕だけになった）。とげの輪・揺れ・「!!」は残す
const LineViewV3: React.FC<{ cut: CutV3; first: boolean }> = ({ cut, first }) => (
  <AbsoluteFill>
    {first ? null : cut.impact ? <BoomV3 /> : cut.flash ? <FlashOverlayV3 /> : null}
    {cut.impact ? <SpikeRingV3 /> : null}
    {cut.se ? <Audio src={staticFile(`assets/se/${cut.se}.mp3`)} volume={0.5} /> : null}
    {(cut.fx === "speedlines" || cut.anim === "burstin" || cut.anim === "lunge" || cut.anim === "recoil") ? <SpeedLines /> : null}
    {cut.otext ? <OnomatopoeiaText o={cut.otext} /> : null}
    {cut.bigmark ? <GiantMarkV2 text={cut.bigmark} />
      : cut.impact ? <JagMarkV3 subBottom={subGeom3(cut.sub.text, cut.punch, cut.sub.near).bottom} /> : null}
    {cut.lettering ? <PunchLetteringV2 text={cut.lettering} /> : null}
    <ShortSubV3 text={cut.sub.text} punch={cut.punch} speaker={cut.sub.speaker} emph={cut.sub.emph} near={cut.sub.near} />
  </AbsoluteFill>
);

const lineAt = (starts: number[], frame: number) => {
  let i = 0;
  while (i + 1 < starts.length && starts[i + 1] <= frame) i++;
  return i;
};
// ④ 揺れ：衝撃の行は大きく（±26px）、shake ±16・punch ±9（v2 と同じ）。字幕もいっしょに揺れる
const ShakeWrapV3: React.FC<{ cuts: CutV3[]; starts: number[]; children: React.ReactNode }> = ({ cuts, starts, children }) => {
  const frame = useCurrentFrame();
  const i = lineAt(starts, frame);
  const cut = cuts[i];
  const lf = frame - (starts[i] ?? 0);
  const amp = cut?.impact ? 26 : cut?.shake ? 16 : cut?.punch ? 9 : 0;
  const n = cut?.impact ? 18 : 14;
  const sx = amp ? Math.sin(lf * 2.8) * interpolate(lf, [0, n], [amp, 0], { extrapolateRight: "clamp" }) : 0;
  const sy = amp ? Math.cos(lf * 3.2) * interpolate(lf, [0, n], [amp * 0.7, 0], { extrapolateRight: "clamp" }) : 0;
  return <AbsoluteFill style={{ transform: sx || sy ? `translate(${sx}px,${sy}px)` : undefined }}>{children}</AbsoluteFill>;
};
// ② 絵のぶれ：爆発のあと、絵の世界だけを 1.16倍から戻しながらぼかす（字幕と帯はぶらさない）。1行目は爆発が無いので、ぶれも無い
const ImpactWorldV3: React.FC<{ cuts: CutV3[]; starts: number[]; children: React.ReactNode }> = ({ cuts, starts, children }) => {
  const frame = useCurrentFrame();
  const i = lineAt(starts, frame);
  const lf = frame - (starts[i] ?? 0);
  const on = i > 0 && !!cuts[i]?.impact && lf < 9;
  const e = on ? 1 - easeOut(lf / 9) : 0;
  return (
    <AbsoluteFill style={on ? {
      transform: `scale(${1 + 0.16 * e})`, transformOrigin: `${FACE_C[0]}px ${FACE_C[1]}px`, filter: `blur(${(14 * e).toFixed(1)}px)`,
    } : undefined}>
      {children}
    </AbsoluteFill>
  );
};

export const SukattoShortV3: React.FC<{ cuts: CutV3[]; banner?: ShortBannerInfo; shots?: ShotV3[] }> = ({
  cuts, banner, shots,
}) => {
  const durs = cuts.map((c) => Math.max(1, Math.round(c.durSec * FPS)));
  const starts: number[] = [];
  let total = 0;
  for (const d of durs) {
    starts.push(total);
    total += d;
  }
  const ok = !!shots && shotsTile(shots, total);
  if (shots && !ok) console.warn("ShortV3: shots の尺が行の尺と合わない → 1行1ショットで描く（make_episode.py を回し直す）");
  const list = ok && shots ? shots : shotsFromLines(cuts, starts, durs);
  const quipTimeline = cuts.flatMap((c, i) => (c.quip !== undefined ? [{ from: starts[i], quip: c.quip }] : []));
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <OutlineDefs />
      <SceneDefs />
      <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden>
        <defs>
          <filter id="v3-hblur" x="-0.02" y="0" width="1.04" height="1" colorInterpolationFilters="sRGB">
            {/* ep100 の検品 No.9：6 だと、そでとエプロンの境まで 22px にじんだ → 2 */}
            <feGaussianBlur stdDeviation="2 0" />
            {/* 段②（粗3）：ぼけた体の輪郭を立て直す（透明度だけ急に＝白フチがくっきり乗る） */}
            <feComponentTransfer><feFuncA type="linear" slope={8} intercept={-3.5} /></feComponentTransfer>
          </filter>
          {/* 段②（粗3）：体の押し出しの所に、紙の粒（明るさを ±6% ほど、まだらに） */}
          <filter id="v3-grain" x="0" y="0" width="1" height="1" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.11" numOctaves={2} seed={7} result="n" />
            <feColorMatrix in="n" type="matrix" values="1 0 0 0 0  1 0 0 0 0  1 0 0 0 0  0 0 0 0 1" result="g" />
            <feComposite in="SourceGraphic" in2="g" operator="arithmetic" k1={0.09} k2={0.955} k3={0} k4={0} />
          </filter>
        </defs>
      </svg>
      <ShakeWrapV3 cuts={cuts} starts={starts}>
        <ImpactWorldV3 cuts={cuts} starts={starts}>
          {list.map((s, i) => (
            <Sequence key={`s${i}`} from={s.from} durationInFrames={s.dur}>
              <ShotViewV3 shot={s} cuts={cuts} starts={starts} />
            </Sequence>
          ))}
        </ImpactWorldV3>
        {cuts.map((c, i) => (
          <Sequence key={`l${i}`} from={starts[i]} durationInFrames={durs[i]}>
            <LineViewV3 cut={c} first={i === 0} />
          </Sequence>
        ))}
        {/* 改善②：動作の瞬間の音（叩く・貼る・落とす・突きつける・渡す）。ショットの外に置く＝次の絵に替わっても、音の残りが切れない */}
        {(list as ShotV3[]).map((s, i) => (s.scene?.snd ? (
          <Sequence key={`a${i}`} from={s.from + s.scene.snd.f} layout="none">
            <Audio src={staticFile(s.scene.snd.src)} volume={s.scene.snd.v} />
          </Sequence>
        ) : null))}
      </ShakeWrapV3>
      {banner ? <ShortBannerV2 {...banner} quipTimeline={quipTimeline.length ? quipTimeline : undefined} /> : null}
    </AbsoluteFill>
  );
};

// 入口：cuts.json の "style" が "v3" の回だけ v3 で描く。それ以外は今までの入口（v2 か共用の SukattoShort）へそのまま渡す
export const SukattoShortEntryV3: React.FC<{ cuts: Cut[]; banner?: ShortBannerInfo; style?: string; shots?: ShotV2[] }> = (p) =>
  p.style === "v3"
    ? <SukattoShortV3 cuts={p.cuts as CutV3[]} banner={p.banner} shots={p.shots} />
    : <SukattoShortEntry {...p} />;
