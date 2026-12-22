import React from "react";
import { Composition, Still } from "remotion";
import { Film } from "./Film";
import { Thumb } from "./Thumb";
import { T } from "./timing";

export const Root: React.FC = () => (
  <>
    <Composition id="SuspectLink" component={Film} durationInFrames={T.totalFrames} fps={T.fps} width={1920} height={1080} />
    <Still id="Thumb" component={Thumb} width={1280} height={720} />
  </>
);
