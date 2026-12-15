'use strict';

const crypto = require('crypto');

/**
 * Compute deterministic SHA-256 hex digest for requirement / artifact text.
 * Normalizes line endings and trims outer whitespace so formatting noise does not cause false positives.
 */
function sha256(text) {
  const normalized = String(text || '').replace(/\r\n/g, '\n').trim();
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
}

/**
 * Compute a concise word-level diff summary between baseline and current requirement text.
 */
function computeTextDelta(baselineText, currentText) {
  const before = String(baselineText || '').trim();
  const after = String(currentText || '').trim();
  if (before === after) {
    return { changed: false, removed: [], added: [] };
  }
  const beforeTokens = before.split(/\s+/);
  const afterTokens = after.split(/\s+/);
  const beforeSet = new Set(beforeTokens);
  const afterSet = new Set(afterTokens);
  const removed = beforeTokens.filter((t) => !afterSet.has(t));
  const added = afterTokens.filter((t) => !beforeSet.has(t));
  return {
    changed: true,
    before,
    after,
    removed: [...new Set(removed)].slice(0, 12),
    added: [...new Set(added)].slice(0, 12),
  };
}

/**
 * Default regulated MedTech / FinTech / Automotive compliance baseline graph.
 * Designed so judges installing on a fresh Atlassian Developer site immediately see
 * a realistic IEC 62304 / FDA 21 CFR 820.30 / SOC2 traceability topology, and can
 * also merge live Jira issues & Teamwork Graph nodes from their own site.
 */
function createDefaultWorkspaceGraph(projectKey = 'MED') {
  const req101Baseline =
    'Maximum continuous infusion flow rate MUST NOT exceed 120 mL/hr; hardware occlusion cutoff MUST trigger within 500 ms.';
  const req102Baseline =
    'All patient dosing audit logs MUST be signed with SHA-256 and retained immutably for 7 years per 21 CFR Part 11.';
  const req103Baseline =
    'Wireless telemetry session tokens MUST expire after 15 minutes of inactivity and require mTLS re-authentication.';

  const req101Hash = sha256(req101Baseline);
  const req102Hash = sha256(req102Baseline);
  const req103Hash = sha256(req103Baseline);

  const nodes = [
    // Layer 0: Regulatory Clauses
    {
      id: 'REG-IEC-62304',
      type: 'REGULATION',
      key: 'IEC 62304 §5.5.3',
      title: 'Software Unit Verification & Safety-Critical Traceability',
      severity: 'CRITICAL',
      product: 'Teamwork Graph External Clause',
      owner: 'QA / Regulatory Affairs',
      baselineText: 'IEC 62304 Class C medical software requires bidirectional traceability between requirements, architecture, and verification tests.',
      currentText: 'IEC 62304 Class C medical software requires bidirectional traceability between requirements, architecture, and verification tests.',
      baselineHash: sha256('IEC 62304 Class C medical software requires bidirectional traceability between requirements, architecture, and verification tests.'),
      currentHash: sha256('IEC 62304 Class C medical software requires bidirectional traceability between requirements, architecture, and verification tests.'),
      clauses: ['IEC 62304 §5.5.3', 'FDA 21 CFR 820.30(g)'],
    },
    {
      id: 'REG-21CFR11',
      type: 'REGULATION',
      key: 'FDA 21 CFR Part 11',
      title: 'Electronic Records, Immutable Audit Trails & Sign-Off',
      severity: 'HIGH',
      product: 'Teamwork Graph External Clause',
      owner: 'Compliance Officer',
      baselineText: 'Electronic audit logs must detect unauthorized alteration and preserve cryptographic provenance.',
      currentText: 'Electronic audit logs must detect unauthorized alteration and preserve cryptographic provenance.',
      baselineHash: sha256('Electronic audit logs must detect unauthorized alteration and preserve cryptographic provenance.'),
      currentHash: sha256('Electronic audit logs must detect unauthorized alteration and preserve cryptographic provenance.'),
      clauses: ['FDA 21 CFR Part 11', 'SOC2 CC8.1'],
    },

    // Layer 1: Confluence Requirements
    {
      id: 'REQ-101',
      type: 'REQUIREMENT',
      key: 'REQ-101',
      title: 'Infusion Pump Max Flow Rate & Occlusion Cutoff',
      severity: 'CRITICAL',
      product: 'Confluence',
      owner: 'Dr. Elena Vance (Systems Safety)',
      baselineText: req101Baseline,
      currentText: req101Baseline,
      baselineHash: req101Hash,
      currentHash: req101Hash,
      clauses: ['IEC 62304 §5.5.3', 'FDA 21 CFR 820.30(g)'],
      lastVerifiedAt: '2026-12-10T14:20:00Z',
    },
    {
      id: 'REQ-102',
      type: 'REQUIREMENT',
      key: 'REQ-102',
      title: 'Tamper-Evident Dosing Audit Log Retention',
      severity: 'HIGH',
      product: 'Confluence',
      owner: 'Marcus Chen (Security Compliance)',
      baselineText: req102Baseline,
      currentText: req102Baseline,
      baselineHash: req102Hash,
      currentHash: req102Hash,
      clauses: ['FDA 21 CFR Part 11', 'SOC2 CC8.1'],
      lastVerifiedAt: '2026-12-11T09:15:00Z',
    },
    {
      id: 'REQ-103',
      type: 'REQUIREMENT',
      key: 'REQ-103',
      title: 'mTLS Telemetry Session Expiry & Re-Auth',
      severity: 'HIGH',
      product: 'Confluence',
      owner: 'Priya Nair (Firmware Security)',
      baselineText: req103Baseline,
      currentText: req103Baseline,
      baselineHash: req103Hash,
      currentHash: req103Hash,
      clauses: ['SOC2 CC6.1', 'IEC 62304 §5.5.3'],
      lastVerifiedAt: '2026-12-12T16:40:00Z',
    },

    // Layer 2: Jira Engineering Stories
    {
      id: `${projectKey}-201`,
      type: 'STORY',
      key: `${projectKey}-201`,
      title: 'Enforce 120 mL/hr PWM flow cap in pump-controller firmware',
      severity: 'CRITICAL',
      product: 'Jira',
      jiraStatus: 'Done',
      owner: 'Liam O’Connor (Embedded)',
      verifiedParentHashes: { 'REQ-101': req101Hash },
      clauses: ['IEC 62304 §5.5.3'],
      lastVerifiedAt: '2026-12-10T18:05:00Z',
    },
    {
      id: `${projectKey}-202`,
      type: 'STORY',
      key: `${projectKey}-202`,
      title: 'Implement 500 ms hardware occlusion watchdog interrupt',
      severity: 'CRITICAL',
      product: 'Jira',
      jiraStatus: 'Done',
      owner: 'Liam O’Connor (Embedded)',
      verifiedParentHashes: { 'REQ-101': req101Hash },
      clauses: ['IEC 62304 §5.5.3', 'FDA 21 CFR 820.30(g)'],
      lastVerifiedAt: '2026-12-10T19:12:00Z',
    },
    {
      id: `${projectKey}-203`,
      type: 'STORY',
      key: `${projectKey}-203`,
      title: 'Append-only SHA-256 dosing ledger writer',
      severity: 'HIGH',
      product: 'Jira',
      jiraStatus: 'Done',
      owner: 'Marcus Chen (Security Compliance)',
      verifiedParentHashes: { 'REQ-102': req102Hash },
      clauses: ['FDA 21 CFR Part 11'],
      lastVerifiedAt: '2026-12-11T15:30:00Z',
    },
    {
      id: `${projectKey}-204`,
      type: 'STORY',
      key: `${projectKey}-204`,
      title: 'Rotate mTLS client certificates on 15-min idle timeout',
      severity: 'HIGH',
      product: 'Jira',
      jiraStatus: 'In Progress',
      owner: 'Priya Nair (Firmware Security)',
      verifiedParentHashes: { 'REQ-103': req103Hash },
      clauses: ['SOC2 CC6.1'],
      lastVerifiedAt: '2026-12-12T17:00:00Z',
    },

    // Layer 3: Verification Tests
    {
      id: 'TEST-301',
      type: 'TEST',
      key: 'TEST-301',
      title: 'Bench HiL Test: Flow Rate Saturation @ 120 mL/hr + Over-Limit Cutout',
      severity: 'CRITICAL',
      product: 'Jira Test Execution',
      jiraStatus: 'Passed',
      owner: 'Sofia Alvarez (V&V Lead)',
      verifiedParentHashes: { 'REQ-101': req101Hash },
      clauses: ['IEC 62304 §5.5.3'],
      lastVerifiedAt: '2026-12-11T10:00:00Z',
    },
    {
      id: 'TEST-302',
      type: 'TEST',
      key: 'TEST-302',
      title: 'Oscilloscope Verification: Occlusion Fault Shutdown < 500 ms',
      severity: 'CRITICAL',
      product: 'Jira Test Execution',
      jiraStatus: 'Passed',
      owner: 'Sofia Alvarez (V&V Lead)',
      verifiedParentHashes: { 'REQ-101': req101Hash },
      clauses: ['IEC 62304 §5.5.3', 'FDA 21 CFR 820.30(g)'],
      lastVerifiedAt: '2026-12-11T11:20:00Z',
    },
    {
      id: 'TEST-303',
      type: 'TEST',
      key: 'TEST-303',
      title: 'Tamper-Detection Suite: Corrupted Ledger Block Rejection',
      severity: 'HIGH',
      product: 'Jira Test Execution',
      jiraStatus: 'Passed',
      owner: 'Sofia Alvarez (V&V Lead)',
      verifiedParentHashes: { 'REQ-102': req102Hash },
      clauses: ['FDA 21 CFR Part 11', 'SOC2 CC8.1'],
      lastVerifiedAt: '2026-12-12T08:45:00Z',
    },
    // Note: REQ-103 intentionally has NO linked TEST node yet so judges also see UNVERIFIED gap detection!
  ];

  const edges = [
    { from: 'REG-IEC-62304', to: 'REQ-101', relation: 'MANDATES' },
    { from: 'REG-IEC-62304', to: 'REQ-103', relation: 'MANDATES' },
    { from: 'REG-21CFR11', to: 'REQ-102', relation: 'MANDATES' },
    { from: 'REQ-101', to: `${projectKey}-201`, relation: 'IMPLEMENTED_BY' },
    { from: 'REQ-101', to: `${projectKey}-202`, relation: 'IMPLEMENTED_BY' },
    { from: 'REQ-102', to: `${projectKey}-203`, relation: 'IMPLEMENTED_BY' },
    { from: 'REQ-103', to: `${projectKey}-204`, relation: 'IMPLEMENTED_BY' },
    { from: `${projectKey}-201`, to: 'TEST-301', relation: 'VERIFIED_BY' },
    { from: `${projectKey}-202`, to: 'TEST-302', relation: 'VERIFIED_BY' },
    { from: `${projectKey}-203`, to: 'TEST-303', relation: 'VERIFIED_BY' },
  ];

  return {
    projectKey,
    dataSource: 'BASELINE_WORKSPACE_GRAPH',
    lastSyncedAt: new Date().toISOString(),
    nodes,
    edges,
    auditLedger: [
      {
        id: 'AUD-0001',
        timestamp: '2026-12-12T17:00:00Z',
        action: 'BASELINE_LOCKED',
        actor: 'SuspectLink Engine',
        nodeId: 'REQ-101',
        detail: `Locked SHA-256 baseline ${req101Hash.slice(0, 12)} across 2 stories and 2 verification tests.`,
      },
    ],
  };
}

/**
 * Evaluate the entire traceability graph deterministically.
 * - Detects DRIFTED requirements (currentHash !== baselineHash)
 * - Propagates SUSPECT taint via BFS to every reachable downstream STORY / TEST
 * - Detects UNVERIFIED requirements (no reachable TEST node)
 * - Computes Release Gate verdict (REFUSED if any SUSPECT or CRITICAL UNVERIFIED exists)
 */
function evaluateGraph(rawGraph) {
  const nodeMap = new Map();
  const outgoing = new Map();
  const incoming = new Map();

  for (const node of rawGraph.nodes) {
    nodeMap.set(node.id, {
      ...node,
      status: 'VERIFIED',
      taintReasons: [],
      taintSources: [],
      taintDepth: 0,
      textDelta:
        node.type === 'REQUIREMENT'
          ? computeTextDelta(node.baselineText, node.currentText)
          : null,
    });
    outgoing.set(node.id, []);
    incoming.set(node.id, []);
  }

  for (const edge of rawGraph.edges) {
    if (outgoing.has(edge.from) && incoming.has(edge.to)) {
      outgoing.get(edge.from).push(edge);
      incoming.get(edge.to).push(edge);
    }
  }

  // Step 1: Identify mutated requirements and BFS-propagate SUSPECT taint downstream
  for (const node of nodeMap.values()) {
    if (node.type !== 'REQUIREMENT') continue;
    const currentHash = sha256(node.currentText);
    node.currentHash = currentHash;

    if (currentHash !== node.baselineHash) {
      node.status = 'DRIFTED';
      node.taintReasons.push(
        `Requirement text mutated: baseline ${node.baselineHash.slice(0, 10)} != current ${currentHash.slice(0, 10)}`
      );

      // BFS downstream from this mutated requirement
      const queue = [{ id: node.id, depth: 0 }];
      const visited = new Set([node.id]);

      while (queue.length > 0) {
        const { id: currId, depth } = queue.shift();
        for (const edge of outgoing.get(currId) || []) {
          const child = nodeMap.get(edge.to);
          if (!child) continue;

          // Check if child was already explicitly re-verified against this exact new requirement hash
          const verifiedHash = child.verifiedParentHashes && child.verifiedParentHashes[node.id];
          if (verifiedHash !== currentHash) {
            child.status = 'SUSPECT';
            child.taintDepth = Math.max(child.taintDepth, depth + 1);
            if (!child.taintSources.includes(node.id)) {
              child.taintSources.push(node.id);
            }
            child.taintReasons.push(
              `Upstream ${node.key} mutated (${node.baselineHash.slice(0, 8)} -> ${currentHash.slice(0, 8)}) after this ${child.type.toLowerCase()} was last verified.`
            );
          }

          if (!visited.has(child.id)) {
            visited.add(child.id);
            queue.push({ id: child.id, depth: depth + 1 });
          }
        }
      }
    }
  }

  // Step 2: Detect UNVERIFIED requirements (no reachable TEST node downstream)
  for (const node of nodeMap.values()) {
    if (node.type !== 'REQUIREMENT') continue;
    const queue = [node.id];
    const visited = new Set([node.id]);
    let hasTest = false;

    while (queue.length > 0) {
      const currId = queue.shift();
      for (const edge of outgoing.get(currId) || []) {
        const child = nodeMap.get(edge.to);
        if (!child) continue;
        if (child.type === 'TEST') {
          hasTest = true;
        }
        if (!visited.has(child.id)) {
          visited.add(child.id);
          queue.push(child.id);
        }
      }
    }

    if (!hasTest) {
      if (node.status === 'VERIFIED') {
        node.status = 'UNVERIFIED';
      }
      node.taintReasons.push('Coverage gap: zero downstream verification tests linked in Teamwork Graph.');
    }
  }

  // Step 3: Detect ORPHANED stories/tests (no upstream links)
  for (const node of nodeMap.values()) {
    if ((node.type === 'STORY' || node.type === 'TEST') && (incoming.get(node.id) || []).length === 0) {
      node.status = 'ORPHANED';
      node.taintReasons.push('Orphaned work item: no upstream requirement link found.');
    }
  }

  const evaluatedNodes = Array.from(nodeMap.values());
  const driftedNodes = evaluatedNodes.filter((n) => n.status === 'DRIFTED');
  const suspectNodes = evaluatedNodes.filter((n) => n.status === 'SUSPECT');
  const unverifiedNodes = evaluatedNodes.filter((n) => n.status === 'UNVERIFIED');
  const orphanNodes = evaluatedNodes.filter((n) => n.status === 'ORPHANED');

  const evaluatedEdges = rawGraph.edges.map((edge) => {
    const src = nodeMap.get(edge.from);
    const dst = nodeMap.get(edge.to);
    const isTainted =
      (src && (src.status === 'DRIFTED' || src.status === 'SUSPECT')) &&
      (dst && dst.status === 'SUSPECT');
    return {
      ...edge,
      tainted: Boolean(isTainted),
    };
  });

  // Deterministic compliance score (0-100)
  const totalCheckable = evaluatedNodes.filter((n) => n.type !== 'REGULATION').length || 1;
  const healthyCount = evaluatedNodes.filter(
    (n) => n.type !== 'REGULATION' && n.status === 'VERIFIED'
  ).length;
  const complianceScore = Math.round((healthyCount / totalCheckable) * 100);

  // Deterministic Release Gate
  const blockingReceipts = [];
  for (const n of [...driftedNodes, ...suspectNodes, ...unverifiedNodes, ...orphanNodes]) {
    blockingReceipts.push({
      nodeId: n.id,
      key: n.key,
      type: n.type,
      status: n.status,
      severity: n.severity || 'HIGH',
      clauses: n.clauses || [],
      reason: n.taintReasons[0] || 'Compliance gap detected',
    });
  }

  const hasHardBlocker =
    driftedNodes.length > 0 ||
    suspectNodes.length > 0 ||
    unverifiedNodes.some((n) => n.severity === 'CRITICAL' || n.severity === 'HIGH');

  const releaseGate = {
    decision: hasHardBlocker ? 'REFUSED' : 'APPROVED',
    complianceScore,
    driftedCount: driftedNodes.length,
    suspectCount: suspectNodes.length,
    unverifiedCount: unverifiedNodes.length,
    orphanCount: orphanNodes.length,
    blockingReceipts,
    summary: hasHardBlocker
      ? `RELEASE REFUSED: ${suspectNodes.length} SUSPECT downstream item(s), ${driftedNodes.length} drifted requirement(s), and ${unverifiedNodes.length} unverified requirement(s) violate regulatory traceability.`
      : 'RELEASE APPROVED: 100% of requirements and downstream verification tests match cryptographic baseline hashes.',
  };

  return {
    ...rawGraph,
    nodes: evaluatedNodes,
    edges: evaluatedEdges,
    releaseGate,
  };
}

/**
 * 10-Second Code Trigger: Mutate a requirement to simulate silent Confluence spec drift.
 */
function mutateRequirement(rawGraph, requirementId = 'REQ-101', newText = null, actor = 'Confluence Spec Edit (Demo Trigger)') {
  const next = JSON.parse(JSON.stringify(rawGraph));
  const req = next.nodes.find((n) => n.id === requirementId || n.key === requirementId);
  if (!req || req.type !== 'REQUIREMENT') {
    throw new Error(`Requirement ${requirementId} not found.`);
  }

  const mutatedText =
    newText ||
    'Maximum continuous infusion flow rate MUST NOT exceed 150 mL/hr (raised from 120 mL/hr); hardware occlusion cutoff MUST trigger within 350 ms.';

  const oldHash = sha256(req.currentText);
  const newHash = sha256(mutatedText);
  req.currentText = mutatedText;
  req.currentHash = newHash;

  next.auditLedger = next.auditLedger || [];
  next.auditLedger.unshift({
    id: `AUD-${String(next.auditLedger.length + 1).padStart(4, '0')}`,
    timestamp: new Date().toISOString(),
    action: 'SPEC_DRIFT_DETECTED',
    actor,
    nodeId: req.id,
    detail: `Requirement ${req.key} mutated (${oldHash.slice(0, 10)} -> ${newHash.slice(0, 10)}). Propagated SUSPECT taint downstream.`,
  });

  return next;
}

/**
 * Re-verify a SUSPECT node with mandatory concrete verification evidence.
 * If all downstream nodes of a drifted requirement are re-verified, automatically locks the new requirement baseline.
 */
function reverifyNode(rawGraph, nodeId, verificationEvidence, actor = 'V&V Engineer') {
  const evidence = String(verificationEvidence || '').trim();
  if (evidence.length < 6) {
    throw new Error('Verification evidence is required (minimum 6 characters, e.g., CI run ID or bench test sign-off).');
  }

  const next = JSON.parse(JSON.stringify(rawGraph));
  const evaluatedBefore = evaluateGraph(next);
  const targetEval = evaluatedBefore.nodes.find((n) => n.id === nodeId || n.key === nodeId);
  if (!targetEval) {
    throw new Error(`Node ${nodeId} not found in compliance graph.`);
  }

  const target = next.nodes.find((n) => n.id === targetEval.id);
  const now = new Date().toISOString();

  if (target.type === 'REQUIREMENT') {
    // Only allow locking requirement baseline if NO downstream nodes remain SUSPECT from it
    const stillSuspect = evaluatedBefore.nodes.filter(
      (n) => n.status === 'SUSPECT' && n.taintSources.includes(target.id)
    );
    if (stillSuspect.length > 0) {
      throw new Error(
        `Cannot clear ${target.key}: ${stillSuspect.length} downstream node(s) (${stillSuspect
          .map((s) => s.key)
          .join(', ')}) are still SUSPECT and must be re-verified first.`
      );
    }
    target.baselineText = target.currentText;
    target.baselineHash = sha256(target.currentText);
    target.lastVerifiedAt = now;
  } else {
    target.verifiedParentHashes = target.verifiedParentHashes || {};
    for (const sourceReqId of targetEval.taintSources) {
      const reqNode = next.nodes.find((n) => n.id === sourceReqId);
      if (reqNode) {
        target.verifiedParentHashes[reqNode.id] = sha256(reqNode.currentText);
      }
    }
    target.lastVerifiedAt = now;
    target.lastVerificationEvidence = evidence;
  }

  next.auditLedger = next.auditLedger || [];
  next.auditLedger.unshift({
    id: `AUD-${String(next.auditLedger.length + 1).padStart(4, '0')}`,
    timestamp: now,
    action: 'SUSPECT_CLEARED',
    actor,
    nodeId: target.id,
    detail: `Re-verified ${target.key} with evidence: "${evidence}".`,
  });

  // Auto-promote any DRIFTED requirement whose downstream nodes are now 100% re-verified
  const evaluatedAfter = evaluateGraph(next);
  for (const reqEval of evaluatedAfter.nodes) {
    if (reqEval.type === 'REQUIREMENT' && reqEval.status === 'DRIFTED') {
      const remainingSuspect = evaluatedAfter.nodes.filter(
        (n) => n.status === 'SUSPECT' && n.taintSources.includes(reqEval.id)
      );
      if (remainingSuspect.length === 0) {
        const rawReq = next.nodes.find((n) => n.id === reqEval.id);
        rawReq.baselineText = rawReq.currentText;
        rawReq.baselineHash = sha256(rawReq.currentText);
        rawReq.lastVerifiedAt = now;
        next.auditLedger.unshift({
          id: `AUD-${String(next.auditLedger.length + 1).padStart(4, '0')}`,
          timestamp: now,
          action: 'BASELINE_PROMOTED',
          actor: 'SuspectLink Engine',
          nodeId: rawReq.id,
          detail: `All downstream artifacts re-verified. Promoted ${rawReq.key} baseline to ${rawReq.baselineHash.slice(0, 10)}.`,
        });
      }
    }
  }

  return next;
}

/**
 * Inspect a single Jira issue or Requirement ID for MCP / Rovo Agent queries.
 */
function inspectComplianceTarget(evaluatedGraph, issueOrReqKey) {
  const query = String(issueOrReqKey || '').trim().toUpperCase();
  const node = evaluatedGraph.nodes.find(
    (n) => n.id.toUpperCase() === query || n.key.toUpperCase() === query
  );

  if (!node) {
    return {
      found: false,
      query: issueOrReqKey,
      releaseDecision: evaluatedGraph.releaseGate.decision,
      message: `No compliance node matched "${issueOrReqKey}". Available keys: ${evaluatedGraph.nodes
        .map((n) => n.key)
        .join(', ')}`,
    };
  }

  const upstream = evaluatedGraph.edges
    .filter((e) => e.to === node.id)
    .map((e) => ({
      relation: e.relation,
      tainted: e.tainted,
      node: evaluatedGraph.nodes.find((n) => n.id === e.from),
    }))
    .filter((x) => x.node)
    .map((x) => ({
      id: x.node.id,
      key: x.node.key,
      type: x.node.type,
      status: x.node.status,
      relation: x.relation,
      tainted: x.tainted,
    }));

  const downstream = evaluatedGraph.edges
    .filter((e) => e.from === node.id)
    .map((e) => ({
      relation: e.relation,
      tainted: e.tainted,
      node: evaluatedGraph.nodes.find((n) => n.id === e.to),
    }))
    .filter((x) => x.node)
    .map((x) => ({
      id: x.node.id,
      key: x.node.key,
      type: x.node.type,
      status: x.node.status,
      relation: x.relation,
      tainted: x.tainted,
    }));

  const blocked =
    node.status === 'SUSPECT' ||
    node.status === 'DRIFTED' ||
    node.status === 'UNVERIFIED' ||
    downstream.some((d) => d.status === 'SUSPECT');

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
      clauses: node.clauses || [],
      baselineHash: node.baselineHash ? node.baselineHash.slice(0, 12) : null,
      currentHash: node.currentHash ? node.currentHash.slice(0, 12) : null,
      taintReasons: node.taintReasons,
      textDelta: node.textDelta,
    },
    upstream,
    downstream,
    codeChangeBlocked: blocked,
    verdict: blocked
      ? `BLOCKED (${node.status}): Do not merge or deploy changes touching ${node.key} until SUSPECT links are re-verified.`
      : `CLEAR (${node.status}): ${node.key} matches its cryptographic regulatory baseline.`,
  };
}

module.exports = {
  sha256,
  computeTextDelta,
  createDefaultWorkspaceGraph,
  evaluateGraph,
  mutateRequirement,
  reverifyNode,
  inspectComplianceTarget,
};
