// 場面を組む映像 v4（改善②・2026-12-24）の計算。ここは Remotion を読まない＝描画（SceneV4.tsx）と門番（tools/test_scene_v4.ts）が同じ数を使う。
// 考え方：1つのショットに「人＋物＋動作」を入れる。型は8つ。
//   motsu 物を両手で持つ／kata 相手の肩ごし／miseru 肩ごしに物を見せる／miru 後ろ姿で大きな物を見る（貼り紙・建物）
//   dai 台ごし（台の上の物・台を叩く）／suteru 物をごみ箱へ／watasu 2人の間で物が渡る／narabu 人と、全身の物（着た人など）が並ぶ
// 座標は 1080×1920 の画面の px。字幕（2段）の下の端は y696 ほど＝物の上の端はそれより下。右端 x940 より外は YouTube のボタンの列
import { W, H } from "./layoutV2";
import type { Pt } from "./layoutV2";

export type SceneKind = "motsu" | "kata" | "miseru" | "miru" | "dai" | "suteru" | "watasu" | "narabu";
export const SCENE_KINDS: SceneKind[] = ["motsu", "kata", "miseru", "miru", "dai", "suteru", "watasu", "narabu"];
// 体を下へのばす長さの上限。v3 の 640 だと、小さめに描く人（watasu の 424px）の頭と体だけが計画より最大 65px 下がり、
// 肩・腕・切る線は計画の高さに残った（手の下に前腕の残りが見えた＝ep100 L20）→ 場面では、決めた位置に描く
export const EXT_MAX4 = 1200;
export type PersonMeta = {
  skin: string; sleeve: string; cuff: string; bare: boolean;
  shY: number; shL: number; shR: number; cutL: number; cutR: number; grip: string; back: string;
  hairL?: number; hairR?: number; // 肩のあたりに下りた髪の先の高さ（肩の点から・頭の幅の倍・無ければ -1）＝腕を切る線をここまで下げて、髪を途中で切らない
  backHead: { x: number; y: number; w: number; ar: number };
  line?: string; // 描き足す腕のふちの線の色（白い服の人だけ＝元の絵も、白い服には灰色のふち線がある）。無ければ線なし。明るい壁に、白いそでが溶けた（ep101 台帳 No.3）
  // 元の絵の、下げたままの腕の［外がわの端, 内がわの端］（頭の中心から・頭の幅を1として）＝手首の高さで終わらせて、手を付ける。両手がふさがった絵の人には無い
  udeL?: number[]; udeR?: number[];
  sode?: boolean; // 腕と胴の境が絵に無い人＝境の線を足す（無いと、下へのばした体が腕のない筒に見える）
  armsNg?: string[]; // 腕の形が normal と違う表情（腕を組む・頭に手）＝手を付けない・線を足さない
};
// ue＝服のように上の方をつかむ・tate＝台の上で立てておく（書かなければ寝かせる）・photo＝白いふちの写真にする
// gl・gr＝服（ue）をつかむ高さで、布が始まる所と終わる所（絵の左からの割合）。tools/scene_v4.py が絵から測る
// hl・hr＝札や物を両手で持つ時・片手で見せる時に、左の手・右の手が掛かる所（絵の左上からの割合）。下の角に絵が無い物（斜めの本・花びん）だけに tools/scene_v4.py が書く。無ければ下の角
export type SceneProp = {
  img: string; ar: number; k?: number; ue?: boolean; rot?: number; tate?: boolean; photo?: boolean; gl?: number; gr?: number; hl?: Pt; hr?: Pt;
  card?: boolean; // 四角い紙・札（tools/scene_v4.py が絵から測る）
  koma?: string[]; loop?: boolean; // 続きの絵（<名前>_koma2.png〜）＝はねる水・落ちる紙のように、物そのものが動く。loop＝くり返す（無ければ、最後の絵で止まる）
};
/** 続きの絵がある物の、いまの1枚。はじめの3コマは入りの動きなので1枚目のまま・1枚を4コマ（0.13秒）ずつ */
export const KOMA_F = 4;
export const komaAt = (q: { img: string; koma?: string[]; loop?: boolean }, frame: number): string => {
  if (!q.koma?.length) return q.img;
  const n = q.koma.length + 1, i = Math.floor(Math.max(0, frame - 3) / KOMA_F), j = q.loop ? i % n : Math.min(n - 1, i);
  return j ? q.koma[j - 1] : q.img;
};
export type SceneIn = {
  kind: SceneKind;
  a?: string; // 顔が見える人（配役名）
  b?: string; // 後ろ姿の人
  c?: string; // 顔が見える2人目（watasu・右の人）
  prop?: SceneProp; // 主役の物
  dai?: boolean; // 手前に台
  daiProp?: SceneProp; // 台の上の物（kata）
  yubi?: boolean; // a が b を指さす（kata）
  tataku?: boolean; // a が台を叩く（dai）
  haru?: boolean; // b の手が物に付く（miru）
  nagare?: boolean; // 見る場面（miru）：カメラが横へ回り込みながら寄る（下の MIRU_NAGARE）。2026-12-27 より前の表には無い＝前の回の絵は変わらない
  shizuka?: boolean; // 静かに見せる（miseru・miru）＝突きつけない・のけぞらない・当たりの線なし
  oku?: boolean; // 並ぶ人・物（prop）は a の奥に立つ（narabu）＝a を手前に重ねる。書かなければ prop が手前（となりの人の絵に、a の腕を描き足した物があるため）
  tomeru?: boolean; // 落とさずに止める（suteru）＝「捨てるわよ」とおどすだけの行。あとの行で、その物がまた出てくる時
  flip?: boolean; // 左右を入れ替える
  now?: boolean; // 1コマ目から物が見えている（動画の最初のショット。入りの動きを省く）
  t?: number; // 動作の始まりのコマ（書かなければ型の決まり）
  dir?: number; // 背景が流れる向き（1＝右・-1＝左）。手前の人は逆へ動く＝カメラが回り込む動き（奥ゆき）
  people: Record<string, PersonMeta>;
  snd?: { src: string; f: number; v: number }; // 動作の瞬間の音（ショットの頭からのコマ・大きさ）。tools/scene_v4.py の _sound が付ける
};
export type HeadSpec = { x: number; y: number; w: number };
export type Hand = { kind: "grip" | "yubi" | "none"; x: number; y: number; size: number; rot: number; flip: boolean };
export type ArmPose = { who: "a" | "b" | "c"; side: number; s: Pt; e: Pt; h: Pt; w: number; hand: Hand; layer: "behind" | "front" | "over"; cut: number; fold?: boolean; rim?: boolean }; // cut＝元の腕を切る横の線（頭の中心から・頭の幅の倍）。fold＝ひじで折りたたんだ腕（e がひじの点そのもの）。rim＝自分の体の前に重ねる腕（同じ色の体に溶けないように、ふちの線を付ける）
export type PropPose = { img: string; x: number; y: number; w: number; h: number; rot: number; sc: number; lay?: number; photo?: boolean; card?: boolean; koma?: string[]; loop?: boolean };
export type ScenePose = {
  a?: HeadSpec; b?: HeadSpec; c?: HeadSpec;
  prop?: PropPose; daiProp?: PropPose; arms: ArmPose[]; cuts?: ArmCut[];
  daiY?: number; bin?: { x: number; y: number; w: number; h: number };
  aRecoil: number; // a がのけぞる量（0〜1）
  hit: number; // 叩いた・貼った・突きつけた瞬間からのコマ（-1＝まだ）
  hitAt?: Pt; // その場所
  hitDir?: number; // 線を出す向き（ラジアン・指さしだけ＝指の向き）
  bTremble: number; // b の震え（px）
  focus: Pt; // カメラの寄りの中心
};

const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ramp = (f: number, a: number, b: number) => clamp01((f - a) / Math.max(1e-6, b - a));
// 行きすぎて戻る（約9%）
export const outBack = (t: number) => {
  const u = clamp01(t) - 1;
  return 1 + 2.4 * u * u * u + 1.4 * u * u;
};
const easeOut = (t: number) => 1 - (1 - clamp01(t)) ** 3;
const easeIn = (t: number) => clamp01(t) ** 2;
// 場面の顔は小さく、頭の上が字幕に近い。字幕に押されて下がる印（画面の px）は小さくして、まゆに重ねない
export const SCENE_MARK = 120;
export const PHOTO_PAD = 26; // 写真の白いふち（px）
export const DAI_TOP = 190; // 台の天面の奥ゆき（px。tools/scene_parts.py の dai と同じ絵）
export const NARABU_DAI = 1640; // 並ぶ場面（narabu）の台の天面の y
export const LAY_DEG = 54; // 台に寝かせた物の傾き
export const LAY_H = Math.cos((LAY_DEG * Math.PI) / 180); // 寝かせると高さがこの割合に見える
const fit = (p: SceneProp, mw: number, mh: number) => {
  const h = Math.min(mh, mw / p.ar) * (p.k ?? 1);
  return { w: h * p.ar, h };
};

// 肩の位置（世界）。side＝画面の左 -1／右 1。mir＝絵が左右逆の人（右に立つ c）
export const shoulderX = (m: PersonMeta, side: number, mir: boolean) => (mir ? (side < 0 ? -m.shR : -m.shL) : side < 0 ? m.shL : m.shR);
// 元の絵の腕を切る線（肩の点か、腕の内がわの端の、内がわの方）
export const cutX = (m: PersonMeta, side: number, mir: boolean) => (mir ? (side < 0 ? -m.cutR : -m.cutL) : side < 0 ? m.cutL : m.cutR);
export const HAIR_DROP = 0.12; // 髪の先に合わせて肩を下げる上限
const hairEnd = (m: PersonMeta, side: number, mir: boolean) => Math.min(HAIR_DROP - 0.03, ((mir ? -side : side) < 0 ? m.hairL : m.hairR) ?? -1);
const shoulder = (m: PersonMeta, hd: HeadSpec, side: number, mir: boolean): Pt => [hd.x + shoulderX(m, side, mir) * hd.w, hd.y + m.shY * hd.w];
// 腕：肩から手へ、ひじを外と下へ張る。bow＝ひじの張り（px・外向き）、sag＝ひじの下がり（px）
// drop＝肩の点を下げる量（頭の幅の倍）。腕を体の前へ出す時、肩の丸がほおやあごに重ならないように
const armTo = (
  who: ArmPose["who"], m: PersonMeta, hd: HeadSpec, side: number, hand: Hand, bow: number, sag: number, layer: ArmPose["layer"], wrist: Pt, drop = 0,
): ArmPose => {
  const s0 = shoulder(m, hd, side, who === "c");
  const hair = hairEnd(m, side, who === "c");
  const low = Math.max(drop, hair + 0.03, 0);
  // 体の後ろへ描く腕は、肩の丸で切り口を隠せない → 線を上げて、元の肩の角を残さない（髪が下りている人は、髪の先まで）
  const cut = m.shY + Math.max(low - (layer === "behind" ? 0.08 : 0.03), hair);
  const s: Pt = [s0[0], s0[1] + low * hd.w];
  const e: Pt = [(s[0] + wrist[0]) / 2 + side * bow, Math.max(s[1], wrist[1]) + sag];
  return { who, side, s, e, h: wrist, w: hd.w * 0.185, hand, layer, cut };
};
// 服を胸の前で持つ腕：上腕を体の横に下ろし、ひじで折って、前腕を上へ立てる（手が肩と同じ高さに来るので、曲線1本だと輪がつぶれて、ひじが玉に見えた＝ep100 の検品 No.2）
const FOLD_EL: Pt = [0.22, 0.28]; // ひじ：肩から外へ・下へ（頭の幅の倍）。外 0.1 は腕が棒2本・0.28 は翼に見えた（3案を並べて決めた）
const foldArm = (m: PersonMeta, hd: HeadSpec, side: number, hand: Hand, wrist: Pt): ArmPose => {
  const q = armTo("a", m, hd, side, hand, 0, 0, "behind", wrist); // 上腕は体の後ろに描く＝切り口も「後ろ」の決まりで
  return { ...q, layer: "front", e: [q.s[0] + side * hd.w * FOLD_EL[0], q.s[1] + hd.w * FOLD_EL[1]], fold: true };
};
// 指さす手：位置・向き・ひじの張りと下がり・手首までの長さ。向きは、手前の人の頭のてっぺんへ（ななめ下 42度）。
// 　104（ほぼ真横）の時は、指の線が相手の頭の上を 130〜180px 通りすぎて「だれを指しているか」が弱かった（ep105〜ep109 の検品で続けて出た）。140 は手首が折れて見える
const YUBI = { x: 794, y: 1030, rot: 132, bow: 40, sag: 10, wrist: 66 };
const YUBI_DIR = ((YUBI.rot - 90) * Math.PI) / 180; // 指の線の向き（絵は指が真上を向いている）＝突く動き・当たりの線も、この向き
// 指の先（絵 yubisashi1.png を左右に返した形の実測：手の中心から、横に高さの 0.159・上に 0.475）。描画・門番・当たりの線が同じ点を使う
export const yubiTip = (h: Hand): Pt => {
  const th = (h.rot * Math.PI) / 180, X = 0.159 * h.size * (h.flip ? -1 : 1), Y = -0.475 * h.size;
  return [h.x + X * Math.cos(th) - Y * Math.sin(th), h.y + X * Math.sin(th) + Y * Math.cos(th)];
};
// 元の絵の腕を、手の高さから下だけ消す（描き足した手の下に、もう1本の前腕が残る＝No.11）
export type ArmCut = { who: ArmPose["who"]; side: number; cut: number };
const MOTSU_DAI = 1700; // 物を両手で持つ人の手前の台（腕を描き足した体は、下が細い柱に見える＝No.1）
// 物を両手で持つ、ひじで折った腕の、ひじの高さ。手の 140px 下だけで決めていた時は、小さい物・高く持つ物で、ひじの丸い端が画面の中に出て、そでがちぎれて見えた
//   （ep107・ep109 の制作が、物の大きさや台で1つずつよけていた）→ いつも画面の外（台があれば台の後ろ）まで下げる。はしが見えない線＝画面の下 1920 −腕の太さの半分 48 ＋弾みの分 40
const HIJI_Y = 1912;
const MIRU_TOP = 768; // 壁の物の上の端（寄りきっても字幕の下に収まる高さ）
// 見る場面（miru）の、カメラの回り込み（1コマの px と、行き着く所）。壁と物はいっしょに・手前の後ろ姿は速く、同じ向きへ流す＝見ている物が、だんだんよく見える
//   前は、壁が止まったまま寄るだけ＝顔の写らないカットの中で動きがいちばん小さく（2.1〜3.5・線 3.6）、ep103 は採点の N9 を割って本番を焼き直した
//   kabe の幅は、壁の絵の余り（k＝1.24倍＝左右 130px。前の回の表は 1.16倍のまま）の中。haru（手が物に付く）は、腕がのびないように、壁との差を小さく
export const MIRU_NAGARE = { kabe0: 50, kabe: 3.5, kabeEnd: -100, hito0: 24, hito: 5.8, hitoEnd: -235, haru: 1.2, haru0: 90, haruEnd: -40, k: 1.24 };
export const miruKabe = (s: SceneIn, f: number): number => { // 壁と物の横のずれ（px・画面の向き＝左右の入れ替えのあと）
  if (s.kind !== "miru" || !s.nagare) return 0;
  const M = MIRU_NAGARE; // 手で貼る時は右へ 50px ほど寄せて始める＝衝撃の行の赤い「!!」（左上に固定）が、貼る手にかぶりにくい
  return (s.flip ? -1 : 1) * Math.max(s.haru ? M.haruEnd : M.kabeEnd, (s.haru ? M.haru0 : M.kabe0) - f * M.kabe);
};
// watasu の腕は体の前に描く＝肩の丸が、肩の外へ出っぱって見えた（ep106 L20・どの回も）。付け根を体の内がわへ・その分だけ元の腕も高い所で切る（頭の幅の倍）。
// 0.05・0.05・0.07・0.09 の4通りを6つの回で並べて決めた：0.07 から上は、元のそでの角や、長い髪の先が切れて見える
const WATASU_UCHI = 0.05;
// 下げたままの腕（使わない腕）の、肩の点から手首まで（頭の幅の倍）と、手の長さ（腕の太さの倍・頭の幅の倍の下限と上限）。描くのは SceneV4.tsx の HangHands
export const TE_Y = 0.84; // いらすとやの全身の絵の実測（上腕 .44＋前腕 .40）
export const TE_K = 2.3, TE_MIN = 0.2, TE_MAX = 0.3; // 全身の絵の手は .27
const TE_AKI = 64; // 渡したあとに引く手の下のはしと、下げた手のそで口のあいだに、あけておく px
const TE_AGE = 120; // そのために、引く手を上げてよい px の上限
const WATASU_SUM = 996; // watasu の2人の x の和。左右を入れ替えても、右の人がボタンの列（x940）に入らない
const NONE: PersonMeta = {
  skin: "#ffc89d", sleeve: "#888888", cuff: "#666666", bare: false, shY: 0.72, shL: -0.25, shR: 0.25, cutL: -0.25, cutR: 0.25, grip: "", back: "",
  backHead: { x: 0.5, y: 0.33, w: 0.75, ar: 0.75 },
};

const pose0 = (s: SceneIn, f0: number, dur: number): ScenePose => {
  const f = f0;
  const near = (s.dir ?? 1) * Math.max(-30, 26 - f * 1.1); // 手前の後ろ姿だけ、背景と逆へ流す（px）
  const fi = s.now ? 99 : f; // 入りの動き（持ち上げ・滑り込み）だけの時計
  const pm = (k?: string) => (k && s.people[k]) || NONE;
  const out: ScenePose = { arms: [], aRecoil: 0, hit: -1, bTremble: 0, focus: [W / 2, 1180] };
  const place = (p: SceneProp, w: number, h: number, x: number, y: number, rot = 0, sc = 1): PropPose =>
    ({ img: p.img, x, y, w, h, rot: rot + (p.rot ?? 0), sc, photo: p.photo, card: p.card, ...(p.koma ? { koma: p.koma, loop: p.loop } : {}) });
  // 台の上に置く：寝かせた物は天面の真ん中・立てる物は天面の奥寄りに足を付ける
  const onDai = (p: SceneProp, w: number, h: number, x: number, dy: number, up = 0, rot = 0): PropPose =>
    p.tate ? place(p, w, h, x, dy + DAI_TOP * 0.45 - h / 2 - up, rot)
      : { ...place(p, w, h, x, dy + DAI_TOP * 0.52 - up, rot), lay: LAY_DEG * (1 - Math.min(1, up / 90) * 0.5) };

  if (s.kind === "motsu") {
    // 両手で持つ。f0〜7 で下から持ち上げ、t で画面へ突き出す
    const a: HeadSpec = { x: W / 2, y: 985, w: 560 };
    out.a = a;
    if (s.dai) out.daiY = MOTSU_DAI;
    if (s.prop) {
      const b = fit(s.prop, 640, 500);
      // 行きすぎは3割だけ（約9px）。7%（約30px）のままだと、飛び出した直後の5コマだけ、どなる口の下3割を隠した（ep101 L19 f1093〜1097）
      const up = 1 - outBack(ramp(fi, 0, 8)), lift = up < 0 ? up * 0.3 : up;
      const push = s.t === undefined ? 0 : outBack(ramp(f, s.t, s.t + 5));
      const sc = 1 + 0.16 * push;
      // 服は、えり元が見えるだけあごから離す。札・紙は、突き出しても上の端を上げない（真ん中を軸に大きくしたら、どなる口の下3割を隠した＝ep101 L19）
      const y = (s.prop.ue ? 1328 + b.h / 2 : 1292 + (b.h * sc) / 2) + lift * 420 + push * 18;
      const rot = Math.sin(f / 5) * 1.6;
      // 服（ue）は、つかむ高さの布のふちを体の真ん中にそろえる＝左右の手が同じ深さで掛かる（絵の余白が左右でちがう＝No.3）
      const gl = s.prop.ue ? s.prop.gl ?? 0.08 : 0, gr = s.prop.ue ? s.prop.gr ?? 0.92 : 1;
      const half = ((gr - gl) / 2) * b.w * sc;
      out.prop = place(s.prop, b.w, b.h, W / 2 - ((gl + gr) / 2 - 0.5) * b.w * sc, y, rot, sc);
      const hs = a.w * 0.3;
      // 服（ue）＝肩のあたりをつかむ。札・紙＝下の角を、指先だけ掛けて持つ（字を隠さない）
      // 肩より広い紙は、腕が紙に隠れて手だけが宙に浮く → 下の角を、下から立てた前腕で持つ
      // 突き出した時の幅で決める（途中で持ち方が変わらないように）
      const big = s.t === undefined ? 1 : 1.16;
      const wide = !s.prop.ue && (b.w / 2) * big > a.w * 0.42;
      // つかむ高さ（絵の上から）。縦に長い物は、寄りきっても手が画面の下へ出ない所まで上げる。台がある時は、台のふちで手が切れない所まで上げる（指の先だけがのぞいた）
      const row = Math.min(wide ? 0.92 : 0.8, ((s.dai ? MOTSU_DAI - hs * 0.4 - (s.t === undefined ? 0 : 18) : 1804) - 1292) / (b.h * big));
      for (const side of [-1, 1]) {
        const gp: Pt = (side < 0 ? s.prop.hl : s.prop.hr) ?? [side < 0 ? 0 : 1, row]; // 掛ける所（絵の左上からの割合）
        const edge = s.prop.ue ? side * half : (gp[0] - 0.5) * b.w * sc;
        const gx = W / 2 + edge + side * hs * (wide ? 0.06 : 0.16); // 指先が、ふちから手の大きさの2割だけ内へ
        const gy = y + (s.prop.ue ? -0.25 : gp[1] - 0.5) * b.h * sc;
        const hand: Hand = { kind: "grip", x: gx, y: gy, size: hs, rot: 0, flip: side > 0 };
        // 手首は手の絵の中へ（外だと、そで口の角や肌色の玉が手の外に出る＝No.12・No.19）
        if (s.prop.ue) out.arms.push(foldArm(pm(s.a), a, side, hand, [gx + side * hs * 0.1, gy + 14]));
        else if (wide) out.arms.push({ ...foldArm(pm(s.a), a, side, hand, [gx + side * hs * 0.08, gy + 14]), e: [gx + side * hs * 0.14, Math.max(gy + a.w * 0.25, s.dai ? MOTSU_DAI : HIJI_Y)] });
        else out.arms.push(armTo("a", pm(s.a), a, side, hand, 10, 20, "front", [gx + side * hs * 0.06, gy - 12])); // +4 では、そでのふちの線が手の下に 10px のぞいた（ふちの線のある服・ep109 L14）
      }
      if (s.t !== undefined && f >= s.t) out.hit = f - s.t;
    }
    out.focus = [W / 2, 1160];
  } else if (s.kind === "kata") {
    // 相手の肩ごし。a＝奥で顔が見える人、b＝手前の後ろ頭（右下）
    const a: HeadSpec = { x: 385, y: 985, w: 540 };
    out.a = a;
    if (s.b) out.b = { x: 960 + near, y: 1490, w: 610 };
    if (s.dai || s.daiProp) out.daiY = 1560;
    if (s.daiProp) {
      const b = fit(s.daiProp, 420, 300);
      out.daiProp = onDai(s.daiProp, b.w, b.h, 330, 1560);
    }
    if (s.yubi) {
      // 指を突きつける：つつく。手は a の耳の横・指先は b の頭の上（後ろ頭に隠れない高さ）
      const t0 = s.t ?? 3;
      const inn = outBack(ramp(f, t0 - 3, t0 + 3));
      const jab = (k: number) => Math.max(0, Math.sin(Math.PI * ramp(f, t0 + k, t0 + k + 7)));
      const j = Math.max(jab(4), jab(14), jab(24));
      const x = lerp(600, YUBI.x, inn) + j * 39 * Math.cos(YUBI_DIR);
      const y = lerp(1400, YUBI.y, inn) + j * 39 * Math.sin(YUBI_DIR);
      // 回したあと、人さし指がいちばん上に来る向き（反対だと、こぶしの下から指が出て「親指を下に向けた手」に見える＝No.5）。絵の返しは SceneV4 の HandImg
      const hand: Hand = { kind: "yubi", x, y, size: 232, rot: YUBI.rot, flip: true };
      const th = (YUBI.rot * Math.PI) / 180;
      out.arms.push(armTo("a", pm(s.a), a, 1, hand, YUBI.bow, YUBI.sag, "behind", [x - Math.sin(th) * YUBI.wrist, y + Math.cos(th) * YUBI.wrist]));
      if (f >= t0 + 7) out.hit = f - (t0 + 7);
      const tip = yubiTip({ ...hand, x: YUBI.x, y: YUBI.y });
      out.hitAt = [tip[0] - 18 * Math.cos(YUBI_DIR), tip[1] - 18 * Math.sin(YUBI_DIR)]; // 指の先の少し手前＝線が指の先から広がる
      out.hitDir = YUBI_DIR;
    }
    out.bTremble = s.yubi ? 3 : 0;
    out.focus = [470, 1090];
  } else if (s.kind === "miseru") {
    // b（手前・左下の後ろ姿）が、物を a に突きつける。a はのけぞる
    if (s.a) out.a = { x: 690, y: 955, w: 500 };
    out.b = { x: 78 + near, y: 1480, w: 570 };
    if (s.dai) out.daiY = 1590;
    if (s.prop) {
      const ph = s.prop.photo ? PHOTO_PAD * 2 : 0;
      const b = s.a ? fit(s.prop, 600, 430) : fit(s.prop, 660 - ph, 700 - ph);
      const t0 = s.t ?? 1;
      const p = s.shizuka ? easeOut(ramp(fi, t0, t0 + 13)) : outBack(ramp(fi, t0, t0 + 7));
      const x1 = s.a ? 694 : 640;
      const y1 = s.a ? 1452 : 1130;
      const x = lerp(x1 - 420, x1, p);
      const y = lerp(y1 + 430, y1, Math.min(1, p)); // 行きすぎは横だけ。上へも行きすぎると、札の下から相手のそで口（手なし）がのぞいた（ep102 L22 f1413〜1416）
      const rot = lerp(s.shizuka ? -8 : -22, s.prop.ue ? 0 : 3, p) + Math.sin(f / (s.shizuka ? 9 : 6)) * 1.2;
      out.prop = place(s.prop, b.w, b.h, x, y, rot);
      // 左下の角を下から持つ（字を隠さない）。服や掛けた物（ue）は上のふちを持つ。角に絵が無くて手が離れて見える物だけ、絵のある所（hl）を持つ（ep103 の斜めの札束）
      const hs = 180;
      const gp: Pt = (!s.prop.ue && s.prop.hl) || [0, 1]; // 掛ける所（絵の左上からの割合）
      const gx = x + (gp[0] - 0.5) * (b.w + ph) + hs * (s.prop.ue ? 0.55 : 0.3);
      const gy = s.prop.ue ? y - b.h / 2 + 30 : y + (gp[1] - 0.5) * (b.h + ph) - 6;
      const hand: Hand = { kind: "grip", x: gx, y: gy, size: hs, rot: s.prop.ue ? 0 : -38, flip: false };
      out.arms.push(armTo("b", pm(s.b), out.b, 1, hand, 10, -40, "behind", [gx - hs * 0.32, gy + 34]));
      if (f >= t0 + 5 && !s.shizuka) {
        out.hit = f - (t0 + 5);
        out.hitAt = [x, y];
      }
      if (s.a && !s.shizuka) out.aRecoil = easeOut(ramp(f, t0 + 4, t0 + 9));
    }
    out.focus = [650, 1160];
  } else if (s.kind === "miru") {
    // b（後ろ姿）が、壁の貼り紙や建物を見る。貼る（haru）ときは b の手が物の端に付く
    const kabe = miruKabe({ ...s, flip: false }, f), M = MIRU_NAGARE;
    const hito = !s.nagare ? near : s.haru ? kabe - f * M.haru : Math.max(M.hitoEnd, M.hito0 - f * M.hito);
    out.b = { x: 240 + hito, y: 1430, w: 540 };
    if (s.prop) {
      const b = fit(s.prop, 620, 740);
      const slap = s.shizuka ? 1 : outBack(ramp(fi, 0, 5)); // 静かに見る（shizuka）＝貼り付く動きと、当たりの黄色い線を出さない（「しーん」の場面に合わなかった＝ep110）
      const px = 660 + kabe;
      out.prop = place(s.prop, b.w, b.h, px, MIRU_TOP + b.h / 2, lerp(-9, 0, slap), lerp(1.35, 1, slap));
      if (f >= 4 && !s.shizuka) {
        out.hit = f - 4;
        out.hitAt = [px, MIRU_TOP + b.h / 2];
      }
      if (s.haru) {
        const hs = 176;
        const gx = px - b.w / 2 + 8; // 左上のテープを押さえる＝見出しの字（左の端から 60px〜）に手を掛けない
        const gy = MIRU_TOP + 80;
        out.arms.push(armTo("b", pm(s.b), out.b, 1, { kind: "grip", x: gx, y: gy, size: hs, rot: -18, flip: false }, 40, -40, "behind", [gx - hs * 0.3, gy + 40]));
      }
    }
    out.bTremble = s.haru ? 0 : 4;
    out.focus = [620, 1050];
  } else if (s.kind === "dai") {
    // 台ごし。a は台の向こう・物は台の上。叩く（tataku）と物が跳ねる
    const a: HeadSpec = { x: W / 2, y: 960, w: 560 };
    out.a = a;
    out.daiY = 1590;
    const t0 = s.t ?? 6;
    const down = s.tataku ? easeIn(ramp(f, t0, t0 + 3)) : 1;
    const since = f - (t0 + 3);
    const jolt = s.tataku && since >= 0 && since < 9 ? Math.sin((since / 9) * Math.PI) : 0;
    if (s.prop) {
      const b = fit(s.prop, 430, 330);
      out.prop = onDai(s.prop, b.w, b.h, W / 2, 1590, jolt * 80, jolt * 7);
    }
    if (s.tataku) {
      for (const side of [-1, 1]) {
        // 両手を台につく：指は手前（下）へ。振り上げた手は肩の横
        const x = W / 2 + side * lerp(300, 322, down);
        const y = lerp(1230, 1668, down);
        const hand: Hand = { kind: "grip", x, y, size: 190, rot: side < 0 ? 90 : -90, flip: side > 0 };
        // 振り下ろす途中は、腕が横を向く＝そで口が縦になって、手の上に黒い角がはみ出した（ep101 f490）→ 途中だけ、手首を手の真ん中へ
        out.arms.push(armTo("a", pm(s.a), a, side, hand, lerp(150, 96, down), lerp(120, -90, down), "behind", [x + side * 2, y - 62 + 46 * Math.sin(Math.PI * down)]));
      }
      if (since >= 0) out.hit = since;
      out.hitAt = [W / 2, 1660];
    }
    out.focus = [W / 2, 1140];
  } else if (s.kind === "suteru") {
    // 片手でつまんだ物を、ごみ箱の上でぶらさげる。t で落とす
    const a: HeadSpec = { x: 345, y: 985, w: 540 };
    out.a = a;
    out.bin = { x: 775, y: 1500, w: 520, h: 620 };
    if (s.prop) {
      const b = fit(s.prop, 400, 440);
      const t0 = s.t ?? Math.round(dur * 0.62);
      const inn = outBack(ramp(fi, 0, 7));
      const drop = s.tomeru ? 0 : easeIn(ramp(f, t0, t0 + 8));
      const dip = s.tomeru ? outBack(ramp(f, t0, t0 + 5)) * 120 : 0; // ごみ箱へ突っこむ寸前で止める
      const x = 775;
      const y0 = lerp(1100, 1330, inn);
      const swing = Math.sin(f / 4) * 6 * (1 - drop);
      out.prop = place(s.prop, b.w, b.h, x + swing * 3, y0 + dip + drop * 620, 6 + swing);
      const hs = 184;
      const hy = y0 + dip - b.h / 2 + 24 - drop * 50;
      out.arms.push(armTo("a", pm(s.a), a, 1, { kind: "grip", x: x + 4, y: hy, size: hs, rot: 72, flip: false }, 60, 60, "behind", [x - 22, hy - 20]));
      if (f >= t0 + 6 && !s.tomeru) out.hit = f - (t0 + 6);
      out.hitAt = [775, 1530];
    }
    out.focus = [540, 1160];
  } else if (s.kind === "watasu") {
    // 左の a から右の c へ、物が渡る
    out.a = { x: 262, y: 975, w: 424 };
    out.c = { x: WATASU_SUM - 262, y: 975, w: 424 };
    if (s.dai) out.daiY = 1640;
    if (s.prop) {
      const b = fit(s.prop, 360, 360);
      const t0 = s.t ?? dur * 0.22; // 渡し始め（長い行は t で後ろへ）
      const p = easeOut(ramp(f, t0, t0 + 9));
      const x = lerp(400, 680, p);
      const y = 1440 - Math.sin(Math.PI * p) * 40 + Math.sin(f / 6) * 5;
      out.prop = place(s.prop, b.w, b.h, x, y, lerp(-6, 5, p));
      const hs = 150;
      // 手を掛ける所（tools/scene_v4.py の _give が絵から測る）。真ん中の高さだと、のれん・札の字を隠し、皿でなく上の菓子をつかんで見えた
      const th = (out.prop.rot * Math.PI) / 180;
      const at = (q: Pt): Pt => {
        const u = (q[0] - 0.5) * b.w, v = (q[1] - 0.5) * b.h;
        return [x + u * Math.cos(th) - v * Math.sin(th), y + u * Math.sin(th) + v * Math.cos(th)];
      };
      const gl = at(s.prop.hl ?? [0, 0.5]), gr = at(s.prop.hr ?? [1, 0.5]);
      const lx = gl[0] + hs * 0.1 - easeOut(ramp(f, t0 + 9, t0 + 17)) * 90;
      const rx = gr[0] - hs * 0.1 + (1 - easeOut(ramp(f, t0 - 6, t0))) * 70;
      // 手は、はじめから終わりまで、相手から遠い側（外がわ）の腕1本で出す。自分の体の前を通して、相手の方へ伸ばす。
      // 手が体の前にある間は外がわ・離れたら内がわ、と持ち替えていた時は、腕の付け根が1コマで反対の肩へ飛んだ（ep101 L24 f1372→1373 ほか3場面）。
      // 内がわの腕だけにすると、体の後ろを通って見えなくなり、手だけが浮く（ep101 No.13・ep102 L21）。使わない内がわの腕は、下げたまま
      // 手首は手の絵の中へ（外だと、肌の角がとげに見える）
      const give = (who: "a" | "c", hd: HeadSpec, side: number, gx: number, gy: number, wx: number) => {
        const q = armTo(who, pm(s[who]), hd, -side, { kind: "grip", x: gx, y: gy, size: hs, rot: 0, flip: side < 0 }, 46, -10, "front", [wx, gy], 0.04);
        const uchi = side * WATASU_UCHI * hd.w;
        out.arms.push({ ...q, s: [q.s[0] + uchi, q.s[1]], e: [q.e[0] + uchi / 2, q.e[1]], cut: q.cut - WATASU_UCHI, rim: true });
      };
      // 渡したあとに引いた手が、自分の下げた手の真上へ来て、手が上下に2つくっついて見えた（ep107 L05 の検品 No.2）→ 近い時だけ、引きながら上へも逃がす。
      // 台がある場面は、下げた手が台の後ろ＝見えないので、そのまま
      const ma = pm(s.a), sageru = !s.dai && !!(ma.udeL || ma.udeR);
      const sagari = out.a.y + (ma.shY + TE_Y) * out.a.w; // 下げた手のそで口の高さ
      const age = sageru ? easeOut(ramp(f, t0 + 9, t0 + 17)) * Math.min(TE_AGE, Math.max(0, gl[1] + 4 + hs * 0.387 + TE_AKI - sagari)) : 0;
      give("a", out.a, 1, lx, gl[1] + 4 - age, lx - hs * 0.1);
      give("c", out.c, -1, rx, gr[1] + 4, rx + hs * 0.1);
    }
    out.focus = [W / 2, 1140];
  } else {
    // narabu：a と、全身の物（着た人・家など）が並ぶ
    //   dai＝手前に台。足もとが台にかくれるので、全身の人を大きくして、となりの人と頭の大きさをそろえられる（ep109 の、おまわりさんと世話役）
    out.a = s.dai ? { x: 300, y: 1040, w: 500 } : { x: 318, y: 1175, w: 560 }; // 手前に大きく＝手の無いそでが下まで伸びる所を短く（No.8）
    if (s.dai) out.daiY = NARABU_DAI;
    if (s.prop) {
      const b = s.dai ? fit(s.prop, 580, 1500) : fit(s.prop, 470, 960);
      const inn = outBack(ramp(fi, 1, 8));
      const hop = -Math.abs(Math.sin((f * Math.PI * 1.6) / 30)) * 16;
      const cy = s.dai ? 780 + b.h / 2 : 1862 - b.h / 2; // 台がある時は、頭の上を a とそろえる
      out.prop = place(s.prop, b.w, b.h, 780, cy + (1 - inn) * 700 + hop, Math.sin(f / 7) * 1.6);
    }
    out.focus = [560, 1200];
  }
  return out;
};

// 左右を入れ替える：位置は W−x・手は裏返す・物の絵は裏返さない（字が逆さにならない）
const mirror = (p: ScenePose, sum = W): ScenePose => {
  const mx = (pt: Pt): Pt => [sum - pt[0], pt[1]];
  const hd = (h?: HeadSpec) => (h ? { ...h, x: sum - h.x } : undefined);
  const pr = (q?: PropPose) => (q ? { ...q, x: sum - q.x, rot: -q.rot } : undefined);
  return {
    ...p, a: hd(p.a), b: hd(p.b), c: hd(p.c), prop: pr(p.prop), daiProp: pr(p.daiProp),
    arms: p.arms.map((m) => ({ ...m, side: -m.side, s: mx(m.s), e: mx(m.e), h: mx(m.h), hand: { ...m.hand, x: sum - m.hand.x, rot: -m.hand.rot, flip: !m.hand.flip } })),
    bin: p.bin ? { ...p.bin, x: sum - p.bin.x } : undefined, hitAt: p.hitAt ? mx(p.hitAt) : undefined, hitDir: p.hitDir === undefined ? undefined : Math.PI - p.hitDir, focus: mx(p.focus), cuts: p.cuts?.map((c) => ({ ...c, side: -c.side })),
  };
};
// 物の絵は裏返さないので、つかむ所だけ先に左右を入れ替えておく
const swapGrip = (p?: SceneProp): SceneProp | undefined => p && ({
  ...p, gl: p.gr === undefined ? undefined : 1 - p.gr, gr: p.gl === undefined ? undefined : 1 - p.gl,
  hl: p.hr && [1 - p.hr[0], p.hr[1]], hr: p.hl && [1 - p.hl[0], p.hl[1]],
});
export const scenePose = (s: SceneIn, f: number, dur: number): ScenePose => (
  s.flip ? mirror(pose0({ ...s, prop: swapGrip(s.prop), dir: -(s.dir ?? 1) }, f, dur), s.kind === "watasu" ? WATASU_SUM : W) : pose0(s, f, dur));
// カメラの寄りの中心（0〜1）。動きが落ち着く6割の時刻の絵で決める＝描画と門番が同じ数を使う
export const sceneFocus = (s: SceneIn, dur: number): [number, number] => {
  const p = scenePose(s, Math.round(dur * 0.6), dur).focus;
  return [p[0] / W, p[1] / H];
};

// ---------- 動き（r5 の採点で N1・N2・N3・N8・N9 を割った＝人物を v3 の6割・背景をほぼ止めていた。r6 で直し） ----------
// 人物の弾みと傾きは v3 と同じ大きさ。体の外に描く腕は、肩の点をいっしょに動かす（SceneV4.tsx の rigMove）
export const SCENE_CALM = 1;
export const BACK_CALM = 0.8; // 後ろ姿の人（手前で大きく写るので少し小さく）
// 当たった瞬間の揺れ（px）：叩く・突きつける・貼る・落とす。7コマで消える。静かに見せる（shizuka）では揺らさない。字幕は揺れない
export const sceneShake = (p: ScenePose, s: SceneIn): [number, number] => {
  if (p.hit < 0 || p.hit >= 7 || s.shizuka) return [0, 0];
  const a = (s.kind === "dai" ? 22 : s.kind === "kata" ? 9 : 14) * (1 - p.hit / 7);
  return [Math.sin(p.hit * 2.4) * a * 0.6, Math.cos(p.hit * 2.4) * a];
};
export const HMAX = H;
