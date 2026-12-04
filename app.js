const main = document.querySelector('#main');
const page = window.location.pathname.replace(/\/$/, '') || '/portal';
document.body.dataset.page = page.slice(1);
const dayAndTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'medium',
});

async function api(path, method = 'GET', input) {
  const response = await fetch(path, {
    method,
    headers: input ? { 'Content-Type': 'application/json' } : undefined,
    body: input ? JSON.stringify(input) : undefined,
    cache: 'no-store',
  });
  if (response.status === 204) return null;

  const isJson = response.headers.get('Content-Type')?.includes('application/json');
  const data = isJson ? await response.json() : null;
  if (!response.ok || !data) {
    const error = new Error(data?.message || data?.error || 'The service did not return a response. Please try again.');
    error.status = response.status;
    throw error;
  }
  return data;
}

function setText(selector, value) {
  const node = main.querySelector(selector);
  const text = value ?? '';
  if (node.textContent !== text) node.textContent = text;
}

function notice(selector, message, type = 'info') {
  const target = main.querySelector(selector);
  target.dataset.type = type;
  target.textContent = message;
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function dateLabel(date) {
  if (!date) return 'Pending';
  const parsed = new Date(date);
  return Number.isNaN(parsed.valueOf()) ? String(date) : dayAndTime.format(parsed);
}

function onForm(selector, callback, resultSelector) {
  const form = main.querySelector(selector);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    if (button.disabled) return;
    button.disabled = true;
    form.setAttribute('aria-busy', 'true');
    notice(resultSelector, '');
    try {
      await callback(new FormData(form));
    } catch (error) {
      const code = error.status ? `HTTP ${error.status}. ` : '';
      notice(resultSelector, `${code}${error.message}`, 'error');
    } finally {
      button.disabled = false;
      form.removeAttribute('aria-busy');
    }
  });
}

function publicPage(site) {
  if (site.mode === 'maintenance') {
    main.innerHTML = `
      <section class="maintenance" aria-labelledby="maintenance-heading">
        <span class="pill warn">Service paused</span>
        <h1 id="maintenance-heading">Temporarily unavailable while we restore service.</h1>
        <p class="description">Permit applications and lookups will reopen at this same address.</p>
        <div><button class="button secondary" id="check-again">Check again</button></div>
      </section>`;
    main.querySelector('#check-again').addEventListener('click', () => window.location.reload());
    return;
  }

  main.innerHTML = `
    <div class="portal-grid">
      <div class="portal-intro">
        <h1 id="public-headline"></h1>
        <p class="description">Apply here and keep your confirmation number. You can use it to look up your application later.</p>
      </div>
      <section class="panel portal-form stack" aria-labelledby="application-heading">
        <h2 id="application-heading">Permit application</h2>
        <p class="muted small">Use a fictional name for this demo.</p>
        <form class="form" id="apply-form">
          <label for="applicant-name">Applicant name</label>
          <input id="applicant-name" name="name" maxlength="120" required autocomplete="off">
          <button class="button" type="submit">Submit application</button>
        </form>
        <p class="notice" id="application-result" role="status"></p>
        <div class="confirmation-slip" id="confirmation-slip" hidden>
          <div>
            <b>Confirmation number</b>
            <code id="confirmation-code"></code>
          </div>
          <button class="button secondary" type="button" id="copy-confirmation">Copy number</button>
        </div>
        <details class="lookup" id="lookup-details">
          <summary>Look up an application</summary>
          <form class="form" id="lookup-form">
            <label for="confirmation">Confirmation number</label>
            <input id="confirmation" name="confirmation" maxlength="80" required autocomplete="off" spellcheck="false">
            <button class="button secondary" type="submit">Find application</button>
          </form>
          <p class="notice" id="lookup-result" role="status"></p>
        </details>
      </section>
      <div class="portal-map-slot map-slot" id="public-recovery-map"></div>
    </div>`;

  setText('#public-headline', site.headline);
  window.WayBackMap?.mount(main.querySelector('#public-recovery-map'), { variant: 'intro' });

  onForm('#apply-form', async form => {
    const entry = await api('/api/applications', 'POST', { name: form.get('name') });
    notice('#application-result', 'Application received. Keep the confirmation number below.', 'success');
    setText('#confirmation-code', entry.confirmation);
    main.querySelector('#confirmation-slip').hidden = false;
    main.querySelector('#confirmation').value = entry.confirmation;
  }, '#application-result');

  main.querySelector('#copy-confirmation').addEventListener('click', async () => {
    const code = main.querySelector('#confirmation-code');
    try {
      await navigator.clipboard.writeText(code.textContent);
      notice('#application-result', 'Confirmation number copied.', 'success');
    } catch {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(code);
      selection.removeAllRanges();
      selection.addRange(range);
      notice('#application-result', 'Confirmation number selected. Copy it to keep it for your records.');
    }
  });

  onForm('#lookup-form', async form => {
    const confirmation = form.get('confirmation').trim();
    const entry = await api(`/api/applications/${encodeURIComponent(confirmation)}`);
    notice('#lookup-result', `Application ${entry.confirmation} was received ${dateLabel(entry.submittedAt)}.`, 'success');
  }, '#lookup-result');

  const confirmation = new URLSearchParams(location.search).get('confirmation');
  if (confirmation) {
    main.querySelector('#lookup-details').open = true;
    main.querySelector('#confirmation').value = confirmation;
    main.querySelector('#lookup-form').requestSubmit();
  }
}

function loginPage(role, user) {
  const owner = role === 'owner';
  main.innerHTML = `
    <section class="panel login" aria-labelledby="login-heading">
      <div class="heading">
        <h1 id="login-heading"></h1>
        <p class="description" id="login-description"></p>
      </div>
      <form class="form" id="login-form">
        ${owner ? '<input type="hidden" name="account" value="owner">' : `
          <label for="account">Editor account</label>
          <select id="account" name="account">
            <option value="old-editor">Former contractor</option>
            <option value="current-editor">Current editor</option>
          </select>`}
        <label for="password">Demo password</label>
        <input type="password" id="password" name="password" required autocomplete="current-password">
        <button class="button" type="submit">Sign in</button>
      </form>
      <p class="notice" id="login-result" role="status"></p>
    </section>`;

  setText('#login-heading', owner ? 'Owner sign-in' : 'Editor sign-in');
  setText('#login-description', user
    ? `This browser is signed in as ${user.label}. Signing in here switches the account in this browser profile.`
    : owner ? 'Sign in to open the recovery console.' : 'Use a demo editor account to publish a homepage headline.');

  onForm('#login-form', async form => {
    await api('/api/session', 'POST', {
      account: form.get('account'),
      password: form.get('password'),
    });
    window.location.reload();
  }, '#login-result');
}

function attachSignOut(result) {
  main.querySelector('#sign-out').addEventListener('click', async event => {
    event.currentTarget.disabled = true;
    try {
      await api('/api/session', 'DELETE');
      window.location.reload();
    } catch (error) {
      main.querySelector('#sign-out').disabled = false;
      notice(result, error.message, 'error');
    }
  });
}

function editorPage(user, site) {
  main.innerHTML = `
    <div class="title-bar">
      <div class="heading">
        <h1>Homepage editor</h1>
        <p class="description" id="editor-identity"></p>
      </div>
      <button class="button secondary" id="sign-out">Sign out</button>
    </div>
    <div class="editor-workbench">
      <section class="panel editor stack" aria-labelledby="editor-heading">
        <h2 id="editor-heading">Homepage headline</h2>
        <p class="description">Keep this tab open during the recovery demo. You’ll publish again after the owner reopens the portal.</p>
        <form class="form" id="publish-form">
          <label for="headline">New headline</label>
          <textarea id="headline" name="headline" maxlength="120" required aria-describedby="headline-count"></textarea>
          <div class="actions editor-actions">
            <button class="button" type="submit">Publish headline</button>
            <span class="small muted" id="headline-count"></span>
          </div>
        </form>
        <p class="notice" id="publish-result" role="status"></p>
      </section>
      <section class="preview-sheet" aria-label="Public homepage draft">
        <div class="preview-masthead"><strong>Resident Services</strong><span>Draft preview</span></div>
        <h2 id="headline-preview"></h2>
        <a href="/portal" target="_blank" rel="noopener">Open public portal</a>
      </section>
    </div>`;

  setText('#editor-identity', `Signed in as ${user.label}.`);
  const headline = main.querySelector('#headline');
  headline.value = site.headline || '';
  const previewDraft = () => {
    setText('#headline-preview', headline.value.trim() || 'Your headline will appear here');
    setText('#headline-count', `${headline.value.length} / 120 characters`);
  };
  headline.addEventListener('input', previewDraft);
  previewDraft();
  attachSignOut('#publish-result');
  onForm('#publish-form', async form => {
    const result = await api('/api/publish', 'POST', { headline: form.get('headline') });
    notice('#publish-result', `Published revision ${result.revisionId}. Audit event ${result.eventId}.`, 'success');
  }, '#publish-result');
}

function addRecord(list, label, value) {
  list.append(element('dt', label), element('dd', value));
}

function receiptRow(list, label, detail, result, tone) {
  const copy = element('div');
  copy.append(element('b', label), element('p', detail));
  const item = element('li');
  item.append(copy, element('span', result, `pill ${tone}`));
  list.append(item);
}

function countChecks(receipt) {
  return [receipt.restored, receipt.application?.retained,
    receipt.attempts?.['old-editor']?.status === 403,
    receipt.attempts?.['current-editor']?.status === 200].filter(Boolean).length;
}

const agentRoles = [
  { id: 'investigate', label: 'Incident Analyst', job: 'Reads the publishing record and identifies the changed revision.' },
  { id: 'scope', label: 'Recovery Scope', job: 'Checks which account and content are inside the recovery scope.' },
  { id: 'verify', label: 'Verification Agent', job: 'Reviews the restored content, editor access, and permit record.' },
];
const agentStates = { queued: 'Waiting', running: 'Reviewing', complete: 'Reviewed', unavailable: 'Unavailable' };
const checkStates = { passed: 'Passed', review: 'Review needed', not_applicable: 'Not applicable' };
const verificationPhases = { blocked: 'Maintenance review', readiness: 'Pre-reopen review', end_to_end: 'Final outcome review' };
const reviewFindings = new Set(['needs_evidence', 'hold_for_review', 'needs_review']);

function hasEditorAttempts(incident) {
  const attempts = incident?.receipt.attempts;
  return Boolean(attempts?.['old-editor'] && attempts?.['current-editor']);
}

function downloadReceipt(incident) {
  const { receipt, agentRun, evidence, checks, fingerprints } = incident;
  const attempt = (id) => {
    const result = receipt.attempts?.[id];
    return result ? `HTTP ${result.status} at ${result.at}` : 'Pending';
  };
  const permit = receipt.application;
  const lines = [
    'Way Back Recovery Receipt',
    `Incident ${incident.id}`,
    `Maintenance started ${incident.maintenanceAt}`,
    `Reopened ${incident.reopenedAt}`,
    '',
    `Approved homepage ${incident.approved.id} • ${receipt.restored ? 'Restored' : 'Pending'}`,
    `Permit application ${permit ? `${permit.confirmation} • ${permit.retained ? 'Retained' : 'Missing'}` : 'No application recorded'}`,
    `Former contractor • ${attempt('old-editor')}`,
    `Current editor • ${attempt('current-editor')}`,
    '',
    `Publish event ${evidence.publishEvent?.id || 'Unavailable'}`,
  ];
  if (fingerprints) {
    lines.push('', 'Headline SHA-256 fingerprints');
    for (const [label, digest] of Object.entries(fingerprints)) {
      if (digest) lines.push(`${label} • ${digest}`);
    }
  }
  if (checks?.length) {
    lines.push('', 'Server checks');
    for (const check of checks) lines.push(`${check.label} • ${checkStates[check.status]} • ${check.detail}`);
  }
  if (agentRun) {
    lines.push('', 'Recovery agent reviews');
    if (agentRun.verification) lines.push(verificationPhases[agentRun.verification]);
    for (const agent of agentRun.agents) {
      lines.push(`${agent.label} • ${agentStates[agent.status]}`);
      if (agent.status === 'complete' && agent.provider) lines.push(agent.provider);
      if (reviewFindings.has(agent.finding)) lines.push('Review flagged');
      if (agent.summary) lines.push(agent.summary);
      if (agent.evidenceIds?.length) lines.push(`Evidence ${agent.evidenceIds.join(', ')}`);
      if (agent.unknowns?.length) lines.push(...agent.unknowns);
    }
  }
  const url = URL.createObjectURL(new Blob([`${lines.join('\n')}\n`], { type: 'text/plain;charset=utf-8' }));
  const anchor = element('a');
  anchor.href = url;
  anchor.download = `way-back-${incident.id.toLowerCase()}-receipt.txt`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderReceipt(incident) {
  const list = main.querySelector('#receipt-results');
  list.replaceChildren();
  const receipt = incident.receipt || {};
  const verified = countChecks(receipt);
  const progress = main.querySelector('#receipt-progress');
  progress.value = verified;
  setText('#receipt-count', `${verified} of 4 checks verified`);
  receiptRow(list, 'Approved homepage', `Revision ${incident.approved.id}`,
    receipt.restored ? 'Restored' : 'Pending', receipt.restored ? 'good' : 'warn');

  const application = receipt.application;
  receiptRow(list, 'Permit application', application?.confirmation || 'No earlier application in this incident',
    application ? (application.retained ? 'Retained' : 'Missing') : 'No record',
    application ? (application.retained ? 'good' : 'bad') : '');

  for (const [id, label, expected] of [
    ['old-editor', 'Former contractor', 403],
    ['current-editor', 'Current editor', 200],
  ]) {
    const attempt = receipt.attempts?.[id];
    const outcome = attempt?.status === 403 ? 'Publishing denied' : 'Published';
    receiptRow(list, label,
      attempt ? `${outcome} at ${dateLabel(attempt.at)}` : 'Publish from the editor tab after reopening',
      attempt ? `HTTP ${attempt.status}` : 'Pending',
      attempt ? (Number(attempt.status) === expected ? 'good' : 'bad') : '');
  }

  const lookupLink = main.querySelector('#receipt-lookup');
  lookupLink.hidden = !application?.confirmation || incident.status !== 'reopened';
  if (application?.confirmation) lookupLink.href = `/portal?confirmation=${encodeURIComponent(application.confirmation)}`;
}

function renderEvidence(incident) {
  const event = incident.evidence?.publishEvent;
  const account = incident.evidence?.account;
  const records = main.querySelector('#audit-records');
  records.replaceChildren();
  addRecord(records, 'Publish event', event?.id || 'Unavailable');
  addRecord(records, 'Publisher account', event?.accountId || 'Unknown');
  if (event) addRecord(records, 'Published', dateLabel(event.at));
  addRecord(records, 'Access record', account ? `${account.label} (${account.id})` : 'Unavailable');
  addRecord(records, 'Assignment', account ? (account.formerContractor ? 'Ended' : 'Active') : 'Unknown');
  addRecord(records, 'How access was obtained', 'Unknown');

  const checks = main.querySelector('#deterministic-checks');
  const fingerprints = main.querySelector('#revision-fingerprints');
  const digestLabels = { observed: 'Observed headline', approved: 'Approved headline', restored: 'Restored headline' };
  checks.replaceChildren();
  fingerprints.replaceChildren();
  for (const check of incident.checks || []) {
    const item = element('li');
    const title = element('strong', check.label);
    const status = element('span', checkStates[check.status], 'check-state');
    status.dataset.check = check.status;
    item.append(title, status, element('p', check.detail));
    checks.append(item);
  }
  for (const [key, label] of Object.entries(digestLabels)) {
    const digest = incident.fingerprints?.[key];
    if (!digest) continue;
    const dd = element('dd');
    dd.append(element('code', digest));
    fingerprints.append(element('dt', label), dd);
  }
  main.querySelector('#verification-evidence').hidden = !checks.childElementCount && !fingerprints.childElementCount;
  main.querySelector('#fingerprint-label').hidden = !fingerprints.childElementCount;
}

function renderAgentTeam(incident, busy, loading, error) {
  const run = incident?.agentRun;
  const state = run?.status || 'idle';
  const running = loading || state === 'running';
  const flagged = run?.agents.some((agent) => reviewFindings.has(agent.finding));
  const statuses = {
    idle: 'Agents start when you take back the site.',
    running: 'Agents are reviewing the incident evidence.',
    complete: flagged ? 'Agent review complete. Inspect the flagged findings.' : verificationPhases[run?.verification] || 'Agent review complete.',
    partial: 'Some agents could not complete their reviews.',
    unavailable: 'Gemini is unavailable. Server checks remain available.',
  };
  const finalReady = state === 'complete' && hasEditorAttempts(incident) && run.verification !== 'end_to_end';
  const finished = state === 'complete' && !finalReady;
  const analyze = main.querySelector('#analyze');
  analyze.hidden = !incident || (finished && !running);
  analyze.disabled = busy || running;
  analyze.textContent = running ? 'Agents reviewing…' : finalReady ? 'Verify final results'
    : error || state === 'unavailable' || state === 'partial' ? 'Retry recovery agents' : 'Run recovery agents';

  const current = run?.agents.find((agent) => agent.status === 'running');
  const runningLabel = current ? `${current.label} is reviewing the evidence.` : statuses.running;
  const statusLabel = finalReady ? 'Both editor outcomes are ready for a final review.' : statuses[state];
  setText('#agent-team-status', error || (running ? runningLabel : statusLabel));

  const cards = main.querySelector('#agent-list');
  cards.replaceChildren();
  for (const role of agentRoles) {
    const agent = run?.agents.find((record) => record.id === role.id);
    const item = element('li', undefined, 'agent-card');
    item.dataset.agent = role.id;
    item.dataset.agentStatus = agent?.status || 'queued';
    const stateBar = element('div', undefined, 'agent-state-bar');
    stateBar.append(element('span', agentStates[agent?.status || 'queued'], 'agent-state'));
    if (reviewFindings.has(agent?.finding)) stateBar.append(element('span', 'Review flagged', 'agent-flag'));
    item.append(stateBar, element('h3', role.label));
    item.append(element('p', agent?.summary || role.job, 'agent-summary'));
    if (agent?.status === 'complete' && agent.provider) item.append(element('p', agent.provider, 'agent-provider'));
    if (agent?.evidenceIds?.length) {
      const sources = element('p', 'Evidence ', 'agent-sources');
      sources.append(element('code', agent.evidenceIds.join(', ')));
      item.append(sources);
    }
    if (agent?.unknowns?.length) {
      const unknowns = element('ul', undefined, 'agent-unknowns');
      for (const unknown of agent.unknowns) unknowns.append(element('li', unknown));
      item.append(unknowns);
    }
    cards.append(item);
  }
}

function recoveryPage(user, initialSite, initialIncident) {
  main.innerHTML = `
    <div class="title-bar">
      <div class="heading">
        <h1>Recovery console</h1>
        <p class="description" id="owner-identity"></p>
      </div>
      <button class="button secondary" id="sign-out">Sign out</button>
    </div>
    <section class="control-band" aria-labelledby="site-heading">
      <div class="small-stack">
        <div class="section-heading">
          <h2 id="site-heading">Resident Services</h2>
          <span class="site-mode" id="site-mode"></span>
        </div>
        <p class="muted" id="site-summary"></p>
      </div>
      <div class="site-action">
        <a href="/portal" target="_blank" rel="noopener">Open public portal</a>
        <button class="button light" id="recover">Take Back Site</button>
      </div>
    </section>
    <p class="notice" id="recovery-result" role="status"></p>
    <div class="map-slot" id="owner-recovery-map"></div>
    <section class="agent-team" id="recovery-agents" aria-labelledby="agent-heading">
      <div class="agent-team-head">
        <div>
          <h2 id="agent-heading">Recovery agents</h2>
          <p id="agent-team-status" role="status"></p>
        </div>
        <button class="button secondary" id="analyze">Run recovery agents</button>
      </div>
      <ol class="agent-list" id="agent-list" aria-label="Agent review steps"></ol>
    </section>
    <section class="panel placeholder" id="no-incident" aria-labelledby="no-incident-title">
      <h2 id="no-incident-title">No active incident</h2>
      <p class="description">If someone publishes an unexpected headline, choose <strong>Take Back Site</strong> to pause access and start the recovery route.</p>
    </section>
    <div class="dashboard-grid" id="incident" hidden>
      <section class="panel stack incident-story" aria-labelledby="incident-heading">
        <div class="section-heading">
          <h2 id="incident-heading">Incident review</h2>
          <span class="pill" id="incident-status"></span>
        </div>
        <p class="muted small mono" id="incident-id"></p>
        <div class="revision-compare" aria-label="Homepage revisions">
          <div class="revision before">
            <strong id="prior-label"></strong>
            <span id="prior-headline"></span>
          </div>
          <div class="revision approved">
            <strong id="approved-label"></strong>
            <span id="approved-headline"></span>
          </div>
        </div>
        <p class="muted small" id="reopen-context"></p>
        <div class="actions">
          <button class="button" id="reopen">Reopen site</button>
        </div>
        <details class="evidence" id="publish-evidence">
          <summary>View publishing evidence</summary>
          <dl class="record" id="audit-records"></dl>
        </details>
        <details class="evidence server-evidence" id="verification-evidence" hidden>
          <summary>View server checks</summary>
          <ul id="deterministic-checks" class="server-checks"></ul>
          <p class="muted small" id="fingerprint-label">Headline SHA-256 fingerprints</p>
          <dl class="record" id="revision-fingerprints"></dl>
        </details>
      </section>
      <section class="receipt" id="recovery-receipt" aria-labelledby="receipt-heading">
        <div class="receipt-head">
          <div class="section-heading">
            <h2 id="receipt-heading">Recovery Receipt</h2>
            <span class="receipt-status" id="receipt-status" hidden>Verified</span>
          </div>
          <p class="muted small" id="receipt-timestamp"></p>
          <div class="receipt-progress">
            <label for="receipt-progress" id="receipt-count" aria-live="polite"></label>
            <progress id="receipt-progress" value="0" max="4"></progress>
          </div>
        </div>
        <ul class="receipt-list" id="receipt-results"></ul>
        <div class="receipt-foot">
          <div class="receipt-actions">
            <button class="button secondary" id="refresh-receipt">Refresh receipt</button>
            <button class="button secondary" id="download-receipt" hidden>Download receipt</button>
          </div>
          <a href="/portal" id="receipt-lookup" target="_blank" rel="noopener" hidden>Look up permit</a>
        </div>
      </section>
    </div>
    <div class="actions recovery-footer">
      <button class="button secondary" id="reset">Reset demo</button>
    </div>`;

  setText('#owner-identity', `Signed in as ${user.label}.`);
  attachSignOut('#recovery-result');

  let site = initialSite;
  let incident = initialIncident;
  let busy = false;
  let polling = false;
  let actionVersion = 0;
  let agentVersion = 0;
  let agentRequest = null;
  let agentError = null;
  const map = window.WayBackMap?.mount(main.querySelector('#owner-recovery-map'), { variant: 'console' });
  const recover = main.querySelector('#recover');
  const reopen = main.querySelector('#reopen');
  const analyze = main.querySelector('#analyze');
  const refresh = main.querySelector('#refresh-receipt');
  const download = main.querySelector('#download-receipt');
  const reset = main.querySelector('#reset');

  function update() {
    const mode = main.querySelector('#site-mode');
    mode.textContent = site.mode === 'maintenance' ? 'Maintenance' : 'Live';
    mode.dataset.mode = site.mode;
    setText('#site-summary', site.mode === 'maintenance'
      ? 'Visitors see the maintenance page at the same address.'
      : `Public homepage revision ${site.revisionId}`);
    const ready = incident?.status === 'ready';
    const reopened = incident?.status === 'reopened';
    const verified = incident ? countChecks(incident.receipt) : 0;
    const complete = reopened && verified === 4;
    const currentStage = !incident ? 0 : reopened ? (complete ? 4 : 3) : ready ? 2 : 1;
    map?.update({
      mode: site.mode,
      step: currentStage,
      revisionId: site.revisionId,
      incidentId: incident?.id || null,
      observedRevision: incident?.before.id || null,
      restoredRevision: incident?.receipt.restored ? incident.approved.id : null,
      verified,
      analysisStatus: incident?.analysis?.status || null,
    });
    main.querySelector('#no-incident').hidden = Boolean(incident);
    const detail = main.querySelector('#incident');
    detail.hidden = !incident;
    detail.dataset.phase = incident?.status || 'idle';
    recover.disabled = busy || Boolean(incident) || site.mode === 'maintenance';
    reopen.disabled = busy || !ready;
    reopen.hidden = reopened;
    main.querySelector('#receipt-status').hidden = !complete;
    const error = agentError && agentError.id === incident?.id ? agentError.message : null;
    renderAgentTeam(incident, busy, Boolean(agentRequest && agentRequest === incident?.id), error);
    refresh.disabled = busy;
    download.hidden = !reopened;
    download.disabled = busy;
    reset.disabled = busy;
    if (!incident) return;

    const status = main.querySelector('#incident-status');
    status.textContent = reopened ? 'Reopened' : ready ? 'Ready to reopen' : 'Review required';
    status.className = `pill ${reopened ? 'good' : 'warn'}`;
    setText('#incident-id', incident.id);
    setText('#prior-label', `Observed revision ${incident.before.id}`);
    setText('#prior-headline', incident.before.headline);
    setText('#approved-label', `Approved revision ${incident.approved.id}`);
    setText('#approved-headline', incident.approved.headline);
    const contexts = {
      ready: 'Review the approved headline above, then reopen the public portal.',
      review: 'The portal remains in maintenance while you review the publishing evidence.',
      reopened: 'Publish from each original editor tab to check access. Results appear in the receipt.',
    };
    setText('#reopen-context', complete
      ? 'All four checks passed. Download the receipt or look up the retained permit.'
      : contexts[incident.status]);
    setText('#receipt-timestamp', `Maintenance started ${dateLabel(incident.maintenanceAt)}.`);
    renderEvidence(incident);
    renderReceipt(incident);
  }

  async function sync() {
    const version = agentVersion;
    const [latestSite, latestIncident] = await Promise.all([api('/api/site'), api('/api/incident')]);
    site = latestSite;
    if (version !== agentVersion && latestIncident.incident?.id === incident?.id && incident) {
      latestIncident.incident.agentRun = incident.agentRun;
      latestIncident.incident.analysis = incident.analysis;
    }
    incident = latestIncident.incident;
  }

  async function perform(endpoint, started, complete, after) {
    actionVersion += 1;
    busy = true;
    notice('#recovery-result', started);
    update();
    try {
      if (endpoint) {
        const result = await api(endpoint, 'POST');
        incident = result.incident;
      }
      await sync();
      notice('#recovery-result', complete(incident), 'success');
      after?.();
    } catch (error) {
      notice('#recovery-result', error.message, 'error');
    } finally {
      busy = false;
      update();
    }
  }

  async function runAgents() {
    const id = incident?.id;
    if (!id || agentRequest === id || incident.agentRun?.status === 'running') return;
    agentRequest = id;
    agentError = null;
    update();
    try {
      const { incident: latest } = await api('/api/incident/agents', 'POST');
      if (incident?.id !== id || latest?.id !== id) return;
      agentVersion += 1;
      incident.agentRun = latest.agentRun;
      incident.analysis = latest.analysis;
    } catch (error) {
      if (incident?.id === id) agentError = { id, message: error.message };
    } finally {
      if (agentRequest === id) agentRequest = null;
      if (incident?.id === id) update();
    }
  }

  recover.addEventListener('click', () => perform('/api/recover', 'Starting recovery…', latest => latest?.status === 'ready'
    ? 'Approved homepage restored. Review it before reopening.'
    : 'Maintenance is active. Review the publishing evidence.', runAgents));
  reopen.addEventListener('click', () => perform('/api/reopen', 'Reopening the portal…', () => 'Public site reopened.'));
  analyze.addEventListener('click', runAgents);
  refresh.addEventListener('click', () => perform(null, 'Checking latest results…', () => 'Receipt is up to date.'));
  download.addEventListener('click', () => downloadReceipt(incident));
  reset.addEventListener('click', () => {
    if (window.confirm('Reset the fictional portal, applications, and incident records?')) {
      perform('/api/reset', 'Resetting demo…', () => 'Demo reset. Sign in again in the former editor tab before the next rehearsal.');
    }
  });

  async function pollIncident() {
    if (busy || polling || document.hidden || !incident) return;
    const receivingAgents = agentRequest === incident.id || incident.agentRun?.status === 'running';
    if (!receivingAgents && (incident.status !== 'reopened' || hasEditorAttempts(incident))) return;
    const version = actionVersion;
    const reviewVersion = agentVersion;
    polling = true;
    try {
      const [latestSite, { incident: latest }] = await Promise.all([api('/api/site'), api('/api/incident')]);
      if (version !== actionVersion || reviewVersion !== agentVersion || latest?.id !== incident?.id) return;
      const changed = JSON.stringify(latest) !== JSON.stringify(incident) || latestSite.revisionId !== site.revisionId;
      site = latestSite;
      incident = latest;
      if (changed) update();
    } catch {
      // The manual refresh control remains available if unobtrusive polling fails.
    } finally {
      polling = false;
    }
  }

  window.setInterval(pollIncident, 1200);
  document.addEventListener('visibilitychange', pollIncident);
  update();
}

async function start() {
  const navigation = document.querySelector(`[data-nav="${['/portal', '/editor', '/recovery'].includes(page) ? page : '/portal'}"]`);
  navigation.setAttribute('aria-current', 'page');

  try {
    if (page === '/portal') {
      publicPage(await api('/api/site'));
      return;
    }

    const owner = page === '/recovery';
    const role = owner ? 'owner' : 'editor';
    const title = owner ? 'Recovery console' : 'Homepage editor';
    document.title = `${title} | Way Back`;
    document.querySelector('#brand-name').textContent = 'Way Back';
    const { user } = await api('/api/session');
    if (user?.role !== role) {
      loginPage(role, user);
    } else if (owner) {
      const [site, { incident }] = await Promise.all([api('/api/site'), api('/api/incident')]);
      recoveryPage(user, site, incident);
    } else {
      editorPage(user, await api('/api/site'));
    }
  } catch {
    main.innerHTML = `
      <section class="panel maintenance">
        <h1>Unable to load this page</h1>
        <p class="description">Reload the page to try again.</p>
        <div><button class="button secondary" id="reload">Reload page</button></div>
      </section>`;
    main.querySelector('#reload').addEventListener('click', () => window.location.reload());
  } finally {
    main.setAttribute('aria-busy', 'false');
  }
}

start();
