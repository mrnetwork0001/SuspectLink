import { loadFont as loadDisplay } from "@remotion/google-fonts/Fraunces";
import { loadFont as loadSans } from "@remotion/google-fonts/Inter";
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono";

/** SuspectLink's families (site/index.html): Inter for text, Fraunces italic for accents, JetBrains Mono for hashes. */
export const display = loadSans("normal", { weights: ["600", "700", "800"], subsets: ["latin"] }).fontFamily;
export const serif = loadDisplay("italic", { weights: ["400", "500"], subsets: ["latin"] }).fontFamily;
export const sans = loadSans("normal", { weights: ["400", "500", "600", "700"] }).fontFamily;
export const mono = loadMono("normal", { weights: ["400", "500", "700"] }).fontFamily;

/** SuspectLink's tokens (site/index.html :root). */
export const C = {
  ink: "#0b1b33",
  ink2: "#2a3b55",
  muted: "#5b6b82",
  faint: "#8a97aa",
  line: "#e3e8ef",
  soft: "#f5f7fb",
  deep: "#0a1628",
  deep2: "#0d1f3a",
  blue: "#0c66e4",
  blue2: "#388bff",
  blueSoft: "#e9f2ff",
  red: "#d6362a",
  redSoft: "#ffeceb",
  orange: "#c25100",
  orangeSoft: "#fff3eb",
  amber: "#946f00",
  amberSoft: "#fff7d6",
  green: "#1f845a",
  greenSoft: "#dcfff1",
  // the names the shared ui/ helpers use
  bg: "#0a1628",
  a: "#388bff",
  faintText: "rgba(230,237,247,0.4)",
};

export type Tone = "dark" | "light" | "brand";
export const TONE: Record<Tone, { bg: string; ink: string; muted: string; line: string; pill: string }> = {
  dark: { bg: C.deep, ink: "#e6edf7", muted: "rgba(230,237,247,0.6)", line: "rgba(255,255,255,0.14)", pill: "rgba(8,18,34,0.86)" },
  light: { bg: C.soft, ink: C.ink, muted: "rgba(11,27,51,0.6)", line: "rgba(11,27,51,0.12)", pill: "rgba(255,255,255,0.94)" },
  brand: { bg: "#0c66e4", ink: "#ffffff", muted: "rgba(255,255,255,0.76)", line: "rgba(255,255,255,0.24)", pill: "rgba(8,40,104,0.7)" },
};
export const SCENE_TONE: Record<string, Tone> = {
  open: "dark", problem: "light", turn: "brand", how: "dark",
  war: "light", issue: "light", agents: "dark", audit: "dark", close: "dark",
};
