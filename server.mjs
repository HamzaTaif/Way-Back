import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { runRecoveryAgent } from './analysis.mjs';

const hosted = Boolean(process.env.K_SERVICE || process.env.NODE_ENV === 'production');
const port = Number(process.env.PORT ?? 4173);
const sessionLifetime = 8 * 60 * 60 * 1000;
const cookieName = 'wayback_session';
const drillCookieName = 'wayback_drill';
const drillLifetime = 30 * 60 * 1000;
const maxDrills = 256;
const accounts = new Map([
  ['owner', { id: 'owner', label: 'Recovery owner', role: 'owner', password: process.env.DEMO_OWNER_PASSWORD ?? (hosted ? '' : 'owner-local-demo') }],
  ['old-editor', { id: 'old-editor', label: 'Former contractor', role: 'editor', formerContractor: true, password: process.env.DEMO_OLD_EDITOR_PASSWORD ?? (hosted ? '' : 'former-local-demo') }],
  ['current-editor', { id: 'current-editor', label: 'Current editor', role: 'editor', formerContractor: false, password: process.env.DEMO_CURRENT_EDITOR_PASSWORD ?? (hosted ? '' : 'current-local-demo') }],
]);

if (hosted) {
  const passwords = [...accounts.values()].map(({ password }) => password);
  if (new Set(passwords).size !== accounts.size || passwords.some((password) => password.length < 16 || password.endsWith('-local-demo'))) {
    throw new Error('Set three distinct, non-demo passwords of at least 16 characters for the hosted service.');
  }
}

const approved = Object.freeze({ id: 'rev-42', headline: 'Apply for a resident permit' });
const staticFiles = new Map([
  ['/', ['landing.html', 'text/html; charset=utf-8']],
  ['/portal', ['index.html', 'text/html; charset=utf-8']],
  ['/editor', ['index.html', 'text/html; charset=utf-8']],
  ['/recovery', ['index.html', 'text/html; charset=utf-8']],
  ['/landing.css', ['landing.css', 'text/css; charset=utf-8']],
  ['/landing.js', ['landing.js', 'text/javascript; charset=utf-8']],
  ['/rig.css', ['rig.css', 'text/css; charset=utf-8']],
  ['/rig.js', ['rig.js', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/recovery-map.css', ['recovery-map.css', 'text/css; charset=utf-8']],
  ['/recovery-map.js', ['recovery-map.js', 'text/javascript; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
]);
const publicHeaders = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
};
const sessions = new Map();
const drills = new Map();
const recoveryAgents = [
  { id: 'investigate', label: 'Incident Analyst' },
  { id: 'scope', label: 'Recovery Scope' },
  { id: 'verify', label: 'Verification Agent' },
];

function freshDemo() {
  return {
    mode: 'live',
    revision: approved,
    nextRevision: 43,
    events: new Map(),
    publishingGrants: new Set(['old-editor', 'current-editor']),
    disabledAccounts: new Set(),
    applications: new Map(),
    latestApplication: null,
    incident: null,
  };
}

let demo = freshDemo();
let agentWork = null;

class RequestError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function send(res, status, payload, headers = {}) {
  res.writeHead(status, { ...publicHeaders, 'Content-Type': 'application/json; charset=utf-8', ...headers });
  res.end(payload === undefined ? undefined : JSON.stringify(payload));
}

async function body(req) {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new RequestError(415, 'json_required', 'Send a JSON request.');
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 8192) throw new RequestError(413, 'request_too_large', 'This request exceeds the demo limit.');
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected an object');
    return value;
  } catch {
    throw new RequestError(400, 'invalid_json', 'Send a valid JSON object.');
  }
}

function field(value, max, label) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new RequestError(400, 'invalid_field', `${label} must be between 1 and ${max} characters.`);
  }
  return value.trim();
}

function cookieToken(req, name) {
  const prefix = `${name}=`;
  return req.headers.cookie?.split(';').map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(prefix))?.slice(prefix.length);
}

function sessionToken(req) {
  return cookieToken(req, cookieName);
}

function activeSession(req) {
  const token = sessionToken(req);
  const session = sessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(token);
    return null;
  }
  return session;
}

function getAccount(req) {
  const session = activeSession(req);
  return session && !session.revokedAt ? accounts.get(session.accountId) : null;
}

function requireRole(req, role) {
  const account = getAccount(req);
  if (!account) throw new RequestError(401, 'sign_in_required', 'Sign in to continue.');
  if (account.role !== role) throw new RequestError(403, 'role_required', `This action requires the ${role} role.`);
  return account;
}

function userView(account) {
  if (!account) return null;
  return { id: account.id, label: account.label, role: account.role, canPublish: demo.publishingGrants.has(account.id) };
}

function cookie(value, seconds) {
  return `${cookieName}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${seconds}${hosted ? '; Secure' : ''}`;
}

function passwordsMatch(a, b) {
  const digest = (value) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(a), digest(b));
}

async function signIn(req, res) {
  const input = await body(req);
  const account = accounts.get(input.account);
  if (!account || typeof input.password !== 'string' || !passwordsMatch(input.password, account.password)) {
    throw new RequestError(401, 'invalid_credentials', 'Check the selected account and its demo password.');
  }
  if (demo.disabledAccounts.has(account.id)) {
    throw new RequestError(403, 'account_disabled', 'This account was disabled during recovery.');
  }
  for (const [token, session] of sessions) {
    if (session.expiresAt <= Date.now()) sessions.delete(token);
  }
  sessions.delete(sessionToken(req));
  const token = randomBytes(32).toString('hex');
  sessions.set(token, { accountId: account.id, expiresAt: Date.now() + sessionLifetime });
  send(res, 200, { user: userView(account) }, { 'Set-Cookie': cookie(token, sessionLifetime / 1000) });
}

function recordAttempt(state, accountId, status) {
  if (state.incident?.status === 'reopened') {
    state.incident.receipt.attempts[accountId] = { status, at: new Date().toISOString() };
  }
}

async function publish(req, res) {
  const session = activeSession(req);
  const account = accounts.get(session?.accountId);
  if (!account) throw new RequestError(401, 'sign_in_required', 'Sign in to continue.');
  if (account.role !== 'editor') throw new RequestError(403, 'role_required', 'This action requires the editor role.');
  const headline = field((await body(req)).headline, 120, 'Headline');

  // The grant check, revision change, and event write have no async gap.
  if (activeSession(req) !== session) throw new RequestError(401, 'sign_in_required', 'Sign in to continue.');
  send(res, 200, publishRevision(demo, session, headline));
}

function publishRevision(state, session, headline) {
  const accountId = session.accountId;
  if (session.revokedAt || !state.publishingGrants.has(accountId)) {
    recordAttempt(state, accountId, 403);
    throw new RequestError(403, 'publishing_access_removed', 'Publishing access was removed and the former editor session was revoked.');
  }
  if (state.mode === 'maintenance') throw new RequestError(409, 'publishing_paused', 'Publishing is paused during recovery.');

  const revisionId = `rev-${state.nextRevision++}`;
  const event = { id: `evt-${revisionId}`, accountId, revisionId, at: new Date().toISOString() };
  state.revision = { id: revisionId, headline };
  state.events.set(revisionId, event);
  recordAttempt(state, accountId, 200);
  return { revisionId, headline, eventId: event.id };
}

async function apply(req, res) {
  field((await body(req)).name, 120, 'Demo name');
  send(res, 201, createApplication(demo));
}

function createApplication(state) {
  if (state.mode === 'maintenance') throw new RequestError(503, 'site_in_maintenance', 'Applications reopen when service is restored.');
  const confirmation = `P-${randomBytes(8).toString('hex').toUpperCase()}`;
  const application = { confirmation, submittedAt: new Date().toISOString() };
  state.applications.set(confirmation, application);
  state.latestApplication = application;
  return application;
}

function publicRevision(state) {
  return {
    mode: state.mode,
    headline: state.mode === 'live' ? state.revision.headline : null,
    revisionId: state.mode === 'live' ? state.revision.id : null,
  };
}

function fingerprint(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function queuedAgent({ id, label }) {
  return {
    id, label, status: 'queued', startedAt: null, finishedAt: null,
    provider: null, summary: null, evidenceIds: [], unknowns: [], finding: null, responseId: null,
  };
}

function initialAgentRun() {
  return {
    status: 'idle', startedAt: null, finishedAt: null, verification: null,
    agents: recoveryAgents.map(queuedAgent),
  };
}

function recover(state = demo, editorSessions = sessions) {
  if (state.incident) return state.incident;

  const startedAt = new Date().toISOString();
  state.mode = 'maintenance';
  const before = state.revision;
  const publishEvent = state.events.get(before.id) ?? null;
  const actor = accounts.get(publishEvent?.accountId);
  const account = actor ? { id: actor.id, label: actor.label, formerContractor: actor.formerContractor } : null;
  const matched = Boolean(publishEvent?.revisionId === before.id && account?.id === publishEvent.accountId);
  const eligible = matched && account.formerContractor === true;
  const existingApplication = state.latestApplication;
  const applicationCount = state.applications.size;
  const applicationsBefore = fingerprint([...state.applications]);
  const incident = {
    id: `INC-${randomBytes(4).toString('hex').toUpperCase()}`,
    startedAt,
    maintenanceAt: new Date().toISOString(),
    reopenedAt: null,
    status: 'review',
    before,
    approved,
    evidence: { publishEvent, account },
    fingerprints: { observed: fingerprint(before.headline), approved: fingerprint(approved.headline), restored: null },
    checks: [],
    receipt: {
      restored: false,
      application: existingApplication ? { confirmation: existingApplication.confirmation, retained: false } : null,
      attempts: { 'old-editor': null, 'current-editor': null },
    },
    analysis: null,
    agentRun: initialAgentRun(),
  };
  state.incident = incident;

  let revokedSessions = 0;
  if (eligible) {
    state.publishingGrants.delete(account.id);
    state.disabledAccounts.add(account.id);
    for (const session of editorSessions.values()) {
      if (session.accountId === account.id && session.expiresAt > Date.now() && !session.revokedAt) {
        session.revokedAt = startedAt;
        revokedSessions += 1;
      }
    }
    state.revision = approved;
    incident.fingerprints.restored = fingerprint(state.revision.headline);
    incident.receipt.restored = state.revision.id === approved.id && incident.fingerprints.restored === incident.fingerprints.approved;
  }
  const recordsPreserved = applicationsBefore === fingerprint([...state.applications]);
  if (existingApplication) {
    const found = state.applications.get(existingApplication.confirmation);
    incident.receipt.application.retained = recordsPreserved && found?.submittedAt === existingApplication.submittedAt;
  }
  const checks = [
    { id: 'maintenance', label: 'Maintenance', status: 'passed', detail: 'The server switched the public portal to maintenance.' },
    { id: 'publishing-event', label: 'Publishing event', status: matched ? 'passed' : 'review',
      detail: matched ? `${publishEvent.id} matches ${before.id}.` : 'No publishing event matches the observed revision and account.' },
    { id: 'account-eligibility', label: 'Account status', status: eligible ? 'passed' : 'review',
      detail: eligible ? 'The publishing account belongs to a former contractor.' : 'The records do not establish an eligible former contractor account.' },
    { id: 'publishing-access', label: 'Publishing access', status: eligible ? 'passed' : 'review',
      detail: eligible ? 'Account disabled and publishing grant removed.' : 'The publishing grant was left in place pending review.' },
    { id: 'sessions', label: 'Editor sessions', status: eligible ? 'passed' : 'review',
      detail: eligible ? `${revokedSessions} active former-contractor ${revokedSessions === 1 ? 'session' : 'sessions'} revoked.` : 'Sessions were left in place pending review.' },
    { id: 'approved-content', label: 'Approved revision', status: incident.receipt.restored ? 'passed' : 'review',
      detail: incident.receipt.restored ? 'The restored headline’s SHA-256 fingerprint matches the approved revision.' : 'The approved revision has not been restored.' },
    { id: 'permit-record', label: 'Permit records', status: recordsPreserved ? (applicationCount ? 'passed' : 'not_applicable') : 'review',
      detail: applicationCount ? `${applicationCount} ${applicationCount === 1 ? 'record checked' : 'records checked'} against their pre-recovery fingerprint.` : 'No application existed at the start of recovery.' },
  ];
  incident.checks = checks;
  if (checks.every((check) => check.status !== 'review')) incident.status = 'ready';
  return incident;
}

function reopen(state = demo) {
  const incident = state.incident;
  if (incident?.status === 'reopened') return incident;
  if (incident?.status !== 'ready') throw new RequestError(409, 'recovery_not_ready', 'Resolve the recovery checks before reopening.');
  const accountId = incident.evidence.account?.id;
  if (state.revision.id !== incident.approved.id || fingerprint(state.revision.headline) !== incident.fingerprints.approved
    || !state.disabledAccounts.has(accountId) || state.publishingGrants.has(accountId)) {
    incident.status = 'review';
    throw new RequestError(409, 'recovery_check_changed', 'The approved content or editor access changed. Keep the portal in maintenance and review the evidence.');
  }
  incident.status = 'reopened';
  incident.reopenedAt = new Date().toISOString();
  state.mode = 'live';
  return incident;
}

function verificationPhase(incident) {
  if (incident.status === 'review') return 'blocked';
  const attempts = incident.receipt.attempts;
  return incident.status === 'reopened' && attempts['old-editor'] && attempts['current-editor']
    ? 'end_to_end' : 'readiness';
}

async function performAgentRun(incident, selected, signal) {
  const { agentRun } = incident;
  agentRun.status = 'running';
  agentRun.startedAt = new Date().toISOString();
  agentRun.finishedAt = null;
  for (const agent of selected) Object.assign(agent, queuedAgent(agent));
  for (const agent of selected) {
    if (signal.aborted) return;
    agent.status = 'running';
    agent.startedAt = new Date().toISOString();
    agent.finishedAt = null;
    const prior = agentRun.agents.slice(0, agentRun.agents.indexOf(agent));
    const verification = agent.id === 'verify' ? verificationPhase(incident) : null;
    let result;
    try {
      result = await runRecoveryAgent(agent.id, incident, prior, { signal });
    } catch {
      result = { status: 'unavailable', provider: null, summary: 'The agent stopped before returning a usable result.', evidenceIds: [], unknowns: [], finding: null };
    }
    if (signal.aborted) return;
    Object.assign(agent, result, { finishedAt: new Date().toISOString() });
    if (agent.id === 'verify') agentRun.verification = verification;
    if (agent.id === 'investigate') incident.analysis = result;
  }
  const complete = agentRun.agents.filter((agent) => agent.status === 'complete').length;
  agentRun.status = complete === recoveryAgents.length ? 'complete' : complete ? 'partial' : 'unavailable';
  agentRun.finishedAt = new Date().toISOString();
}

async function analyze() {
  const incident = demo.incident;
  if (!incident) throw new RequestError(409, 'no_incident', 'Start a recovery to collect incident evidence.');
  if (agentWork?.incident !== incident) {
    const { agents, verification } = incident.agentRun;
    const firstIncomplete = agents.findIndex((agent) => agent.status !== 'complete');
    // Rerun the downstream roles when an earlier handoff changes.
    const selected = firstIncomplete >= 0 ? agents.slice(firstIncomplete)
      : verification !== verificationPhase(incident) ? agents.slice(-1) : [];
    if (!selected.length) return incident;
    const controller = new AbortController();
    const pending = performAgentRun(incident, selected, controller.signal);
    agentWork = { incident, pending, controller };
  }
  const work = agentWork;
  try {
    await work.pending;
  } finally {
    if (agentWork === work) agentWork = null;
  }
  if (demo.incident !== incident) throw new RequestError(409, 'incident_changed', 'The demo was reset. Refresh the recovery dashboard.');
  return incident;
}

function activeDrill(req) {
  const token = cookieToken(req, drillCookieName);
  const drill = drills.get(token);
  if (!drill) return null;
  if (drill.expiresAt <= Date.now()) {
    drills.delete(token);
    return null;
  }
  return drill;
}

function beginDrill(req, scenario) {
  if (scenario !== 'former-editor' && scenario !== 'missing-evidence') {
    throw new RequestError(400, 'invalid_scenario', 'Choose one of the available drill scenarios.');
  }

  const now = Date.now();
  drills.delete(cookieToken(req, drillCookieName));
  for (const [token, drill] of drills) {
    if (drill.expiresAt <= now) drills.delete(token);
  }
  if (drills.size >= maxDrills) drills.delete(drills.keys().next().value);

  const expiresAt = now + drillLifetime;
  const state = freshDemo();
  const editorSessions = new Map(['old-editor', 'current-editor'].map((accountId) => [accountId, { accountId, expiresAt }]));
  const permit = createApplication(state);
  const headline = 'Permit applications are suspended';
  if (scenario === 'former-editor') {
    publishRevision(state, editorSessions.get('old-editor'), headline);
  } else {
    // This fictional revision is deliberately seeded without an audit event.
    state.revision = { id: `rev-${state.nextRevision++}`, headline };
  }

  const token = randomBytes(24).toString('hex');
  const drill = { scenario, state, editorSessions, permit, expiresAt, observedStatus: null, permitStatus: null };
  drills.set(token, drill);
  return { token, drill };
}

function drillSnapshot(drill) {
  if (!drill) return null;
  const { state, permit } = drill;
  const { incident } = state;
  const formerStatus = incident?.receipt.attempts['old-editor']?.status ?? null;
  const currentStatus = incident?.receipt.attempts['current-editor']?.status ?? null;
  const event = incident?.evidence.publishEvent ?? state.events.get(state.revision.id);
  const verified = formerStatus === 403 && currentStatus === 200 && drill.permitStatus === 200
    && drill.observedStatus === 200;
  let phase = 'changed';
  if (incident?.status === 'ready') phase = 'contained';
  if (incident?.status === 'review') phase = 'review';
  if (incident?.status === 'reopened') phase = verified ? 'verified' : 'reopened';

  return {
    scenario: drill.scenario,
    phase,
    portal: {
      ...publicRevision(state), status: state.mode === 'maintenance' ? 503 : 200,
      observedStatus: drill.observedStatus,
    },
    permit: {
      confirmation: permit.confirmation, retained: incident?.receipt.application?.retained ?? null,
      checked: drill.permitStatus === 200,
    },
    evidence: {
      eventId: event?.id ?? null,
      observedRevision: incident?.before.id ?? state.revision.id,
      approvedRevision: approved.id,
      accountRestricted: state.disabledAccounts.has('old-editor'),
      checks: incident?.checks ?? [],
    },
    receipt: { formerStatus, currentStatus, permitStatus: drill.permitStatus },
  };
}

function requireDrillReopened(drill) {
  if (drill.state.incident?.status !== 'reopened') {
    throw new RequestError(409, 'drill_not_reopened', 'Reopen the drill portal before running verification.');
  }
}

function verifyDrillEditor(drill, accountId) {
  requireDrillReopened(drill);
  const { state, editorSessions } = drill;
  const previous = state.incident.receipt.attempts[accountId];
  if (previous) return previous.status;
  try {
    // Re-publish the approved text so the authorized editor demonstrates access without changing the restored page.
    publishRevision(state, editorSessions.get(accountId), approved.headline);
    return 200;
  } catch (error) {
    if (error instanceof RequestError && error.status === 403) return 403;
    throw error;
  }
}

async function handleDrill(req, res, route) {
  if (route === 'POST /api/drill') {
    const { scenario } = await body(req);
    const { token, drill } = beginDrill(req, scenario);
    const maxAge = drillLifetime / 1000;
    return send(res, 201, { drill: drillSnapshot(drill) }, {
      'Set-Cookie': `${drillCookieName}=${token}; HttpOnly; SameSite=Strict; Path=/api/drill; Max-Age=${maxAge}${hosted ? '; Secure' : ''}`,
    });
  }

  const drill = activeDrill(req);
  if (route === 'GET /api/drill') return send(res, 200, { drill: drillSnapshot(drill) });
  if (!drill) throw new RequestError(410, 'drill_expired', 'Your drill expired. Start a new one to continue.');

  let status = 200;
  switch (route) {
    case 'POST /api/drill/contain':
      recover(drill.state, drill.editorSessions);
      break;
    case 'POST /api/drill/reopen':
      reopen(drill.state);
      break;
    case 'GET /api/drill/portal':
      status = drill.state.mode === 'maintenance' ? 503 : 200;
      drill.observedStatus = status;
      break;
    case 'POST /api/drill/verify/former':
      status = verifyDrillEditor(drill, 'old-editor');
      break;
    case 'POST /api/drill/verify/current':
      status = verifyDrillEditor(drill, 'current-editor');
      break;
    case 'GET /api/drill/permit':
      requireDrillReopened(drill);
      status = drill.state.applications.get(drill.permit.confirmation)?.submittedAt === drill.permit.submittedAt ? 200 : 404;
      drill.permitStatus = status;
      break;
    default:
      throw new RequestError(404, 'not_found', 'This drill action does not exist.');
  }
  return send(res, status, { drill: drillSnapshot(drill) });
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname;
  const route = `${req.method} ${path}`;

  if (req.method !== 'GET' && ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])) {
    throw new RequestError(403, 'cross_origin_request', 'Open the demo directly to make changes.');
  }

  if (path === '/api/drill' || path.startsWith('/api/drill/')) return handleDrill(req, res, route);

  if (route === 'GET /' && url.searchParams.has('confirmation')) {
    const confirmation = url.searchParams.get('confirmation');
    res.writeHead(302, { ...publicHeaders, Location: `/portal?confirmation=${encodeURIComponent(confirmation)}` });
    return res.end();
  }

  switch (route) {
    case 'GET /healthz': return send(res, 200, { ok: true });
    case 'GET /api/site': return send(res, 200, publicRevision(demo));
    case 'GET /api/session': return send(res, 200, { user: userView(getAccount(req)) });
    case 'POST /api/session': return signIn(req, res);
    case 'DELETE /api/session':
      sessions.delete(sessionToken(req));
      return send(res, 204, undefined, { 'Set-Cookie': cookie('', 0) });
    case 'POST /api/applications': return apply(req, res);
    case 'POST /api/publish': return publish(req, res);
    case 'GET /api/incident':
      requireRole(req, 'owner');
      return send(res, 200, { incident: demo.incident });
    case 'POST /api/recover':
      requireRole(req, 'owner');
      return send(res, 200, { incident: recover() });
    case 'POST /api/reopen':
      requireRole(req, 'owner');
      return send(res, 200, { incident: reopen() });
    case 'POST /api/incident/analyze':
    case 'POST /api/incident/agents':
      requireRole(req, 'owner');
      return send(res, 200, { incident: await analyze() });
    case 'POST /api/reset':
      requireRole(req, 'owner');
      agentWork?.controller.abort();
      demo = freshDemo();
      return send(res, 200, { incident: null });
  }

  if (req.method === 'GET' && /^\/api\/applications\/P-[0-9A-F]{16}$/i.test(path)) {
    const application = demo.applications.get(path.split('/').at(-1).toUpperCase());
    if (!application) throw new RequestError(404, 'application_not_found', 'No application matches that confirmation.');
    return send(res, 200, application);
  }

  const file = req.method === 'GET' && staticFiles.get(path);
  if (file) {
    const [filename, type] = file;
    const contents = await readFile(new URL(`./${filename}`, import.meta.url));
    const maintenance = path === '/portal' && demo.mode === 'maintenance';
    res.writeHead(maintenance ? 503 : 200, {
      ...publicHeaders,
      'Content-Type': type,
      ...(maintenance ? { 'Retry-After': '30' } : {}),
    });
    return res.end(contents);
  }

  throw new RequestError(404, 'not_found', 'This page does not exist.');
}

createServer((req, res) => {
  handle(req, res).catch((error) => {
    if (res.headersSent) return res.end();
    if (error instanceof RequestError) return send(res, error.status, { error: error.code, message: error.message });
    console.error(error.message);
    return send(res, 500, { error: 'server_error', message: 'This request could not be completed.' });
  });
}).listen(port, '0.0.0.0', () => console.log(`Way Back listening on port ${port}`));
