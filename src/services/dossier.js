'use strict';

const { short } = require('../engine/taintEngine');

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Build the regulatory traceability dossier from an evaluated graph: Markdown for the app and
 * Confluence storage format for publishing. Pure; `now` is injectable for tests.
 *
 * The dossier quotes the audit ledger head hash. Anyone holding a published dossier can later
 * check that the ledger still verifies and still contains that hash, which makes rewriting the
 * stored ledger detectable even by someone with storage access.
 */
function buildDossier(evaluated, projectKey, now = new Date().toISOString()) {
  const gate = evaluated.releaseGate;
  const ledger = evaluated.ledgerIntegrity;
  const requirements = evaluated.nodes.filter((n) => n.type === 'REQUIREMENT');
  const signatures = evaluated.nodes
    .flatMap((n) => (n.signatures || []).map((s) => ({ ...s, key: n.key })))
    .sort((a, b) => String(b.signedAt).localeCompare(String(a.signedAt)))
    .slice(0, 25);
  const title = `SuspectLink Traceability Dossier: ${projectKey}, ${now.slice(0, 16).replace('T', ' ')} UTC, ${gate.decision}`;

  const md = [
    `# SuspectLink Regulatory Traceability Dossier (${projectKey})`,
    `Generated: ${now}`,
    `Data sources: ${evaluated.dataSource}`,
    `Release gate: **${gate.decision}** (compliance score ${gate.complianceScore}%)`,
    `Audit ledger: ${ledger.valid ? `intact, ${ledger.entries} entries, head hash \`${ledger.headHash}\`` : `BROKEN at ${ledger.brokenAt.id} (${ledger.brokenAt.reason})`}`,
    '',
    '## Blocking findings',
    ...(gate.blockingReceipts.length
      ? gate.blockingReceipts.map((r) => `- **${r.key}** [${r.status} | ${r.severity}] (${r.clauses.join(', ') || 'no clause'}): ${r.reason}`)
      : ['- None. Every traced requirement has verification recorded against its current SHA-256 hash.']),
    '',
    '## Warnings',
    ...(gate.warnings.length ? gate.warnings.map((r) => `- **${r.key}** [${r.status}]: ${r.reason}`) : ['- None.']),
    '',
    '## Requirement baseline registry',
    ...requirements.map(
      (n) =>
        `- **${n.key}** (${n.status}, ${n.source}${n.sourcePageTitle ? `: "${n.sourcePageTitle}" v${n.sourcePageVersion}` : ''}): baseline \`${short(n.baselineHash, 12)}\`, current \`${short(n.currentHash, 12)}\``
    ),
    '',
    '## Recent signed re-verifications',
    ...(signatures.length
      ? signatures.map((s) => `- ${s.signedAt} **${s.key}**: ${s.meaning}. Signed by ${s.signerName} via ${s.via}. Evidence: ${s.evidence}`)
      : ['- None recorded.']),
  ].join('\n');

  const statusColor = { VERIFIED: 'Green', SUSPECT: 'Red', DRIFTED: 'Red', UNVERIFIED: 'Yellow', ORPHANED: 'Grey', RETIRED: 'Grey' };
  const lozenge = (status, colour) =>
    `<ac:structured-macro ac:name="status"><ac:parameter ac:name="colour">${colour || statusColor[status] || 'Grey'}</ac:parameter><ac:parameter ac:name="title">${esc(status)}</ac:parameter></ac:structured-macro>`;
  const row = (cells, th = false) => `<tr>${cells.map((c) => (th ? `<th>${c}</th>` : `<td>${c}</td>`)).join('')}</tr>`;

  const storageHtml = [
    `<p><strong>Release gate:</strong> ${lozenge(gate.decision, gate.decision === 'APPROVED' ? 'Green' : 'Red')} · compliance score ${gate.complianceScore}% · data sources ${esc(evaluated.dataSource)} · generated ${esc(now)}</p>`,
    `<p><strong>Audit ledger:</strong> ${
      ledger.valid
        ? `intact (${ledger.entries} entries). Head hash <code>${ledger.headHash}</code>. Keep this page: the hash lets anyone confirm later that the ledger was not rewritten.`
        : `BROKEN at ${esc(ledger.brokenAt.id)}: ${esc(ledger.brokenAt.reason)}`
    }</p>`,
    '<h2>Blocking findings</h2>',
    gate.blockingReceipts.length
      ? `<table><tbody>${row(['Item', 'Status', 'Severity', 'Clauses', 'Reason'], true)}${gate.blockingReceipts
          .map((r) => row([`<strong>${esc(r.key)}</strong>`, lozenge(r.status), esc(r.severity), esc(r.clauses.join(', ')), esc(r.reason)]))
          .join('')}</tbody></table>`
      : '<p>None. Every traced requirement has verification recorded against its current SHA-256 hash.</p>',
    '<h2>Requirement baseline registry</h2>',
    `<table><tbody>${row(['Requirement', 'Status', 'Source', 'Baseline SHA-256', 'Current SHA-256'], true)}${requirements
      .map((n) =>
        row([
          `<strong>${esc(n.key)}</strong><br/>${esc(n.title)}`,
          lozenge(n.status),
          esc(n.sourcePageTitle ? `${n.sourcePageTitle} v${n.sourcePageVersion}` : n.source),
          `<code>${short(n.baselineHash, 16)}</code>`,
          `<code>${short(n.currentHash, 16)}</code>`,
        ])
      )
      .join('')}</tbody></table>`,
    '<h2>Recent signed re-verifications</h2>',
    signatures.length
      ? `<table><tbody>${row(['When', 'Item', 'Meaning', 'Signer', 'Evidence'], true)}${signatures
          .map((s) => row([esc(s.signedAt), esc(s.key), esc(s.meaning), esc(`${s.signerName} via ${s.via}`), esc(s.evidence)]))
          .join('')}</tbody></table>`
      : '<p>None recorded.</p>',
  ].join('');

  return {
    title,
    markdown: md,
    storageHtml,
    releaseGate: gate,
    ledgerHeadHash: ledger.headHash,
  };
}

module.exports = { buildDossier };
