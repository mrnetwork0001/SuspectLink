import React from "react";
import { AbsoluteFill } from "remotion";
import { C, display, mono, sans, serif } from "./theme";
import { Mark, Status } from "./scenes/common";

/** YouTube thumbnail, 1280x720: the headline, the mark and the three states a judge sees in the film. */
export const Thumb: React.FC = () => (
  <AbsoluteFill style={{ background: C.deep, fontFamily: sans }}>
    <AbsoluteFill style={{ background: "radial-gradient(900px 560px at 78% 12%, rgba(56,139,255,0.38), transparent 65%), radial-gradient(700px 520px at 6% 96%, rgba(214,54,42,0.22), transparent 62%)" }} />
    <AbsoluteFill style={{ backgroundImage: "linear-gradient(rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.04) 1px, transparent 1px)", backgroundSize: "56px 56px", maskImage: "radial-gradient(ellipse at 50% 40%, black 30%, transparent 85%)" }} />

    <div style={{ position: "absolute", left: 64, top: 52, display: "flex", alignItems: "center", gap: 18 }}>
      <div style={{ width: 68, height: 68, borderRadius: 18, background: "#fff", display: "grid", placeItems: "center", boxShadow: "0 16px 36px rgba(0,0,0,0.35)" }}>
        <Mark size={42} tile={false} />
      </div>
      <span style={{ fontFamily: display, fontWeight: 800, fontSize: 46, letterSpacing: "-0.035em", color: "#f2f6fc" }}>SuspectLink</span>
      <span style={{ marginLeft: 10, fontFamily: mono, fontWeight: 700, fontSize: 21, color: "#9fc2ff", padding: "8px 16px", borderRadius: 999, background: "rgba(56,139,255,0.18)", boxShadow: "inset 0 0 0 1.5px rgba(56,139,255,0.45)" }}>Atlassian Forge · Jira + Confluence</span>
    </div>

    <div style={{ position: "absolute", left: 64, top: 196, width: 900 }}>
      <div style={{ fontFamily: display, fontWeight: 800, fontSize: 112, lineHeight: 1.0, letterSpacing: "-0.04em", color: "#f2f6fc" }}>
        When the spec<br />changes, <span style={{ position: "relative", color: "#8fa3c0" }}>
          Done
          <span style={{ position: "absolute", left: -8, right: -8, top: "52%", height: 12, background: C.red, borderRadius: 6, transform: "rotate(-4deg)" }} />
        </span><br />stops counting.
      </div>
    </div>

    <div style={{ position: "absolute", left: 64, top: 560, display: "flex", alignItems: "center", gap: 16 }}>
      <Status s="DRIFTED" style={{ fontSize: 26, padding: "10px 18px" }} />
      <Status s="SUSPECT" style={{ fontSize: 26, padding: "10px 18px" }} />
      <span style={{ fontFamily: sans, display: "inline-flex", alignItems: "center", padding: "10px 20px", borderRadius: 10, background: C.redSoft, color: C.red, fontFamily: sans, fontWeight: 800, fontSize: 26, letterSpacing: "0.02em" }}>RELEASE REFUSED</span>
    </div>

    <div style={{ position: "absolute", right: 64, top: 196, width: 210, height: 404, borderRadius: 24, background: "rgba(255,255,255,0.06)", boxShadow: "inset 0 0 0 1.5px rgba(255,255,255,0.14)", padding: 22, display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ fontFamily: mono, fontWeight: 700, fontSize: 16, color: "#7fb3ff", letterSpacing: "0.08em" }}>REQ-101</div>
      <div style={{ fontFamily: sans, fontWeight: 600, fontSize: 20, lineHeight: 1.3, color: "#f2f6fc" }}>Flow rate MUST NOT exceed <span style={{ color: "#ff8f85" }}>150 mL/hr</span></div>
      <div style={{ fontFamily: mono, fontSize: 14, color: "rgba(230,237,247,0.55)", wordBreak: "break-all" }}>sha256 5a913c55…<br />≠ 36e2dcfd17…</div>
      <div style={{ flex: 1 }} />
      <div style={{ borderRadius: 14, padding: "12px 14px", background: "rgba(214,54,42,0.2)", boxShadow: `inset 0 0 0 1.5px ${C.red}` }}>
        <div style={{ fontFamily: mono, fontWeight: 700, fontSize: 15, color: "#ff8f85" }}>MED-500 · SUSPECT</div>
        <div style={{ fontFamily: sans, fontSize: 15, color: "rgba(255,220,215,0.9)", marginTop: 4 }}>tainted by REQ-101 · hop 1</div>
      </div>
      <div style={{ borderRadius: 14, padding: "12px 14px", background: "rgba(31,132,90,0.2)", boxShadow: "inset 0 0 0 1.5px rgba(126,226,184,0.4)" }}>
        <div style={{ fontFamily: mono, fontWeight: 700, fontSize: 15, color: "#7ee2b8" }}>MED-502 · VERIFIED</div>
        <div style={{ fontFamily: sans, fontSize: 15, color: "rgba(200,245,225,0.9)", marginTop: 4 }}>unrelated branch stays green</div>
      </div>
    </div>

    <div style={{ position: "absolute", left: 64, bottom: 44, fontFamily: serif, fontStyle: "italic", fontSize: 34, color: "rgba(230,237,247,0.72)" }}>
      Suspect links, native to Jira and Confluence.
    </div>
  </AbsoluteFill>
);
