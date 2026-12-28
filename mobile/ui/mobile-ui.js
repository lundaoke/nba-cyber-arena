// Loaded only in the packaged WebView. The shared pages still own game state.
function setupArena() {
  const seats = document.getElementById('seat-list');
  if (!seats) return;

  const badge = document.querySelector('.masthead .local-pill');
  if (badge) badge.replaceChildren(document.createElement('i'), '本机模拟');

  const hint = seats.nextElementSibling;
  if (hint?.matches('p.muted') && /models\.json|ChatGPT/.test(hint.textContent)) {
    hint.textContent = '真人和内置教练均可离线比赛。每队可单独选择年代和球员池，国际队不限年代。';
    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'secondary mobile-model-link';
    link.textContent = '联网模型设置（可选）';
    link.setAttribute('aria-controls', 'mobile-model-panel');
    link.addEventListener('click', () => {
      const panel = document.getElementById('mobile-model-panel');
      if (!panel) return;
      const details = panel.closest('details') ?? panel.querySelector('details');
      if (details) details.open = true;
      panel.tabIndex = -1;
      panel.focus({ preventScroll: true });
      panel.scrollIntoView({ block: 'start' });
    });
    hint.append(document.createElement('br'), link);
  }
}

function watchStage() {
  // The shared UI swaps whole sections. A scroll offset from the end of a
  // long draft should not land midway through the next match's controls.
  const stages = [...document.querySelectorAll('#lobby, #draft, #game, #exp-home, #exp-run')];
  const current = () => stages.find(section => !section.hidden);
  let previous = current();
  const observer = new MutationObserver(() => {
    const next = current();
    if (!next || next === previous) return;
    previous = next;
    window.scrollTo(0, 0);
  });
  for (const section of stages) observer.observe(section, { attributes: true, attributeFilter: ['hidden'] });
}

function setupExpedition() {
  const dialog = document.getElementById('exp-dialog');
  if (!dialog) return;
  const detail = document.getElementById('exp-detail');
  const close = dialog.querySelector('[data-act="close"]');
  const records = document.getElementById('exp-records');
  const run = document.getElementById('exp-run');

  // Returning through WebView history avoids an extra arena → campaign → arena
  // entry. A direct launch still has the shared page's regular link to home.
  const back = document.querySelector('.exp-head a');
  const source = document.referrer && new URL(document.referrer);
  if (back && source && source.origin === location.origin &&
      ['/', '/index.html'].includes(source.pathname) && history.length > 1) {
    back.addEventListener('click', event => {
      event.preventDefault();
      history.back();
    });
  }

  // The replay replaces the history list inside the same dialog. Restore the
  // list only if it was the entry point, including after Android's Back action.
  let previousList = null;
  dialog.addEventListener('click', event => {
    const button = event.target.closest('[data-act="replay"]');
    if (button) previousList = { index: button.dataset.index, top: dialog.scrollTop };
  });
  const labelClose = text => {
    close.textContent = text;
    close.setAttribute('aria-label', text);
  };
  new MutationObserver(() => {
    if (previousList && detail.querySelector('#exp-replay')) labelClose('返回战绩');
  }).observe(detail, { childList: true });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    const replay = detail.querySelector('#exp-replay');
    const restore = replay && previousList;
    previousList = null;
    labelClose('关闭');
    replay?.remove();
    if (!restore || run.hidden || records.hidden) return;
    records.click();
    if (!dialog.open) return;
    const origin = [...detail.querySelectorAll('[data-act="replay"]')]
      .find(button => button.dataset.index === restore.index);
    origin?.focus({ preventScroll: true });
    dialog.scrollTop = restore.top;
  });

  // Only observe replacements of the decision area. Score and SVG updates
  // happen inside it on every animation frame and must not recenter the court.
  const decision = document.getElementById('exp-decision');
  const landscape = window.matchMedia('(min-width: 601px) and (max-height: 480px)');
  function fitCourt() {
    const live = !run.hidden && Boolean(decision.querySelector('.live'));
    decision.classList.toggle('mobile-live', live);
    document.documentElement.classList.toggle('live-game', live);
    if (!live || !landscape.matches) return;
    requestAnimationFrame(() => {
      if (!run.hidden && !dialog.open && decision.classList.contains('mobile-live')) {
        window.scrollTo(0, 0);
      }
    });
  }
  new MutationObserver(fitCourt).observe(decision, { childList: true });
  new MutationObserver(fitCourt).observe(run, { attributes: true, attributeFilter: ['hidden'] });
  landscape.addEventListener('change', fitCourt);
  fitCourt();
}

function watchViewport() {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const root = document.documentElement;
  let pending = false;
  function resize() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      if (viewport.scale !== 1 || !viewport.height) return;
      // With adjustResize the layout already shrank, so the gap is zero.
      const bottom = viewport.offsetTop + viewport.height;
      root.style.setProperty('--visible-height', viewport.height + 'px');
      root.style.setProperty('--visible-top', viewport.offsetTop + 'px');
      root.style.setProperty('--keyboard-gap', Math.max(0, root.clientHeight - bottom) + 'px');
      root.classList.toggle('short-viewport', viewport.height < 400);
      const field = document.activeElement;
      if (!field?.matches('input, textarea, select')) return;
      const bounds = field.getBoundingClientRect();
      if (bounds.top < viewport.offsetTop + 8 || bounds.bottom > bottom - 8) {
        field.scrollIntoView({ block: 'center' });
      }
    });
  }
  viewport.addEventListener('resize', resize);
  window.addEventListener('resize', resize);
  resize();
}

function initMobileUI() {
  setupArena();
  watchStage();
  watchViewport();
  setupExpedition();
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initMobileUI, { once: true });
} else {
  initMobileUI();
}
