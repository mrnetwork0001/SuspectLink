import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { scene, wordAt } from "../timing";
import { C, TONE, display, mono, sans, serif, type Tone } from "../theme";
import { clamp, expo, ramp, soft } from "../ui/motion";

/** Scene-local frame of a spoken word (first match). */
export const useCue = (id: string) => {
  const from = scene(id).from;
  return (word: string, n = 0) => wordAt(id, word, n) - from;
};

/** SuspectLink's surfaces: cool white with a blue glow (light), or the landing page's deep navy with a faint grid (dark). */
export const Fill: React.FC<{ tone: Tone; children?: React.ReactNode; glow?: [number, number] }> = ({ tone, children, glow = [76, 16] }) => {
  const f = useCurrentFrame();
  const drift = Math.sin(f / 90) * 3;
  if (tone === "light") {
    return (
      <AbsoluteFill style={{ background: "#f7f9fc" }}>
        <AbsoluteFill style={{ background: `radial-gradient(1100px 700px at ${glow[0] + drift}% ${glow[1]}%, rgba(56,139,255,0.16), transparent 65%), radial-gradient(900px 600px at ${8 - drift}% 92%, rgba(12,102,228,0.07), transparent 60%)` }} />
        <AbsoluteFill style={{ backgroundImage: "radial-gradient(rgba(11,27,51,0.06) 1px, transparent 1px)", backgroundSize: "28px 28px", opacity: 0.7 }} />
        {children}
      </AbsoluteFill>
    );
  }
  const bg = tone === "brand" ? `linear-gradient(135deg, #0c66e4 0%, #0a3f9c 60%, #082b6e)` : C.deep;
  return (
    <AbsoluteFill style={{ background: bg }}>
      <AbsoluteFill style={{ background: `radial-gradient(1000px 700px at ${glow[0] + drift}% ${glow[1]}%, rgba(56,139,255,${tone === "brand" ? 0.32 : 0.26}), transparent 65%), radial-gradient(800px 600px at ${10 - drift}% 95%, rgba(214,54,42,0.10), transparent 60%)` }} />
      <AbsoluteFill style={{ backgroundImage: "linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)", backgroundSize: "64px 64px", maskImage: "radial-gradient(ellipse at 50% 40%, black 30%, transparent 80%)" }} />
      {children}
    </AbsoluteFill>
  );
};

export const Kicker: React.FC<{ children: React.ReactNode; tone?: Tone; style?: React.CSSProperties }> = ({ children, tone = "light", style }) => (
  <div style={{ fontFamily: sans, fontSize: 20, fontWeight: 700, letterSpacing: "0.2em", textTransform: "uppercase", color: tone === "light" ? C.blue : "#7fb3ff", ...style }}>{children}</div>
);

export const In: React.FC<{ at: number; out?: number; y?: number; blur?: boolean; children: React.ReactNode; style?: React.CSSProperties }> = ({ at, out, y = 24, blur = true, children, style }) => {
  const f = useCurrentFrame();
  const p = ramp(f, at, at + 18);
  const o = out != null ? interpolate(f, [out, out + 12], [1, 0], clamp) : 1;
  return <div style={{ opacity: p * o, transform: `translateY(${(1 - p) * y}px)`, filter: blur && p < 1 ? `blur(${(1 - p) * 8}px)` : undefined, ...style }}>{children}</div>;
};

export const Card: React.FC<{ children: React.ReactNode; style?: React.CSSProperties; dark?: boolean }> = ({ children, style, dark }) => (
  <div style={{
    borderRadius: 26, padding: "26px 30px",
    background: dark ? "rgba(255,255,255,0.05)" : "#ffffff",
    boxShadow: dark ? "0 0 0 1px rgba(255,255,255,0.10)" : "0 0 0 1px rgba(11,27,51,0.07), 0 24px 60px rgba(10,22,40,0.10)",
    ...style,
  }}>{children}</div>
);

const STATUS: Record<string, [string, string, string]> = {
  VERIFIED: [C.greenSoft, C.green, "#a6e9cd"],
  SUSPECT: [C.redSoft, C.red, "#f5b8b2"],
  DRIFTED: [C.orangeSoft, C.orange, "#f3c4a2"],
  UNVERIFIED: [C.amberSoft, C.amber, "#ecd792"],
  dark: ["rgba(255,255,255,0.08)", "#b9d4ff", "rgba(255,255,255,0.16)"],
};
export const Status: React.FC<{ s: string; style?: React.CSSProperties | React.CSSProperties }> = ({ s, style }) => {
  const t = STATUS[s] ?? STATUS.dark;
  return <span style={{ display: "inline-flex", alignItems: "center", padding: "6px 14px", borderRadius: 8, background: t[0], color: t[1], fontFamily: mono, fontWeight: 700, fontSize: 19, letterSpacing: "0.02em", ...style }}>{s}</span>;
};

export const Pill: React.FC<{ children: React.ReactNode; tone?: "blue" | "red" | "green" | "dark"; style?: React.CSSProperties }> = ({ children, tone = "blue", style }) => {
  const t = { blue: [C.blueSoft, C.blue, "#bcd7ff"], red: [C.redSoft, C.red, "#f5b8b2"], green: [C.greenSoft, C.green, "#a6e9cd"], dark: ["rgba(255,255,255,0.08)", "#b9d4ff", "rgba(255,255,255,0.16)"] }[tone];
  return <span style={{ display: "inline-flex", alignItems: "center", gap: 10, padding: "8px 18px", borderRadius: 999, background: t[0], color: t[1], boxShadow: `inset 0 0 0 1.5px ${t[2]}`, fontFamily: sans, fontWeight: 600, fontSize: 22, ...style }}>{children}</span>;
};

/** SuspectLink's mark: a blue requirement block connected by dashed taint links to two red items. */
export const Mark: React.FC<{ size: number; tile?: boolean }> = ({ size, tile = true }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" style={{ display: "block" }}>
    {tile && <rect x="-4" y="-4" width="32" height="32" rx="7" fill="#ffffff" />}
    <rect x="2" y="3" width="7" height="5" rx="1.5" fill="#0C66E4" />
    <rect x="15" y="9" width="7" height="5" rx="1.5" fill="#C9372C" />
    <rect x="15" y="17" width="7" height="5" rx="1.5" fill="#C9372C" />
    <path d="M9 5.5h2.5a2 2 0 0 1 2 2v3a1 1 0 0 0 1 1H15M13.5 10.5v7a2 2 0 0 0 2 2" stroke="#C9372C" strokeWidth="1.6" strokeDasharray="2.2 1.6" strokeLinecap="round" fill="none" />
  </svg>
);

/** The wordmark lockup: mark + "SuspectLink" in Inter. */
export const Lockup: React.FC<{ size?: number; color?: string; dark?: boolean }> = ({ size = 120, color = "#ffffff", dark }) => (
  <div style={{ display: "flex", alignItems: "center", gap: size * 0.26 }}>
    <div style={{ width: size, height: size, borderRadius: size * 0.24, background: dark ? "#ffffff" : "#ffffff", display: "grid", placeItems: "center", boxShadow: dark ? "0 18px 40px rgba(0,0,0,0.25)" : "0 18px 40px rgba(10,22,40,0.18)" }}>
      <Mark size={size * 0.62} tile={false} />
    </div>
    <span style={{ fontFamily: display, fontWeight: 800, fontSize: size * 0.78, color, letterSpacing: "-0.035em" }}>SuspectLink</span>
  </div>
);

const ICONS: Record<string, string> = {
  hash: "M4 9h16M4 15h16M10 3 8 21M16 3l-2 18",
  tag: "M12 2H2v10l9.3 9.3a2 2 0 0 0 2.8 0l7.2-7.2a2 2 0 0 0 0-2.8zM7 7h.01",
  target: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4",
  pen: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z",
  shield: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z",
  lock: "M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z",
  check: "M20 6 9 17l-5-5",
  x: "M18 6 6 18M6 6l12 12",
  link: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  chat: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",
  term: "m4 17 6-6-6-6M12 19h8",
  file: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5",
  chain: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  bolt: "M13 2 3 14h9l-1 8 10-12h-9l1-8z",
  clock: "M12 6v6l4 2M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20",
  alert: "M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
};
export const Icon: React.FC<{ name: string; size?: number; color?: string; stroke?: number }> = ({ name, size = 28, color = "currentColor", stroke = 2 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round"><path d={ICONS[name]} /></svg>
);

export const Tile: React.FC<{ icon: string; size?: number; bg?: string; color?: string }> = ({ icon, size = 64, bg = C.blue, color = "#fff" }) => (
  <div style={{ width: size, height: size, borderRadius: size * 0.28, background: bg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
    <Icon name={icon} size={size * 0.48} color={color} />
  </div>
);

export const H: React.FC<{ children: React.ReactNode; size?: number; color?: string; style?: React.CSSProperties }> = ({ children, size = 96, color = C.ink, style }) => (
  <div style={{ fontFamily: display, fontWeight: 800, fontSize: size, lineHeight: 1.04, letterSpacing: "-0.035em", color, ...style }}>{children}</div>
);
export const Em: React.FC<{ children: React.ReactNode; color?: string }> = ({ children, color = C.blue }) => (
  <span style={{ fontFamily: serif, fontStyle: "italic", fontWeight: 400, color }}>{children}</span>
);
export const Body: React.FC<{ children: React.ReactNode; size?: number; color?: string; style?: React.CSSProperties }> = ({ children, size = 30, color = "rgba(11,27,51,0.64)", style }) => (
  <div style={{ fontFamily: sans, fontSize: size, lineHeight: 1.45, color, ...style }}>{children}</div>
);
export const Mono: React.FC<{ children: React.ReactNode; size?: number; color?: string; style?: React.CSSProperties }> = ({ children, size = 22, color = "#9fc2ff", style }) => (
  <span style={{ fontFamily: mono, fontSize: size, color, ...style }}>{children}</span>
);

export { expo, soft, clamp, ramp, TONE };
