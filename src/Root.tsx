import React from "react";
import { Composition, Freeze, useCurrentFrame } from "remotion";
import { SukattoVideo, totalFrames, FPS } from "./SukattoVideo";
import { BannerLabV2 } from "./ShortV2";
import { SukattoShortEntryV3 } from "./ShortV3";
import { DEMO_CUTS } from "./demoCuts";

// 手元の試し焼き（tools/see.mjs）だけに使う入口：i 番目のコマに、動画の koma[i] コマ目の絵を出す＝飛び飛びのコマを、頁を開いたまま続けて焼ける
//   尺は元の動画と同じにしておく（絵の側が尺を見ても、同じ絵になる）。焼くのは頭から koma の数だけ
const Tobi: React.FC<React.ComponentProps<typeof SukattoShortEntryV3> & { koma: number[] }> = ({ koma, ...rest }) => {
  const i = useCurrentFrame();
  return <Freeze frame={koma[Math.min(i, koma.length - 1)] ?? 0}><SukattoShortEntryV3 {...rest} /></Freeze>;
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      {/* デモ・動作確認用 */}
      <Composition
        id="SukattoDemo"
        component={SukattoVideo}
        durationInFrames={totalFrames(DEMO_CUTS)}
        fps={FPS}
        width={1920}
        height={1080}
        defaultProps={{ cuts: DEMO_CUTS }}
      />
      {/* 本番用: --props=episodes/<slug>/cuts.json で話数データを注入。尺はcutsから自動算出 */}
      <Composition
        id="Sukatto"
        component={SukattoVideo}
        durationInFrames={totalFrames(DEMO_CUTS)}
        fps={FPS}
        width={1920}
        height={1080}
        defaultProps={{ cuts: DEMO_CUTS }}
        calculateMetadata={({ props }) => ({
          durationInFrames: totalFrames(props.cuts),
        })}
      />
      {/* 縦型ショート（紙芝居型）: --props=episodes/shorts/<id>/cuts.json
          入口で切り替え：cuts.json に "style":"v2" がある回だけ src/ShortV2.tsx の新しい型（2026-11-13 ④）。
          無い回は今の SukattoShort のまま。"style":"v3" の回は src/ShortV3.tsx（改善①・2026-11-27）＝入口は v3 の分かれ目を1段かぶせただけ */}
      <Composition
        id="SukattoShort"
        component={SukattoShortEntryV3}
        durationInFrames={totalFrames(DEMO_CUTS)}
        fps={FPS}
        width={1080}
        height={1920}
        defaultProps={{ cuts: DEMO_CUTS, banner: { series: "スカッとスレ", episode: "サンプル", glow: "gold" } }}
        calculateMetadata={({ props }) => ({
          durationInFrames: totalFrames(props.cuts),
        })}
      />
      <Composition
        id="SukattoTobi"
        component={Tobi}
        durationInFrames={totalFrames(DEMO_CUTS)}
        fps={FPS}
        width={1080}
        height={1920}
        defaultProps={{ cuts: DEMO_CUTS, banner: { series: "スカッとスレ", episode: "サンプル", glow: "gold" }, koma: [0] }}
        calculateMetadata={({ props }) => ({
          durationInFrames: totalFrames(props.cuts),
        })}
      />
      {/* v2 の帯の見比べ（still 1枚に型を縦に並べる・2026-11-13 ⑥）。動画の焼きには使わない */}
      <Composition
        id="BannerLabV2"
        component={BannerLabV2}
        durationInFrames={1}
        fps={FPS}
        width={1080}
        height={2000}
        defaultProps={{}}
      />
    </>
  );
};
