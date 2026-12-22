import React from "react";
import { AbsoluteFill, Audio, Freeze, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
import { T, scene, wordAt } from "./timing";
import { C } from "./theme";
import { Captions } from "./ui/Captions";
import { Grain } from "./ui/Grain";
import { clamp } from "./ui/motion";
import { Open, Problem, Turn, How, War, Issue, Agents, Audit, Close } from "./scenes/Scenes";

const SCENES: Record<string, React.FC> = { open: Open, problem: Problem, turn: Turn, how: How, war: War, issue: Issue, agents: Agents, audit: Audit, close: Close };
const OVERLAP = 10;

const SceneIn: React.FC<{ S: React.FC; first: boolean }> = ({ S, first }) => {
  const f = useCurrentFrame();
  if (first) return <S />;
  const p = interpolate(f, [0, OVERLAP], [0, 1], { ...clamp, easing: (t) => 1 - Math.pow(1 - t, 3) });
  const body = f < OVERLAP ? <Freeze frame={0}><S /></Freeze> : <Sequence from={OVERLAP} layout="none"><S /></Sequence>;
  return <AbsoluteFill style={{ opacity: p, transform: `scale(${1.03 - 0.03 * p})`, filter: p < 1 ? `blur(${(1 - p) * 10}px)` : undefined }}>{body}</AbsoluteFill>;
};

const LINES = T.scenes.flatMap((s) => s.lines.map((l) => [l.startFrame, l.words[l.words.length - 1].end] as const));
const DUCK: number[] = (() => {
  const v = new Array<number>(T.totalFrames + 1).fill(0);
  for (let f = 0; f <= T.totalFrames; f++) {
    let d = 0;
    for (const [a, b] of LINES) d = Math.max(d, interpolate(f, [a - 10, a, b, b + 14], [0, 1, 1, 0], clamp));
    v[f] = d;
  }
  return v;
})();
const musicVolume = (f: number) => {
  const end = T.totalFrames;
  return (0.17 - 0.115 * DUCK[Math.min(end, Math.max(0, f))]) * interpolate(f, [0, 12], [0, 1], clamp) * interpolate(f, [end - 50, end], [1, 0], clamp);
};

interface Fx { file: string; at: number; vol: number; dur?: number }
function effects(): Fx[] {
  const sc = (id: string) => scene(id).from;
  const w = (id: string, word: string, n = 0) => wordAt(id, word, n);
  const fx: Fx[] = [
    { file: "pop", at: w("open", "matrix") - 4, vol: 0.26 },
    { file: "chime", at: w("open", "test.") + 6, vol: 0.24 },
    { file: "whoosh", at: sc("problem") - 8, vol: 0.28 },
    { file: "tick", at: w("problem", "one", 0) - 2, vol: 0.3 },
    { file: "tick", at: w("problem", "one", 1) - 2, vol: 0.3 },
    { file: "whoosh", at: w("problem", "Jira") - 8, vol: 0.22 },
    { file: "pop", at: w("problem", "Done.") - 4, vol: 0.26 },
    { file: "stamp", at: w("problem", "evidence") - 2, vol: 0.5 },
    { file: "tick", at: w("problem", "ten") - 2, vol: 0.32 },
    { file: "riser", at: sc("turn") - 80, vol: 0.32 },
    { file: "impact", at: sc("turn") + 2, vol: 0.5 },
    { file: "chime", at: w("turn", "counting.") + 10, vol: 0.26 },
    { file: "whoosh", at: sc("how") - 8, vol: 0.28 },
    { file: "scan", at: w("how", "fingerprints") - 4, vol: 0.2 },
    { file: "pop", at: w("how", "Stories") - 4, vol: 0.26 },
    { file: "pop", at: w("how", "moment") - 4, vol: 0.28 },
    { file: "denied", at: w("how", "SUSPECT.") - 4, vol: 0.35 },
    { file: "lock", at: w("how", "records") - 4, vol: 0.35 },
    { file: "chime", at: w("how", "green.") - 4, vol: 0.3 },
    { file: "swoosh_up", at: sc("war") - 8, vol: 0.28 },
    { file: "click", at: w("war", "room.") + 4, vol: 0.36 },
    { file: "denied", at: w("war", "refused.") - 2, vol: 0.42 },
    { file: "pop", at: w("war", "Q") - 4, vol: 0.28 },
    { file: "pop", at: w("war", "suspect") - 4, vol: 0.28 },
    { file: "whoosh", at: w("war", "before") - 8, vol: 0.22 },
    { file: "whoosh", at: sc("issue") - 8, vol: 0.26 },
    { file: "denied", at: w("issue", "blocks") - 2, vol: 0.42 },
    { file: "typing", at: w("issue", "engineer") + 10, vol: 0.12, dur: 40 },
    { file: "click", at: w("issue", "signs") - 2, vol: 0.4 },
    { file: "chime", at: w("issue", "baseline.") + 6, vol: 0.32 },
    { file: "whoosh", at: sc("agents") - 8, vol: 0.26 },
    { file: "pop", at: w("agents", "Rovo.") - 4, vol: 0.28 },
    { file: "click", at: w("agents", "D") - 2, vol: 0.34 },
    { file: "denied", at: w("agents", "refused,") - 2, vol: 0.38 },
    { file: "whoosh", at: w("agents", "P") - 10, vol: 0.24 },
    { file: "lock", at: w("agents", "stop,") - 2, vol: 0.42 },
    { file: "whoosh", at: sc("audit") - 8, vol: 0.26 },
    { file: "tick", at: w("audit", "Every") + 4, vol: 0.24 },
    { file: "pop", at: w("audit", "dossier") - 4, vol: 0.26 },
    { file: "denied", at: w("audit", "Change") - 2, vol: 0.42 },
    { file: "whoosh", at: sc("close") - 8, vol: 0.28 },
    { file: "impact", at: sc("close") + 4, vol: 0.4 },
    { file: "chime", at: w("close", "permanent.") + 12, vol: 0.3 },
  ];
  return fx.filter((x) => x.at >= 0 && x.at < T.totalFrames);
}

export const Film: React.FC = () => {
  const hideCaptions = (f: number) => {
    const s = T.scenes.find((x) => f >= x.from && f < x.from + x.durationInFrames);
    return !s || ["turn", "close"].includes(s.id);
  };
  return (
    <AbsoluteFill style={{ background: C.deep }}>
      {T.scenes.map((s, i) => {
        const S = SCENES[s.id];
        const from = i === 0 ? s.from : s.from - OVERLAP;
        const dur = s.durationInFrames + (i === 0 ? 0 : OVERLAP);
        return S ? <Sequence key={s.id} from={from} durationInFrames={dur} name={s.id}><SceneIn S={S} first={i === 0} /></Sequence> : null;
      })}
      <Grain opacity={0.035} />
      <Captions hidden={hideCaptions} bottom={26} />
      <Audio src={staticFile("audio/music.mp3")} volume={musicVolume} />
      {T.scenes.flatMap((s) => s.lines).map((l, i) => (
        <Sequence key={`vo${i}`} from={l.startFrame} durationInFrames={l.durationFrames} name={`vo ${l.text.slice(0, 18)}`}>
          <Audio src={staticFile(l.file)} volume={1} />
        </Sequence>
      ))}
      {effects().map((x, i) => (
        <Sequence key={`fx${i}`} from={x.at} durationInFrames={x.dur ?? 120} name={`fx ${x.file}`}>
          <Audio src={staticFile(`audio/sfx/${x.file}.mp3`)} volume={x.vol} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
