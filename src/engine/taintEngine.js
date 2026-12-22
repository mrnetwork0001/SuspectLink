'use strict';

/**
 * SuspectLink taint engine.
 *
 * Pure, deterministic functions only: no Forge APIs, no I/O, no clocks except through
 * the `now` arguments. Everything that touches Jira, Confluence or storage lives in
 * src/services and calls into this module.
 *
 * Graph model
 *   REGULATION --MANDATES--> REQUIREMENT --IMPLEMENTED_BY--> STORY --VERIFIED_BY--> TEST
 *   (a REQUIREMENT may also point straight at a TEST with VERIFIED_BY)
 *
 * A REQUIREMENT stores `baselineText` (the approved text) and `currentText` (what the spec
 * says now). Every downstream STORY/TEST stores `verifiedParentHashes[reqId]`: the hash of
 * the requirement text it was last verified against. A downstream item is SUSPECT whenever
 * that recorded hash differs from the requirement's current hash.
 */

const crypto = require('crypto');

const SCHEMA_VERSION = 2;
const GENESIS_HASH = '0'.repeat(64);
const LEDGER_MAX_ENTRIES = 400;
const MAX_SIGNATURES_PER_NODE = 20;
const SEVERITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

/** Requirement identifiers SuspectLink recognises in Confluence specs and Jira labels. */
const REQUIREMENT_ID_PATTERN = /^(?:REQ|SRS|SYS|SWR|HAZ|SR)-\d{1,6}$/i;

// ---------------------------------------------------------------------------
// Hashing
// ---------------------------------------------------------------------------

/**
 * Canonical form of requirement text: line endings and whitespace runs collapse to a single
 * space so that Confluence re-formatting (wrapping, indentation, &nbsp;) is not a "change".
 * Any change to words, numbers or punctuation is.
 */
function normalizeText(text) {
  return String(text || '')
    .replace(/ /g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sha256(text) {
  return crypto.createHash('sha256').update(normalizeText(text), 'utf8').digest('hex');
}

function sha256Raw(str) {
  return crypto.createHash('sha256').update(String(str), 'utf8').digest('hex');
}

function short(hash, n = 10) {
  return hash ? String(hash).slice(0, n) : '∅';
}

function titleFromText(text) {
  const t = normalizeText(text);
  return t.length > 90 ? `${t.slice(0, 87)}…` : t;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function isRequirementId(value) {
  return REQUIREMENT_ID_PATTERN.test(String(value || ''));
}

// ---------------------------------------------------------------------------
// Word-level delta (for humans; hashing is what decides)
// ---------------------------------------------------------------------------

function computeTextDelta(baselineText, currentText) {
  const before = normalizeText(baselineText);
  const after = normalizeText(currentText);
  if (before === after) {
    return { changed: false, removed: [], added: [] };
  }
  const beforeTokens = before ? before.split(' ') : [];
  const afterTokens = after ? after.split(' ') : [];
  const beforeSet = new Set(beforeTokens);
  const afterSet = new Set(afterTokens);
  return {
    changed: true,
    before,
    after,
    removed: [...new Set(beforeTokens.filter((t) => !afterSet.has(t)))].slice(0, 12),
    added: [...new Set(afterTokens.filter((t) => !beforeSet.has(t)))].slice(0, 12),
  };
}

// ---------------------------------------------------------------------------
// Regulatory clause extraction
// ---------------------------------------------------------------------------

const CLAUSE_PATTERNS = [
  /\bIEC\s?\d{4,5}(?:-\d+)?(?:\s?§\s?[\d.]+)?/g,
  /\bISO\s?\d{4,5}(?:-\d+)?(?:\s?§\s?[\d.]+)?/g,
  /\b21\s?CFR\s?(?:Part\s?)?\d+(?:\.\d+)?(?:\([a-z]\))?/gi,
  /\bSOC\s?2\s?CC\d+\.\d+/gi,
];

function extractClauses(text) {
  const found = [];
  for (const pattern of CLAUSE_PATTERNS) {
    for (const m of String(text || '').matchAll(pattern)) {
      const clause = m[0].replace(/\s+/g, ' ').trim();
      if (!found.includes(clause)) found.push(clause);
    }
  }
  return found;
}

// ---------------------------------------------------------------------------
// Confluence storage-format parsing
// ---------------------------------------------------------------------------

const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', sect: '§', ndash: '–',
  mdash: '—', le: '≤', ge: '≥', plusmn: '±', micro: 'µ', deg: '°', times: '×',
  rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '…', middot: '·', bull: '•',
};

function decodeEntities(str) {
  return str.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : whole;
    }
    const named = NAMED_ENTITIES[code.toLowerCase()];
    return named !== undefined ? named : whole;
  });
}

/**
 * Turn Confluence storage-format XHTML into logical lines. Block elements and table rows
 * become lines; table cells are separated by tabs so a two-column "ID | text" table works.
 */
function storageToLines(storageHtml) {
  let s = String(storageHtml || '');
  // Drop code/noformat macro bodies: requirement IDs inside code samples are not requirements.
  s = s.replace(/<ac:structured-macro[^>]*ac:name="(?:code|noformat)"[\s\S]*?<\/ac:structured-macro>/gi, '\n');
  // Tables first: one line per row, cells joined by tabs. Confluence's editor wraps cell content in
  // <p> tags, so turning </p> into a line break before reading the cells would split a row apart.
  const tableLines = [];
  s = s.replace(/<table\b[\s\S]*?<\/table>/gi, (table) => {
    const start = tableLines.length;
    for (const row of table.match(/<tr\b[\s\S]*?<\/tr>/gi) || []) {
      const cells = (row.match(/<t[dh]\b[^>]*>[\s\S]*?<\/t[dh]>/gi) || []).map((cell) =>
        decodeEntities(
          cell
            .replace(/<br\s*\/?>/gi, ' ')
            .replace(/<\/(?:p|li|h[1-6]|div)>/gi, ' ')
            .replace(/<[^>]+>/g, '')
        )
          .replace(/\s+/g, ' ')
          .trim()
      );
      tableLines.push(cells.join('\t'));
    }
    return `\n${tableLines.map((_, i) => `\u0000${start + i}\u0000`).join('\n')}\n`;
  });
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<\/(?:p|li|h[1-6]|tr|div|blockquote|pre|ac:task)>/gi, '\n');
  s = s.replace(/<\/(?:td|th)>/gi, '\t');
  s = s.replace(/<[^>]+>/g, '');
  s = decodeEntities(s);
  return s
    .split('\n')
    .map((line) => {
      const marker = line.trim().match(/^\u0000(\d+)\u0000$/);
      return marker ? tableLines[Number(marker[1])] : line.replace(/[ \u00a0]+/g, ' ').replace(/ *\t */g, '\t').trim();
    })
    .filter(Boolean);
}

const LINE_REQ_PATTERN =
  /^[•*\-–]?\s*((?:REQ|SRS|SYS|SWR|HAZ|SR)-\d{1,6})\b\s*(?:\[(CRITICAL|HIGH|MEDIUM|LOW)\])?\s*[:\-–—|]?\s*([\s\S]+)$/i;

/**
 * Extract requirements from a Confluence page body.
 *
 * Recognised forms (one requirement per paragraph, list item or table row):
 *   REQ-101: The pump MUST ...
 *   REQ-101 [CRITICAL] — The pump MUST ...
 *   | REQ-101 | CRITICAL | The pump MUST ... |      (table row; severity column optional)
 */
function extractRequirements(storageHtml) {
  const requirements = [];
  const warnings = [];
  const seen = new Set();

  for (const rawLine of storageToLines(storageHtml)) {
    let id;
    let severity = null;
    let text;

    if (rawLine.includes('\t')) {
      const cells = rawLine.split('\t').map((c) => c.trim()).filter(Boolean);
      if (!cells.length || !isRequirementId(cells[0])) continue;
      id = cells[0];
      const rest = cells.slice(1);
      const sevIdx = rest.findIndex((c) => SEVERITIES.includes(c.toUpperCase()));
      if (sevIdx !== -1) severity = rest.splice(sevIdx, 1)[0].toUpperCase();
      text = rest.join(' ');
    } else {
      const m = rawLine.match(LINE_REQ_PATTERN);
      if (!m) continue;
      [, id, severity, text] = m;
      severity = severity ? severity.toUpperCase() : null;
    }

    id = id.toUpperCase();
    text = normalizeText(text);
    if (text.length < 5) continue; // a bare heading like "REQ-101" is not a requirement statement
    if (seen.has(id)) {
      warnings.push(`${id} is defined more than once on this page; only the first definition is tracked.`);
      continue;
    }
    seen.add(id);
    requirements.push({ id, text, severity: severity || 'HIGH', clauses: extractClauses(text) });
  }

  return { requirements, warnings };
}

// ---------------------------------------------------------------------------
// Hash-chained audit ledger
// ---------------------------------------------------------------------------

function ledgerEntryHash(entry) {
  return sha256Raw(
    JSON.stringify([
      entry.seq,
      entry.timestamp,
      entry.action,
      entry.actor,
      entry.actorAccountId || null,
      entry.nodeId || null,
      entry.detail,
      entry.prevHash,
    ])
  );
}

/**
 * Append an entry to the graph's ledger (mutates `graph`). Entries are stored oldest-first;
 * each entry commits to the previous entry's hash. When the ledger is trimmed, the hash of the
 * last trimmed entry is kept as `ledgerAnchor` so the remaining chain still verifies.
 */
function appendLedger(graph, { action, actor, actorAccountId = null, nodeId = null, detail, timestamp }) {
  graph.auditLedger = graph.auditLedger || [];
  graph.ledgerAnchor = graph.ledgerAnchor || { seq: 0, hash: GENESIS_HASH };
  const last = graph.auditLedger[graph.auditLedger.length - 1];
  const seq = last ? last.seq + 1 : graph.ledgerAnchor.seq + 1;
  const entry = {
    id: `AUD-${String(seq).padStart(5, '0')}`,
    seq,
    timestamp: timestamp || new Date().toISOString(),
    action,
    actor: actor || 'SuspectLink',
    actorAccountId,
    nodeId,
    detail,
    prevHash: last ? last.entryHash : graph.ledgerAnchor.hash,
  };
  entry.entryHash = ledgerEntryHash(entry);
  graph.auditLedger.push(entry);

  if (graph.auditLedger.length > LEDGER_MAX_ENTRIES) {
    const removed = graph.auditLedger.splice(0, graph.auditLedger.length - LEDGER_MAX_ENTRIES);
    const lastRemoved = removed[removed.length - 1];
    graph.ledgerAnchor = { seq: lastRemoved.seq, hash: lastRemoved.entryHash };
  }
  return entry;
}

function verifyLedger(graph) {
  const ledger = graph.auditLedger || [];
  const anchor = graph.ledgerAnchor || { seq: 0, hash: GENESIS_HASH };
  let prevHash = anchor.hash;
  let expectedSeq = anchor.seq + 1;

  for (const entry of ledger) {
    let reason = null;
    if (entry.seq !== expectedSeq) reason = `sequence gap: expected #${expectedSeq}, found #${entry.seq}`;
    else if (entry.prevHash !== prevHash) reason = 'previous-hash link does not match';
    else if (ledgerEntryHash(entry) !== entry.entryHash) reason = 'entry content does not match its hash';
    if (reason) {
      return {
        valid: false,
        entries: ledger.length,
        brokenAt: { id: entry.id, seq: entry.seq, reason },
        headHash: null,
        anchorSeq: anchor.seq,
      };
    }
    prevHash = entry.entryHash;
    expectedSeq += 1;
  }

  return {
    valid: true,
    entries: ledger.length,
    brokenAt: null,
    headHash: prevHash,
    headSeq: expectedSeq - 1,
    anchorSeq: anchor.seq,
  };
}

// ---------------------------------------------------------------------------
// Graph construction
// ---------------------------------------------------------------------------

function createEmptyGraph(projectKey, now) {
  return {
    schemaVersion: SCHEMA_VERSION,
    projectKey,
    demo: false,
    createdAt: now || new Date().toISOString(),
    specSources: [],
    jiraSync: null,
    nodes: [],
    edges: [],
    auditLedger: [],
    ledgerAnchor: { seq: 0, hash: GENESIS_HASH },
  };
}

/**
 * Demo workspace: an IEC 62304 Class C infusion-pump topology. Lets a judge see the engine work
 * before connecting anything. Every node is tagged `source: 'demo'` and the UI labels it as such.
 */
function createDefaultWorkspaceGraph(projectKey = 'MED', now) {
  const ts = now || new Date().toISOString();
  const graph = createEmptyGraph(projectKey, ts);
  graph.demo = true;

  const reg = (id, key, title, severity, owner, text, clauses) => ({
    id, type: 'REGULATION', key, title, severity, owner, source: 'demo',
    product: 'Regulatory clause', baselineText: text, currentText: text,
    baselineHash: sha256(text), currentHash: sha256(text), clauses,
  });
  const req = (id, title, severity, owner, text, verifiedAt) => ({
    id, type: 'REQUIREMENT', key: id, title, severity, owner, source: 'demo',
    product: 'Confluence (demo)', baselineText: text, currentText: text,
    baselineHash: sha256(text), currentHash: sha256(text), clauses: extractClauses(text),
    lastVerifiedAt: verifiedAt,
  });
  const work = (type, id, title, severity, owner, jiraStatus, parents, verifiedAt) => ({
    id, type, key: id, title, severity, owner, source: 'demo',
    product: type === 'TEST' ? 'Jira test (demo)' : 'Jira (demo)', jiraStatus,
    verifiedParentHashes: Object.fromEntries(parents.map((p) => [p.id, p.baselineHash])),
    clauses: [...new Set(parents.flatMap((p) => p.clauses))],
    lastVerifiedAt: verifiedAt,
    signatures: [],
  });

  const r101 = req('REQ-101', 'Infusion pump max flow rate & occlusion cutoff', 'CRITICAL', 'Systems Safety',
    'Maximum continuous infusion flow rate MUST NOT exceed 120 mL/hr; hardware occlusion cutoff MUST trigger within 500 ms (IEC 62304 §5.5.3, 21 CFR 820.30(g)).',
    '2026-12-10T14:20:00Z');
  const r102 = req('REQ-102', 'Tamper-evident dosing audit log retention', 'HIGH', 'Security Compliance',
    'All patient dosing audit logs MUST be signed with SHA-256 and retained immutably for 7 years (21 CFR Part 11, SOC2 CC8.1).',
    '2026-12-11T09:15:00Z');
  const r103 = req('REQ-103', 'mTLS telemetry session expiry & re-auth', 'HIGH', 'Firmware Security',
    'Wireless telemetry session tokens MUST expire after 15 minutes of inactivity and require mTLS re-authentication (SOC2 CC6.1).',
    '2026-12-12T16:40:00Z');

  graph.nodes = [
    reg('REG-IEC-62304', 'IEC 62304 §5.5.3', 'Software unit verification & traceability', 'CRITICAL', 'Regulatory Affairs',
      'IEC 62304 Class C medical software requires bidirectional traceability between requirements, architecture, and verification tests.',
      ['IEC 62304 §5.5.3', '21 CFR 820.30(g)']),
    reg('REG-21CFR11', '21 CFR Part 11', 'Electronic records & audit trails', 'HIGH', 'Compliance Officer',
      'Electronic audit logs must detect unauthorized alteration and preserve cryptographic provenance.',
      ['21 CFR Part 11', 'SOC2 CC8.1']),
    r101, r102, r103,
    work('STORY', `${projectKey}-201`, 'Enforce 120 mL/hr PWM flow cap in pump-controller firmware', 'CRITICAL', 'Embedded team', 'Done', [r101], '2026-12-10T18:05:00Z'),
    work('STORY', `${projectKey}-202`, 'Implement 500 ms hardware occlusion watchdog interrupt', 'CRITICAL', 'Embedded team', 'Done', [r101], '2026-12-10T19:12:00Z'),
    work('STORY', `${projectKey}-203`, 'Append-only SHA-256 dosing ledger writer', 'HIGH', 'Security team', 'Done', [r102], '2026-12-11T15:30:00Z'),
    work('STORY', `${projectKey}-204`, 'Rotate mTLS client certificates on 15-min idle timeout', 'HIGH', 'Firmware team', 'In Progress', [r103], '2026-12-12T17:00:00Z'),
    work('TEST', 'TEST-301', 'HiL bench: flow-rate saturation @ 120 mL/hr + over-limit cutout', 'CRITICAL', 'V&V', 'Passed', [r101], '2026-12-11T10:00:00Z'),
    work('TEST', 'TEST-302', 'Oscilloscope: occlusion fault shutdown < 500 ms', 'CRITICAL', 'V&V', 'Passed', [r101], '2026-12-11T11:20:00Z'),
    work('TEST', 'TEST-303', 'Tamper suite: corrupted ledger block rejection', 'HIGH', 'V&V', 'Passed', [r102], '2026-12-12T08:45:00Z'),
    // REQ-103 deliberately has no verification test, so the demo shows an UNVERIFIED coverage gap.
  ];

  const e = (from, to, relation) => ({ from, to, relation, source: 'demo' });
  graph.edges = [
    e('REG-IEC-62304', 'REQ-101', 'MANDATES'),
    e('REG-IEC-62304', 'REQ-103', 'MANDATES'),
    e('REG-21CFR11', 'REQ-102', 'MANDATES'),
    e('REQ-101', `${projectKey}-201`, 'IMPLEMENTED_BY'),
    e('REQ-101', `${projectKey}-202`, 'IMPLEMENTED_BY'),
    e('REQ-102', `${projectKey}-203`, 'IMPLEMENTED_BY'),
    e('REQ-103', `${projectKey}-204`, 'IMPLEMENTED_BY'),
    e(`${projectKey}-201`, 'TEST-301', 'VERIFIED_BY'),
    e(`${projectKey}-202`, 'TEST-302', 'VERIFIED_BY'),
    e(`${projectKey}-203`, 'TEST-303', 'VERIFIED_BY'),
  ];

  appendLedger(graph, {
    action: 'BASELINE_LOCKED',
    actor: 'SuspectLink',
    nodeId: projectKey,
    detail: `Demo workspace created. Locked SHA-256 baselines for 3 requirements (REQ-101 ${short(r101.baselineHash)}, REQ-102 ${short(r102.baselineHash)}, REQ-103 ${short(r103.baselineHash)}).`,
    timestamp: ts,
  });
  return graph;
}

// ---------------------------------------------------------------------------
// Graph traversal helpers
// ---------------------------------------------------------------------------

function indexGraph(rawGraph) {
  const outgoing = new Map();
  const incoming = new Map();
  const ids = new Set(rawGraph.nodes.map((n) => n.id));
  for (const id of ids) {
    outgoing.set(id, []);
    incoming.set(id, []);
  }
  for (const edge of rawGraph.edges) {
    if (ids.has(edge.from) && ids.has(edge.to)) {
      outgoing.get(edge.from).push(edge);
      incoming.get(edge.to).push(edge);
    }
  }
  return { outgoing, incoming };
}

/** Requirement IDs upstream of `nodeId` (following edges backwards, stopping at requirements). */
function upstreamRequirementIds(rawGraph, nodeId, index = indexGraph(rawGraph)) {
  const byId = new Map(rawGraph.nodes.map((n) => [n.id, n]));
  const found = new Set();
  const queue = [nodeId];
  const visited = new Set(queue);
  while (queue.length) {
    const curr = queue.shift();
    for (const edge of index.incoming.get(curr) || []) {
      const parent = byId.get(edge.from);
      if (!parent || visited.has(parent.id)) continue;
      visited.add(parent.id);
      if (parent.type === 'REQUIREMENT') found.add(parent.id);
      else if (parent.type !== 'REGULATION') queue.push(parent.id);
    }
  }
  return [...found];
}

/**
 * For every STORY/TEST that is newly traced to a requirement (no verification record yet),
 * record the requirement's *approved baseline* hash. If the spec has already drifted when the
 * link is created, the item is therefore SUSPECT immediately, which is the conservative choice.
 * Mutates and returns the number of records written.
 */
function lockNewTraceBaselines(rawGraph, { actor = 'SuspectLink', timestamp } = {}) {
  const index = indexGraph(rawGraph);
  const byId = new Map(rawGraph.nodes.map((n) => [n.id, n]));
  let written = 0;
  for (const node of rawGraph.nodes) {
    if (node.type !== 'STORY' && node.type !== 'TEST') continue;
    node.verifiedParentHashes = node.verifiedParentHashes || {};
    for (const reqId of upstreamRequirementIds(rawGraph, node.id, index)) {
      if (node.verifiedParentHashes[reqId]) continue;
      const reqNode = byId.get(reqId);
      node.verifiedParentHashes[reqId] = reqNode.baselineHash;
      written += 1;
      appendLedger(rawGraph, {
        action: 'TRACE_BASELINED',
        actor,
        nodeId: node.id,
        detail: `${node.key} traced to ${reqNode.key}; verification baseline recorded as ${short(reqNode.baselineHash)} (approved spec text).`,
        timestamp,
      });
    }
  }
  return written;
}

// ---------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------

/**
 * Evaluate the traceability graph. Pure: returns a new object, never mutates `rawGraph`.
 *  - DRIFTED     requirement whose current text hash != approved baseline hash
 *  - SUSPECT     story/test whose recorded verification hash != the requirement's current hash
 *  - UNVERIFIED  requirement with no reachable TEST
 *  - ORPHANED    story/test with no upstream link (warning only)
 *  - RETIRED     requirement removed from its spec with nothing left depending on it
 * Release gate is REFUSED on any DRIFTED, SUSPECT, HIGH/CRITICAL UNVERIFIED, or a broken ledger.
 */
function evaluateGraph(rawGraph) {
  const { outgoing, incoming } = indexGraph(rawGraph);
  const nodeMap = new Map();

  for (const node of rawGraph.nodes) {
    nodeMap.set(node.id, {
      ...node,
      status: 'VERIFIED',
      taintReasons: [],
      taintSources: [],
      taintDepth: 0,
      textDelta: node.type === 'REQUIREMENT' ? computeTextDelta(node.baselineText, node.currentText) : null,
    });
  }

  // Step 1: drift detection + SUSPECT propagation from every requirement.
  for (const node of nodeMap.values()) {
    if (node.type !== 'REQUIREMENT') continue;
    const currentHash = sha256(node.currentText);
    node.currentHash = currentHash;
    const drifted = currentHash !== node.baselineHash;

    if (node.deleted && !drifted) {
      node.status = 'RETIRED';
      node.taintReasons.push('Requirement was removed from its specification and the removal has been approved.');
      continue;
    }
    if (drifted) {
      node.status = 'DRIFTED';
      node.taintReasons.push(
        node.deleted
          ? `Requirement deleted from spec${node.sourcePageTitle ? ` "${node.sourcePageTitle}"` : ''}: approved baseline ${short(node.baselineHash)} no longer exists.`
          : `Requirement text changed: approved baseline ${short(node.baselineHash)} ≠ current ${short(currentHash)}.`
      );
    }

    const queue = [{ id: node.id, depth: 0 }];
    const visited = new Set([node.id]);
    while (queue.length) {
      const { id: currId, depth } = queue.shift();
      for (const edge of outgoing.get(currId) || []) {
        const child = nodeMap.get(edge.to);
        if (!child || child.type === 'REQUIREMENT' || child.type === 'REGULATION') continue;
        const recorded = child.verifiedParentHashes && child.verifiedParentHashes[node.id];
        if (recorded !== currentHash) {
          child.status = 'SUSPECT';
          child.taintDepth = Math.max(child.taintDepth, depth + 1);
          if (!child.taintSources.includes(node.id)) child.taintSources.push(node.id);
          child.taintReasons.push(
            recorded
              ? `${node.key} changed (${short(recorded, 8)} → ${short(currentHash, 8)}) after this ${child.type.toLowerCase()} was last verified.`
              : `No verification record against ${node.key} (${short(currentHash, 8)}).`
          );
        }
        if (!visited.has(child.id)) {
          visited.add(child.id);
          queue.push({ id: child.id, depth: depth + 1 });
        }
      }
    }
  }

  // Step 2: coverage gaps.
  for (const node of nodeMap.values()) {
    if (node.type !== 'REQUIREMENT' || node.status === 'RETIRED' || node.deleted) continue;
    const queue = [node.id];
    const visited = new Set(queue);
    let hasTest = false;
    while (queue.length && !hasTest) {
      const currId = queue.shift();
      for (const edge of outgoing.get(currId) || []) {
        const child = nodeMap.get(edge.to);
        if (!child) continue;
        if (child.type === 'TEST') {
          hasTest = true;
          break;
        }
        if (!visited.has(child.id)) {
          visited.add(child.id);
          queue.push(child.id);
        }
      }
    }
    if (!hasTest) {
      if (node.status === 'VERIFIED') node.status = 'UNVERIFIED';
      node.taintReasons.push('Coverage gap: no verification test is traced to this requirement.');
    }
  }

  // Step 3: orphans.
  for (const node of nodeMap.values()) {
    if ((node.type === 'STORY' || node.type === 'TEST') && (incoming.get(node.id) || []).length === 0) {
      node.status = 'ORPHANED';
      node.taintReasons.push('Orphaned work item: not traced to any requirement.');
    }
  }

  const nodes = Array.from(nodeMap.values());
  const byStatus = (s) => nodes.filter((n) => n.status === s);
  const drifted = byStatus('DRIFTED');
  const suspect = byStatus('SUSPECT');
  const unverified = byStatus('UNVERIFIED');
  const orphans = byStatus('ORPHANED');
  const ledgerIntegrity = verifyLedger(rawGraph);

  const edges = rawGraph.edges.map((edge) => {
    const src = nodeMap.get(edge.from);
    const dst = nodeMap.get(edge.to);
    return {
      ...edge,
      tainted: Boolean(src && dst && (src.status === 'DRIFTED' || src.status === 'SUSPECT') && dst.status === 'SUSPECT'),
    };
  });

  const checkable = nodes.filter((n) => n.type !== 'REGULATION' && n.status !== 'RETIRED');
  const healthy = checkable.filter((n) => n.status === 'VERIFIED').length;
  const complianceScore = checkable.length ? Math.round((healthy / checkable.length) * 100) : 100;

  const receipt = (n) => ({
    nodeId: n.id,
    key: n.key,
    type: n.type,
    status: n.status,
    severity: n.severity || 'HIGH',
    clauses: n.clauses || [],
    reason: n.taintReasons[0] || 'Compliance gap detected',
  });
  const blockingUnverified = unverified.filter((n) => n.severity === 'CRITICAL' || n.severity === 'HIGH');
  const blockingReceipts = [...drifted, ...suspect, ...blockingUnverified].map(receipt);
  if (!ledgerIntegrity.valid) {
    blockingReceipts.unshift({
      nodeId: ledgerIntegrity.brokenAt.id,
      key: 'AUDIT LEDGER',
      type: 'LEDGER',
      status: 'TAMPERED',
      severity: 'CRITICAL',
      clauses: ['21 CFR Part 11 §11.10(e)'],
      reason: `Audit trail hash chain broken at ${ledgerIntegrity.brokenAt.id}: ${ledgerIntegrity.brokenAt.reason}.`,
    });
  }
  const warnings = [...unverified.filter((n) => !blockingUnverified.includes(n)), ...orphans].map(receipt);
  const refused = blockingReceipts.length > 0;

  const parts = [];
  if (!ledgerIntegrity.valid) parts.push('audit ledger integrity broken');
  if (drifted.length) parts.push(`${drifted.length} changed requirement(s)`);
  if (suspect.length) parts.push(`${suspect.length} SUSPECT downstream item(s)`);
  if (blockingUnverified.length) parts.push(`${blockingUnverified.length} untested HIGH/CRITICAL requirement(s)`);

  const sources = [];
  if (rawGraph.demo || nodes.some((n) => n.source === 'demo')) sources.push('DEMO');
  if (nodes.some((n) => n.source === 'confluence')) sources.push('CONFLUENCE');
  if (nodes.some((n) => n.source === 'jira')) sources.push('JIRA');

  return {
    ...rawGraph,
    dataSource: sources.length ? sources.join(' + ') : 'EMPTY',
    nodes,
    edges,
    ledgerIntegrity,
    releaseGate: {
      decision: refused ? 'REFUSED' : 'APPROVED',
      complianceScore,
      driftedCount: drifted.length,
      suspectCount: suspect.length,
      unverifiedCount: unverified.length,
      orphanCount: orphans.length,
      blockingReceipts,
      warnings,
      ledgerValid: ledgerIntegrity.valid,
      ledgerHeadHash: ledgerIntegrity.headHash,
      summary: refused
        ? `RELEASE REFUSED: ${parts.join(', ')}.`
        : checkable.length
          ? 'RELEASE APPROVED: every traced requirement has passing verification recorded against its current SHA-256 hash.'
          : 'No requirements traced yet. Link a Confluence spec page to start.',
    },
  };
}

/** Compare two evaluations of the same project: which items became SUSPECT, which were cleared. */
function diffStatuses(beforeEval, afterEval) {
  const before = new Map((beforeEval?.nodes || []).map((n) => [n.id, n.status]));
  const newlySuspect = [];
  const cleared = [];
  for (const n of afterEval.nodes) {
    const prev = before.get(n.id);
    if (n.status === 'SUSPECT' && prev !== 'SUSPECT') newlySuspect.push(n);
    if (prev === 'SUSPECT' && n.status === 'VERIFIED') cleared.push(n);
  }
  return { newlySuspect, cleared };
}

// ---------------------------------------------------------------------------
// Mutations (all return a new raw graph)
// ---------------------------------------------------------------------------

/**
 * Apply the requirements found on one Confluence page to the graph.
 * Returns { graph, changes } where changes lists added / changed / removed / restored requirements.
 */
function applySpecSnapshot(rawGraph, page, requirements, { actor = 'Confluence', actorAccountId = null, now } = {}) {
  const next = clone(rawGraph);
  const ts = now || new Date().toISOString();
  const changes = [];
  const pageId = String(page.id);
  const pageLabel = `"${page.title}" v${page.version ?? '?'}`;
  const seenIds = new Set();

  for (const r of requirements) {
    seenIds.add(r.id);
    const newHash = sha256(r.text);
    const node = next.nodes.find((n) => n.id === r.id);

    if (!node) {
      next.nodes.push({
        id: r.id,
        type: 'REQUIREMENT',
        key: r.id,
        title: titleFromText(r.text),
        titleFromText: true,
        severity: r.severity || 'HIGH',
        owner: page.ownerName || 'Spec owner',
        source: 'confluence',
        product: 'Confluence',
        sourcePageId: pageId,
        sourcePageTitle: page.title,
        sourcePageVersion: page.version ?? null,
        sourceUrl: page.webui || null,
        baselineText: r.text,
        currentText: r.text,
        baselineHash: newHash,
        currentHash: newHash,
        clauses: r.clauses || extractClauses(r.text),
        lastVerifiedAt: ts,
      });
      changes.push({ requirementId: r.id, kind: 'added', newHash });
      appendLedger(next, {
        action: 'BASELINE_LOCKED',
        actor,
        actorAccountId,
        nodeId: r.id,
        detail: `${r.id} imported from ${pageLabel}; baseline ${short(newHash)} locked.`,
        timestamp: ts,
      });
      continue;
    }

    if (node.type !== 'REQUIREMENT') {
      changes.push({ requirementId: r.id, kind: 'conflict' });
      continue;
    }

    if (node.source === 'confluence' && node.sourcePageId && node.sourcePageId !== pageId) {
      // Same ID defined on two pages: the page that owns it wins, the other is reported.
      changes.push({ requirementId: r.id, kind: 'conflict', ownerPageId: node.sourcePageId });
      continue;
    }

    const oldHash = sha256(node.currentText);
    const wasDeleted = Boolean(node.deleted);
    Object.assign(node, {
      source: 'confluence',
      product: 'Confluence',
      sourcePageId: pageId,
      sourcePageTitle: page.title,
      sourcePageVersion: page.version ?? null,
      sourceUrl: page.webui || node.sourceUrl || null,
      severity: r.severity || node.severity,
      clauses: r.clauses && r.clauses.length ? r.clauses : node.clauses,
      deleted: false,
    });

    if (oldHash !== newHash || wasDeleted) {
      node.currentText = r.text;
      node.currentHash = newHash;
      if (node.titleFromText) node.title = titleFromText(r.text);
      const backToBaseline = newHash === node.baselineHash;
      const kind = wasDeleted ? 'restored' : 'changed';
      changes.push({ requirementId: r.id, kind, oldHash, newHash, backToBaseline });
      appendLedger(next, {
        action: backToBaseline ? 'SPEC_REVERTED' : 'SPEC_CHANGED',
        actor,
        actorAccountId,
        nodeId: r.id,
        detail: `${r.id} ${wasDeleted ? 'restored' : 'edited'} in ${pageLabel}: ${short(oldHash)} → ${short(newHash)}${
          backToBaseline ? ' (matches approved baseline again)' : '; downstream verification is now SUSPECT'
        }.`,
        timestamp: ts,
      });
    }
  }

  // Requirements that used to live on this page but are gone now.
  for (const node of next.nodes) {
    if (node.type !== 'REQUIREMENT' || node.sourcePageId !== pageId || seenIds.has(node.id) || node.deleted) continue;
    const oldHash = sha256(node.currentText);
    node.deleted = true;
    node.currentText = '';
    node.currentHash = sha256('');
    changes.push({ requirementId: node.id, kind: 'removed', oldHash, newHash: node.currentHash });
    appendLedger(next, {
      action: 'SPEC_REQUIREMENT_REMOVED',
      actor,
      actorAccountId,
      nodeId: node.id,
      detail: `${node.id} no longer appears in ${pageLabel} (was ${short(oldHash)}).`,
      timestamp: ts,
    });
  }

  next.specSources = next.specSources || [];
  const existing = next.specSources.find((s) => s.pageId === pageId);
  const sourceRecord = {
    pageId,
    title: page.title,
    version: page.version ?? null,
    webui: page.webui || null,
    spaceId: page.spaceId || null,
    requirementCount: requirements.length,
    lastSyncedAt: ts,
  };
  if (existing) Object.assign(existing, sourceRecord);
  else next.specSources.push({ ...sourceRecord, linkedAt: ts });

  return { graph: next, changes };
}

/** Demo trigger: rewrite a demo requirement's text as if someone edited the spec. */
function mutateRequirement(rawGraph, requirementId = 'REQ-101', newText = null, actor = 'Demo drift simulator', now) {
  const next = clone(rawGraph);
  const req = next.nodes.find((n) => n.id === requirementId || n.key === requirementId);
  if (!req || req.type !== 'REQUIREMENT') {
    throw new Error(`Requirement ${requirementId} not found.`);
  }
  if (req.source === 'confluence') {
    throw new Error(`${req.key} is tracked from Confluence page "${req.sourcePageTitle}". Edit the page itself to change it.`);
  }
  const mutatedText =
    newText ||
    'Maximum continuous infusion flow rate MUST NOT exceed 150 mL/hr; hardware occlusion cutoff MUST trigger within 350 ms (IEC 62304 §5.5.3, 21 CFR 820.30(g)).';

  const oldHash = sha256(req.currentText);
  const newHash = sha256(mutatedText);
  req.currentText = mutatedText;
  req.currentHash = newHash;

  appendLedger(next, {
    action: 'SPEC_CHANGE_SIMULATED',
    actor,
    nodeId: req.id,
    detail: `Demo: ${req.key} text changed (${short(oldHash)} → ${short(newHash)}).`,
    timestamp: now,
  });
  return next;
}

/**
 * Verification evidence must point at something an auditor can look up: a URL, a run / build /
 * ticket identifier, or a "#123" reference. "ok" or "looks fine" is rejected.
 */
function validateEvidence(verificationEvidence) {
  const evidence = normalizeText(verificationEvidence);
  if (evidence.length < 8) {
    throw new Error('Verification evidence is required: at least 8 characters, e.g. "CI run #4821" or a test-report URL.');
  }
  const concrete =
    /https?:\/\/\S+/i.test(evidence) ||
    /#\d+/.test(evidence) ||
    /\b[A-Z][A-Z0-9]*-\d+\b/.test(evidence) ||
    /\b(?:run|build|job|pipeline|report|record|execution|cycle|pr|mr|commit)\s*[:#]?\s*[0-9a-f]{3,}\b/i.test(evidence);
  if (!concrete) {
    throw new Error(
      'Verification evidence must reference something an auditor can look up: a URL, a run/build ID (e.g. "run 4821"), "#123", or an issue key.'
    );
  }
  return evidence;
}

/**
 * Re-verify a node with a signed, evidence-backed record.
 *  - STORY/TEST must be SUSPECT; its verification records are moved to the requirement's current hash.
 *  - A DRIFTED REQUIREMENT can be approved only once nothing downstream is still SUSPECT.
 * When every downstream item of a changed requirement has been re-verified, the new text is
 * automatically promoted to the approved baseline.
 *
 * `signer` = { accountId, displayName?, via } and is mandatory: every clearance is attributable.
 */
function reverifyNode(rawGraph, nodeId, verificationEvidence, signer, now) {
  if (!signer || !signer.accountId) {
    throw new Error('Re-verification must be signed by an authenticated Atlassian account.');
  }
  const evidence = validateEvidence(verificationEvidence);
  const ts = now || new Date().toISOString();

  const next = clone(rawGraph);
  const before = evaluateGraph(next);
  const targetEval = before.nodes.find(
    (n) => n.id === nodeId || String(n.key).toUpperCase() === String(nodeId || '').toUpperCase()
  );
  if (!targetEval) throw new Error(`Node ${nodeId} not found in the compliance graph.`);
  const target = next.nodes.find((n) => n.id === targetEval.id);
  const signerLabel = signer.displayName || signer.accountId;
  const via = signer.via || 'SuspectLink';

  let meaning;
  if (target.type === 'REQUIREMENT') {
    if (targetEval.status === 'UNVERIFIED') {
      throw new Error(
        `${target.key} has no verification test. A signature cannot close a coverage gap: trace a test to it (label a Jira test issue "${target.key}" or link it to a story that has that label).`
      );
    }
    if (targetEval.status !== 'DRIFTED') {
      throw new Error(`${target.key} is ${targetEval.status}; there is no spec change to approve.`);
    }
    const stillSuspect = before.nodes.filter((n) => n.status === 'SUSPECT' && n.taintSources.includes(target.id));
    if (stillSuspect.length) {
      throw new Error(
        `Cannot approve ${target.key}: ${stillSuspect.length} downstream node(s) (${stillSuspect
          .map((s) => s.key)
          .join(', ')}) are still SUSPECT and must be re-verified first.`
      );
    }
    target.baselineText = target.currentText;
    target.baselineHash = sha256(target.currentText);
    target.lastVerifiedAt = ts;
    meaning = `Approved change to ${target.key}; new baseline ${short(target.baselineHash)}`;
  } else {
    if (targetEval.status !== 'SUSPECT') {
      throw new Error(`${target.key} is ${targetEval.status}; only SUSPECT items need re-verification.`);
    }
    target.verifiedParentHashes = target.verifiedParentHashes || {};
    const against = [];
    for (const reqId of targetEval.taintSources) {
      const reqNode = next.nodes.find((n) => n.id === reqId);
      if (!reqNode) continue;
      const h = sha256(reqNode.currentText);
      target.verifiedParentHashes[reqNode.id] = h;
      against.push(`${reqNode.key}@${short(h, 12)}`);
    }
    target.lastVerifiedAt = ts;
    target.lastVerificationEvidence = evidence;
    meaning = `Re-verified ${target.key} against ${against.join(', ')}`;
  }

  const signature = {
    signedAt: ts,
    signerAccountId: signer.accountId,
    signerName: signerLabel,
    via,
    meaning,
    evidence,
  };
  target.signatures = [...(target.signatures || []), signature].slice(-MAX_SIGNATURES_PER_NODE);

  appendLedger(next, {
    action: target.type === 'REQUIREMENT' ? 'SPEC_CHANGE_APPROVED' : 'SUSPECT_CLEARED',
    actor: `${signerLabel} via ${via}`,
    actorAccountId: signer.accountId,
    nodeId: target.id,
    detail: `${meaning}. Evidence: "${evidence}".`,
    timestamp: ts,
  });

  // Auto-promote changed requirements whose downstream is now fully re-verified.
  const after = evaluateGraph(next);
  for (const reqEval of after.nodes) {
    if (reqEval.type !== 'REQUIREMENT' || reqEval.status !== 'DRIFTED') continue;
    const remaining = after.nodes.filter((n) => n.status === 'SUSPECT' && n.taintSources.includes(reqEval.id));
    const hasDownstream = after.edges.some((e) => e.from === reqEval.id && after.nodes.find((n) => n.id === e.to && n.type !== 'REGULATION'));
    if (remaining.length || !hasDownstream) continue;
    if (!targetEval.taintSources.includes(reqEval.id) && reqEval.id !== target.id) continue;
    const rawReq = next.nodes.find((n) => n.id === reqEval.id);
    rawReq.baselineText = rawReq.currentText;
    rawReq.baselineHash = sha256(rawReq.currentText);
    rawReq.lastVerifiedAt = ts;
    appendLedger(next, {
      action: 'BASELINE_PROMOTED',
      actor: 'SuspectLink',
      nodeId: rawReq.id,
      detail: `All downstream items of ${rawReq.key} re-verified; ${rawReq.deleted ? 'removal approved' : `baseline promoted to ${short(rawReq.baselineHash)}`}.`,
      timestamp: ts,
    });
  }

  return next;
}

/** Single-node report used by the Rovo agent, the MCP server and the issue panel. */
function inspectComplianceTarget(evaluatedGraph, issueOrReqKey) {
  const query = String(issueOrReqKey || '').trim().toUpperCase();
  const node = evaluatedGraph.nodes.find((n) => n.id.toUpperCase() === query || String(n.key).toUpperCase() === query);

  if (!node) {
    const keys = evaluatedGraph.nodes.map((n) => n.key);
    return {
      found: false,
      query: issueOrReqKey,
      releaseDecision: evaluatedGraph.releaseGate.decision,
      codeChangeBlocked: false,
      message: `"${issueOrReqKey}" is not traced by SuspectLink. Traced keys: ${keys.slice(0, 40).join(', ')}${keys.length > 40 ? ', …' : ''}`,
    };
  }

  const describe = (edge, otherId) => {
    const other = evaluatedGraph.nodes.find((n) => n.id === otherId);
    return other
      ? { id: other.id, key: other.key, type: other.type, status: other.status, relation: edge.relation, tainted: edge.tainted }
      : null;
  };
  const upstream = evaluatedGraph.edges.filter((e) => e.to === node.id).map((e) => describe(e, e.from)).filter(Boolean);
  const downstream = evaluatedGraph.edges.filter((e) => e.from === node.id).map((e) => describe(e, e.to)).filter(Boolean);

  const blocked =
    ['SUSPECT', 'DRIFTED', 'UNVERIFIED'].includes(node.status) || downstream.some((d) => d.status === 'SUSPECT');

  const remediation = [];
  if (node.status === 'SUSPECT') {
    remediation.push(`Re-run the verification for ${node.key} against the current text of ${node.taintSources.join(', ')}.`);
    remediation.push('Record the result with clear-suspect-link, citing a run ID, report URL or issue key as evidence.');
  } else if (node.status === 'DRIFTED') {
    remediation.push(`Re-verify every SUSPECT item downstream of ${node.key}; its new text is promoted automatically afterwards.`);
  } else if (node.status === 'UNVERIFIED') {
    remediation.push(`Trace a verification test to ${node.key} (Jira label "${node.key}" on a test issue, or link a test to a story that has it).`);
  }

  return {
    found: true,
    node: {
      id: node.id,
      key: node.key,
      type: node.type,
      title: node.title,
      status: node.status,
      severity: node.severity,
      owner: node.owner,
      source: node.source,
      clauses: node.clauses || [],
      baselineHash: node.baselineHash ? short(node.baselineHash, 12) : null,
      currentHash: node.currentHash ? short(node.currentHash, 12) : null,
      taintSources: node.taintSources,
      taintReasons: node.taintReasons,
      textDelta: node.textDelta,
      lastVerifiedAt: node.lastVerifiedAt || null,
      signatures: (node.signatures || []).slice(-5),
    },
    upstream,
    downstream,
    codeChangeBlocked: blocked,
    remediation,
    verdict: blocked
      ? `BLOCKED (${node.status}): do not merge or release changes touching ${node.key} until its traceability is re-verified.`
      : `CLEAR (${node.status}): ${node.key} matches its approved requirement baseline.`,
  };
}

module.exports = {
  SCHEMA_VERSION,
  GENESIS_HASH,
  LEDGER_MAX_ENTRIES,
  REQUIREMENT_ID_PATTERN,
  normalizeText,
  sha256,
  short,
  clone,
  isRequirementId,
  computeTextDelta,
  extractClauses,
  storageToLines,
  extractRequirements,
  appendLedger,
  verifyLedger,
  createEmptyGraph,
  createDefaultWorkspaceGraph,
  upstreamRequirementIds,
  lockNewTraceBaselines,
  evaluateGraph,
  diffStatuses,
  applySpecSnapshot,
  mutateRequirement,
  validateEvidence,
  reverifyNode,
  inspectComplianceTarget,
};
