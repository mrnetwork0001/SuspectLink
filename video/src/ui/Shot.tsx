import React from "react";
import { Img, interpolate, staticFile, useCurrentFrame } from "remotion";
import { clamp, soft } from "./motion";

/** A camera keyframe: at local frame `f`, centre the view on (cx, cy) of the 1920x1080 source at zoom z. */
export interface Cam { f: number; cx?: number; cy?: number; z?: number }

function camAt(f: number, cams: Cam[]) {
  const pts = cams.map((c) => ({ f: c.f, z: c.z ?? 1, cx: c.cx ?? 960, cy: c.cy ?? 540 }));
  if (!pts.length) return { z: 1, cx: 960, cy: 540 };
  if (f <= pts[0].f) return pts[0];
  for (let i = 1; i < pts.length; i++) {
    if (f <= pts[i].f) {
      const a = pts[i - 1], b = pts[i];
      const t = interpolate(f, [a.f, b.f], [0, 1], { ...clamp, easing: soft });
      return { z: a.z + (b.z - a.z) * t, cx: a.cx + (b.cx - a.cx) * t, cy: a.cy + (b.cy - a.cy) * t };
    }
  }
  return pts[pts.length - 1];
}

/**
 * A 1920x1080 still of the running app in a rounded window, with a camera that eases between
 * keyframes. `width` is the window's width on the 1920x1080 film canvas.
 */
export const Shot: React.FC<{
  src: string; width: number; left: number; top: number; cams?: Cam[];
  enter?: number; exit?: number; radius?: number; shadow?: string; border?: string; style?: React.CSSProperties;
  /** Optional chrome bar above the image. */ url?: string;
}> = ({ src, width, left, top, cams = [], enter = 0, exit, radius = 22, shadow = "0 40px 90px rgba(10,22,40,0.28)", border = "1px solid rgba(11,27,51,0.10)", style, url }) => {
  const f = useCurrentFrame();
  const bar = url ? 44 : 0;
  const vh = (width * 9) / 16;
  const k = width / 1920;
  const cam = camAt(f, cams);
  const s = k * cam.z;
  const tx = Math.min(0, Math.max(width - 1920 * s, width / 2 - cam.cx * s));
  const ty = Math.min(0, Math.max(vh - 1080 * s, vh / 2 - cam.cy * s));
  const p = interpolate(f, [enter, enter + 22], [0, 1], { ...clamp, easing: soft });
  const o = exit != null ? interpolate(f, [exit, exit + 14], [0, 1], { ...clamp, easing: soft }) : 0;
  return (
    <div style={{ position: "absolute", left, top, width, opacity: p * (1 - o), transform: `translateY(${(1 - p) * 46 - o * 30}px) scale(${1.03 - 0.03 * p})`, ...style }}>
      <div style={{ borderRadius: radius, overflow: "hidden", boxShadow: shadow, border, background: "#fff" }}>
        {url && (
          <div style={{ height: bar, display: "flex", alignItems: "center", gap: 8, padding: "0 18px", background: "#eef2f7", borderBottom: "1px solid rgba(11,27,51,0.08)" }}>
            {[0, 1, 2].map((i) => <span key={i} style={{ width: 11, height: 11, borderRadius: 6, background: "#c5cedb" }} />)}
            <span style={{ marginLeft: 12, fontFamily: "ui-monospace, Menlo, monospace", fontSize: 16, color: "#5b6b82" }}>{url}</span>
          </div>
        )}
        <div style={{ position: "relative", width, height: vh, overflow: "hidden", background: "#fff" }}>
          <Img src={staticFile(src)} style={{ position: "absolute", width: 1920 * s, height: 1080 * s, maxWidth: "none", left: tx, top: ty }} />
        </div>
      </div>
    </div>
  );
};
