(() => {
  const el = (id) => document.getElementById(id);
  const section = el('drill');
  const heroButton = el('run-drill');
  const heroFeedback = el('hero-feedback');
  const drillFeedback = el('drill-feedback');
  const rig = window.WayBackRig?.mount(el('recovery-rig'));
  const drillRig = window.WayBackRig?.mount(el('drill-rig'), { compact: true });
  if (drillRig) el('drill-rig').hidden = false;
  const steps = [...el('drill-steps').querySelectorAll('li')];
  const controls = [
    heroButton, el('drill-contain'), el('drill-reopen'),
    el('drill-verify'), el('drill-missing'), el('drill-restart'),
  ];

  const phases = {
    changed: {
      label: 'Change detected',
      title: 'Contain the unexpected change.',
      description: 'Put the portal into maintenance. Way Back checks the publishing record before it restores a revision or restricts an editor.',
      action: 'drill-contain',
    },
    contained: {
      label: 'Portal in maintenance',
      title: 'Bring the portal back.',
      description: 'The approved revision has been restored and the former editor’s access removed. Reopen the portal, then test both editor accounts and the permit lookup.',
      action: 'drill-reopen',
    },
    review: {
      label: 'Manual review required',
      title: 'Leave the portal in maintenance.',
      description: 'The observed change has no matching publishing record. The editor accounts and revision need manual review.',
    },
    reopened: {
      label: 'Portal open',
      title: 'Check access and the permit.',
      description: 'Send an update from each sample editor and look up the permit issued before the incident. Those responses become the recovery receipt.',
      action: 'drill-verify',
    },
    verified: {
      label: 'Recovery verified',
      title: 'The original permit still opens.',
      description: 'The former editor’s update was refused and the current editor’s update succeeded. The original permit remains retrievable.',
    },
  };

  let state = null;
  let busy = false;
  let actionGeneration = 0;

  function write(id, text) {
    el(id).textContent = text;
  }

  function setBusy(value) {
    busy = value;
    for (const control of controls) control.disabled = busy;
    section.setAttribute('aria-busy', String(busy));
  }

  async function request(path, { method = 'GET', data, allowed = [] } = {}) {
    const response = await fetch(path, {
      method,
      credentials: 'same-origin',
      ...(data === undefined ? {} : {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }),
    });
    const payload = await response.json().catch(() => ({}));
    if ((!response.ok && !allowed.includes(response.status)) || !Object.hasOwn(payload, 'drill')) {
      const error = new Error(payload.message || 'The recovery drill couldn’t load. Try again in a moment.');
      error.status = response.status;
      throw error;
    }
    return payload.drill;
  }

  function responseText(status, expected, result) {
    if (status == null) return 'Awaiting check';
    return status === expected ? `${result} (HTTP ${status})` : `Unexpected HTTP ${status}`;
  }

  function renderEvidence(evidence) {
    write('evidence-event', evidence.eventId || 'No matching event');
    write('evidence-observed', evidence.observedRevision || 'Unavailable');
    write('evidence-approved', evidence.approvedRevision || 'Unavailable');

    const checks = el('evidence-checks');
    const entries = (evidence.checks || []).map((check) => {
      const item = document.createElement('li');
      const title = document.createElement('strong');
      title.textContent = check.label;
      const description = document.createElement('span');
      description.textContent = check.detail;
      item.append(title, description);
      return item;
    });
    checks.replaceChildren(...entries);
    checks.hidden = entries.length === 0;
  }

  function render(drill) {
    state = drill;
    if (!drill) return;

    const phase = phases[drill.phase];
    if (!phase) return;

    section.hidden = false;
    section.dataset.phase = drill.phase;
    heroButton.textContent = 'Open recovery drill';
    heroButton.setAttribute('aria-expanded', 'true');
    rig?.update(drill.phase);
    drillRig?.update(drill.phase);

    write('drill-phase', phase.label);
    write('drill-action-title', phase.title);
    write('drill-description', phase.description);
    write('drill-scenario', drill.scenario === 'missing-evidence'
      ? 'Missing publishing evidence'
      : 'A former editor changed the permit homepage');

    const stepPhase = drill.phase === 'review' ? 'contained' : drill.phase;
    const currentStep = steps.findIndex((step) => step.dataset.step === stepPhase);
    steps.forEach((step, index) => {
      if (index === currentStep) step.setAttribute('aria-current', 'step');
      else step.removeAttribute('aria-current');
      step.dataset.complete = String(index < currentStep || drill.phase === 'verified');
    });

    for (const id of ['drill-contain', 'drill-reopen', 'drill-verify']) {
      el(id).hidden = phase.action !== id;
    }

    const { portal, permit, evidence, receipt } = drill;
    const portalStatus = el('portal-result');
    portalStatus.dataset.mode = portal.mode;
    const portalLabel = portal.mode === 'maintenance' ? 'Maintenance' : 'Live';
    portalStatus.textContent = portal.observedStatus === portal.status
      ? `${portalLabel} (HTTP ${portal.observedStatus})`
      : portalLabel;
    write('portal-headline', portal.headline || 'Temporarily unavailable for maintenance');
    write('portal-revision', portal.revisionId || 'Withheld during maintenance');
    write('permit-confirmation', permit.confirmation || 'Unavailable');
    renderEvidence(evidence);

    const showReceipt = drill.phase === 'verified' ||
      [receipt.formerStatus, receipt.currentStatus, receipt.permitStatus].some((status) => status != null);
    el('drill-receipt').hidden = !showReceipt;
    write('former-result', responseText(receipt.formerStatus, 403, 'Refused'));
    write('current-result', responseText(receipt.currentStatus, 200, 'Accepted'));
    write('permit-result', responseText(receipt.permitStatus, 200, 'Found'));
  }

  function reveal() {
    const title = el('drill-title');
    title.focus({ preventScroll: true });
    section.scrollIntoView({ block: 'start', behavior: 'instant' });
  }

  async function perform(work) {
    if (busy) return;
    actionGeneration += 1;
    setBusy(true);
    const feedback = section.hidden ? heroFeedback : drillFeedback;
    feedback.textContent = '';
    let nextControl;

    try {
      nextControl = await work();
    } catch (error) {
      if (error.status === 410) {
        state = null;
        section.hidden = true;
        rig?.update('idle');
        drillRig?.update('idle');
        heroButton.textContent = 'Run recovery drill';
        heroButton.setAttribute('aria-expanded', 'false');
        heroFeedback.textContent = 'This drill has expired. Start a new drill to continue.';
        nextControl = heroButton;
      } else {
        feedback.textContent = error.message;
      }
    } finally {
      setBusy(false);
      nextControl?.focus({ preventScroll: true });
      if (nextControl === heroButton) heroButton.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
  }

  async function start(scenario) {
    render(await request('/api/drill', { method: 'POST', data: { scenario } }));
    reveal();
    render(await request('/api/drill/portal', { allowed: [503] }));
  }

  heroButton.addEventListener('click', () => {
    if (state) {
      reveal();
      return;
    }
    perform(() => start('former-editor'));
  });

  el('drill-restart').addEventListener('click', () => perform(() => start('former-editor')));
  el('drill-missing').addEventListener('click', () => perform(() => start('missing-evidence')));

  el('drill-contain').addEventListener('click', () => perform(async () => {
    render(await request('/api/drill/contain', { method: 'POST' }));
    render(await request('/api/drill/portal', { allowed: [503] }));
    drillFeedback.textContent = state.phase === 'review'
      ? 'The portal returned HTTP 503 and remains in maintenance.'
      : 'The portal returned HTTP 503. The approved revision is ready.';
    return state.phase === 'review' ? el('drill-action-title') : el('drill-reopen');
  }));

  el('drill-reopen').addEventListener('click', () => perform(async () => {
    render(await request('/api/drill/reopen', { method: 'POST' }));
    render(await request('/api/drill/portal'));
    drillFeedback.textContent = 'The restored portal returned HTTP 200.';
    return el('drill-verify');
  }));

  el('drill-verify').addEventListener('click', () => perform(async () => {
    if (state?.portal.observedStatus !== 200) render(await request('/api/drill/portal'));
    render(await request('/api/drill/verify/former', { method: 'POST', allowed: [403] }));
    render(await request('/api/drill/verify/current', { method: 'POST', allowed: [403] }));
    render(await request('/api/drill/permit', { allowed: [404] }));
    if (state.phase !== 'verified') {
      drillFeedback.textContent = 'At least one check was inconclusive. Review the responses or try again.';
      return el('drill-verify');
    }
    el('receipt-title').tabIndex = -1;
    drillFeedback.textContent = 'The recovery receipt is ready.';
    return el('receipt-title');
  }));

  request('/api/drill').then((drill) => {
    if (actionGeneration === 0 && drill) render(drill);
  }).catch(() => {
    // The primary button can retry a slow or sleeping deployment.
  });
})();
