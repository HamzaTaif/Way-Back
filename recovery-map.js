'use strict';

(() => {
  const stops = [
    {
      label: 'Contain',
      title: 'Serve maintenance',
      description: 'Keep the public address reachable with a maintenance page while the owner reviews the publishing record.',
    },
    {
      label: 'Restore',
      title: 'Restore the approved homepage',
      description: 'Compare the observed publication with the approved revision before restoring the homepage.',
    },
    {
      label: 'Reopen',
      title: 'Reopen the public portal',
      description: 'Let the owner reopen the site once the approved homepage is ready to serve.',
    },
    {
      label: 'Verify',
      title: 'Verify the recovery',
      description: 'Check both editors’ publishing access and confirm the original permit application is still retrievable.',
    },
  ];

  let nextMapId = 0;

  function makeElement(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function writeText(node, value) {
    if (node.textContent !== value) node.textContent = value;
  }

  function detailFor(stop, state, guide) {
    const detail = { ...stops[stop], status: `Step ${stop + 1} of ${stops.length}`, fact: null };
    if (guide) return detail;

    const { step, mode, revisionId, observedRevision, restoredRevision, verified, analysisStatus } = state;
    detail.status = stop < step ? 'Complete' : stop === step ? 'Current step' : 'Upcoming';
    if (stop > step) return detail;

    switch (stop) {
      case 0:
        if (step > 0) {
          detail.description = 'The maintenance page kept the public address reachable while the owner reviewed the incident.';
          detail.fact = ['Containment', 'Maintenance page served'];
        } else {
          detail.fact = [mode === 'maintenance' ? 'Public status' : 'Current revision',
            mode === 'maintenance' ? 'Maintenance' : revisionId || 'Live'];
        }
        break;
      case 1:
        if (step === 1) {
          detail.description = 'The portal remains in maintenance until the publishing evidence supports restoring the approved homepage.';
          detail.fact = ['Observed revision', observedRevision || 'Unavailable'];
        } else {
          detail.description = analysisStatus === 'complete'
            ? 'The approved homepage was restored. Gemini’s explanation is available in the incident review.'
            : 'The approved homepage was restored. The publishing evidence is available in the incident review.';
          detail.fact = ['Restored revision', restoredRevision || 'Approved'];
        }
        break;
      case 2:
        detail.fact = step > 2 ? ['Public status', 'Live'] : ['Public status', 'Awaiting reopen'];
        if (step > 2) detail.description = 'The public portal reopened at its original address.';
        break;
      case 3:
        detail.fact = ['Recovery checks', `${verified} of 4 verified`];
        if (step === 4) detail.description = 'The homepage is restored, both editor access checks passed and the original permit remains available.';
        break;
    }
    return detail;
  }

  function mount(container, { variant = 'console' } = {}) {
    if (!(container instanceof Element)) throw new TypeError('Recovery map needs a container.');
    const guide = variant === 'intro';
    const id = `wayback-map-${++nextMapId}`;
    const map = makeElement('section', 'wayback-map');
    map.dataset.variant = guide ? 'intro' : 'console';
    map.setAttribute('aria-labelledby', `${id}-title`);

    const heading = makeElement('div', 'map-heading');
    const title = makeElement('h2', '', 'Recovery map');
    title.id = `${id}-title`;
    const headingMeta = makeElement('span', 'map-meta', guide ? 'Workflow guide' : 'Incident route');
    heading.append(title, headingMeta);

    const body = makeElement('div', 'map-body');
    const world = makeElement('div', 'map-world');
    const artwork = makeElement('div', 'map-artwork');
    artwork.setAttribute('aria-hidden', 'true');
    const deck = makeElement('div', 'map-deck');
    for (let index = 0; index < 5; index += 1) deck.append(makeElement('span', 'map-block'));
    artwork.append(deck);

    const segments = stops.slice(1).map(() => makeElement('div', 'map-segment'));
    const route = makeElement('div', 'map-route');
    route.append(...segments);
    artwork.append(route);

    const timeline = makeElement('ol', 'recovery-timeline map-stops');
    timeline.setAttribute('aria-label', 'Recovery stages');
    const controls = stops.map((stop, index) => {
      const item = makeElement('li', 'map-stop');
      const button = makeElement('button', 'map-stop-button');
      const marker = makeElement('span', 'map-marker', String(index + 1));
      marker.setAttribute('aria-hidden', 'true');
      button.type = 'button';
      button.setAttribute('aria-controls', `${id}-detail`);
      button.append(marker, makeElement('span', 'map-stop-name', stop.label));
      item.append(button);
      timeline.append(item);
      return { item, button, marker };
    });
    world.append(artwork, timeline);

    const detail = makeElement('div', 'map-detail');
    detail.id = `${id}-detail`;
    detail.setAttribute('aria-live', 'polite');
    detail.setAttribute('aria-atomic', 'true');
    const status = makeElement('span', 'map-detail-status');
    const detailTitle = makeElement('h3');
    const summary = makeElement('p');
    const fact = makeElement('dl', 'map-fact');
    const factLabel = makeElement('dt');
    const factValue = makeElement('dd');
    fact.append(factLabel, factValue);
    detail.append(status, detailTitle, summary, fact);
    body.append(world, detail);
    map.append(heading, body);
    container.replaceChildren(map);

    let inspected = 0;
    let state = { step: 0, mode: 'live', verified: 0 };

    function render() {
      const { step, incidentId } = state;
      map.dataset.stop = String(inspected);
      if (!guide) writeText(headingMeta, incidentId || 'Incident route');

      controls.forEach(({ item, button, marker }, index) => {
        const stage = guide ? 'guide' : index < step ? 'done' : index === step ? 'current' : 'pending';
        const stageLabel = stage === 'done' ? 'Complete' : stage === 'current' ? 'Current step' : 'Upcoming';
        item.dataset.state = stage;
        button.setAttribute('aria-pressed', String(index === inspected));
        button.setAttribute('aria-label', guide ? stops[index].label : `${stops[index].label}, ${stageLabel}`);
        if (stage === 'current') button.setAttribute('aria-current', 'step');
        else button.removeAttribute('aria-current');
        writeText(marker, stage === 'done' ? '✓' : String(index + 1));
      });
      segments.forEach((segment, index) => {
        segment.dataset.state = guide ? 'guide' : index < step ? 'done' : 'pending';
      });

      const selected = detailFor(inspected, state, guide);
      writeText(status, selected.status);
      writeText(detailTitle, selected.title);
      writeText(summary, selected.description);
      fact.hidden = !selected.fact;
      if (selected.fact) {
        writeText(factLabel, selected.fact[0]);
        writeText(factValue, selected.fact[1]);
      }
    }

    controls.forEach(({ button }, index) => {
      button.addEventListener('click', () => {
        inspected = index;
        render();
      });
      button.addEventListener('keydown', (event) => {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        const previous = (index + stops.length - 1) % stops.length;
        const next = (index + 1) % stops.length;
        const target = { ArrowLeft: previous, ArrowRight: next, Home: 0, End: stops.length - 1 }[event.key];
        if (target === undefined) return;
        event.preventDefault();
        controls[target].button.focus();
        controls[target].button.click();
      });
    });

    function update(latest) {
      if (!guide && latest) {
        const following = inspected === Math.min(state.step, stops.length - 1);
        if (following || latest.incidentId !== state.incidentId) {
          inspected = Math.min(latest.step, stops.length - 1);
        }
        state = latest;
      }
      render();
    }

    render();
    return { update };
  }

  window.WayBackMap = { mount };
})();
