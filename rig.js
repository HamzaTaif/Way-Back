'use strict';

(() => {
  const phases = {
    idle: {
      heading: 'Apply for a resident permit',
      summary: 'Approved homepage',
      revision: 'rev-42',
      record: 'Permit on file',
      tone: 'steady',
    },
    changed: {
      heading: 'Permit applications are suspended',
      summary: 'Unexpected publication',
      revision: 'rev-43',
      record: 'Permit on file',
      tone: 'attention',
    },
    contained: {
      heading: 'Temporarily unavailable.',
      summary: 'Maintenance page up',
      revision: 'rev-42 ready',
      record: 'Permit retained',
      tone: 'attention',
    },
    review: {
      heading: 'Temporarily unavailable.',
      summary: 'Awaiting evidence review',
      revision: 'Restore on hold',
      record: 'Permit retained',
      tone: 'attention',
    },
    reopened: {
      heading: 'Apply for a resident permit',
      summary: 'Approved homepage live',
      revision: 'rev-42 restored',
      record: 'Permit retained',
      tone: 'recovered',
    },
    verified: {
      heading: 'Apply for a resident permit',
      summary: 'Recovery checks passed',
      revision: 'rev-42 restored',
      record: 'Permit verified',
      tone: 'recovered',
    },
  };

  function mount(container, options = {}) {
    if (!container) return null;
    container.innerHTML = `
      <figure class="wb-rig" data-phase="idle" data-tone="steady" data-angle="center">
        <div class="wb-rig__viewport" aria-hidden="true">
          <div class="wb-rig__grid"></div>
          <div class="wb-rig__axis wb-rig__axis--horizontal"></div>
          <div class="wb-rig__axis wb-rig__axis--vertical"></div>
          <div class="wb-rig__object">
            <div class="wb-rig__pane wb-rig__pane--ledger">
              <b>Permit ledger</b>
              <div class="wb-rig__ledger-table"><span></span><span></span><span></span></div>
              <div class="wb-rig__layer-label"><i></i><span data-rig-record></span></div>
            </div>
            <div class="wb-rig__pane wb-rig__pane--revision">
              <div class="wb-rig__revision-lines"><span></span><span></span><span></span></div>
              <div class="wb-rig__layer-label"><span>Homepage revision</span><b data-rig-revision></b></div>
            </div>
            <div class="wb-rig__pane wb-rig__pane--browser">
              <div class="wb-rig__chrome"><i></i><i></i><i></i><span>/portal</span></div>
              <div class="wb-rig__page">
                <div class="wb-rig__page-text"><span>Resident services</span><strong data-rig-heading></strong><b></b></div>
                <div class="wb-rig__page-form"><i></i><i></i><i></i><b></b></div>
              </div>
            </div>
          </div>
        </div>
        <figcaption class="wb-rig__caption">
          <span class="wb-rig__status"><i aria-hidden="true"></i><span data-rig-summary aria-live="polite"></span></span>
          <button class="wb-rig__toggle" type="button" aria-pressed="false"><span aria-hidden="true"></span>Separate layers</button>
        </figcaption>
      </figure>`;

    const rig = container.querySelector('.wb-rig');
    if (options.compact) rig.dataset.size = 'compact';
    const viewport = rig.querySelector('.wb-rig__viewport');
    const toggle = rig.querySelector('.wb-rig__toggle');
    const summary = rig.querySelector('[data-rig-summary]');
    const heading = rig.querySelector('[data-rig-heading]');
    const revision = rig.querySelector('[data-rig-revision]');
    const record = rig.querySelector('[data-rig-record]');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    toggle.addEventListener('click', () => {
      const expanded = toggle.getAttribute('aria-pressed') !== 'true';
      toggle.setAttribute('aria-pressed', String(expanded));
      rig.dataset.expanded = String(expanded);
    });

    viewport.addEventListener('pointermove', event => {
      if (reducedMotion.matches || event.pointerType !== 'mouse') return;
      const bounds = viewport.getBoundingClientRect();
      const x = (event.clientX - bounds.left) / bounds.width;
      const y = (event.clientY - bounds.top) / bounds.height;
      const horizontal = x < .33 ? 'west' : x > .67 ? 'east' : 'center';
      const vertical = y < .33 ? 'north' : y > .67 ? 'south' : '';
      const angle = `${horizontal} ${vertical}`.trim();
      if (rig.dataset.angle !== angle) rig.dataset.angle = angle;
    });

    viewport.addEventListener('pointerleave', () => { rig.dataset.angle = 'center'; });

    function update(phase) {
      const selected = Object.hasOwn(phases, phase) ? phase : 'idle';
      const state = phases[selected];
      if (summary.textContent === state.summary) return;
      rig.dataset.phase = selected;
      rig.dataset.tone = state.tone;
      heading.textContent = state.heading;
      summary.textContent = state.summary;
      revision.textContent = state.revision;
      record.textContent = state.record;
    }

    update('idle');
    return { update };
  }

  window.WayBackRig = { mount };
})();
