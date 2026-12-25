// 場面を組む映像 v4（改善②・2026-12-24）の描画。位置と動きは layoutV4.ts（門番と同じ数）。
// v3 の部品（人物の絵・口の開け閉め・印）は ShortV3.tsx から受け取る＝v3 の描き方は変えない。
import React from "react";
import { AbsoluteFill, Img, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import type { ShotChar, ShotState } from "./sukattoTypes";
import { W, H } from "./layoutV2";
import type { Pt } from "./layoutV2";
import { MarksV2, markView, useCharSrc } from "./ShortV2";
import type { CamView } from "./ShortV2";
import { SLIDE3, box3, charMotion3, mouthOpen3 } from "./layoutV3";
import type { Layout3 } from "./layoutV3";
import { BACK_CALM, EXT_MAX4, PHOTO_PAD, SCENE_CALM, SCENE_MARK, cutX, sceneShake, scenePose } from "./layoutV4";
import type { ArmPose, Hand, HeadSpec, PersonMeta, PropPose, SceneIn, ScenePose } from "./layoutV4";

type CharImg = React.FC<{ slot: ShotChar; L: Layout3; src: string; onError?: () => void; mouthOn?: boolean; plain?: boolean }>;

const SHADOW = "drop-shadow(0 10px 14px rgba(0,0,0,0.30))";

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
// part＝折った腕（fold）の片方だけ：upper＝上腕（体の後ろに描く）・fore＝前腕（体の前に描く）。1本で前に描くと、肩が玉になってエプロンに重なる
const ArmsSvg: React.FC<{ arms: ArmPose[]; people: (who: ArmPose["who"]) => PersonMeta | undefined; part?: "upper" | "fore" }> = ({ arms, people, part }) => (
  <svg width={W} height={H + 400} style={{ position: "absolute", left: 0, top: 0, overflow: "visible", filter: "url(#v4-paper)" }}>
    {arms.map((a, i) => {
      const m = people(a.who);
      if (!m || (part === "upper" && !a.fold)) return null;
      const d = `M${a.s[0]},${a.s[1]}Q${a.e[0]},${a.e[1]} ${a.h[0]},${a.h[1]}`;
      if (a.fold) { // ひじで折った腕：上腕（そで）→ 前腕の順に重ねる
        const at = (p: Pt, q: Pt, t: number): Pt => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
        const ln = (p: Pt, q: Pt) => `M${p[0]},${p[1]}L${q[0]},${q[1]}`;
        const el = a.e, nude = m.sleeve === m.skin, up = part !== "fore", fore = part !== "upper";
        if (m.bare || nude) {
          return (
            <g key={i} fill="none">
              {up ? <path d={ln(a.s, el)} stroke={m.skin} strokeWidth={a.w * 0.78} strokeLinecap="round" /> : null}
              {nude || !up ? null : <path d={ln(a.s, at(a.s, el, 0.56))} stroke={m.cuff} strokeWidth={a.w * 1.04} />}
              {nude || !up ? null : <path d={ln(a.s, at(a.s, el, 0.46))} stroke={m.sleeve} strokeWidth={a.w} />}
              {up ? <circle cx={a.s[0]} cy={a.s[1]} r={(a.w / 2) * (nude ? 0.78 : 1)} fill={m.sleeve} /> : null}
              {fore ? <path d={ln(el, a.h)} stroke={m.skin} strokeWidth={a.w * 0.78} strokeLinecap="round" /> : null}
            </g>
          );
        }
        return (
          <g key={i} fill="none">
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
      const cuff = <path d={`M${a.s[0]},${a.s[1]}Q${q[0]},${q[1]} ${p[0]},${p[1]}`} stroke={m.cuff} strokeWidth={a.w * 1.04} strokeLinecap="butt" />;
      const sleeve = <path d={`M${a.s[0]},${a.s[1]}Q${cq[0]},${cq[1]} ${cp[0]},${cp[1]}`} stroke={m.sleeve} strokeWidth={a.w} strokeLinecap="butt" />;
      const cap = <circle cx={a.s[0]} cy={a.s[1]} r={a.w / 2} fill={m.sleeve} />;
      if (m.bare) { // 半そで＝そでを先に、前腕をその上に（前へ折り返した腕が、そでの下に隠れて玉に見えない）
        const t = 0.45, [, fs] = splitQ(a.s, a.e, a.h, t);
        const fq: Pt = [a.e[0] + (a.h[0] - a.e[0]) * t, a.e[1] + (a.h[1] - a.e[1]) * t];
        return (
          <g key={i} fill="none">
            {cuff}{sleeve}{cap}
            <path d={`M${fs[0]},${fs[1]}Q${fq[0]},${fq[1]} ${a.h[0]},${a.h[1]}`} stroke={m.skin} strokeWidth={a.w * 0.78} strokeLinecap="butt" />
            <circle cx={a.h[0]} cy={a.h[1]} r={a.w * 0.39} fill={m.skin} />
          </g>
        );
      }
      return (
        <g key={i} fill="none" strokeLinecap="round">
          <path d={d} stroke={m.skin} strokeWidth={a.w * 0.78} />
          {cuff}{sleeve}{cap}
        </g>
      );
    })}
  </svg>
);
const YUBI_AR = 617 / 800;
const HandImg: React.FC<{ hand: Hand; m?: PersonMeta }> = ({ hand, m }) => {
  if (hand.kind === "none" || !m) return null;
  const src = hand.kind === "yubi" ? "assets/hand/yubisashi2.png" : m.grip;
  const w = hand.kind === "yubi" ? hand.size * YUBI_AR : hand.size;
  return (
    <Img src={staticFile(src)} style={{
      position: "absolute", left: hand.x, top: hand.y, width: w,
      transform: `translate(-50%,-50%) rotate(${hand.rot}deg) scale(${hand.flip ? -1 : 1},1)`,
      clipPath: hand.kind === "yubi" ? "inset(0 0 19% 0)" : undefined, // 手の絵の手首（四角い切り口）は使わない＝腕の先の丸でつなぐ
    }} />
  );
};
const PropImg: React.FC<{ p: PropPose }> = ({ p }) => {
  // lay＝台に寝かせる（手前へ倒す）。影は短く＝台に付いて見える
  const tf = `translate(-50%,-50%)${p.lay ? ` perspective(1300px) rotateX(${p.lay}deg)` : ""} rotate(${p.rot}deg) scale(${p.sc})`;
  const filter = p.lay ? "drop-shadow(0 9px 5px rgba(60,35,10,0.42))" : SHADOW;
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
type ArmSide = { side: number; cut: number };
const CUT_SOFT = 24; // 切り口をぼかす幅（px）。硬い線だと、そでの途中に横一文字の段が見える
const armMask = (L: Layout3, m: PersonMeta | undefined, flip: boolean, sides: ArmSide[]): React.CSSProperties => {
  if (!m || !sides.length) return {};
  const l = sides.find((s) => s.side < 0), r = sides.find((s) => s.side > 0);
  const x0 = l ? L.hx + cutX(m, -1, flip) * L.headPx : 0;
  const x1 = r ? L.hx + cutX(m, 1, flip) * L.headPx : L.w;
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
  <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, filter: SHADOW }}>{children}</div>
);
// 人物1人。behind＝体の後ろ（影は体と1つ）・front＝体の前に、いっしょに動く物を重ねる。part＝体だけ・気持ちの印だけを描く（CutOut に入れる時）
const sceneMark = (v: ReturnType<typeof markView>) => (v ? { ...v, low: SCENE_MARK } : v);
const Rig: React.FC<{
  slot: ShotChar; head: HeadSpec; index: number; talk: number; flip: boolean; CharImg: CharImg; view?: CamView;
  recoil?: number; tremble?: number; calm?: number; behind?: React.ReactNode; front?: React.ReactNode; isBack?: boolean;
  meta?: PersonMeta; armSides?: ArmSide[]; noOver?: boolean; part?: "body" | "marks";
}> = ({ slot, head, index, talk, flip, CharImg, view, recoil = 0, tremble = 0, calm = SCENE_CALM, behind, front, isBack, meta, armSides = [], noOver, part }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s2: ShotChar = { ...slot, flip };
  const m = rigMove(slot, head, index, talk, flip, frame, fps, calm, recoil, isBack, noOver);
  const L = m.L;
  const { src, onError } = useCharSrc(slot.asset, "normal.png");
  const alt = (slot as ShotChar & { mouth?: { open: boolean } }).mouth;
  const mouthOn = !!alt && talk === 2 && mouthOpen3(frame, index) === alt.open;
  const tx = m.tx + Math.sin(frame * 2.2) * tremble;
  const ty = m.ty + Math.cos(frame * 2.7) * tremble * 0.5;
  const inner: React.CSSProperties = { position: "absolute", left: -L.left, top: -L.top, width: W, height: H };
  return (
    <div style={{
      position: "absolute", left: L.left, top: L.top, width: L.w, height: L.h, transformOrigin: `${L.hx}px ${L.hy}px`,
      transform: `translate(${tx}px,${ty}px) rotate(${m.rot}deg) scale(${m.sx},${m.sy})`,
    }}>
      {part === "marks" ? null : (
        <div style={{ filter: part ? undefined : SHADOW, position: "absolute", left: 0, top: 0, width: L.w, height: L.h }}>
          {behind ? <div style={inner}>{behind}</div> : null}
          <div style={{ position: "absolute", left: 0, top: 0, width: L.w, height: H * 2, ...armMask(L, meta, flip, armSides) }}>
            {src ? <CharImg slot={s2} L={L} src={src} onError={onError} mouthOn={mouthOn} plain /> : null}
          </div>
        </div>
      )}
      {front ? <div style={inner}>{front}</div> : null}
      {part !== "body" && slot.marks?.length ? (
        <MarksV2 marks={slot.marks} mt0={slot.mt0} hx={L.hx} hy={L.hy} headPx={L.headPx} view={sceneMark(markView(view, L.left, L.top))} />
      ) : null}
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
    <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0 }}>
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
  const p: ScenePose = scenePose(scene, frame, dur);
  const [shx, shy] = sceneShake(p, scene);
  const flip = !!scene.flip;
  const slotOf = (label?: string) => seg.chars.find((c) => c.label === label);
  const metaOf = (who: ArmPose["who"]) => scene.people[(who === "a" ? scene.a : who === "b" ? scene.b : scene.c) ?? ""];
  const layer = (who: ArmPose["who"], l: ArmPose["layer"]) => p.arms.filter((a) => a.who === who && a.layer === l);
  const arms = (list: ArmPose[], part?: "upper" | "fore") => (list.length ? <ArmsSvg arms={list} people={metaOf} part={part} /> : null);
  const hands = (list: ArmPose[]) => list.map((a, i) => <HandImg key={i} hand={a.hand} m={metaOf(a.who)} />);
  const sidesOf = (who: ArmPose["who"]): ArmSide[] => [...p.arms, ...(p.cuts ?? [])].filter((a) => a.who === who).map((a) => ({ side: a.side, cut: a.cut }));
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
  const aRig = (part?: "body" | "marks") => (aSlot && p.a ? clock(aSlot, `a-${scene.a}-${part ?? ""}`, (
    <Rig slot={aSlot} head={p.a} index={ia} talk={talkOf(aSlot.label)} flip={flip} CharImg={CharImg} view={view} recoil={p.aRecoil} noOver={noOver} part={part}
      meta={metaOf("a")} armSides={sidesOf("a")}
      behind={scene.kind === "kata" && layer("a", "behind").length ? <>{arms(layer("a", "behind"))}{hands(layer("a", "behind"))}</> : heldByA ? arms(layer("a", "front"), "upper") : null}
      front={heldByA && part !== "marks" ? <>{arms(layer("a", "front"), "fore")}{prop}{hands(layer("a", "front"))}</> : null} />
  )) : null);
  const cRig = (part?: "body" | "marks") => (cSlot && p.c ? clock(cSlot, `c-${scene.c}-${part ?? ""}`, (
    <Rig slot={cSlot} head={p.c} index={ic} talk={talkOf(cSlot.label)} flip={!flip} CharImg={CharImg} view={view} noOver={noOver} part={part} meta={metaOf("c")} armSides={sidesOf("c")} />
  )) : null);
  const aNode = aRig();
  // 腕を体の後ろから出す人（台・捨てる・渡す）
  const armed = (who: "a" | "c") => {
    const rig = who === "a" ? aRig : cRig;
    return <><CutOut>{outArms(armsIn.filter((q) => q.who === who))}{rig("body")}</CutOut>{rig("marks")}</>;
  };
  const bNode = bSlot && p.b ? (
    <div key="b" style={{ position: "absolute", left: 0, top: 0, width: W, height: H, filter: scene.kind === "kata" ? "blur(1.2px)" : undefined }}>
      <Rig slot={bSlot} head={p.b} index={1} talk={0} flip={flip} CharImg={CharImg} tremble={p.bTremble} calm={BACK_CALM} isBack />
    </div>
  ) : null;
  // 台を叩いた時は、両手のそれぞれ外がわに小さく（人の体の上に線を引かない）
  const hit = !p.hitAt ? null : scene.kind === "dai"
    ? <>{p.arms.map((q, i) => <HitLines key={i} hit={p.hit} at={[q.hand.x, q.hand.y]} r={112} dir={q.side < 0 ? Math.PI : 0} />)}</>
    // 捨てた時は、ごみ箱の上の外がわだけ（a の服の上に線を引かない）
    : scene.kind === "suteru" ? <HitLines key="hit" hit={p.hit} at={p.hitAt} r={250} dir={flip ? -Math.PI * 0.68 : -Math.PI * 0.32} wide={0.55} />
      : <HitLines key="hit" hit={p.hit} at={p.hitAt} r={scene.kind === "kata" ? 82 : 330} dir={scene.kind === "kata" ? (flip ? Math.PI : 0) : undefined}
        noUp={scene.kind === "miseru" && !!scene.a} />;
  const daiNode = p.daiY !== undefined ? <Dai key="dai" y={p.daiY} /> : null;

  let body: React.ReactNode;
  if (scene.kind === "motsu") body = <>{aNode}{daiNode}</>;
  else if (scene.kind === "kata") body = <>{aNode}{daiNode}{p.daiProp ? <PropImg p={p.daiProp} /> : null}{hit}{bNode}</>;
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
  else body = <>{aNode}{prop}</>;
  return <AbsoluteFill style={{ transform: shx || shy ? `translate(${shx}px,${shy}px)` : undefined }}>{body}</AbsoluteFill>;
};
