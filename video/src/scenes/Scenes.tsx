import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { scene } from "../timing";
import { C, mono, sans, serif, display } from "../theme";
import { clamp, expo, ramp, soft } from "../ui/motion";
import { Words } from "../ui/Words";
import { Shot } from "../ui/Shot";
import { Body, Card, Em, Fill, H, Icon, In, Kicker, Lockup, Mark, Mono, Pill, Status, Tile, useCue } from "./common";

const Abs: React.FC<{ style?: React.CSSProperties; children: React.ReactNode }> = ({ style, children }) => <div style={{ position: "absolute", ...style }}>{children}</div>;

/* ------------------------------------------------------------------ open */
export const Open: React.FC = () => {
  const cue = useCue("open");
  return (
    <Fill tone="dark" glow={[72, 20]}>
      <Abs style={{ left: 140, top: 190, width: 980 }}>
        <In at={2}><Kicker tone="dark">The audit question</Kicker></In>
        <div style={{ marginTop: 28 }}>
          <Words text="Every audit starts with one document." at={cue("When")} every={4} accent={{ document: "#7fb3ff" }} style={{ fontFamily: display, fontWeight: 800, fontSize: 108, lineHeight: 1.03, letterSpacing: "-0.035em", color: "#f2f6fc" }} />
        </div>
        <In at={cue("Every")} style={{ marginTop: 34 }}>
          <Body size={31} color="rgba(230,237,247,0.66)">Every requirement traced to the code that implements it, and to the test that proves it.</Body>
        </In>
      </Abs>
      <Abs style={{ left: 1180, top: 210, width: 640 }}>
        <In at={cue("matrix") - 6}>
          <Card dark style={{ padding: 30 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <Mono size={21} color="#9fc2ff">REQ-101</Mono><Status s="VERIFIED" />
            </div>
            <div style={{ fontFamily: sans, fontWeight: 600, fontSize: 25, color: "#f2f6fc", marginTop: 12, lineHeight: 1.3 }}>Flow rate MUST NOT exceed <span style={{ color: "#7ee2b8" }}>120 mL/hr</span></div>
            <Mono size={18} color="rgba(230,237,247,0.5)" style={{ display: "block", marginTop: 10 }}>sha256 36e2dcfd17…</Mono>
            <div style={{ height: 1, background: "rgba(255,255,255,0.12)", margin: "22px 0" }} />
            <div style={{ display: "flex", gap: 14 }}>
              <div style={{ flex: 1, borderRadius: 16, padding: "16px 18px", background: "rgba(31,132,90,0.16)", boxShadow: "inset 0 0 0 1px rgba(126,226,184,0.3)" }}>
                <Mono size={18} color="#9fc2ff">MED-500</Mono>
                <div style={{ fontFamily: sans, fontSize: 21, color: "#e6edf7", marginTop: 4 }}>Firmware flow cap</div>
                <div style={{ marginTop: 10 }}><Status s="VERIFIED" style={{ fontSize: 15 }} /></div>
              </div>
              <div style={{ flex: 1, borderRadius: 16, padding: "16px 18px", background: "rgba(31,132,90,0.16)", boxShadow: "inset 0 0 0 1px rgba(126,226,184,0.3)" }}>
                <Mono size={18} color="#9fc2ff">MED-501</Mono>
                <div style={{ fontFamily: sans, fontSize: 21, color: "#e6edf7", marginTop: 4 }}>HiL flow bench</div>
                <div style={{ marginTop: 10 }}><Status s="VERIFIED" style={{ fontSize: 15 }} /></div>
              </div>
            </div>
          </Card>
        </In>
      </Abs>
    </Fill>
  );
};

/* --------------------------------------------------------------- problem */
const BEATS = [
  { when: "Monday", title: "Spec approved", text: "REQ-101 caps flow at 120 mL/hr.", bad: false },
  { when: "Wednesday", title: "Work verified", text: "Story Done. Bench test Passed.", bad: false },
  { when: "Two weeks later", title: "One sentence changes", text: "The limit becomes 150. Jira still says Passed.", bad: true },
  { when: "At the audit", title: "The gap is found", text: "Evidence proves a requirement that no longer exists.", bad: true },
];
export const Problem: React.FC = () => {
  const cue = useCue("problem");
  const f = useCurrentFrame();
  return (
    <Fill tone="light" glow={[82, 12]}>
      <Abs style={{ left: 140, top: 120, width: 1640 }}>
        <In at={2}><Kicker>The silent failure</Kicker></In>
        <In at={8} style={{ marginTop: 20 }}>
          <H size={92}>One sentence changes. <Em color={C.red}>Nothing turns red.</Em></H>
        </In>
      </Abs>
      <Abs style={{ left: 140, top: 430, display: "flex", gap: 26, width: 1640 }}>
        {BEATS.map((b, i) => {
          const at = [2, cue("Then") - 4, cue("one", 0) - 8, cue("evidence") - 8][i];
          const p = ramp(f, at, at + 22);
          return (
            <div key={b.title} style={{ flex: 1, opacity: p, transform: `translateY(${(1 - p) * 40}px)`, borderRadius: 26, padding: "30px 28px", minHeight: 300,
              background: b.bad ? "#fff5f3" : "#ffffff", boxShadow: b.bad ? `inset 0 0 0 1.5px ${C.red}55, 0 26px 60px rgba(10,22,40,0.10)` : "inset 0 0 0 1px rgba(11,27,51,0.08), 0 26px 60px rgba(10,22,40,0.10)" }}>
              <div style={{ fontFamily: mono, fontWeight: 700, fontSize: 20, color: b.bad ? C.red : C.blue }}>{b.when}</div>
              <div style={{ fontFamily: display, fontWeight: 800, fontSize: 34, letterSpacing: "-0.025em", color: C.ink, marginTop: 14 }}>{b.title}</div>
              <div style={{ fontFamily: sans, fontSize: 24, lineHeight: 1.4, color: C.ink2, marginTop: 12 }}>{b.text}</div>
              {i === 2 && (
                <div style={{ marginTop: 18, display: "inline-flex", alignItems: "center", gap: 12, fontFamily: mono, fontSize: 21 }}>
                  <span style={{ color: C.muted, textDecoration: "line-through" }}>120 mL/hr</span>
                  <span style={{ color: C.red, fontWeight: 700 }}>→ 150 mL/hr</span>
                </div>
              )}
              {i === 3 && (
                <div style={{ marginTop: 18, display: "inline-flex", alignItems: "center", gap: 10 }}><Status s="SUSPECT" style={{ fontSize: 17 }} /><span style={{ fontFamily: sans, fontSize: 21, color: C.red }}>months later</span></div>
              )}
            </div>
          );
        })}
      </Abs>
      <Abs style={{ left: 140, top: 800, width: 1640, display: "flex", justifyContent: "center" }}>
        <In at={cue("ten") - 6}><Pill tone="red"><Icon name="clock" size={22} color={C.red} /> And the edit that caused it took ten seconds</Pill></In>
      </Abs>
    </Fill>
  );
};

/* ------------------------------------------------------------------ turn */
export const Turn: React.FC = () => {
  const cue = useCue("turn");
  const f = useCurrentFrame();
  const p = ramp(f, 0, 26);
  return (
    <Fill tone="brand" glow={[50, 30]}>
      <Abs style={{ inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 54 }}>
        <In at={cue("So") - 10} style={{ marginBottom: 6 }}><div style={{ fontFamily: sans, fontWeight: 700, fontSize: 30, letterSpacing: "0.02em", color: "rgba(255,255,255,0.86)" }}>What if Jira already knew which work was verified against the old sentence?</div></In>
        <div style={{ opacity: p, transform: `scale(${0.9 + 0.1 * p})` }}>
          <Lockup size={150} />
        </div>
        <div style={{ textAlign: "center", maxWidth: 1500 }}>
          <Words text="When the spec changes, Done stops counting." at={cue("When")} every={4} accent={{ counting: "#ffe08a" }} style={{ fontFamily: display, fontWeight: 800, fontSize: 104, lineHeight: 1.06, letterSpacing: "-0.035em", color: "#ffffff" }} />
        </div>
        <In at={cue("Done") - 2}>
          <div style={{ fontFamily: sans, fontSize: 28, fontWeight: 600, color: "rgba(255,255,255,0.82)", letterSpacing: "0.02em" }}>Requirement-change traceability for Jira + Confluence</div>
        </In>
      </Abs>
    </Fill>
  );
};

/* ------------------------------------------------------------------- how */
const STEPS = [
  { icon: "hash", tag: "Fingerprint", title: "Hash each requirement", text: "SHA-256 of every line or table row in your Confluence spec.", cue: "fingerprints" },
  { icon: "tag", tag: "Trace", title: "Label the Jira work", text: "Stories and tests record the exact text they were verified against.", cue: "Stories" },
  { icon: "target", tag: "Flag", title: "Mark exactly what broke", text: "Only work verified against the old text turns SUSPECT.", cue: "moment" },
  { icon: "pen", tag: "Re-verify", title: "Sign with evidence", text: "Re-run, sign with a run ID or URL. New text becomes the baseline.", cue: "old" },
];
export const How: React.FC = () => {
  const cue = useCue("how");
  const f = useCurrentFrame();
  return (
    <Fill tone="dark" glow={[20, 18]}>
      <Abs style={{ left: 140, top: 110, width: 1640 }}>
        <In at={2}><Kicker tone="dark">How it works</Kicker></In>
        <In at={8} style={{ marginTop: 20 }}>
          <H size={88} color="#f2f6fc">Suspect links, native to Jira and Confluence.</H>
        </In>
      </Abs>
      <Abs style={{ left: 140, top: 400, display: "flex", gap: 24, width: 1640 }}>
        {STEPS.map((s, i) => {
          const at = cue(s.cue, s.cue === "old" ? 0 : 0) - 8;
          const p = ramp(f, at, at + 22);
          const lit = f >= at + 10;
          return (
            <div key={s.tag} style={{ flex: 1, opacity: p, transform: `translateY(${(1 - p) * 44}px)`, borderRadius: 26, padding: "30px 28px", minHeight: 380,
              background: "rgba(255,255,255,0.055)", boxShadow: `inset 0 0 0 1.5px ${lit ? "rgba(56,139,255,0.55)" : "rgba(255,255,255,0.1)"}` }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <Tile icon={s.icon} size={62} bg="rgba(56,139,255,0.2)" color="#9fc2ff" />
                <Mono size={20} color="rgba(230,237,247,0.4)">0{i + 1}</Mono>
              </div>
              <div style={{ fontFamily: mono, fontWeight: 700, fontSize: 19, color: "#7fb3ff", letterSpacing: "0.1em", textTransform: "uppercase", marginTop: 26 }}>{s.tag}</div>
              <div style={{ fontFamily: display, fontWeight: 800, fontSize: 33, letterSpacing: "-0.025em", color: "#f2f6fc", marginTop: 10 }}>{s.title}</div>
              <div style={{ fontFamily: sans, fontSize: 24, lineHeight: 1.4, color: "rgba(230,237,247,0.66)", marginTop: 12 }}>{s.text}</div>
            </div>
          );
        })}
      </Abs>
      <Abs style={{ left: 140, top: 840, width: 1640, display: "flex", justifyContent: "center" }}>
        <In at={cue("green") - 2}><Pill tone="dark"><span style={{ color: "#7ee2b8", fontWeight: 700 }}>MED-502</span> unrelated branch stays VERIFIED · no false alarms</Pill></In>
      </Abs>
    </Fill>
  );
};

/* ------------------------------------------------------------------- war */
export const War: React.FC = () => {
  const cue = useCue("war");
  return (
    <Fill tone="light" glow={[70, 8]}>
      <Abs style={{ left: 140, top: 54, display: "flex", alignItems: "center", gap: 22 }}>
        <Kicker>War room · jira:projectPage</Kicker>
      </Abs>
      <Abs style={{ left: 140, top: 92 }}>
        <H size={64}>Release gate: <Em color={C.red}>refused.</Em></H>
      </Abs>
      <Shot src="stills/war-after.png" left={140} top={186} width={1640} enter={4} url="one-atlas-x5u9m.atlassian.net · Pump MED · SuspectLink Traceability"
        cams={[
          { f: cue("war") - 20, cx: 960, cy: 540, z: 1 },
          { f: cue("Q") - 14, cx: 960, cy: 540, z: 1.02 },
          { f: cue("Q") + 22, cx: 560, cy: 420, z: 1.85 },
          { f: cue("suspect") + 26, cx: 940, cy: 420, z: 1.85 },
          { f: cue("before") + 30, cx: 1660, cy: 660, z: 2.05 },
          { f: cue("side") + 40, cx: 1660, cy: 660, z: 2.05 },
        ]} />
    </Fill>
  );
};

/* ----------------------------------------------------------------- issue */
export const Issue: React.FC = () => {
  const cue = useCue("issue");
  return (
    <Fill tone="light" glow={[20, 12]}>
      <Abs style={{ left: 140, top: 54 }}><Kicker>Issue panel · jira:issuePanel</Kicker></Abs>
      <Abs style={{ left: 140, top: 92 }}><H size={64}>Drift Guard says <Em color={C.red}>blocked.</Em></H></Abs>
      <Shot src="stills/issue.png" left={140} top={186} width={1640} enter={4} url="Pump MED · MED-500 · SuspectLink Drift Guard"
        cams={[
          { f: cue("Inside") - 20, cx: 700, cy: 540, z: 1 },
          { f: cue("Drift") + 30, cx: 620, cy: 300, z: 1.72 },
          { f: cue("engineer") + 20, cx: 600, cy: 420, z: 1.9 },
          { f: cue("evidence") + 30, cx: 590, cy: 560, z: 2.0 },
          { f: cue("baseline") + 30, cx: 590, cy: 560, z: 2.0 },
        ]} />
      <Abs style={{ right: 140, top: 54, display: "flex", gap: 14 }}>
        {["Re-run the test", "Sign with evidence", "Baseline promoted"].map((t, i) => {
          const at = [cue("engineer"), cue("signs"), cue("baseline")][i];
          return <In key={t} at={at - 4}><Pill tone={i === 2 ? "green" : "blue"}>{i === 2 ? <Icon name="check" size={20} color={C.green} /> : <Icon name="pen" size={20} color={C.blue} />}{t}</Pill></In>;
        })}
      </Abs>
    </Fill>
  );
};

/* ---------------------------------------------------------------- agents */
export const Agents: React.FC = () => {
  const cue = useCue("agents");
  const f = useCurrentFrame();
  return (
    <Fill tone="dark" glow={[76, 16]}>
      <Abs style={{ left: 140, top: 70 }}><Kicker tone="dark">Rovo agent · MCP server</Kicker></Abs>
      <Abs style={{ left: 140, top: 108 }}><H size={70} color="#f2f6fc">The same verdict in chat, and in your IDE.</H></Abs>

      {/* Rovo chat */}
      <Abs style={{ left: 140, top: 250, width: 800 }}>
        <In at={cue("Rovo") - 12}>
          <div style={{ borderRadius: 26, overflow: "hidden", background: "#ffffff", boxShadow: "0 40px 90px rgba(0,0,0,0.4)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "18px 24px", background: C.soft, borderBottom: `1px solid ${C.line}`, fontFamily: sans, fontWeight: 700, fontSize: 22, color: C.ink }}>
              <div style={{ width: 34, height: 34, borderRadius: 10, background: "#fff", display: "grid", placeItems: "center", boxShadow: `0 0 0 1px ${C.line}` }}><Mark size={20} tile={false} /></div>
              Rovo · SuspectLink Compliance Auditor
              <span style={{ marginLeft: "auto", fontFamily: mono, fontSize: 17, color: C.muted }}>rovo:agent</span>
            </div>
            <div style={{ padding: 26, display: "flex", flexDirection: "column", gap: 16 }}>
              <In at={cue("D") - 4}>
                <div style={{ alignSelf: "flex-end", background: C.blue, color: "#fff", fontFamily: sans, fontSize: 24, fontWeight: 600, padding: "14px 22px", borderRadius: 18, borderBottomRightRadius: 5 }}>Is MED safe to release?</div>
              </In>
              <In at={cue("safe") - 2}>
                <div style={{ fontFamily: mono, fontSize: 17, color: C.muted, border: `1px dashed ${C.line}`, borderRadius: 10, padding: "8px 12px", alignSelf: "flex-start" }}>→ get-traceability-gaps {'{'} projectKey: "MED" {'}'}</div>
              </In>
              <In at={cue("refused") - 4}>
                <div style={{ background: C.soft, border: `1px solid ${C.line}`, borderRadius: 18, padding: "18px 22px", fontFamily: sans, fontSize: 23, lineHeight: 1.45, color: C.ink2 }}>
                  <b style={{ color: C.red }}>No: release REFUSED.</b> REQ-101 changed (IEC 62304 §5.5.3), 120 → 150 mL/hr.
                  <div style={{ marginTop: 8 }}><Mono size={21} color={C.red}>MED-500</Mono> firmware story, SUSPECT · <Mono size={21} color={C.red}>MED-501</Mono> HiL bench test, SUSPECT</div>
                </div>
              </In>
            </div>
          </div>
        </In>
      </Abs>

      {/* MCP code */}
      <Abs style={{ left: 1000, top: 250, width: 780 }}>
        <In at={cue("P") - 10}>
          <div style={{ borderRadius: 26, overflow: "hidden", background: "#071120", boxShadow: "0 40px 90px rgba(0,0,0,0.45), inset 0 0 0 1px rgba(255,255,255,0.1)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "18px 24px", borderBottom: "1px solid rgba(255,255,255,0.1)", fontFamily: sans, fontWeight: 700, fontSize: 22, color: "#e6edf7" }}>
              <Icon name="term" size={24} color="#7fb3ff" /> Coding agent · Cursor / Claude Code
              <span style={{ marginLeft: "auto", fontFamily: mono, fontSize: 17, color: "rgba(230,237,247,0.5)" }}>rovo:mcp</span>
            </div>
            <pre style={{ margin: 0, padding: "24px 28px", fontFamily: mono, fontSize: 22, lineHeight: 1.55, color: "#c7d4e8" }}>{`{
  `}<span style={{ color: "#7fb3ff" }}>"releaseGateDecision"</span>{`: `}<span style={{ color: "#ff8f85" }}>"REFUSED"</span>{`,
  `}<span style={{ color: "#7fb3ff" }}>"codeChangeBlocked"</span>{`: `}<span style={{ color: "#ff8f85", fontWeight: 700 }}>true</span>{`,
  `}<span style={{ color: "#7fb3ff" }}>"taintSources"</span>{`: [`}<span style={{ color: "#8fd18a" }}>"REQ-101"</span>{`],
  `}<span style={{ color: "#7fb3ff" }}>"verdict"</span>{`: `}<span style={{ color: "#8fd18a" }}>"BLOCKED: re-verify MED-500 first."</span>{`
}`}</pre>
          </div>
          <In at={cue("stop") + 10}>
            <div style={{ marginTop: 22, display: "flex", justifyContent: "center" }}><Pill tone="red"><Icon name="shield" size={22} color={C.red} /> The agent stops before it touches stale code</Pill></div>
          </In>
        </In>
      </Abs>
    </Fill>
  );
};

/* ----------------------------------------------------------------- audit */
const BLOCKS = [
  ["#1", "BASELINE_LOCKED", "REQ-101 imported from spec v4", "a3f19c…"],
  ["#2", "TRACE_BASELINED", "MED-500 traced to REQ-101 @36e2dcfd", "7be204…"],
  ["#3", "SPEC_CHANGED", "REQ-101 edited: 120 → 150 mL/hr", "c91e5d…"],
  ["#4", "SUSPECT_CLEARED", "MED-501 re-verified, signed, run #4821", "0f4a88…"],
  ["#5", "BASELINE_PROMOTED", "All downstream re-verified", "5d2c71…"],
];
export const Audit: React.FC = () => {
  const cue = useCue("audit");
  const f = useCurrentFrame();
  const tamper = ramp(f, cue("Change") - 6, cue("Change") + 14);
  return (
    <Fill tone="dark" glow={[24, 20]}>
      <Abs style={{ left: 140, top: 96 }}><Kicker tone="dark">Audit trail</Kicker></Abs>
      <Abs style={{ left: 140, top: 134 }}><H size={84} color="#f2f6fc">History you can <Em color="#7ee2b8">check</Em>, not just read.</H></Abs>
      <Abs style={{ left: 140, top: 300, width: 1640, display: "flex", gap: 0 }}>
        {BLOCKS.map(([seq, act, detail, hash], i) => {
          const at = cue("Every") - 10 + i * 9;
          const p = ramp(f, at, at + 20);
          const broken = i === 1 && tamper > 0;
          return (
            <div key={seq} style={{ flex: 1, position: "relative", marginLeft: i ? 38 : 0, opacity: p, transform: `translateY(${(1 - p) * 30}px)` }}>
              {i > 0 && <div style={{ position: "absolute", left: -38, top: "50%", width: 38, height: 3, background: broken ? C.red : "repeating-linear-gradient(90deg, #8fd18a 0 7px, transparent 7px 12px)" }} />}
              <div style={{ borderRadius: 20, padding: "22px 20px", minHeight: 230, background: broken ? "rgba(214,54,42,0.16)" : "rgba(255,255,255,0.05)", boxShadow: `inset 0 0 0 1.5px ${broken ? C.red : "rgba(255,255,255,0.13)"}` }}>
                <div style={{ fontFamily: mono, fontWeight: 700, fontSize: 19, color: "#7fb3ff" }}>{seq} · prev {i === 0 ? "0000…" : BLOCKS[i - 1][3]}</div>
                <div style={{ fontFamily: display, fontWeight: 800, fontSize: 24, color: "#fff", marginTop: 8, letterSpacing: "-0.01em" }}>{act}</div>
                <div style={{ fontFamily: mono, fontSize: 18, lineHeight: 1.45, color: "rgba(230,237,247,0.62)", marginTop: 8 }}>{detail}</div>
                <div style={{ fontFamily: mono, fontSize: 18, marginTop: 12, color: broken ? C.red : "#8fd18a" }}>hash {broken ? "— broken" : hash}</div>
              </div>
            </div>
          );
        })}
      </Abs>
      <Abs style={{ left: 140, top: 620, width: 1640, display: "flex", gap: 26 }}>
        <In at={cue("dossier") - 8} style={{ flex: 1 }}>
          <Card dark style={{ padding: "26px 30px", display: "flex", gap: 22, alignItems: "center" }}>
            <Tile icon="file" size={64} bg="rgba(56,139,255,0.2)" color="#9fc2ff" />
            <div><div style={{ fontFamily: display, fontWeight: 800, fontSize: 30, color: "#f2f6fc" }}>Audit dossier, published to Confluence</div><div style={{ fontFamily: sans, fontSize: 23, color: "rgba(230,237,247,0.64)", marginTop: 4 }}>Quotes the ledger's head hash, outside the app's storage.</div></div>
          </Card>
        </In>
        <In at={cue("Change") - 4} style={{ flex: 1 }}>
          <div style={{ borderRadius: 26, padding: "26px 30px", display: "flex", gap: 22, alignItems: "center", background: "rgba(214,54,42,0.16)", boxShadow: `inset 0 0 0 1.5px ${C.red}` }}>
            <Tile icon="alert" size={64} bg="rgba(214,54,42,0.3)" color="#ff8f85" />
            <div><div style={{ fontFamily: display, fontWeight: 800, fontSize: 30, color: "#fff" }}>Tampering is detected</div><div style={{ fontFamily: sans, fontSize: 23, color: "rgba(255,220,215,0.86)", marginTop: 4 }}>A broken chain refuses the release.</div></div>
          </div>
        </In>
      </Abs>
    </Fill>
  );
};

/* ----------------------------------------------------------------- close */
export const Close: React.FC = () => {
  const cue = useCue("close");
  const f = useCurrentFrame();
  const p = ramp(f, 0, 24);
  return (
    <Fill tone="dark" glow={[50, 30]}>
      <Abs style={{ inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 44 }}>
        <div style={{ opacity: p, transform: `scale(${0.92 + 0.08 * p})` }}><Lockup size={128} /></div>
        <Words text="Stop treating Done as permanent." at={cue("Stop")} every={4} accent={{ permanent: "#7fb3ff" }} style={{ fontFamily: display, fontWeight: 800, fontSize: 98, lineHeight: 1.05, letterSpacing: "-0.035em", color: "#f2f6fc", textAlign: "center" }} />
        <In at={cue("Built") - 4}>
          <div style={{ display: "flex", gap: 14, justifyContent: "center" }}>
            {["Atlassian Forge", "Jira", "Confluence", "Rovo agent", "MCP server"].map((t) => <Pill key={t} tone="dark">{t}</Pill>)}
          </div>
        </In>
        <In at={cue("Built") + 26}>
          <div style={{ display: "flex", gap: 34, justifyContent: "center", fontFamily: mono, fontSize: 23, color: "rgba(230,237,247,0.5)" }}>
            <span>IEC 62304</span><span>ISO 26262</span><span>21 CFR Part 11</span><span>21 CFR 820.30</span><span>SOC 2</span>
          </div>
        </In>
      </Abs>
    </Fill>
  );
};
