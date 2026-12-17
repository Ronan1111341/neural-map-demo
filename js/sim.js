/*
 * Neural Map simulation engine.
 *
 * One night of the overnight studio: Claude hands over a batch of tasks in the evening,
 * three simple agents work through them on one GPU (shared by three local models) and two spare machines, and the
 * results are filed into project folders by morning.
 *
 * Pure functions over a plain state object: no DOM, no timers, so it runs in Node for tests.
 * Seeded random numbers make every night repeatable. All names and data are made up.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NeuralSim = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const NIGHT_START = 22 * 60;          // 22:00, minutes after midnight
  const NIGHT_END = 30 * 60;            // 06:00 next morning
  const PICK_MIN = 1;                   // Captain: minutes to read a task and plan it
  const SWAP_MIN = 3;                   // Conductor: minutes to load a different model onto the GPU
  const FILE_MIN = 1.2;                 // Wayfinder: minutes to file a result
  const NEW_FOLDER_MIN = 0.8;           // extra minutes when Wayfinder makes a new folder
  const MAX_LLM_IN_FLIGHT = 3;          // tasks the Captain lets queue up for the GPU at once
  const FAIL_RATE = 0.05;               // chance a run fails and needs a retry
  const STEP = 0.25;                    // engine tick in minutes

  const MODELS = {
    gemma: { id: 'gemma', name: 'Gemma 4', good: 'reading and writing text' },
    qwen: { id: 'qwen', name: 'Qwen', good: 'code and structured output' },
    art: { id: 'art', name: 'Art AI', good: 'painting images from prompts' },
  };

  const MACHINES = [
    { id: 'render', name: 'render box' },
    { id: 'storage', name: 'storage box' },
  ];

  // Projects and the folders that already exist before tonight (with how many files are inside).
  const PROJECTS = [
    { id: 'book', name: 'book pipeline', folders: [['clean text', 48], ['scene tags', 41], ['characters', 22]] },
    { id: 'game', name: 'gamedev', folders: [['scripts', 63], ['tests', 37], ['levels', 12]] },
    { id: 'art', name: 'art pipeline', folders: [['prompts', 30], ['previews', 85]] },
    { id: 'ops', name: 'ops', folders: [['backups', 14], ['logs', 26]] },
  ];

  // Made-up attacks that reach the studio's security bubble from the internet, and how the
  // server answers each one: steer it into a decoy cluster, feed it fake data, analyse it, close it.
  const ATTACKS = [
    { kind: 'scan', title: 'Port scan', what: 'Something on the internet is knocking on every port to see what answers.',
      decoy: 'fake open ports', unit: 'ports probed',
      findings: ['An automated scanner, not a person', 'It knocked on {n} ports in under two minutes', 'Nothing inside the bubble answered it', 'Its address range is now on the block list'] },
    { kind: 'login', title: 'Password guessing', what: 'Repeated sign-in attempts on the preview app, using a list of common passwords.',
      decoy: 'a fake sign-in page', unit: 'sign-in attempts',
      findings: ['{n} sign-in attempts from rotating addresses', 'A common password list, no real account matched', 'The fake sign-in page let it "in" and watched what it did', 'The addresses are now on the block list'] },
    { kind: 'payload', title: 'Tampered model download', what: 'An offer of a "faster" model file that carries hidden code.',
      decoy: 'fake GPU and folder details', unit: 'requests',
      findings: ['The file signature does not match its publisher', 'Hidden code tries to call back to its owner', 'It only ever ran inside the decoy cluster', 'The file fingerprint is now on the block list'] },
  ];
  // minutes each phase lasts
  const SEC_PHASES = [['incoming', 4], ['isolated', 3], ['decoy', 9], ['analysing', 6]];

  // ---------- seeded random ----------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function rnd(s) { s.rngState = (s.rngState + 0x6d2b79f5) | 0; return mulberry32(s.rngState)(); }
  function between(s, a, b) { return a + (b - a) * rnd(s); }
  function pick(s, arr) { return arr[Math.floor(rnd(s) * arr.length)]; }

  function slug(t) { return t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  const pad2 = (n) => String(n).padStart(2, '0');
  function clock(min) {
    const m = Math.floor(min) % (24 * 60);
    return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
  }

  // ---------- task catalogue ----------
  function task(s, p) {
    const id = 't' + (++s.taskSeq);
    const t = Object.assign({
      id, deps: [], attempts: 0, status: 'queued', left: 0, ran: 0, machine: null,
      files: 1, from: 'Claude', followUp: false, handoff: 1,
    }, p);
    t.duration = Math.round(between(s, p.min, p.max) * 4) / 4;
    delete t.min; delete t.max;
    return t;
  }

  function eveningHandoff(s) {
    const T = [];
    const ch0 = 8 + Math.floor(rnd(s) * 5);
    for (let k = 0; k < 4; k++) {
      const ch = ch0 + k;
      const clean = task(s, { title: `Clean OCR text, chapter ${ch}`, project: 'book', folder: 'clean text', kind: 'llm', model: 'gemma', min: 7, max: 12, out: `ch${pad2(ch)}-clean.md` });
      const tags = task(s, { title: `Tag scenes, chapter ${ch}`, project: 'book', folder: 'scene tags', kind: 'llm', model: 'gemma', min: 9, max: 15, deps: [clean.id], out: `ch${pad2(ch)}-scenes.json` });
      const chars = task(s, { title: `Resolve character names, chapter ${ch}`, project: 'book', folder: 'characters', kind: 'llm', model: 'gemma', min: 5, max: 9, deps: [tags.id], out: `ch${pad2(ch)}-cast.json` });
      T.push(clean, tags, chars);
      if (k < 2) T.push(task(s, { title: `Summarise chapter ${ch}`, project: 'book', folder: 'summaries', kind: 'llm', model: 'gemma', min: 4, max: 7, deps: [tags.id], out: `ch${pad2(ch)}-summary.md` }));
    }
    for (const m of ['inventory', 'pathfinding', 'save system', 'dialogue']) {
      T.push(task(s, { title: `Write unit tests for ${m}`, project: 'game', folder: 'tests', kind: 'llm', model: 'qwen', min: 7, max: 13, out: `test-${slug(m)}.js`, mayFail: true }));
    }
    for (const m of ['camera rig', 'enemy spawner']) {
      T.push(task(s, { title: `Tidy up the ${m} code`, project: 'game', folder: 'scripts', kind: 'llm', model: 'qwen', min: 10, max: 16, out: `${slug(m)}.js` }));
    }
    for (const n of [7, 8]) {
      T.push(task(s, { title: `Draft level ${n} layout`, project: 'game', folder: 'levels', kind: 'llm', model: 'qwen', min: 8, max: 13, out: `level-${pad2(n)}.json` }));
    }
    T.push(task(s, { title: 'Read the build log and list warnings', project: 'game', folder: 'build notes', kind: 'llm', model: 'qwen', min: 4, max: 7, out: 'build-warnings.md' }));
    const scenes = ['forest gate', 'river crossing', 'old tower'];
    const prompts = scenes.map((sc) => task(s, { title: `Write image prompts: ${sc}`, project: 'art', folder: 'prompts', kind: 'llm', model: 'gemma', min: 3, max: 6, out: `${slug(sc)}-prompts.txt` }));
    T.push(...prompts);
    const paints = scenes.map((sc, i) => task(s, { title: `Paint concept art: ${sc}`, project: 'art', folder: 'concept art', kind: 'llm', model: 'art', min: 8, max: 13, deps: [prompts[i].id], out: `${slug(sc)}-concept.png`, files: 3 }));
    T.push(...paints);
    scenes.forEach((sc, i) => T.push(task(s, { title: `Upscale previews: ${sc}`, project: 'art', folder: 'previews', kind: 'cpu', machine: 'render', min: 9, max: 15, deps: [paints[i].id], out: `${slug(sc)}-x4.png`, files: 2 })));
    T.push(task(s, { title: 'Make contact sheets of new previews', project: 'art', folder: 'contact sheets', kind: 'cpu', machine: 'render', min: 3, max: 5, deps: T.filter((t) => t.title.startsWith('Upscale')).map((t) => t.id), out: 'sheet-tonight.png' }));
    T.push(task(s, { title: 'Back up project folders', project: 'ops', folder: 'backups', kind: 'cpu', machine: 'storage', min: 16, max: 24, out: 'backup-tonight.tar' }));
    T.push(task(s, { title: 'Check free disk space', project: 'ops', folder: 'logs', kind: 'cpu', machine: 'storage', min: 2, max: 3, out: 'disk-space.txt' }));
    T.push(task(s, { title: 'Summarise error logs', project: 'ops', folder: 'reports', kind: 'llm', model: 'qwen', min: 5, max: 8, out: 'errors-summary.md' }));
    return T;
  }

  function lateHandoff(s) {
    const market = task(s, { title: 'Write image prompts: market square', project: 'art', folder: 'prompts', kind: 'llm', model: 'gemma', min: 3, max: 6, out: 'market-square-prompts.txt', handoff: 2 });
    return [
      market,
      task(s, { title: 'Paint concept art: market square', project: 'art', folder: 'concept art', kind: 'llm', model: 'art', min: 8, max: 12, deps: [market.id], out: 'market-square-concept.png', files: 3, handoff: 2 }),
      task(s, { title: 'Proofread chapter 3 dialogue', project: 'book', folder: 'clean text', kind: 'llm', model: 'gemma', min: 6, max: 10, out: 'ch03-dialogue.md', handoff: 2 }),
      task(s, { title: 'Write a save-file migration script', project: 'game', folder: 'scripts', kind: 'llm', model: 'qwen', min: 9, max: 14, out: 'migrate-saves.js', handoff: 2 }),
      task(s, { title: 'Rotate old log files', project: 'ops', folder: 'logs', kind: 'cpu', machine: 'storage', min: 2, max: 4, out: 'rotate.txt', handoff: 2 }),
    ];
  }

  // ---------- state ----------
  function createNight(seed) {
    seed = (seed == null ? Math.floor(Math.random() * 1e9) : seed) >>> 0;
    const s = {
      seed, rngState: seed, taskSeq: 0, fileSeq: 0,
      t: NIGHT_START, startedAt: NIGHT_START, endedAt: null,
      stopped: false, finished: false,
      tasks: [], events: [],
      projects: PROJECTS.map((p) => ({ id: p.id, name: p.name })),
      folders: [],
      files: [],
      captain: { task: null, left: 0, picks: 0 },
      wayfinder: { task: null, left: 0, newFolder: null },
      gpu: { model: null, loading: null, left: 0, lease: null, busy: 0, swaps: 0, loads: 0 },
      machines: MACHINES.map((m) => ({ id: m.id, name: m.name, task: null, busy: 0 })),
      handoffs: [{ at: NIGHT_START + 0.5, n: 1, done: false }, { at: NIGHT_START + 150 + Math.floor(rnd({ rngState: seed }) * 40), n: 2, done: false }],
      stats: { retries: 0, followUps: 0, foldersMade: 0, stops: 0 },
      security: null,
    };
    s.security = planSecurity(seed);
    for (const p of PROJECTS) for (const [name, prior] of p.folders) addFolder(s, p.id, name, prior, false);
    return s;
  }

  function addFolder(s, project, name, prior, tonight) {
    const f = { id: `f:${project}:${slug(name)}`, project, name, prior, files: [], planned: 0, doneTonight: 0, made: tonight ? s.t : null };
    s.folders.push(f);
    return f;
  }
  const folderOf = (s, project, name) => s.folders.find((f) => f.project === project && f.name === name);
  const byId = (s, id) => s.tasks.find((t) => t.id === id);
  const machineOf = (s, id) => s.machines.find((m) => m.id === id);
  function emit(s, type, data) { s.events.push(Object.assign({ type, t: s.t }, data)); }

  function isReady(s, t) {
    return (t.status === 'queued') && t.deps.every((d) => { const x = byId(s, d); return x && x.status === 'done'; });
  }
  function inTank(t) { return t.status === 'queued'; }

  function deliver(s, list, n) {
    for (const t of list) {
      s.tasks.push(t);
      const f = folderOf(s, t.project, t.folder);
      if (f) f.planned++;
    }
    emit(s, 'handoff', { n, count: list.length });
  }

  // ---------- security bubble ----------
  function planSecurity(seed) {
    const r = { rngState: (seed ^ 0x5bd1e995) >>> 0 };
    const order = ATTACKS.slice().sort(() => rnd(r) - 0.5);
    const at = [NIGHT_START + between(r, 28, 45), NIGHT_START + between(r, 115, 150), NIGHT_START + between(r, 200, 240)];
    return {
      rngState: r.rngState, seq: 0, blocked: 0, decoys: 0, contained: 0, active: null, log: [],
      planned: at.map((t, i) => ({ at: Math.round(t), kind: order[i].kind, done: false })),
    };
  }
  function startAttack(s, kind) {
    const sec = s.security;
    if (sec.active) return null;
    const a = ATTACKS.find((x) => x.kind === kind) || ATTACKS[Math.floor(rnd(sec) * ATTACKS.length)];
    const inc = {
      id: 'sec' + (++sec.seq), kind: a.kind, title: a.title, what: a.what, decoy: a.decoy, unit: a.unit,
      phase: 'incoming', pi: 0, left: SEC_PHASES[0][1], startedAt: s.t,
      hits: 0, decoys: 0, rate: Math.round(between(sec, 35, 70)), findings: [], total: a.findings.length, src: a.findings,
    };
    sec.active = inc;
    emit(s, 'attack', { incident: inc.id, kind: inc.kind });
    return inc;
  }
  function securityTick(s, dt) {
    const sec = s.security;
    for (const p of sec.planned) if (!p.done && s.t >= p.at) { p.done = true; startAttack(s, p.kind); }
    const inc = sec.active;
    if (!inc) return;
    inc.left -= dt;
    if (inc.phase === 'incoming' || inc.phase === 'isolated') { const n = Math.round(inc.rate * dt * between(sec, 0.6, 1.4)); inc.hits += n; sec.blocked += n; }
    if (inc.phase === 'decoy') { if (rnd(sec) < dt * 1.6) { inc.decoys++; sec.decoys++; } inc.hits += Math.round(inc.rate * 0.3 * dt); }
    if (inc.phase === 'analysing') {
      const due = Math.min(inc.total, Math.ceil((1 - inc.left / SEC_PHASES[3][1]) * inc.total));
      while (inc.findings.length < due) inc.findings.push(inc.src[inc.findings.length].replace('{n}', inc.hits));
    }
    if (inc.left > 0) return;
    inc.pi++;
    if (inc.pi < SEC_PHASES.length) {
      inc.phase = SEC_PHASES[inc.pi][0]; inc.left = SEC_PHASES[inc.pi][1];
      emit(s, 'security', { incident: inc.id, phase: inc.phase });
      return;
    }
    // closed: the analysis is filed as a report in ops / security
    while (inc.findings.length < inc.total) inc.findings.push(inc.src[inc.findings.length].replace('{n}', inc.hits));
    inc.phase = 'contained'; inc.endedAt = s.t;
    sec.contained++; sec.active = null;
    sec.log.push(inc);
    let f = folderOf(s, 'ops', 'security');
    if (!f) {
      f = addFolder(s, 'ops', 'security', 0, true);
      s.stats.foldersMade++;
      emit(s, 'folder', { folder: f.id });
    }
    const file = { id: 'file' + (++s.fileSeq), name: `incident-${inc.kind}-${clock(s.t).replace(':', '')}.md`, folder: f.id, project: 'ops', task: null, at: s.t, model: null, security: true };
    s.files.push(file); f.files.push(file.id);
    emit(s, 'contained', { incident: inc.id, kind: inc.kind, file: file.id });
  }
  // a visitor can send a test attack at any time (one at a time)
  function triggerAttack(s, kind) { if (s.finished) return null; return startAttack(s, kind); }

  // ---------- one engine tick ----------
  function tick(s, dt) {
    securityTick(s, dt);
    // handoffs from Claude
    for (const h of s.handoffs) {
      if (!h.done && s.t >= h.at) {
        h.done = true;
        deliver(s, h.n === 1 ? eveningHandoff(s) : lateHandoff(s), h.n);
      }
    }

    // Captain: take one ready task out of the tank at a time
    const cap = s.captain;
    if (cap.task) {
      cap.left -= dt;
      if (cap.left <= 0) {
        const t = byId(s, cap.task);
        cap.task = null;
        if (t.kind === 'llm') { t.status = 'waiting'; emit(s, 'waiting', { task: t.id }); }
        else { t.status = 'running'; t.left = t.duration; emit(s, 'run', { task: t.id, machine: t.machine }); }
      }
    }
    if (!cap.task) {
      const llmInFlight = s.tasks.filter((t) => t.kind === 'llm' && ['picking', 'waiting', 'running'].includes(t.status)).length;
      const next = s.tasks.find((t) => isReady(s, t) && (t.kind === 'llm'
        ? llmInFlight < MAX_LLM_IN_FLIGHT
        : !machineOf(s, t.machine).task));
      if (next) {
        next.status = 'picking';
        cap.task = next.id; cap.left = PICK_MIN; cap.picks++;
        if (next.kind === 'cpu') machineOf(s, next.machine).task = next.id;
        emit(s, 'pick', { task: next.id });
      }
    }

    // Conductor: one GPU, one lease at a time, model swaps only when needed
    const g = s.gpu;
    if (g.loading) {
      g.left -= dt;
      if (g.left <= 0) { g.model = g.loading; g.loading = null; emit(s, 'loaded', { model: g.model }); }
    } else if (!g.lease) {
      const waiting = s.tasks.filter((t) => t.status === 'waiting');
      if (waiting.length) {
        const same = waiting.find((t) => t.model === g.model);
        const t = same || waiting[0];
        if (t.model !== g.model) {
          if (g.model) g.swaps++;
          g.loads++;
          g.loading = t.model; g.left = SWAP_MIN;
          emit(s, 'loading', { model: t.model, from: g.model });
        } else {
          g.lease = t.id; t.status = 'running'; t.left = t.duration;
          emit(s, 'lease', { task: t.id, model: t.model });
        }
      }
    }
    if (g.lease || g.loading) g.busy += dt;
    for (const m of s.machines) if (m.task && byId(s, m.task).status === 'running') m.busy += dt;

    // running work
    for (const t of s.tasks) {
      if (t.status !== 'running') continue;
      t.left -= dt; t.ran += dt;
      if (t.left > 0) continue;
      if (t.kind === 'llm') g.lease = null; else machineOf(s, t.machine).task = null;
      t.attempts++;
      const failed = rnd(s) < FAIL_RATE;
      if (failed) {
        if (t.attempts < 2) {
          t.status = 'queued'; t.retry = true; s.stats.retries++;
          emit(s, 'retry', { task: t.id });
        } else {
          t.status = 'attention';
          emit(s, 'attention', { task: t.id });
        }
        continue;
      }
      t.status = 'finished';
      emit(s, 'finished', { task: t.id });
      if (t.mayFail && rnd(s) < 0.35) {
        const m = t.title.replace('Write unit tests for ', '');
        const fix = task(s, { title: `Fix the failing ${m} test`, project: t.project, folder: 'scripts', kind: 'llm', model: 'qwen', min: 5, max: 9, out: `${slug(m)}-fix.js`, followUp: true, from: 'Captain', handoff: t.handoff });
        s.tasks.push(fix);
        folderOf(s, fix.project, fix.folder).planned++;
        s.stats.followUps++;
        emit(s, 'followUp', { task: fix.id, parent: t.id });
      }
    }

    // Wayfinder: decide where each result lives, making new folders when needed
    const w = s.wayfinder;
    if (w.task) {
      w.left -= dt;
      if (w.left <= 0) {
        const t = byId(s, w.task);
        const f = folderOf(s, t.project, t.folder);
        const made = [];
        for (let i = 0; i < t.files; i++) {
          const name = i === 0 ? t.out : t.out.replace(/(\.\w+)$/, `-${i + 1}$1`);
          const file = { id: 'file' + (++s.fileSeq), name, folder: f.id, project: t.project, task: t.id, at: s.t, model: t.model || null };
          s.files.push(file); f.files.push(file.id); made.push(file.id);
        }
        f.doneTonight++;
        t.status = 'done'; t.doneAt = s.t;
        w.task = null;
        emit(s, 'filed', { task: t.id, folder: f.id, files: made });
      }
    }
    if (!w.task) {
      const t = s.tasks.find((x) => x.status === 'finished');
      if (t) {
        t.status = 'filing';
        w.task = t.id; w.left = FILE_MIN;
        let f = folderOf(s, t.project, t.folder);
        if (!f) {
          f = addFolder(s, t.project, t.folder, 0, true);
          f.planned = s.tasks.filter((x) => x.project === t.project && x.folder === t.folder).length;
          s.stats.foldersMade++;
          w.left += NEW_FOLDER_MIN;
          emit(s, 'folder', { folder: f.id, task: t.id });
        }
        emit(s, 'filing', { task: t.id, folder: f.id });
      }
    }

    s.t += dt;

    // the night ends when everything is done after the last handoff, or at 06:00
    const allIn = s.handoffs.every((h) => h.done);
    const open = s.tasks.some((t) => !['done', 'attention'].includes(t.status));
    if ((allIn && !open && !s.security.active) || s.t >= NIGHT_END) {
      s.finished = true; s.endedAt = Math.min(s.t, NIGHT_END);
      emit(s, 'morning', {});
    }
  }

  function step(s, minutes) {
    if (s.finished || s.stopped) return s;
    let left = minutes;
    while (left > 1e-9 && !s.finished) {
      const dt = Math.min(STEP, left);
      tick(s, dt);
      left -= dt;
    }
    return s;
  }

  function drain(s) { const e = s.events; s.events = []; return e; }

  // Emergency stop: drop every lease, unload the GPU, put unfinished work back in the tank.
  function emergencyStop(s) {
    if (s.finished || s.stopped) return s;
    s.stopped = true; s.stats.stops++;
    for (const t of s.tasks) {
      if (['picking', 'waiting', 'running'].includes(t.status)) { t.status = 'queued'; t.left = 0; }
    }
    s.captain.task = null;
    s.gpu.lease = null; s.gpu.loading = null; s.gpu.model = null;
    for (const m of s.machines) m.task = null;
    emit(s, 'stopped', {});
    return s;
  }
  function resume(s) {
    if (!s.stopped) return s;
    s.stopped = false;
    emit(s, 'resumed', {});
    return s;
  }

  // ---------- read-outs for the screen ----------
  function counts(s) {
    const c = { tank: 0, ready: 0, blocked: 0, picking: 0, waiting: 0, running: 0, filing: 0, done: 0, attention: 0, total: s.tasks.length };
    for (const t of s.tasks) {
      if (t.status === 'queued') { c.tank++; if (isReady(s, t)) c.ready++; else c.blocked++; }
      else if (t.status === 'finished' || t.status === 'filing') c.filing++;
      else c[t.status]++;
    }
    return c;
  }

  function agents(s) {
    const c = counts(s);
    const cap = s.captain.task && byId(s, s.captain.task);
    const lease = s.gpu.lease && byId(s, s.gpu.lease);
    const filing = s.wayfinder.task && byId(s, s.wayfinder.task);
    let conductor = null;
    if (s.gpu.loading) conductor = `Loading ${MODELS[s.gpu.loading].name} onto the GPU`;
    else if (lease) conductor = `GPU lease to ${MODELS[lease.model].name}: ${lease.title}`;
    const fFolder = filing && folderOf(s, filing.project, filing.folder);
    return [
      { id: 'captain', name: 'Captain', role: 'Takes tasks out of the tank and plans them', ready: c.ready, doing: cap ? `Planning: ${cap.title}` : null },
      { id: 'conductor', name: 'Conductor', role: 'Runs the GPU desk: loads models and hands out leases', ready: c.waiting, doing: conductor },
      { id: 'sentinel', name: 'Sentinel', role: 'Guards the security bubble: steers attacks into the decoy cluster, holds them with antibodies and analyses them', ready: null, doing: s.security.active ? `${s.security.active.title}: ${({ incoming: 'blocking it at the gate', isolated: 'steering it into the decoy cluster', decoy: `feeding it ${s.security.active.decoy}`, analysing: 'analysing what it tried' })[s.security.active.phase]}` : null },
      { id: 'wayfinder', name: 'Wayfinder', role: 'Decides where each result is stored', ready: s.tasks.filter((t) => t.status === 'finished').length, doing: filing ? `Filing into ${projectName(s, filing.project)} / ${filing.folder}${fFolder && fFolder.made != null && s.t - fFolder.made < 2 ? ' (new folder)' : ''}` : null },
    ];
  }

  function gpuStatus(s) {
    const g = s.gpu;
    const lease = g.lease && byId(s, g.lease);
    if (s.stopped) return { headline: 'stopped', text: 'Emergency stop. The GPU is free, nothing is loaded and nobody holds a lease.', model: null, state: 'idle' };
    if (g.loading) return { headline: `loading ${MODELS[g.loading].name}`, text: `Conductor is loading ${MODELS[g.loading].name}${g.model ? ` in place of ${MODELS[g.model].name}` : ''}. That takes about ${SWAP_MIN} minutes, so it prefers tasks for the model already loaded.`, model: g.loading, state: 'loading' };
    if (lease) return { headline: `${MODELS[lease.model].name} is working`, text: `${MODELS[lease.model].name} is loaded and holds the GPU lease for "${lease.title}" (${projectName(s, lease.project)}). About ${Math.max(1, Math.ceil(lease.left))} min left.`, model: lease.model, state: 'running', task: lease.id };
    if (g.model) return { headline: 'nothing is running', text: `The GPU is free. ${MODELS[g.model].name} is still loaded, and nobody holds a lease.`, model: null, state: 'idle', loaded: g.model };
    return { headline: 'nothing is running', text: 'The GPU is free. Nothing is loaded and nobody holds a lease.', model: null, state: 'idle' };
  }

  function projectName(s, id) { const p = s.projects.find((x) => x.id === id); return p ? p.name : id; }

  function report(s) {
    const elapsed = Math.max(1, (s.endedAt || s.t) - s.startedAt);
    const per = s.projects.map((p) => {
      const ts = s.tasks.filter((t) => t.project === p.id);
      return { id: p.id, name: p.name, total: ts.length, done: ts.filter((t) => t.status === 'done').length };
    });
    const done = s.tasks.filter((t) => t.status === 'done');
    const byModel = { gemma: 0, qwen: 0, art: 0, cpu: 0 };
    for (const t of done) byModel[t.kind === 'cpu' ? 'cpu' : t.model]++;
    const longest = done.slice().sort((a, b) => b.ran - a.ran)[0] || null;
    return {
      started: clock(s.startedAt), ended: clock(s.endedAt || s.t),
      allDone: s.tasks.length > 0 && done.length + s.tasks.filter((t) => t.status === 'attention').length === s.tasks.length,
      total: s.tasks.length, done: done.length,
      carried: s.tasks.filter((t) => !['done', 'attention'].includes(t.status)).length,
      attention: s.tasks.filter((t) => t.status === 'attention').map((t) => t.title),
      perProject: per, byModel,
      files: s.files.length, foldersMade: s.stats.foldersMade,
      gpuBusyPct: Math.round(100 * s.gpu.busy / elapsed),
      swaps: s.gpu.swaps, retries: s.stats.retries, followUps: s.stats.followUps,
      machineBusy: s.machines.map((m) => ({ name: m.name, pct: Math.round(100 * m.busy / elapsed) })),
      longest: longest ? { title: longest.title, minutes: Math.round(longest.ran) } : null,
      llmMinutes: Math.round(done.filter((t) => t.kind === 'llm').reduce((a, t) => a + t.ran, 0)),
      security: { contained: s.security.contained, blocked: s.security.blocked, decoys: s.security.decoys, kinds: s.security.log.map((i) => i.title) },
    };
  }

  return {
    NIGHT_START, NIGHT_END, MODELS, ATTACKS, SEC_PHASES, triggerAttack, MACHINES, PROJECTS, SWAP_MIN, PICK_MIN, FILE_MIN, MAX_LLM_IN_FLIGHT,
    createNight, step, drain, emergencyStop, resume,
    counts, agents, gpuStatus, report, isReady, inTank, clock, projectName,
    byId, folderOf,
  };
});
