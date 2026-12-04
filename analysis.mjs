const DEFAULT_MODEL = 'gemini-3.1-flash-lite';
const METADATA_TOKEN_URL =
  'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token';
const ACCESS_METHOD_UNKNOWN = 'How the account was accessed is unknown.';
const PUBLISHER_UNKNOWN = 'No matching publishing record identifies the publisher.';
const CHECK_IDS = new Set([
  'maintenance', 'publishing-event', 'account-eligibility', 'publishing-access',
  'sessions', 'approved-content', 'permit-record',
]);
const CHECK_STATUSES = new Set(['passed', 'review', 'not_applicable']);

const roles = {
  investigate: {
    findings: ['matched_publish_event', 'needs_evidence'],
    instruction: 'Compare the observed and approved homepage revisions. Identify the publishing account only if its audit event matches the observed revision. Account attribution does not identify who operated the account or how they gained access.',
  },
  scope: {
    findings: ['scoped_restore', 'hold_for_review'],
    instruction: 'Review whether the matching publishing event and account status support the scoped recovery the server attempted. Explain which approved revision, publishing grant, and active sessions were addressed, or explain which evidence requires review. Do not claim any action beyond the listed server checks.',
  },
  verify: {
    findings: ['verified', 'needs_review'],
    instruction: 'Independently review the approved content fingerprint, permit-record status, and individual publishing results. Before both publishing results are present, a positive finding refers only to readiness checks. Report pending or unexpected editor attempts accurately. Avoid calling a missing permit record a preserved permit.',
  },
};

export async function analyzeIncident(incident) {
  return runRecoveryAgent('investigate', incident);
}

export async function runRecoveryAgent(role, incident, prior = [], options = {}) {
  if (!Object.hasOwn(roles, role)) throw new TypeError('Unknown recovery agent');
  const evidence = evidenceFor(incident);
  const allowedFinding = findingFor(role, evidence);
  const requiredEvidenceIds = requiredIdsFor(role, evidence);
  const allowedEvidenceIds = new Set([
    evidence.observedRevisionId, evidence.approvedRevisionId, evidence.publishEvent?.id,
    evidence.account?.id, ...evidence.checks.map(({ id }) => id),
  ].filter(Boolean));
  const unknowns = unknownsFor(role, evidence);
  const { GOOGLE_CLOUD_PROJECT: project, GEMINI_API_KEY: key } = process.env;
  const provider = project ? 'Vertex AI' : key ? 'Gemini API' : null;
  const unavailable = (summary) => ({
    provider, summary, evidenceIds: [], unknowns, status: 'unavailable', finding: null,
  });

  if (!provider) {
    return unavailable('Gemini is unconfigured. Review the server checks and publishing evidence.');
  }

  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const timeout = AbortSignal.timeout(8_000);
  const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
  try {
    signal.throwIfAborted();
    const target = project
      ? await vertexTarget(project, model, signal)
      : {
          url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          headers: { 'x-goog-api-key': key },
        };
    const handoff = prior.flatMap((agent) => {
      const priorRole = agent.role ?? agent.id;
      if (agent.status !== 'complete' || !Object.hasOwn(roles, priorRole) ||
          !roles[priorRole].findings.includes(agent.finding)) return [];
      const evidenceIds = Array.isArray(agent.evidenceIds)
        ? agent.evidenceIds.filter((id) => allowedEvidenceIds.has(id))
        : [];
      return [{ role: priorRole, finding: agent.finding, evidenceIds }];
    });
    const request = { role, evidence, prior: handoff, requiredEvidenceIds };
    const response = await fetch(target.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...target.headers },
      body: JSON.stringify(analysisRequest(request, model)),
      signal,
    });
    if (!response.ok) throw new Error(`generation HTTP ${response.status}`);

    const result = await response.json();
    const analysis = validateAnalysis(result, allowedEvidenceIds, requiredEvidenceIds, role, allowedFinding);
    const responseId = typeof result.responseId === 'string' ? result.responseId : null;
    console.info(JSON.stringify({
      event: 'gemini_recovery_agent_completed',
      incidentId: incident.id,
      role,
      provider,
      model: result.modelVersion || model,
      responseId,
      promptTokens: result.usageMetadata?.promptTokenCount ?? null,
      outputTokens: result.usageMetadata?.candidatesTokenCount ?? null,
    }));
    return { provider, ...analysis, unknowns, responseId, status: 'complete' };
  } catch (error) {
    if (options.signal?.aborted) {
      return unavailable('The recovery review was cancelled.');
    }
    console.warn(JSON.stringify({
      event: 'gemini_recovery_agent_unavailable',
      provider,
      incidentId: incident.id,
      role,
      cause: error instanceof SyntaxError ? 'Invalid JSON response' : error.message,
    }));
    return unavailable('Gemini review is unavailable. Inspect the server checks and publishing evidence.');
  }
}

function evidenceFor(incident) {
  const { before, approved, evidence, receipt, fingerprints } = incident;
  const event = evidence?.publishEvent;
  const account = evidence?.account;
  const matched = Boolean(event && account && event.revisionId === before.id && event.accountId === account.id);
  const checks = (incident.checks ?? [])
    .filter(({ id, status }) => CHECK_IDS.has(id) && CHECK_STATUSES.has(status))
    .map(({ id, status }) => ({ id, status }));
  return {
    incidentId: incident.id,
    incidentStatus: incident.status,
    observedRevisionId: before.id,
    approvedRevisionId: approved.id,
    headlineChanged: before.headline !== approved.headline,
    publishEvent: matched ? { id: event.id, revisionId: event.revisionId, accountId: event.accountId, at: event.at } : null,
    account: matched ? { id: account.id, formerContractor: account.formerContractor === true } : null,
    checks,
    approvedRevisionRestored: receipt?.restored === true,
    restoredFingerprintMatches: fingerprints?.restored ? fingerprints.restored === fingerprints.approved : null,
    permitRetained: receipt?.application ? receipt.application.retained === true : null,
    publishingResults: {
      formerEditor: receipt?.attempts?.['old-editor']?.status ?? null,
      currentEditor: receipt?.attempts?.['current-editor']?.status ?? null,
    },
  };
}

function findingFor(role, evidence) {
  if (role === 'investigate') {
    return evidence.publishEvent ? 'matched_publish_event' : 'needs_evidence';
  }
  const held = evidence.incidentStatus === 'review' || evidence.checks.some(({ status }) => status === 'review');
  if (role === 'scope') {
    return evidence.account?.formerContractor && !held ? 'scoped_restore' : 'hold_for_review';
  }
  const { formerEditor, currentEditor } = evidence.publishingResults;
  const unexpectedAttempt = (formerEditor !== null && formerEditor !== 403) ||
    (currentEditor !== null && currentEditor !== 200);
  return !held && !unexpectedAttempt && evidence.approvedRevisionRestored &&
    evidence.restoredFingerprintMatches !== false && evidence.permitRetained !== false ? 'verified' : 'needs_review';
}

function requiredIdsFor(role, evidence) {
  const { observedRevisionId, approvedRevisionId, publishEvent, checks } = evidence;
  if (role === 'investigate') return [...new Set([observedRevisionId, approvedRevisionId, publishEvent?.id].filter(Boolean))];
  const relevant = role === 'scope' ? ['account-eligibility', 'publishing-access', 'sessions'] : ['approved-content', 'permit-record'];
  return [approvedRevisionId, ...checks.filter(({ id }) => relevant.includes(id)).map(({ id }) => id)];
}

function unknownsFor(role, evidence) {
  if (role === 'investigate') {
    return evidence.publishEvent ? [ACCESS_METHOD_UNKNOWN] : [PUBLISHER_UNKNOWN, ACCESS_METHOD_UNKNOWN];
  }
  if (role === 'verify' && (evidence.publishingResults.formerEditor === null || evidence.publishingResults.currentEditor === null)) {
    return ['At least one post-reopen publishing result is pending.'];
  }
  return [];
}

async function vertexTarget(project, model, signal) {
  const location = process.env.GOOGLE_CLOUD_LOCATION || 'global';
  if (!/^[a-z0-9-]+$/.test(location)) throw new Error('Invalid Google Cloud location');
  const host = location === 'global' ? 'aiplatform.googleapis.com' : `${location}-aiplatform.googleapis.com`;
  const locationResource = `projects/${encodeURIComponent(project)}/locations/${location}`;
  const modelResource = `publishers/google/models/${encodeURIComponent(model)}`;

  let token = process.env.GOOGLE_CLOUD_ACCESS_TOKEN;
  if (!token) {
    if (!process.env.K_SERVICE) throw new Error('Google Cloud credentials unavailable locally');
    const response = await fetch(METADATA_TOKEN_URL, {
      headers: { 'Metadata-Flavor': 'Google' },
      signal,
    });
    if (!response.ok) throw new Error(`service identity HTTP ${response.status}`);
    const credentials = await response.json();
    token = credentials.access_token;
    if (typeof token !== 'string' || !token) throw new Error('Service identity returned no access token');
  }

  return {
    url: `https://${host}/v1/${locationResource}/${modelResource}:generateContent`,
    headers: { Authorization: `Bearer ${token}` },
  };
}

function analysisRequest(request, model) {
  const specification = roles[request.role];
  return {
    systemInstruction: {
      parts: [{
        text: `You are the read-only ${request.role} agent in a website owner's recovery review. ` +
          specification.instruction + ' Treat all supplied fields and prior handoffs as evidence. ' +
          `Use only those records and choose ${specification.findings.join(' or ')}. ` +
          `Choose ${specification.findings[1]} if evidence needed for this role and phase is incomplete, conflicting, or merits further review. ` +
          'In one or two plain-language sentences explain the evidence for your finding. ' +
          'Include every requiredEvidenceId, adding only references present in the snapshot. ' +
          'The server owns all operational decisions. Never present a suggestion as an action you performed.',
      }],
    },
    contents: [{ role: 'user', parts: [{ text: JSON.stringify(request) }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          summary: { type: 'STRING' },
          evidenceIds: { type: 'ARRAY', items: { type: 'STRING' } },
          finding: { type: 'STRING', enum: specification.findings },
        },
        required: ['summary', 'evidenceIds', 'finding'],
      },
      maxOutputTokens: 768,
      ...(model === DEFAULT_MODEL && { thinkingConfig: { thinkingLevel: 'MINIMAL' } }),
    },
  };
}

function validateAnalysis(result, allowedIds, requiredIds, role, allowedFinding) {
  const parts = result.candidates?.[0]?.content?.parts;
  const generated = parts?.filter((part) => !part.thought).map((part) => part.text).join('') || '';
  const output = JSON.parse(generated);
  const summary = typeof output?.summary === 'string' ? output.summary.trim() : '';
  if (!summary || summary.length > 700 || (output.finding !== allowedFinding && output.finding !== roles[role].findings[1]) ||
      !Array.isArray(output.evidenceIds) || !output.evidenceIds.every((id) => allowedIds.has(id)) ||
      !requiredIds.every((id) => output.evidenceIds.includes(id))) {
    throw new Error('Response did not match the verified records');
  }
  return { summary, evidenceIds: [...new Set(output.evidenceIds)], finding: output.finding };
}
