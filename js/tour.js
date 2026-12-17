/*
 * Neural Map guided tour: a short walkthrough for first-time visitors.
 * Highlights each part of the screen in turn and explains it in plain words.
 * Shown once on the first visit (remembered in localStorage); replay with the Tour button or ?tour=1.
 */
(function () {
  'use strict';
  const $ = (q) => document.querySelector(q);
  const KEY = 'neuralmap-tour-seen';
  const nm = () => window.neuralmap;

  const STEPS = [
    { title: 'Welcome to the neural map',
      text: 'This is the control screen for a home AI studio. In the evening Claude hands it a list of tasks, and three local AI models work through them overnight on one graphics card and a couple of spare computers.<br><br>Everything here is a simulation with made-up sample data. The tour takes about a minute.' },
    { rect: 'bubble', title: 'The security bubble',
      text: 'The whole studio lives inside a membrane. Nothing gets in except through one <b>gate</b>, where the internet link arrives. Claude\'s hand-overs come in this way, as a beam that drops into the task tank.' },
    { sel: '#tabs', title: 'Screens',
      text: 'Icons keep the screen tidy. The tabs open the Map, Computers, Projects, Files made tonight and Needs attention. Hover over any icon to see its name.' },
    { sel: '#areaChips', title: 'Look at one area',
      text: 'Each coloured chip zooms the map onto one area of the studio, and the first one shows everything. You can also drag to move the map, scroll or pinch to zoom, and double-click to fit it again.' },
    { rect: 'core', title: 'The program',
      text: 'The centre of the map. Every area hangs off it, like cells joined to a nucleus, and every task passes through it. Each cell shows an icon instead of a name. Hover over one to read its name, or switch names on with the label button at the top.' },
    { rect: 'projects', title: 'Projects',
      text: 'Each project is a nucleus. Its folders are the smaller cells around it, and every dot is a file. The AI decides where each result belongs, and when it needs a new folder, a new cell is born off the project with a flash. The green rings show how much of tonight\'s work is done.' },
    { rect: 'gpu', title: 'The GPU desk',
      text: 'There is one graphics card, so only one model can hold it at a time. The small cells that ring the desk are the model\'s calls while it works, and lightning runs from the desk to the project it is working for.' },
    { rect: 'others', title: 'Machine, Network, Services, Management',
      text: 'These describe the studio itself: the hardware, the other computers on the network, the background services and the rules the agents follow. A spare computer on the Network lights up when work runs on it.' },
    { rect: 'tank', title: 'The task tank',
      text: 'Tasks from Claude wait here, coloured by project. A <b>hollow</b> cell is waiting for another task to finish first. When a task is picked it fades out of the tank and is born with a flash inside the project where it will live.' },
    { sel: '#aiPanel .ai-top', title: 'The three local models',
      text: '<b>Gemma 4</b> (the gold orb) reads and writes text. <b>Qwen</b> (the violet shapes) writes code. <b>Art AI</b> (the flower) paints concept art and previews. The model that holds the graphics card comes alive, so you can see who is working at a glance. The round button pauses the studio.' },
    { sel: '#aiPanel', open: true, title: 'Details and the crew',
      text: 'Open <b>Details</b> to see the graphics card and four simple agents. <b>Captain</b> takes tasks out of the tank and plans them. <b>Conductor</b> runs the GPU desk and prefers the model already loaded, because swapping takes a few minutes. <b>Wayfinder</b> decides where each result is stored. <b>Sentinel</b> guards the bubble.' },
    { rect: 'gate', title: 'When something attacks',
      text: 'A few times a night something on the internet tries to get in. Sentinel blocks it at the gate, quietly steers it into the <b>decoy cluster</b> of fake data, and the security nucleus sends out <b>antibodies</b> to hold it while it is analysed in real time. Then Sentinel files an incident report. The studio keeps working the whole time.' },
    { sel: '#btnAttack', title: 'Try it yourself',
      text: 'The lightning button sends a test attack at the bubble whenever you like. A card on the right follows the attack step by step: detect, isolate, decoy, analyse, contain.' },
    { sel: '#tonight', title: 'Done tonight',
      text: 'A running count of finished tasks, new files and folders, how busy the graphics card has been, and how many attacks the bubble has contained.' },
    { sel: '#studioBar', title: 'Run the night',
      text: 'The clock runs from 22:00. Pick a speed, pause, or press the red power button for an <b>emergency stop</b>: it drops every lease, unloads the graphics card and puts unfinished work back in the tank until you restart.' },
    { sel: '#actions', title: 'Report and a new night',
      text: 'The chart button shows the morning report at any time, and it opens by itself when the night\'s work is done, as dawn breaks over the map. The moon button starts a fresh night with new tasks.' },
    { title: 'Ready to go',
      text: 'Hover over or tap any cell to see what it is. You can replay this tour any time with the compass button at the top.' },
  ];

  let i = 0;
  let prevSpeed = null;
  let detailsWas = null;
  let els = null;

  function build() {
    const shade = document.createElement('div');
    shade.className = 'tour-spot';
    const card = document.createElement('div');
    card.className = 'tour-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-live', 'polite');
    card.innerHTML = `<div class="tour-step"></div><h3 class="tour-title"></h3><p class="tour-text"></p>
      <div class="tour-actions"><button class="link-skip" data-t="skip">Skip tour</button><span class="grow"></span>
      <button class="btn ghost" data-t="back">Back</button><button class="btn tour-next" data-t="next">Next</button></div>`;
    const block = document.createElement('div');
    block.className = 'tour-block';
    document.body.append(block, shade, card);
    card.addEventListener('click', (e) => {
      const t = e.target.closest('[data-t]');
      if (!t) return;
      if (t.dataset.t === 'next') go(i + 1);
      if (t.dataset.t === 'back') go(i - 1);
      if (t.dataset.t === 'skip') end();
    });
    els = { shade, card, block };
  }

  function targetRect(step) {
    if (step.rect && nm()) return nm().rectOf(step.rect);
    const el = step.sel && $(step.sel);
    return el ? el.getBoundingClientRect() : null;
  }

  function place() {
    if (!els) return;
    const step = STEPS[i];
    const { shade, card } = els;
    const r = targetRect(step);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cw = Math.min(380, vw - 24);
    card.style.width = cw + 'px';
    if (!r) {
      shade.classList.add('full');
      shade.style.cssText = '';
      card.style.left = Math.round((vw - cw) / 2) + 'px';
      card.style.top = Math.round(Math.max(12, vh / 2 - card.offsetHeight / 2)) + 'px';
      return;
    }
    shade.classList.remove('full');
    const pad = 6;
    shade.style.left = r.left - pad + 'px';
    shade.style.top = r.top - pad + 'px';
    shade.style.width = r.width + pad * 2 + 'px';
    shade.style.height = r.height + pad * 2 + 'px';
    const ch = card.offsetHeight;
    let left; let top;
    if (r.right + 16 + cw <= vw - 12) { left = r.right + 16; top = r.top; }
    else if (r.left - 16 - cw >= 12) { left = r.left - 16 - cw; top = r.top; }
    else if (r.bottom + 14 + ch <= vh - 12) { left = r.left; top = r.bottom + 14; }
    else { left = r.left; top = r.top - 14 - ch; }
    left = Math.max(12, Math.min(left, vw - cw - 12));
    top = Math.max(12, Math.min(top, vh - ch - 12));
    card.style.left = Math.round(left) + 'px';
    card.style.top = Math.round(top) + 'px';
  }

  function go(n) {
    if (n < 0) return;
    if (n >= STEPS.length) { end(); return; }
    i = n;
    const step = STEPS[i];
    const { card } = els;
    const det = $('#details');
    if (det) det.open = step.open ? true : (detailsWas != null ? detailsWas : det.open);
    card.querySelector('.tour-step').textContent = `${i + 1} of ${STEPS.length}`;
    card.querySelector('.tour-title').textContent = step.title;
    card.querySelector('.tour-text').innerHTML = step.text;
    card.querySelector('[data-t="back"]').hidden = i === 0;
    card.querySelector('[data-t="next"]').textContent = i === 0 ? 'Start the tour' : i === STEPS.length - 1 ? 'Start the night' : 'Next';
    if (nm() && step.rect) { nm().setArea('all'); nm().setTab('map'); }
    place();
    requestAnimationFrame(place);
    setTimeout(place, 350);
    card.querySelector('.tour-next').focus({ preventScroll: true });
  }

  function start() {
    if (els) return;
    build();
    const m = nm();
    if (m) {
      prevSpeed = m.getSpeed();
      m.setSpeed(1);
      m.setTour(true);
      m.closeReport();
      m.setTab('map');
    }
    const det = $('#details');
    detailsWas = det ? det.open : null;
    document.body.classList.add('touring');
    go(0);
  }

  function end() {
    if (!els) return;
    els.shade.remove();
    els.card.remove();
    els.block.remove();
    els = null;
    document.body.classList.remove('touring');
    try { localStorage.setItem(KEY, '1'); } catch (e) { /* private mode */ }
    const m = nm();
    if (m) { if (prevSpeed != null) m.setSpeed(prevSpeed); m.setTour(false); }
    prevSpeed = null;
    const det = $('#details');
    if (det && detailsWas != null) det.open = detailsWas;
    detailsWas = null;
  }

  window.addEventListener('resize', place);
  document.addEventListener('keydown', (e) => {
    if (!els) return;
    if (e.key === 'Escape') end();
    else if (e.key === 'ArrowRight') go(i + 1);
    else if (e.key === 'ArrowLeft') go(i - 1);
  });

  const btn = $('#btnTour');
  if (btn) btn.addEventListener('click', start);

  const params = new URLSearchParams(location.search);
  let seen = false;
  try { seen = localStorage.getItem(KEY) === '1'; } catch (e) { /* private mode */ }
  if (params.get('tour') === '1' || (!seen && params.get('tour') !== '0')) setTimeout(start, 500);

  window.neuralmapTour = { start, end, go: (n) => go(n), steps: STEPS.length };
})();
