/*
 * Neural Map: draws the studio as living cells on a canvas and drives the simulation clock.
 * World nodes (hubs, projects, folders, files) live in world space and float with simple physics.
 * Task seeds and the task tank live in screen space, so a seed can leave the tank in the corner
 * and travel to its project wherever the camera is pointing.
 */
(function () {
  'use strict';
  const S = window.NeuralSim;
  const $ = (q) => document.querySelector(q);
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const params = new URLSearchParams(location.search);
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- colours ----------
  const AREA_COL = { core: '#cfe0ff', management: '#4ade80', gpu: '#fb7185', services: '#fb923c', network: '#c084fc', machine: '#2dd4bf', projects: '#60a5fa', security: '#38bdf8', decoy: '#fbbf24' };
  const PROJ_COL = { book: '#60a5fa', game: '#34d399', art: '#f472b6', ops: '#a3b3c9' };
  const MODEL_COL = { gemma: '#f5c542', qwen: '#a78bfa', art: '#ff7ab8', cpu: '#5eead4' };
  const AGENT_COL = { captain: '#f59e0b', conductor: '#8b5cf6', wayfinder: '#14b8a6', sentinel: '#38bdf8' };
  const SEC_COL = { safe: '#5eead4', alert: '#ff4d6d', decoy: '#fbbf24', scan: '#7dd3fc' };

  // ---------- icons in place of names ----------
  const I = window.NMIcons;
  const HUB_ICON = { core: 'nucleus', mgmt: 'clipboard', gpu: 'chip', svc: 'gear', net: 'network', mach: 'monitor', proj: 'folder', sec: 'shield', decoy: 'archive' };
  const PROJ_ICON = { book: 'book', game: 'gamepad', art: 'palette', ops: 'server' };
  const LEAF_ICON = {
    memory: 'database', docs: 'doc', 'task rules': 'list', 'the keeper (starts services)': 'power', 'preview app': 'eye', 'task queue': 'stack',
    'studio box': 'tower', 'render box': 'cube', 'storage box': 'disk', 'CPU threads': 'threads', 'installed RAM': 'ram', GPU: 'chip',
    'time zone': 'globe', 'clock synced': 'clock', 'fake logins': 'person', 'junk files': 'doc', trackers: 'eye',
  };
  const FOLDER_ICON = {
    'clean text': 'text', 'scene tags': 'tag', characters: 'person', summaries: 'list', scripts: 'code', tests: 'check', levels: 'map',
    'build notes': 'alert', prompts: 'pen', previews: 'image', 'concept art': 'sparkle', 'contact sheets': 'grid', backups: 'archive',
    logs: 'pulse', reports: 'chart', security: 'shieldCheck',
  };
  let showNames = params.get('names') === '1';
  let hover = null;            // node under the mouse

  // ---------- state ----------
  let seed = params.has('seed') ? (parseInt(params.get('seed'), 10) || 1) : Math.floor(Math.random() * 1e6);
  let sim;
  let speed = 2;               // simulated minutes per real second
  let paused = false;
  let area = 'all';            // area chip filter
  let focusProject = null;     // project chip filter
  let reportShown = false;
  let tab = 'map';
  let tourOn = false;

  const canvas = $('#map');
  const ctx = canvas.getContext('2d');
  const stage = $('#stage');
  let W = 800, H = 600, DPR = 1;

  // world nodes
  let nodes = [];
  let byId = new Map();
  // screen-space task cells
  let cells = new Map();
  let pods = [];
  let pulses = [];
  let fx = [];                 // rings, flashes and implosions
  let sparks = [];             // little particles
  let bolts = [];              // GPU lightning
  let beams = [];              // hand-overs arriving over the internet link
  let ripples = [];            // waves running round the security bubble
  let attackers = [];          // attack particles outside the bubble
  let decoyPk = [];            // decoy data packets fed to an attack
  let packets = [];            // ordinary traffic on the internet link
  let zaps = [];               // the gate striking back at an attacker
  let pocket = { r: 0, open: false };
  let abs = [];                // antibodies sent out by the security nucleus
  let junkTimer = 0, abTimer = 0;
  let secCard = { inc: null, until: 0 };
  let dawn = 0, dawnOn = false;
  let boltTimer = 0, trafficTimer = 0, newCells = 0;
  let time = 0;
  let podTimer = 0, pulseTimer = 0;

  const cam = { x: 60, y: 0, k: 1 };
  const camT = { x: 60, y: 0, k: 1 };
  let manual = false;

  // ---------- static layout ----------
  const HUBS = [
    { id: 'core', label: 'The program', area: 'core', x: 0, y: 0, r: 15, desc: 'The program at the centre of the studio. Every area hangs off it, and every task passes through it.' },
    { id: 'mgmt', label: 'Management', area: 'management', x: -110, y: -225, r: 12, desc: 'Memory and rules the agents read before they start work.' },
    { id: 'gpu', label: 'GPU desk', area: 'gpu', x: 120, y: -215, r: 12, desc: 'One GPU, one lease at a time. Conductor decides which model holds it.' },
    { id: 'svc', label: 'Services', area: 'services', x: -285, y: -30, r: 12, desc: 'Background services that keep the studio running.' },
    { id: 'net', label: 'Network', area: 'network', x: -150, y: 215, r: 12, desc: 'The other computers on the home network that take work the GPU does not need to do.' },
    { id: 'mach', label: 'Machine', area: 'machine', x: 60, y: 235, r: 12, desc: 'The studio computer itself: what is installed and what it can do.' },
    { id: 'sec', label: 'Security nucleus', area: 'security', x: -285, y: -215, r: 12, desc: 'Home of Sentinel. When something attacks, it steers the attack into the decoy cluster and sends out antibodies to hold it while it is studied.' },
    { id: 'decoy', label: 'Decoy cluster', area: 'decoy', parent: 'sec', x: -445, y: -345, r: 11, desc: 'A small cluster of fake data joined to the studio only through the security nucleus. Nothing real lives here.' },
    { id: 'proj', label: 'Projects', area: 'projects', x: 235, y: 55, r: 13, desc: 'Every project the studio works on. The AI decides which folder each result belongs in.' },
  ];
  const LEAVES = [
    ['mgmt', 'memory', 'What the agents remember between nights.'],
    ['mgmt', 'docs', 'Notes on how each project is set up.'],
    ['mgmt', 'task rules', 'Rules every task must follow, such as where results may be written.'],
    ['svc', 'the keeper (starts services)', 'Starts the other services and restarts any that stop.'],
    ['svc', 'preview app', 'A small web app for looking at results in the morning.'],
    ['svc', 'task queue', 'Receives the tasks Claude hands over.'],
    ['net', 'studio box', 'Runs the program, the agents and the GPU.'],
    ['net', 'render box', 'A spare computer that upscales images.', 'm:render'],
    ['net', 'storage box', 'A spare computer with big disks, used for backups.', 'm:storage'],
    ['mach', 'CPU threads', 'How many jobs the studio box can run at once.'],
    ['mach', 'installed RAM', 'Memory available to the models.'],
    ['mach', 'GPU', 'The graphics card the local models run on.'],
    ['mach', 'time zone', 'Kept in step so overnight jobs start on time.'],
    ['mach', 'clock synced', 'The clock is checked against the internet.'],
    ['decoy', 'fake logins', 'Made-up accounts and passwords that look real and open nothing.'],
    ['decoy', 'junk files', 'Made-up files that keep coming for as long as an attacker keeps reading.'],
    ['decoy', 'trackers', 'Files that report back if they are ever opened somewhere else.'],
  ];

  const FILES_SHOWN = 12;     // file cells drawn per folder; the rest are counted

  function rand(a, b) { return a + Math.random() * (b - a); }

  function addNode(n) {
    const p = n.parent ? byId.get(n.parent) : null;
    if (n.ang == null && p) {
      const gp = p.parent ? byId.get(p.parent) : null;
      const base = gp ? Math.atan2(p.y - gp.y, p.x - gp.x) : Math.atan2(p.y, p.x);
      n.ang = base + (n.spread != null ? n.spread : rand(-1.2, 1.2));
    }
    if (n.x == null) {
      const L = (n.L || 40) * (n.born != null ? 0.15 : 1);
      n.x = (p ? p.x : 0) + Math.cos(n.ang || 0) * L;
      n.y = (p ? p.y : 0) + Math.sin(n.ang || 0) * L;
    }
    n.vx = n.vx || 0; n.vy = n.vy || 0;
    n.ph = Math.random() * Math.PI * 2;
    n.alpha = n.alpha == null ? 1 : n.alpha;
    nodes.push(n); byId.set(n.id, n);
    return n;
  }
  function removeNode(id) {
    const n = byId.get(id);
    if (!n) return;
    byId.delete(id);
    nodes = nodes.filter((x) => x !== n);
  }

  function buildWorld() {
    nodes = []; byId = new Map(); cells = new Map(); pods = []; pulses = [];
    fx = []; sparks = []; bolts = []; beams = []; ripples = []; attackers = []; decoyPk = []; packets = []; zaps = []; abs = [];
    pocket = { r: 0, open: false }; secCard = { inc: null, until: 0 }; dawn = 0; dawnOn = false;
    for (const h of HUBS) addNode(Object.assign({ kind: h.id === 'core' ? 'core' : 'hub', fixed: true, ax: h.x, ay: h.y, parent: h.id === 'core' ? null : 'core', L: 0, icon: HUB_ICON[h.id] }, h));
    const groups = {};
    for (const l of LEAVES) (groups[l[0]] = groups[l[0]] || []).push(l);
    for (const [hub, list] of Object.entries(groups)) {
      list.forEach(([, label, desc, id], i) => {
        const spread = (i - (list.length - 1) / 2) * 0.8;
        addNode({ id: id || `leaf:${hub}:${i}`, kind: 'leaf', parent: hub, label, desc, icon: LEAF_ICON[label], area: byId.get(hub).area, r: 7, L: 68, spread });
      });
    }
    S.PROJECTS.forEach((p, i) => {
      addNode({ id: `p:${p.id}`, kind: 'project', parent: 'proj', label: p.name, project: p.id, icon: PROJ_ICON[p.id], area: 'projects', r: 14, L: 175, spread: -1.38 + i * 0.92 });
    });
    for (const f of sim.folders) addFolderNode(f, false);
    for (const l of nodes.filter((x) => x.kind === 'leaf' && x.area === 'decoy')) for (let k = 0; k < 3; k++) addJunk(l, false);
  }
  // made-up data budding on the decoy cluster
  function addJunk(leaf, born) {
    const n = addNode({ id: `junk:${leaf.id}:${Math.random().toString(36).slice(2, 8)}`, kind: 'file', parent: leaf.id, area: 'decoy', junk: true, r: 2.6, L: rand(16, 24), spread: rand(-1.6, 1.6), born: born ? time : null, label: '' });
    const mine = nodes.filter((x) => x.junk && x.parent === leaf.id);
    if (mine.length > 7) removeNode(mine[0].id);
    return n;
  }

  function addFolderNode(f, born) {
    const sibs = sim.folders.filter((x) => x.project === f.project);
    const i = sibs.indexOf(f);
    let spread = (i - (sibs.length - 1) / 2) * 1.0;
    if (born) {
      const taken = nodes.filter((x) => x.kind === 'folder' && x.project === f.project).map((x) => x.spread);
      const slots = [0, 1, -1, 2, -2, 0.5, -0.5, 1.5, -1.5, 2.5, -2.5];
      spread = slots.find((a) => taken.every((b) => Math.abs(a - b) > 0.4));
      if (spread == null) spread = rand(-2, 2);
    }
    const n = addNode({ id: f.id, kind: 'folder', parent: `p:${f.project}`, label: f.name, icon: FOLDER_ICON[f.name] || 'folder', project: f.project, area: 'projects', r: 9, L: 106,
      spread, born: born ? time : null });
    if (born) { const p = byId.get(n.parent); n.x = p.x; n.y = p.y; }
    const old = Math.min(f.prior, 5);
    for (let k = 0; k < old; k++) addNode({ id: `old:${f.id}:${k}`, kind: 'file', parent: f.id, project: f.project, area: 'projects', r: 2.6, L: rand(20, 28), spread: rand(-1.5, 1.5), old: true, label: '' });
    return n;
  }

  function addFileNode(file, at) {
    const f = byId.get(file.folder);
    if (!f) return;
    const n = addNode({ id: file.id, kind: 'file', parent: file.folder, project: file.project, area: 'projects', r: 3.2, L: rand(20, 30), spread: rand(-1.6, 1.6), file, born: time,
      x: at ? at.x : f.x, y: at ? at.y : f.y });
    n.vx = rand(-30, 30); n.vy = rand(-30, 30);
    // keep each folder readable: drop the oldest file cells past the cap
    const mine = nodes.filter((x) => x.kind === 'file' && x.parent === file.folder);
    if (mine.length > FILES_SHOWN) {
      const drop = mine.find((x) => x.old) || mine[0];
      removeNode(drop.id);
    }
    return n;
  }

  // ---------- physics ----------
  const SEP = { core: 76, hub: 64, leaf: 42, project: 84, folder: 68, file: 9 };
  function physics(dt) {
    for (const n of nodes) {
      if (n.fixed) {
        n.x = n.ax + Math.sin(time * 0.5 + n.ph) * 2.5;
        n.y = n.ay + Math.cos(time * 0.43 + n.ph) * 2.5;
        continue;
      }
      const p = byId.get(n.parent);
      if (p) {
        // each cell has a home spot beside its parent and drifts around it
        const hx = p.x + Math.cos(n.ang) * n.L, hy = p.y + Math.sin(n.ang) * n.L;
        n.vx += (hx - n.x) * 4 * dt; n.vy += (hy - n.y) * 4 * dt;
      }
      // a slow wander so nothing ever sits quite still
      const w = n.kind === 'file' ? 9 : 5;
      n.vx += Math.sin(time * 0.6 + n.ph) * w * dt;
      n.vy += Math.cos(time * 0.47 + n.ph * 1.3) * w * dt;
    }
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const R = (SEP[a.kind] + SEP[b.kind]) * 0.5 + 4;
        const dx = b.x - a.x, dy = b.y - a.y;
        if (dx > R || dx < -R || dy > R || dy < -R) continue;
        const d = Math.hypot(dx, dy) || 0.01;
        if (d >= R) continue;
        const push = ((R - d) / R) * 260 * dt;
        const ux = dx / d, uy = dy / d;
        const fa = a.fixed ? 0 : (b.fixed ? 1 : 0.5);
        const fb = b.fixed ? 0 : (a.fixed ? 1 : 0.5);
        a.vx -= ux * push * fa * 2; a.vy -= uy * push * fa * 2;
        b.vx += ux * push * fb * 2; b.vy += uy * push * fb * 2;
      }
    }
    const damp = Math.pow(0.08, dt);
    for (const n of nodes) {
      if (n.fixed) continue;
      n.vx *= damp; n.vy *= damp;
      n.x += n.vx * dt; n.y += n.vy * dt;
    }
  }

  // ---------- camera ----------
  function view() {
    const wide = W > 760;
    if (wide) {
      // keep the map inside the security bubble
      const B = bubble();
      const ai = $('#aiPanel');
      const right = (ai && ai.offsetWidth ? ai.offsetWidth : 300) + 34;
      const tk = tank();
      return { l: Math.max(B.cx - B.a * 0.88, tk.x + tk.R * 0.35), r: Math.max(W - (B.cx + B.a * 0.88), right), t: B.cy - B.b * 0.86, b: H - (B.cy + B.b * 0.84) };
    }
    // phones: keep the map between the models panel and the tank
    return { l: 34, r: 16, t: 96, b: tank().R * 2 + 170 };
  }

  // ---------- the security bubble (screen space) ----------
  // A rounded, squarish membrane round the whole studio. The internet reaches it through one gate.
  function bubble() {
    const narrow = W < 700;
    const L = narrow ? 30 : 92, T = narrow ? 8 : 22, R = narrow ? 6 : 16, Bm = narrow ? 112 : 58;
    const a = (W - L - R) / 2, b = (H - T - Bm) / 2;
    const B = { cx: L + a, cy: T + b, a, b, n: narrow ? 5 : 4, narrow };
    B.gateTh = narrow ? 1.28 * Math.PI : 1.25 * Math.PI;
    B.gate = supPt(B, B.gateTh, 1);
    B.inet = { x: narrow ? 15 : 38, y: narrow ? 14 : 30 };
    // inward direction from the gate towards the middle
    const dx = B.cx - B.gate.x, dy = B.cy - B.gate.y, d = Math.hypot(dx, dy) || 1;
    B.dir = { x: dx / d, y: dy / d };
    // the quarantine pocket forms just inside the gate, like a cell swallowing a germ into a sealed sac
    const PR = narrow ? 20 : 42;
    const dn = byId.get('decoy');
    B.pocket = dn ? { x: sx(dn.x), y: sy(dn.y), R: Math.max(narrow ? 20 : 30, 64 * cam.k) }
      : { x: B.gate.x + B.dir.x * (PR + 14), y: B.gate.y + B.dir.y * (PR + 14), R: PR };
    return B;
  }
  function supPt(B, th, scale) {
    const c = Math.cos(th), s = Math.sin(th), e = 2 / B.n;
    return { x: B.cx + B.a * scale * Math.sign(c) * Math.pow(Math.abs(c), e), y: B.cy + B.b * scale * Math.sign(s) * Math.pow(Math.abs(s), e) };
  }
  function visibleFor(n) {
    if (focusProject) return n.project === focusProject || n.id === 'proj';
    if (area === 'all') return true;
    if (area === 'projects') return n.area === 'projects';
    return n.area === area || (n.parent && byId.get(n.parent) && byId.get(n.parent).area === area && n.kind === 'leaf');
  }
  function fitTarget() {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of nodes) {
      if (!visibleFor(n)) continue;
      const m = n.kind === 'project' ? 40 : n.kind === 'hub' || n.kind === 'core' ? 30 : 20;
      x0 = Math.min(x0, n.x - m); x1 = Math.max(x1, n.x + m + (n.kind === 'leaf' || n.kind === 'folder' ? 40 : 0));
      y0 = Math.min(y0, n.y - m); y1 = Math.max(y1, n.y + m + 14);
    }
    if (area === 'gpu' && !focusProject) { x0 -= 70; x1 += 70; y0 -= 70; y1 += 70; }
    if (!isFinite(x0)) return;
    const v = view();
    const aw = Math.max(80, W - v.l - v.r), ah = Math.max(80, H - v.t - v.b);
    const k = Math.min(aw / (x1 - x0), ah / (y1 - y0), area === 'all' && !focusProject ? 1.7 : 2.4);
    camT.k = Math.max(0.35, k);
    camT.x = (x0 + x1) / 2 - (v.l - v.r) / 2 / camT.k;
    camT.y = (y0 + y1) / 2 - (v.t - v.b) / 2 / camT.k;
  }
  const sx = (x) => (x - cam.x) * cam.k + W / 2;
  const sy = (y) => (y - cam.y) * cam.k + H / 2;
  const wx = (x) => (x - W / 2) / cam.k + cam.x;
  const wy = (y) => (y - H / 2) / cam.k + cam.y;

  // ---------- tank (screen space, bottom left) ----------
  function tank() {
    const narrow = W < 700;
    const B = bubble();
    if (narrow) { const R = Math.max(50, Math.min(66, Math.min(W, H) * 0.16)); return { x: 44 + R, y: H - 126 - R, R }; }
    const R = Math.max(54, Math.min(90, B.b * 0.25));
    return { x: B.cx - B.a * 0.8, y: B.cy + B.b * 0.56, R };
  }

  // ---------- task cells ----------
  // Tasks wait in the tank. When Captain picks one, it fades out of the tank and is born
  // with a flash inside its project nucleus, rather than flying across the screen.
  const IN_TANK = (st) => st === 'queued' || st === 'attention';
  function tankSpot(c) {
    const tk = tank();
    const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * 0.68;
    c.hx = Math.cos(a) * d; c.hy = Math.sin(a) * d;
    return { x: tk.x + c.hx * tk.R, y: tk.y + c.hy * tk.R };
  }
  function cellFor(t) {
    let c = cells.get(t.id);
    if (!c) {
      c = { id: t.id, ph: Math.random() * 6.28, a: 0, gone: false, st: t.status, trail: [] };
      const p = tankSpot(c);
      c.x = p.x; c.y = p.y;
      // new tasks rain into the tank one after another
      const tk = tank();
      c.delay = (newCells++) * 0.05;
      c.y = tk.y - tk.R - 50 - Math.random() * 30; c.x = tk.x + (Math.random() - 0.5) * tk.R * 0.6;
      cells.set(t.id, c);
    }
    return c;
  }

  function projectNode(id) { return byId.get(`p:${id}`); }

  function updateCells(dt) {
    const tk = tank();
    newCells = 0;
    for (const t of sim.tasks) {
      const c = cellFor(t);
      if (c.gone) continue;
      if (c.delay > 0) { c.delay -= dt; continue; }
      const p = projectNode(t.project);
      const px = p ? sx(p.x) : W / 2, py = p ? sy(p.y) : H / 2;
      const inner = Math.max(10, 24 * cam.k);
      // leaving the tank: fade out there, flash to life in the project nucleus
      if (IN_TANK(c.st) && !IN_TANK(t.status)) {
        implode(c.x, c.y, PROJ_COL[t.project]);
        const ang = Math.random() * 6.28;
        c.x = px + Math.cos(ang) * inner * 0.5; c.y = py + Math.sin(ang) * inner * 0.5;
        c.a = 0; c.trail = [];
        if (p) birth(p.x, p.y, PROJ_COL[t.project], t.kind === 'cpu' ? MODEL_COL.cpu : MODEL_COL[t.model], 1);
      } else if (!IN_TANK(c.st) && IN_TANK(t.status)) {
        // back to the tank (a retry or an emergency stop)
        implode(c.x, c.y, '#ffb454');
        const sp = tankSpot(c); c.x = sp.x; c.y = sp.y; c.a = 0; c.trail = [];
        flashAt(sp.x, sp.y, false, '#ffb454', 18);
      }
      c.st = t.status;
      let tx = c.x, ty = c.y, follow = 3.2;
      if (IN_TANK(t.status)) {
        // wander inside the tank; home points drift slowly
        c.hx += Math.sin(time * 0.3 + c.ph) * 0.02 * dt; c.hy += Math.cos(time * 0.27 + c.ph) * 0.02 * dt;
        const hd = Math.hypot(c.hx, c.hy);
        if (hd > 0.72) { c.hx *= 0.72 / hd; c.hy *= 0.72 / hd; }
        tx = tk.x + (c.hx + Math.sin(time * 0.9 + c.ph) * 0.06) * tk.R;
        ty = tk.y + (c.hy + Math.cos(time * 0.8 + c.ph) * 0.06) * tk.R;
        follow = 1.6;
      } else if (t.status === 'picking' || t.status === 'waiting') {
        const ang = c.ph + time * 0.35;
        tx = px + Math.cos(ang) * inner * 0.75; ty = py + Math.sin(ang) * inner * 0.75;
      } else if (t.status === 'running') {
        const ang = c.ph + time * 1.5;
        const rr = inner * (0.45 + 0.2 * Math.sin(time * 2.3 + c.ph));
        tx = px + Math.cos(ang) * rr; ty = py + Math.sin(ang * 1.3) * rr;
        follow = 4.5;
      } else if (t.status === 'finished' || t.status === 'filing' || t.status === 'done') {
        const fo = S.folderOf(sim, t.project, t.folder);
        const f = fo && byId.get(fo.id);
        if (f) { tx = sx(f.x); ty = sy(f.y); } else { tx = px + inner * 1.6; ty = py; }
        follow = t.status === 'finished' ? 1.2 : 2.2;
      }
      if (t.status === 'done') {
        c.a = Math.max(0, c.a - dt * 2.5);
        if (c.a <= 0) c.gone = true;
      } else {
        c.a = Math.min(1, c.a + dt * (IN_TANK(t.status) ? 2 : 3.5));
      }
      const k = 1 - Math.exp(-follow * dt);
      c.x += (tx - c.x) * k; c.y += (ty - c.y) * k;
      // a comet tail while the seed is out of the tank
      if (!IN_TANK(t.status) && !reduced) { c.trail.push(c.x, c.y); if (c.trail.length > 28) c.trail.splice(0, 2); }
    }
  }

  // ---------- event handling ----------
  function handleEvents() {
    for (const e of S.drain(sim)) {
      const t = e.task && S.byId(sim, e.task);
      if (e.type === 'handoff') {
        toast(e.n === 1 ? `Claude handed over ${e.count} tasks for tonight` : `Claude sent ${e.count} more tasks`, 'good');
        beams.push({ t: 0, max: 2.4 });
      } else if (e.type === 'folder') {
        const f = sim.folders.find((x) => x.id === e.folder);
        const n = addFolderNode(f, true);
        const p = byId.get(n.parent);
        birth(p.x, p.y, PROJ_COL[f.project], '#ffffff', 1.6);
        toast(f.name === 'security' ? 'Sentinel made a new folder: ops / security' : `Wayfinder made a new folder: ${S.projectName(sim, f.project)} / ${f.name}`);
      } else if (e.type === 'filed') {
        const c = cells.get(e.task);
        const at = c ? { x: wx(c.x), y: wy(c.y) } : null;
        for (const id of e.files) {
          const n = addFileNode(sim.files.find((f) => f.id === id), at);
          if (n) burst(n.x, n.y, true, PROJ_COL[n.project], 7, 60);
        }
      } else if (e.type === 'loading') {
        const g = byId.get('gpu');
        fx.push({ type: 'ring', x: g.x, y: g.y, world: true, t: 0, max: 1.1, col: MODEL_COL[e.model], r: 90, w: 3 });
        if (e.from) toast(`Conductor is swapping ${S.MODELS[e.from].name} for ${S.MODELS[e.model].name}`);
      } else if (e.type === 'loaded') {
        const g = byId.get('gpu');
        birth(g.x, g.y, MODEL_COL[e.model], '#ffffff', 1.4);
      } else if (e.type === 'retry') toast(`"${t.title}" failed, so it went back in the tank to try again`, 'warn');
      else if (e.type === 'attention') toast(`"${t.title}" failed twice and needs a look`, 'warn');
      else if (e.type === 'followUp') toast(`Captain added a follow-up: ${t.title}`);
      else if (e.type === 'attack') onAttack(e);
      else if (e.type === 'security') onSecurityPhase(e);
      else if (e.type === 'contained') onContained(e);
      else if (e.type === 'morning') {
        const r = S.report(sim);
        toast(r.allDone ? `All ${r.done} tasks done at ${r.ended}. The morning report is ready.` : `06:00: ${r.done} of ${r.total} done. The morning report is ready.`, 'good');
        celebrate();
        if (!reportShown && !tourOn) setTimeout(() => openReport(), 1600);
        reportShown = true;
      }
    }
  }

  // ---------- effects: births, implosions, sparks ----------
  function birth(x, y, col, col2, big) {
    if (reduced) return;
    const k = big || 1;
    fx.push({ type: 'flash', x, y, world: true, t: 0, max: 0.7, col: col2 || col, r: 34 * k });
    fx.push({ type: 'ring', x, y, world: true, t: 0, max: 0.9, col, r: 46 * k, w: 2.2 });
    fx.push({ type: 'ring', x, y, world: true, t: -0.15, max: 0.9, col: col2 || col, r: 30 * k, w: 1.4 });
    burst(x, y, true, col2 || col, Math.round(10 * k), 90 * k);
  }
  function implode(x, y, col) {
    if (reduced) return;
    fx.push({ type: 'implode', x, y, world: false, t: 0, max: 0.45, col, r: 16 });
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * 6.28, d = 14 + Math.random() * 8;
      sparks.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: -Math.cos(a) * 40, vy: -Math.sin(a) * 40, t: 0, max: 0.4, col, world: false, size: 1.4 });
    }
  }
  function flashAt(x, y, world, col, r) { if (!reduced) fx.push({ type: 'flash', x, y, world, t: 0, max: 0.6, col, r }); }
  function burst(x, y, world, col, n, sp) {
    if (reduced) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, v = sp * (0.4 + Math.random() * 0.8);
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, max: 0.6 + Math.random() * 0.6, col, world, size: 1.2 + Math.random() * 1.6 });
    }
    if (sparks.length > 420) sparks.splice(0, sparks.length - 420);
  }
  function celebrate() {
    dawnOn = true;
    if (reduced) return;
    const core = byId.get('core');
    ['#4ade80', '#f5c542', '#a78bfa', '#ff7ab8'].forEach((c, i) => fx.push({ type: 'ring', x: core.x, y: core.y, world: true, t: -i * 0.25, max: 1.8, col: c, r: 420, w: 3 }));
    for (const n of nodes) if (n.kind === 'project') birth(n.x, n.y, PROJ_COL[n.project], '#ffffff', 1.5);
    ripples.push({ th: Math.PI * 0.5, t: 0, max: 2.4, col: '#4ade80', amp: 1.2 });
  }

  // ---------- security bubble: attacks from outside ----------
  function onAttack(e) {
    const B = bubble();
    attackers = [];
    for (let i = 0; i < (B.narrow ? 18 : 34); i++) {
      attackers.push({ x: -30 - Math.random() * 90, y: -40 + Math.random() * 90, vx: 40 + Math.random() * 30, vy: 20 + Math.random() * 20,
        ph: Math.random() * 6.28, hue: 0, eaten: 0, grey: 0, alive: true });
    }
    const inc = sim.security.active;
    secCard = { inc, until: Infinity };
    toast(`Something outside is attacking the bubble: ${inc.title.toLowerCase()}`, 'warn');
  }
  function onSecurityPhase(e) {
    const B = bubble();
    if (e.phase === 'isolated') {
      pocket.open = true;
      fx.push({ type: 'ring', x: B.pocket.x, y: B.pocket.y, world: false, t: 0, max: 0.8, col: SEC_COL.alert, r: B.pocket.R * 2, w: 2 });
      fx.push({ type: 'flash', x: B.gate.x, y: B.gate.y, world: false, t: 0, max: 0.6, col: SEC_COL.decoy, r: 30 });
    } else if (e.phase === 'decoy') {
      flashAt(B.pocket.x, B.pocket.y, false, SEC_COL.decoy, B.pocket.R);
    } else if (e.phase === 'analysing') {
      flashAt(B.gate.x, B.gate.y, false, SEC_COL.scan, 26);
    }
  }
  function onContained(e) {
    const B = bubble();
    pocket.open = false;
    fx.push({ type: 'implode', x: B.pocket.x, y: B.pocket.y, world: false, t: 0, max: 0.6, col: SEC_COL.scan, r: B.pocket.R * 1.4 });
    for (const a of attackers) if (a.alive) { burst(a.x, a.y, false, '#9fb3c8', 4, 50); a.alive = false; }
    for (const b of abs) { burst(b.x, b.y, false, SEC_COL.safe, 2, 40); b.home = true; }
    const sn = byId.get('sec');
    if (sn) fx.push({ type: 'ring', x: sx(sn.x), y: sy(sn.y), world: false, t: 0, max: 1, col: SEC_COL.safe, r: 60, w: 2 });
    fx.push({ type: 'flash', x: B.gate.x, y: B.gate.y, world: false, t: 0, max: 0.9, col: '#4ade80', r: 40 });
    ripples.push({ th: B.gateTh, t: 0, max: 2.2, col: '#4ade80', amp: 1 });
    const inc = sim.security.log[sim.security.log.length - 1];
    secCard = { inc, until: time + 7 };
    const f = sim.files.find((x) => x.id === e.file);
    const n = f && addFileNode(f, null);
    if (n) burst(n.x, n.y, true, '#4ade80', 8, 60);
    toast(`Sentinel contained the ${inc.title.toLowerCase()} and filed a report in ops / security`, 'good');
  }
  function updateSecurity(dt) {
    const B = bubble();
    const inc = sim.security.active;
    const phase = inc ? inc.phase : null;
    // the quarantine pocket grows when the attack is isolated
    const want = pocket.open ? B.pocket.R : 0;
    pocket.r += (want - pocket.r) * (1 - Math.exp(-dt * (pocket.open ? 5 : 9)));
    // ordinary traffic and Claude's hand-overs come in over the link
    trafficTimer -= dt;
    if (trafficTimer <= 0 && !reduced) { trafficTimer = phase && phase !== 'incoming' ? 99 : 1.1; if (!phase) packets.push({ s: 0 }); }
    for (const p of packets) p.s += dt * 0.7;
    packets = packets.filter((p) => p.s < 1);
    for (const b of beams) b.t += dt;
    beams = beams.filter((b) => b.t < b.max);
    for (const z of zaps) z.t += dt;
    zaps = zaps.filter((z) => z.t < z.max);
    for (const r of ripples) r.t += dt;
    ripples = ripples.filter((r) => r.t < r.max);
    // attackers
    for (const a of attackers) {
      if (!a.alive) continue;
      let tx, ty;
      if (phase === 'incoming') {
        // swarm along the link and hammer the gate
        tx = B.gate.x - B.dir.x * 18 + Math.cos(a.ph + time * 2) * 14; ty = B.gate.y - B.dir.y * 18 + Math.sin(a.ph + time * 2) * 14;
        const d = Math.hypot(a.x - B.gate.x, a.y - B.gate.y);
        if (d < 16 && Math.random() < dt * 3) {
          // bounced off the gate
          const ux = (a.x - B.gate.x) / (d || 1), uy = (a.y - B.gate.y) / (d || 1);
          a.vx = ux * 160 - 60; a.vy = uy * 160 - 40;
          sparks.push({ x: B.gate.x, y: B.gate.y, vx: ux * 80, vy: uy * 80, t: 0, max: 0.35, col: SEC_COL.alert, world: false, size: 2 });
          zaps.push({ x: a.x, y: a.y, t: 0, max: 0.18 });
          if (Math.random() < 0.35) ripples.push({ th: B.gateTh, t: 0, max: 1.2, col: SEC_COL.alert, amp: 0.5 });
        }
      } else if (phase === 'isolated' || phase === 'decoy' || phase === 'analysing') {
        // trapped in the pocket, chasing decoys
        const rr = Math.max(4, pocket.r * 0.62) * (0.5 + 0.5 * Math.sin(a.ph * 3 + time * 0.7));
        tx = B.pocket.x + Math.cos(a.ph + time * (1.2 + (a.ph % 1))) * rr; ty = B.pocket.y + Math.sin(a.ph * 1.7 + time * 1.4) * rr;
        if (phase === 'analysing') a.grey = Math.min(1, a.grey + dt * 0.35);
      } else { tx = a.x - 20; ty = a.y - 10; }
      const k = phase === 'incoming' ? 1.6 : 6;
      a.vx += (tx - a.x) * k * dt; a.vy += (ty - a.y) * k * dt;
      a.vx *= Math.pow(0.25, dt); a.vy *= Math.pow(0.25, dt);
      a.x += a.vx * dt; a.y += a.vy * dt;
      if (a.eaten > 0) a.eaten -= dt;
    }
    // decoy data fed into the pocket
    if (phase === 'decoy' && !reduced && Math.random() < dt * 5) {
      const live = attackers.filter((a) => a.alive);
      // fake data is sent in from the studio side of the pocket
      const lv = nodes.filter((x) => x.kind === 'leaf' && x.area === 'decoy');
      const src = lv.length ? lv[Math.floor(Math.random() * lv.length)] : null;
      const sx0 = src ? sx(src.x) : B.pocket.x + B.dir.x * B.pocket.R * 1.9, sy0 = src ? sy(src.y) : B.pocket.y + B.dir.y * B.pocket.R * 1.9;
      if (live.length) decoyPk.push({ x: sx0, y: sy0, to: live[Math.floor(Math.random() * live.length)], t: 0 });
    }
    for (const d of decoyPk) {
      d.t += dt;
      const k = 1 - Math.exp(-dt * 5);
      d.x += (d.to.x - d.x) * k; d.y += (d.to.y - d.y) * k;
      if (Math.hypot(d.x - d.to.x, d.y - d.to.y) < 3) { d.done = true; d.to.eaten = 0.3; sparks.push({ x: d.x, y: d.y, vx: 0, vy: -20, t: 0, max: 0.4, col: SEC_COL.decoy, world: false, size: 2 }); }
    }
    decoyPk = decoyPk.filter((d) => !d.done && d.t < 2);
    if (!inc && attackers.every((a) => !a.alive)) attackers = [];
    // junk data keeps budding on the decoy cluster while the attack reads it
    junkTimer -= dt;
    if (phase === 'decoy' && junkTimer <= 0) {
      junkTimer = 0.5;
      const lv = nodes.filter((x) => x.kind === 'leaf' && x.area === 'decoy');
      if (lv.length) { const l = lv[Math.floor(Math.random() * lv.length)]; const j = addJunk(l, true); if (!reduced) sparks.push({ x: sx(j.x), y: sy(j.y), vx: 0, vy: -18, t: 0, max: 0.5, col: SEC_COL.decoy, world: false, size: 1.6 }); }
    }
    updateAntibodies(dt, phase);
  }

  // antibodies: little Y-shaped cells from the security nucleus that find each attacker and hold it
  function updateAntibodies(dt, phase) {
    const sn = byId.get('sec');
    if (!sn) { abs = []; return; }
    const hx = sx(sn.x), hy = sy(sn.y);
    const live = attackers.filter((a) => a.alive);
    abTimer -= dt;
    if ((phase === 'decoy' || phase === 'analysing') && abTimer <= 0 && !reduced) {
      abTimer = 0.18;
      const free = live.filter((a) => !abs.some((b) => b.to === a));
      if (free.length && abs.length < live.length) {
        const an = Math.random() * 6.28;
        abs.push({ x: hx + Math.cos(an) * 10, y: hy + Math.sin(an) * 10, vx: Math.cos(an) * 60, vy: Math.sin(an) * 60, to: free[0], t: 0, ph: Math.random() * 6.28, home: false });
        if (Math.random() < 0.3) fx.push({ type: 'ring', x: hx, y: hy, world: false, t: 0, max: 0.5, col: SEC_COL.safe, r: 22, w: 1.5 });
      }
    }
    for (const b of abs) {
      b.t += dt;
      let tx, ty;
      if (b.home || !b.to || !b.to.alive) { b.home = true; tx = hx; ty = hy; }
      else {
        // circle the attacker, closing in as it is studied
        const rr = phase === 'analysing' ? 5 : 9;
        tx = b.to.x + Math.cos(b.ph + time * 4) * rr; ty = b.to.y + Math.sin(b.ph + time * 4) * rr;
      }
      b.vx += (tx - b.x) * 7 * dt; b.vy += (ty - b.y) * 7 * dt;
      b.vx *= Math.pow(0.15, dt); b.vy *= Math.pow(0.15, dt);
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.home && Math.hypot(b.x - hx, b.y - hy) < 6) b.gone = true;
    }
    abs = abs.filter((b) => !b.gone && b.t < 60);
  }

  // ---------- pods and pulses ----------
  function pathTo(projectId, fromIds) {
    const pts = fromIds.concat(['core', 'proj', `p:${projectId}`]).map((id) => byId.get(id)).filter(Boolean);
    return pts;
  }
  function updateEffects(dt) {
    const lease = sim.gpu.lease && S.byId(sim, sim.gpu.lease);
    podTimer -= dt;
    if (lease && podTimer <= 0 && !reduced) {
      podTimer = 0.28;
      const g = byId.get('gpu');
      const a = Math.random() * Math.PI * 2;
      pods.push({ a, d: rand(32, 46), life: 0, max: rand(2.6, 4), col: MODEL_COL[lease.model], model: lease.model, gx: g.x, gy: g.y });
      if (pods.length > 26) pods.shift();
    }
    for (const p of pods) p.life += dt;
    pods = pods.filter((p) => p.life < p.max);

    pulseTimer -= dt;
    if (pulseTimer <= 0 && !reduced) {
      pulseTimer = 0.55;
      if (lease) pulses.push({ pts: pathTo(lease.project, ['gpu']), s: 0, col: MODEL_COL[lease.model] });
      for (const m of sim.machines) {
        const t = m.task && S.byId(sim, m.task);
        if (t && t.status === 'running') pulses.push({ pts: pathTo(t.project, [`m:${m.id}`, 'net']), s: 0, col: MODEL_COL.cpu });
      }
    }
    // lightning between the GPU desk and the project the model is working for
    boltTimer -= dt;
    if (lease && boltTimer <= 0 && !reduced) {
      boltTimer = 0.9 + Math.random() * 1.2;
      const g = byId.get('gpu'), pn = projectNode(lease.project);
      if (pn) bolts.push({ a: g, b: pn, t: 0, max: 0.32, col: MODEL_COL[lease.model], seed: Math.random() * 1000 });
    }
    for (const b of bolts) b.t += dt;
    bolts = bolts.filter((b) => b.t < b.max);
    for (const f of fx) f.t += dt;
    fx = fx.filter((f) => f.t < f.max);
    for (const p of sparks) { p.t += dt; const d = Math.pow(0.12, dt); p.vx *= d; p.vy *= d; if (p.world) { p.x += p.vx * dt / Math.max(0.4, cam.k); p.y += p.vy * dt / Math.max(0.4, cam.k); } else { p.x += p.vx * dt; p.y += p.vy * dt; } }
    sparks = sparks.filter((p) => p.t < p.max);
    if (dawnOn) dawn = Math.min(1, dawn + dt / 5);
    for (const p of pulses) p.s += dt * 230;
    pulses = pulses.filter((p) => {
      let total = 0;
      for (let i = 1; i < p.pts.length; i++) total += Math.hypot(p.pts[i].x - p.pts[i - 1].x, p.pts[i].y - p.pts[i - 1].y);
      return p.s < total;
    });
  }

  // ---------- drawing ----------
  let stars = [];
  function makeStars() {
    stars = Array.from({ length: Math.round(W * H / 7000) }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.3 + 0.3, a: Math.random() * 0.4 + 0.05, tw: 0.5 + Math.random() * 2, ph: Math.random() * 6.28, d: 0.01 + Math.random() * 0.04 }));
  }

  function nodeAlpha(n) {
    if (focusProject) return (n.project === focusProject || n.id === 'proj' || n.id === 'core') ? 1 : 0.16;
    if (area === 'all') return 1;
    if (n.id === 'core') return 0.8;
    return visibleFor(n) ? 1 : 0.16;
  }

  function blob(x, y, r, ph, amp) {
    ctx.beginPath();
    const N = 28;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const rr = r * (1 + amp * Math.sin(3 * a + time * 0.9 + ph) + amp * 0.6 * Math.sin(5 * a - time * 1.3 + ph * 2));
      const X = x + Math.cos(a) * rr, Y = y + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y);
    }
    ctx.closePath();
  }

  function hexA(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a))})`;
  }

  function colorOf(n) {
    if (n.area === 'decoy') return AREA_COL.decoy;
    if (n.kind === 'project' || n.kind === 'folder' || n.kind === 'file') return PROJ_COL[n.project] || AREA_COL.projects;
    return AREA_COL[n.area] || '#cfe0ff';
  }
  const Z = () => Math.max(0.65, Math.min(1.4, cam.k));
  const P = (x, y, world) => world ? [sx(x), sy(y)] : [x, y];

  function drawBackground() {
    // slow nebula clouds, tinted by whichever model is working
    const lease = sim.gpu.lease && S.byId(sim, sim.gpu.lease);
    const tint = lease ? MODEL_COL[lease.model] : '#3b6fb0';
    const clouds = [
      [0.30 + 0.05 * Math.sin(time * 0.031), 0.35 + 0.04 * Math.cos(time * 0.027), 0.55, '#2b4d8a', 0.20],
      [0.72 + 0.04 * Math.cos(time * 0.024), 0.62 + 0.05 * Math.sin(time * 0.029), 0.50, '#5b3a8f', 0.14],
      [0.55 + 0.06 * Math.sin(time * 0.019), 0.30 + 0.05 * Math.sin(time * 0.033), 0.38, tint, 0.10],
    ];
    for (const [x, y, r, c, a] of clouds) {
      const R = Math.max(W, H) * r;
      const g = ctx.createRadialGradient(x * W, y * H, 0, x * W, y * H, R);
      g.addColorStop(0, hexA(c, a)); g.addColorStop(1, hexA(c, 0));
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    if (dawn > 0) {
      const g = ctx.createLinearGradient(0, H, 0, H * 0.25);
      g.addColorStop(0, `rgba(255,170,90,${0.22 * dawn})`); g.addColorStop(0.45, `rgba(255,120,140,${0.08 * dawn})`); g.addColorStop(1, 'rgba(255,120,140,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    // twinkling stars, drifting a little with the camera
    for (const st of stars) {
      const a = st.a * (0.55 + 0.45 * Math.sin(time * st.tw + st.ph)) * (1 - dawn * 0.6);
      let x = (st.x * W - cam.x * st.d * 4) % W; if (x < 0) x += W;
      let y = (st.y * H - cam.y * st.d * 4) % H; if (y < 0) y += H;
      ctx.fillStyle = `rgba(190,215,250,${a})`; ctx.fillRect(x, y, st.r, st.r);
    }
  }

  function draw() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawBackground();
    drawBubble();

    const busyProjects = new Set(sim.tasks.filter((t) => t.status === 'running').map((t) => t.project));
    const lease = sim.gpu.lease && S.byId(sim, sim.gpu.lease);

    // membranes
    for (const n of nodes) {
      if (!['project', 'folder', 'core'].includes(n.kind) && n.id !== 'gpu' && n.id !== 'sec' && n.id !== 'decoy') continue;
      const a = nodeAlpha(n);
      const col = n.id === 'gpu' ? (lease ? MODEL_COL[lease.model] : sim.gpu.loading ? MODEL_COL[sim.gpu.loading] : AREA_COL.gpu) : colorOf(n);
      let R = (n.kind === 'project' ? 34 : n.kind === 'folder' ? 17 : n.id === 'gpu' || n.id === 'sec' ? 28 : n.id === 'decoy' ? 44 : 30) * cam.k;
      const busy = (n.kind === 'project' && busyProjects.has(n.project)) || (n.id === 'gpu' && (lease || sim.gpu.loading)) || n.kind === 'core' || ((n.id === 'sec' || n.id === 'decoy') && sim.security.active);
      if (n.born != null) R *= Math.min(1, (time - n.born) / 1.2);
      if (R < 2) continue;
      const X = sx(n.x), Y = sy(n.y);
      const g = ctx.createRadialGradient(X, Y, R * 0.15, X, Y, R * 1.15);
      const glow = busy ? 0.22 + 0.09 * Math.sin(time * 4 + n.ph) : 0.08;
      g.addColorStop(0, hexA(col, glow * 1.5 * a)); g.addColorStop(0.7, hexA(col, glow * 0.4 * a)); g.addColorStop(1, hexA(col, 0));
      blob(X, Y, R, n.ph, busy ? 0.07 : 0.05);
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = hexA(col, (busy ? 0.6 : 0.22) * a); ctx.lineWidth = busy ? 1.6 : 1; ctx.stroke();
      if (busy && n.kind !== 'core') { blob(X, Y, R * 0.82, n.ph + 2, 0.08); ctx.strokeStyle = hexA(col, 0.18 * a); ctx.lineWidth = 1; ctx.stroke(); }
    }

    // links, with a soft glow where work is flowing
    ctx.lineCap = 'round';
    for (const n of nodes) {
      const p = n.parent && byId.get(n.parent);
      if (!p) continue;
      const a = Math.min(nodeAlpha(n), nodeAlpha(p));
      const x1 = sx(p.x), y1 = sy(p.y), x2 = sx(n.x), y2 = sy(n.y);
      const dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy) || 1;
      const sway = Math.sin(time * 0.6 + n.ph) * Math.min(12, d * 0.08);
      const cx = (x1 + x2) / 2 - (dy / d) * sway, cy = (y1 + y2) / 2 + (dx / d) * sway;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo(cx, cy, x2, y2);
      ctx.strokeStyle = `rgba(150,180,220,${(n.kind === 'file' ? 0.16 : 0.28) * a})`;
      ctx.lineWidth = n.kind === 'file' ? 0.7 : 1;
      ctx.stroke();
    }

    ctx.globalCompositeOperation = 'lighter';
    // pulses travelling along links, with short tails
    for (const p of pulses) {
      for (let k = 0; k < 4; k++) {
        const pt = along(p.pts, p.s - k * 9);
        if (!pt) continue;
        ctx.beginPath(); ctx.arc(sx(pt.x), sy(pt.y), 2.6 - k * 0.5, 0, 7);
        ctx.fillStyle = hexA(p.col, 0.9 - k * 0.2); ctx.fill();
      }
    }
    drawBolts();
    ctx.globalCompositeOperation = 'source-over';

    // GPU pods
    const g = byId.get('gpu');
    for (const p of pods) {
      const k = p.life / p.max;
      const fade = Math.min(1, p.life * 3) * Math.min(1, (1 - k) * 3);
      const X = sx(g.x + Math.cos(p.a + k * 0.6) * p.d), Y = sy(g.y + Math.sin(p.a + k * 0.6) * p.d);
      const col = p.model === 'art' ? `hsl(${(time * 90 + p.a * 60) % 360},90%,70%)` : p.col;
      ctx.globalAlpha = fade * nodeAlpha(g);
      ctx.beginPath(); ctx.arc(X, Y, Math.max(1.5, 3 * cam.k), 0, 7);
      ctx.fillStyle = col; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineWidth = 0.8; ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // nodes
    for (const n of nodes) drawNode(n);
    // names only when asked for, or for the cell under the mouse
    placed.length = 0;
    if (showNames) {
      const order = { core: 0, hub: 0, project: 1, folder: 2, leaf: 3 };
      const ln = nodes.filter((n) => n.kind !== 'file').sort((a, b) => (order[a.kind] ?? 4) - (order[b.kind] ?? 4));
      for (const n of ln) drawLabel(n);
    } else if (hover && hover.kind !== 'file') drawLabel(hover, true);

    drawAntibodies();
    drawTank();
    drawCells();
    drawFx();
  }

  function drawAntibodies() {
    if (!abs.length) return;
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    const s = W < 700 ? 0.7 : 1;
    for (const b of abs) {
      const an = Math.atan2(b.vy, b.vx) + Math.PI / 2;
      const f = Math.min(1, b.t * 3);
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.to && !b.home ? Math.atan2(b.to.y - b.y, b.to.x - b.x) + Math.PI / 2 : an); ctx.scale(s, s);
      ctx.globalAlpha = f;
      ctx.shadowColor = SEC_COL.safe; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(0, 0); ctx.lineTo(-4, -5); ctx.moveTo(0, 0); ctx.lineTo(4, -5);
      ctx.strokeStyle = SEC_COL.safe; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.arc(-4, -5, 1.4, 0, 7); ctx.arc(4, -5, 1.4, 0, 7); ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1; ctx.shadowBlur = 0;
    ctx.globalCompositeOperation = 'source-over';
  }

  // a point a distance s along a list of world points
  function along(pts, s) {
    if (s < 0) return null;
    for (let i = 1; i < pts.length; i++) {
      const A = pts[i - 1], B = pts[i];
      const L = Math.hypot(B.x - A.x, B.y - A.y);
      if (s <= L) { const f = s / L; return { x: A.x + (B.x - A.x) * f, y: A.y + (B.y - A.y) * f }; }
      s -= L;
    }
    return null;
  }

  function drawBolts() {
    for (const b of bolts) {
      const x1 = sx(b.a.x), y1 = sy(b.a.y), x2 = sx(b.b.x), y2 = sy(b.b.y);
      const f = 1 - b.t / b.max;
      const segs = 14, dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d;
      for (const [w, al] of [[5, 0.18], [1.6, 0.9]]) {
        ctx.beginPath(); ctx.moveTo(x1, y1);
        for (let i = 1; i < segs; i++) {
          const q = i / segs, j = Math.sin(b.seed + i * 12.9898 + Math.floor(time * 30)) * 43758.5453;
          const off = ((j - Math.floor(j)) - 0.5) * Math.min(26, d * 0.12) * Math.sin(q * Math.PI);
          ctx.lineTo(x1 + dx * q + nx * off, y1 + dy * q + ny * off);
        }
        ctx.lineTo(x2, y2);
        ctx.strokeStyle = b.col === MODEL_COL.art ? `hsla(${(time * 120) % 360},95%,72%,${al * f})` : hexA(b.col, al * f);
        ctx.lineWidth = w; ctx.stroke();
      }
    }
  }

  function drawFx() {
    ctx.globalCompositeOperation = 'lighter';
    for (const f of fx) {
      if (f.t < 0) continue;
      const k = f.t / f.max;
      const [X, Y] = P(f.x, f.y, f.world);
      const sc = f.world ? Math.max(0.6, Math.min(1.6, cam.k)) : 1;
      if (f.type === 'ring') {
        ctx.beginPath(); ctx.arc(X, Y, f.r * sc * (0.15 + 0.85 * (1 - Math.pow(1 - k, 3))), 0, 7);
        ctx.strokeStyle = hexA(f.col, (1 - k) * 0.85); ctx.lineWidth = (f.w || 2) * (1 - k * 0.6); ctx.stroke();
      } else if (f.type === 'flash') {
        const R = f.r * sc * (0.6 + 0.6 * k);
        const g = ctx.createRadialGradient(X, Y, 0, X, Y, R);
        g.addColorStop(0, hexA(f.col, 0.75 * (1 - k))); g.addColorStop(1, hexA(f.col, 0));
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(X, Y, R, 0, 7); ctx.fill();
      } else if (f.type === 'implode') {
        ctx.beginPath(); ctx.arc(X, Y, f.r * sc * (1 - k), 0, 7);
        ctx.strokeStyle = hexA(f.col, 0.9 * (1 - k * 0.5)); ctx.lineWidth = 1.5; ctx.stroke();
      }
    }
    for (const p of sparks) {
      const k = p.t / p.max;
      const [X, Y] = P(p.x, p.y, p.world);
      ctx.beginPath(); ctx.arc(X, Y, p.size * (1 - k * 0.5), 0, 7);
      ctx.fillStyle = hexA(p.col, 1 - k); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---------- the security bubble ----------
  function drawBubble() {
    const B = bubble();
    const inc = sim.security.active;
    const phase = inc ? inc.phase : null;
    const alert = phase === 'incoming' ? 1 : phase ? 0.45 : 0;
    const N = 160, pts = [];
    for (let i = 0; i <= N; i++) {
      const th = (i / N) * Math.PI * 2;
      const p = supPt(B, th, 1);
      let off = 0.004 * Math.sin(th * 5 + time * 0.8) + 0.003 * Math.sin(th * 9 - time * 1.1);
      for (const r of ripples) {
        let d = Math.abs(th - r.th); d = Math.min(d, Math.PI * 2 - d);
        const front = r.t * 1.6;
        off += 0.02 * r.amp * (1 - r.t / r.max) * Math.exp(-((d - front) ** 2) / 0.01);
      }
      pts.push({ x: B.cx + (p.x - B.cx) * (1 + off), y: B.cy + (p.y - B.cy) * (1 + off), th });
    }
    // faint inner glow so the bubble reads as one living cell
    const g = ctx.createRadialGradient(B.cx, B.cy, Math.min(B.a, B.b) * 0.6, B.cx, B.cy, Math.max(B.a, B.b) * 1.05);
    g.addColorStop(0, 'rgba(94,234,212,0)'); g.addColorStop(1, `rgba(94,234,212,${0.05 + alert * 0.03})`);
    ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
    ctx.fillStyle = g; ctx.fill();
    // membrane: a soft wide stroke and a thin bright one
    const red = phase === 'incoming' ? 0.5 + 0.5 * Math.sin(time * 9) : 0;
    ctx.lineWidth = 7; ctx.strokeStyle = red ? `rgba(255,77,109,${0.05 + 0.08 * red})` : `rgba(94,234,212,${0.05 + 0.02 * Math.sin(time)})`; ctx.stroke();
    ctx.lineWidth = 1.3; ctx.strokeStyle = red ? `rgba(255,120,150,${0.35 + 0.3 * red})` : 'rgba(125,230,215,.38)'; ctx.stroke();
    if (phase === 'incoming') {
      // a red warning glow in the corner the attack is coming from
      const gw = ctx.createRadialGradient(B.gate.x, B.gate.y, 0, B.gate.x, B.gate.y, B.narrow ? 120 : 260);
      gw.addColorStop(0, `rgba(255,60,90,${0.12 + 0.08 * red})`); gw.addColorStop(1, 'rgba(255,60,90,0)');
      ctx.fillStyle = gw; ctx.fillRect(0, 0, W, H);
    }
    // hexagon scales that shimmer round the membrane, red near the gate under attack
    ctx.lineWidth = 1;
    for (let i = 0; i < N; i += 2) {
      const p = pts[i];
      let dg = Math.abs(p.th - B.gateTh); dg = Math.min(dg, Math.PI * 2 - dg);
      const wave = Math.pow(Math.max(0, Math.sin(p.th * 7 - time * 1.3)), 6);
      const near = alert * Math.exp(-(dg * dg) / 0.12);
      const a = 0.05 + wave * 0.28 + near * 0.6;
      const col = near > 0.15 ? SEC_COL.alert : SEC_COL.safe;
      hexagon(p.x, p.y, B.narrow ? 3 : 4.2, a, col);
    }
    for (const r of ripples) {
      const k = r.t / r.max;
      for (const dir of [-1, 1]) {
        const th = r.th + dir * r.t * 1.6;
        const p = supPt(B, th, 1);
        const gg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 26);
        gg.addColorStop(0, hexA(r.col, 0.55 * (1 - k))); gg.addColorStop(1, hexA(r.col, 0));
        ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(p.x, p.y, 26, 0, 7); ctx.fill();
      }
    }
    drawLink(B, phase);
  }
  function hexagon(x, y, r, a, col) {
    ctx.beginPath();
    for (let k = 0; k < 6; k++) { const an = k * Math.PI / 3 + Math.PI / 6; const X = x + Math.cos(an) * r, Y = y + Math.sin(an) * r; if (k) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }
    ctx.closePath(); ctx.strokeStyle = hexA(col, a); ctx.stroke();
  }
  function linkPt(B, s) {
    // the internet cable: a gentle curve from the internet node to the gate
    const x0 = B.inet.x, y0 = B.inet.y, x1 = B.gate.x, y1 = B.gate.y;
    const cx = (x0 + x1) / 2 + (y1 - y0) * 0.15, cy = (y0 + y1) / 2 - (x1 - x0) * 0.15;
    const u = 1 - s;
    return { x: u * u * x0 + 2 * u * s * cx + s * s * x1, y: u * u * y0 + 2 * u * s * cy + s * s * y1 };
  }
  function drawLink(B, phase) {
    const sealed = phase && phase !== 'incoming';
    // cable (cut while the attack is sealed away)
    ctx.lineCap = 'round';
    ctx.setLineDash([3, 5]); ctx.lineDashOffset = -time * 14;
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const s = i / 24;
      if (sealed && s > 0.3 && s < 0.82) { const p = linkPt(B, s); ctx.moveTo(p.x, p.y); continue; }
      const p = linkPt(B, s); if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
    }
    ctx.strokeStyle = phase === 'incoming' ? 'rgba(255,90,120,.7)' : 'rgba(125,211,252,.45)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.setLineDash([]);
    // normal traffic and hand-overs
    ctx.globalCompositeOperation = 'lighter';
    for (const p of packets) { const q = linkPt(B, p.s); ctx.beginPath(); ctx.arc(q.x, q.y, 2, 0, 7); ctx.fillStyle = 'rgba(125,211,252,.9)'; ctx.fill(); }
    const tk = tank();
    for (const b of beams) {
      const k = b.t / b.max;
      for (let j = 0; j < 10; j++) {
        const s = (b.t * 1.4 - j * 0.07);
        if (s < 0) continue;
        let q;
        if (s <= 1) q = linkPt(B, s);
        else if (s <= 2) { const f = s - 1; q = { x: B.gate.x + (tk.x - B.gate.x) * f, y: B.gate.y + (tk.y - B.gate.y) * f }; }
        else continue;
        ctx.beginPath(); ctx.arc(q.x, q.y, 3.2 - j * 0.2, 0, 7); ctx.fillStyle = `rgba(180,235,255,${(1 - k) * (1 - j * 0.08)})`; ctx.fill();
      }
      if (b.t * 1.4 > 2) { ctx.beginPath(); ctx.arc(tk.x, tk.y, tk.R * (0.3 + (b.t * 1.4 - 2) * 0.9), 0, 7); ctx.strokeStyle = `rgba(180,235,255,${0.5 * (1 - k)})`; ctx.lineWidth = 2; ctx.stroke(); }
    }
    ctx.globalCompositeOperation = 'source-over';

    // the internet node
    const ip = B.inet, ir = B.narrow ? 9 : 13;
    const gi = ctx.createRadialGradient(ip.x, ip.y, 0, ip.x, ip.y, ir * 2.4);
    gi.addColorStop(0, phase === 'incoming' ? 'rgba(255,77,109,.35)' : 'rgba(125,211,252,.25)'); gi.addColorStop(1, 'rgba(125,211,252,0)');
    ctx.fillStyle = gi; ctx.beginPath(); ctx.arc(ip.x, ip.y, ir * 2.4, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(ip.x, ip.y, ir, 0, 7); ctx.fillStyle = '#0d1a2c'; ctx.fill();
    ctx.strokeStyle = '#7dd3fc'; ctx.lineWidth = 1.5; ctx.stroke();
    I.draw(ctx, 'globe', ip.x, ip.y, ir * 1.3, '#bfe9ff', 2);

    // quarantine pocket: the decoy cluster
    if (pocket.r > 1) {
      const pk = B.pocket, R = pocket.r;
      ctx.setLineDash([3, 7]); ctx.lineDashOffset = -time * 40;
      ctx.beginPath(); ctx.moveTo(B.gate.x, B.gate.y); ctx.lineTo(pk.x, pk.y); ctx.strokeStyle = hexA(SEC_COL.decoy, 0.35); ctx.lineWidth = 1.4; ctx.stroke(); ctx.setLineDash([]);
      const decoy = phase === 'decoy', scan = phase === 'analysing';
      const col = scan ? SEC_COL.scan : decoy ? SEC_COL.decoy : SEC_COL.alert;
      const gp = ctx.createRadialGradient(pk.x, pk.y, 0, pk.x, pk.y, R);
      gp.addColorStop(0, hexA(col, 0.16)); gp.addColorStop(1, hexA(col, 0.04));
      blob(pk.x, pk.y, R, 3.3, 0.06); ctx.fillStyle = gp; ctx.fill();
      ctx.strokeStyle = hexA(col, 0.8); ctx.lineWidth = 1.6; ctx.stroke();
      blob(pk.x, pk.y, R * 1.18, 1.1, 0.05); ctx.strokeStyle = hexA(col, 0.2); ctx.lineWidth = 1; ctx.stroke();
      if (scan) {
        // a radar sweep reading the attack
        const an = time * 3.2;
        ctx.save(); ctx.beginPath(); ctx.arc(pk.x, pk.y, R, 0, 7); ctx.clip();
        const sw = ctx.createLinearGradient(pk.x, pk.y, pk.x + Math.cos(an) * R, pk.y + Math.sin(an) * R);
        sw.addColorStop(0, 'rgba(125,211,252,.0)'); sw.addColorStop(1, 'rgba(125,211,252,.55)');
        ctx.beginPath(); ctx.moveTo(pk.x, pk.y); ctx.arc(pk.x, pk.y, R, an - 0.5, an); ctx.closePath(); ctx.fillStyle = sw; ctx.fill();
        for (let y = -R; y < R; y += 4) { ctx.fillStyle = `rgba(125,211,252,${0.05 + 0.05 * Math.sin(y + time * 8)})`; ctx.fillRect(pk.x - R, pk.y + y, R * 2, 1); }
        ctx.restore();
        // what Sentinel learns streams back to the security nucleus
        const core = byId.get('sec') || byId.get('core');
        if (core) {
          const cx = sx(core.x), cy = sy(core.y);
          ctx.setLineDash([2, 6]); ctx.lineDashOffset = -time * 30;
          ctx.beginPath(); ctx.moveTo(pk.x, pk.y); ctx.lineTo(cx, cy); ctx.strokeStyle = 'rgba(125,211,252,.35)'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.setLineDash([]);
          for (let k = 0; k < 3; k++) { const q = (time * 0.6 + k / 3) % 1; ctx.beginPath(); ctx.arc(pk.x + (cx - pk.x) * q, pk.y + (cy - pk.y) * q, 2.4, 0, 7); ctx.fillStyle = SEC_COL.scan; ctx.fill(); }
        }
      }
    }
    const gt0 = B.gate;
    // decoy data on its way in
    for (const d of decoyPk) {
      ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.t * 4);
      ctx.fillStyle = SEC_COL.decoy; ctx.shadowColor = SEC_COL.decoy; ctx.shadowBlur = 8; ctx.fillRect(-2.4, -2.4, 4.8, 4.8);
      ctx.restore();
    }
    // attackers: red shards, greyed out as they are analysed
    ctx.globalCompositeOperation = 'lighter';
    for (const z of zaps) {
      const k = z.t / z.max;
      ctx.beginPath(); ctx.moveTo(gt0.x, gt0.y);
      const mx = (gt0.x + z.x) / 2 + (Math.random() - 0.5) * 10, my = (gt0.y + z.y) / 2 + (Math.random() - 0.5) * 10;
      ctx.lineTo(mx, my); ctx.lineTo(z.x, z.y);
      ctx.strokeStyle = `rgba(160,255,235,${1 - k})`; ctx.lineWidth = 1.6; ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const a of attackers) {
      if (!a.alive) continue;
      const r = (B.narrow ? 2.6 : 4) * (a.eaten > 0 ? 1.5 : 1);
      if (phase === 'incoming') { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x - a.vx * 0.08, a.y - a.vy * 0.08); ctx.strokeStyle = 'rgba(255,77,109,.45)'; ctx.lineWidth = r * 0.8; ctx.stroke(); }
      const col = a.grey > 0 ? `rgba(${Math.round(255 - 110 * a.grey)},${Math.round(77 + 90 * a.grey)},${Math.round(109 + 80 * a.grey)},.95)` : '#ff4d6d';
      ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(a.ph + time * 3);
      ctx.beginPath(); ctx.moveTo(0, -r * 1.4); ctx.lineTo(r, r); ctx.lineTo(-r, r); ctx.closePath();
      ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 6; ctx.fill(); ctx.restore();
    }
    // the gate on the membrane
    const gt = B.gate, gr = B.narrow ? 8 : 11;
    const gcol = phase === 'incoming' ? SEC_COL.alert : phase ? SEC_COL.decoy : '#4ade80';
    ctx.beginPath();
    for (let k = 0; k < 6; k++) { const an = k * Math.PI / 3; const X = gt.x + Math.cos(an) * gr, Y = gt.y + Math.sin(an) * gr; if (k) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }
    ctx.closePath(); ctx.fillStyle = '#0b1626'; ctx.fill();
    ctx.strokeStyle = gcol; ctx.lineWidth = 1.8; ctx.shadowColor = gcol; ctx.shadowBlur = phase ? 14 : 6; ctx.stroke(); ctx.shadowBlur = 0;
    I.draw(ctx, phase && phase !== 'incoming' ? 'lock' : 'shield', gt.x, gt.y, gr * 1.15, gcol, 2.2);
  }

  function drawNode(n) {
    const hov = hover === n;
    const a = nodeAlpha(n) * (n.old ? 0.45 : 1);
    const X = sx(n.x), Y = sy(n.y);
    let r = n.r * Z() * (hov ? 1.22 : 1);
    if (n.born != null) r *= Math.min(1, (time - n.born) / 0.6 + 0.2);
    const col = colorOf(n);
    ctx.globalAlpha = a;
    if (hov) { const g = ctx.createRadialGradient(X, Y, 0, X, Y, r * 2.6); g.addColorStop(0, hexA(col, 0.35)); g.addColorStop(1, hexA(col, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(X, Y, r * 2.6, 0, 7); ctx.fill(); }
    if (n.kind === 'core' || n.kind === 'hub') {
      const gpuCol = n.id === 'gpu' && (sim.gpu.lease || sim.gpu.loading) ? MODEL_COL[(sim.gpu.lease && S.byId(sim, sim.gpu.lease).model) || sim.gpu.loading] : null;
      const c = gpuCol || col;
      const g = ctx.createRadialGradient(X - r * 0.3, Y - r * 0.3, 1, X, Y, r);
      g.addColorStop(0, '#1a2d48'); g.addColorStop(1, '#0a1524');
      ctx.beginPath(); ctx.arc(X, Y, r, 0, 7); ctx.fillStyle = g; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = c; ctx.shadowColor = c; ctx.shadowBlur = 12; ctx.stroke(); ctx.shadowBlur = 0;
      I.draw(ctx, n.icon, X, Y, r * 1.2, n.kind === 'core' ? '#eaf2ff' : c, 2.1);
      if (n.kind === 'core') {
        // three little orbits round the program
        for (let k = 0; k < 3; k++) {
          const an = time * (0.9 + k * 0.35) + k * 2.1;
          ctx.beginPath(); ctx.arc(X + Math.cos(an) * (r + 7 + k * 3), Y + Math.sin(an) * (r + 7 + k * 3) * 0.7, 1.8, 0, 7);
          ctx.fillStyle = ['#f5c542', '#a78bfa', '#ff7ab8'][k]; ctx.fill();
        }
      }
      if (gpuCol) {
        ctx.beginPath(); ctx.arc(X, Y, r + 5 + Math.sin(time * 5) * 1.5, 0, 7);
        ctx.strokeStyle = sim.gpu.lease && S.byId(sim, sim.gpu.lease).model === 'art' ? `hsl(${(time * 120) % 360},90%,70%)` : gpuCol;
        ctx.lineWidth = 1.5; ctx.setLineDash(sim.gpu.loading ? [4, 4] : []); ctx.stroke(); ctx.setLineDash([]);
      }
    } else if (n.kind === 'leaf') {
      const lit = n.id.startsWith('m:') && sim.machines.some((m) => `m:${m.id}` === n.id && m.task && S.byId(sim, m.task).status === 'running');
      const c = lit ? MODEL_COL.cpu : col;
      ctx.beginPath(); ctx.arc(X, Y, r * (lit ? 1.15 : 1), 0, 7);
      ctx.fillStyle = lit ? hexA(c, 0.3) : '#0d1a2c'; ctx.fill();
      ctx.lineWidth = 1.3; ctx.strokeStyle = hexA(c, lit ? 1 : 0.75);
      if (lit) { ctx.shadowColor = c; ctx.shadowBlur = 14; }
      ctx.stroke(); ctx.shadowBlur = 0;
      if (r >= 5 && n.icon) I.draw(ctx, n.icon, X, Y, r * 1.3, lit ? '#eafffb' : hexA(c, 0.95), 2.2);
      else { ctx.beginPath(); ctx.arc(X, Y, r * 0.4, 0, 7); ctx.fillStyle = c; ctx.fill(); }
    } else if (n.kind === 'project' || n.kind === 'folder') {
      ctx.beginPath(); ctx.arc(X, Y, r, 0, 7);
      const gr = ctx.createRadialGradient(X - r * 0.35, Y - r * 0.35, 1, X, Y, r);
      gr.addColorStop(0, hexA(col, 1)); gr.addColorStop(1, hexA(col, 0.45));
      ctx.fillStyle = gr; ctx.fill();
      ctx.lineWidth = 1.4; ctx.strokeStyle = hexA('#e6f0ff', 0.75); ctx.stroke();
      if (r >= 6 && n.icon) I.draw(ctx, n.icon, X, Y, r * 1.2, 'rgba(8,16,30,.85)', 2.4);
      // tonight's progress ring
      let done = 0, planned = 0;
      if (n.kind === 'folder') { const f = sim.folders.find((x) => x.id === n.id); if (f) { done = f.doneTonight; planned = f.planned; } }
      else { const ts = sim.tasks.filter((t) => t.project === n.project); planned = ts.length; done = ts.filter((t) => t.status === 'done').length; }
      if (planned) {
        ctx.beginPath(); ctx.arc(X, Y, r + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,.08)'; ctx.lineWidth = 2.5; ctx.stroke();
        ctx.beginPath(); ctx.arc(X, Y, r + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (done / planned));
        ctx.strokeStyle = '#4ade80'; ctx.lineWidth = 2.5; ctx.shadowColor = '#4ade80'; ctx.shadowBlur = 6; ctx.stroke(); ctx.shadowBlur = 0;
      }
    } else if (n.kind === 'file') {
      const fresh = n.born != null ? Math.max(0, 1 - (time - n.born) / 4) : 0;
      ctx.beginPath(); ctx.arc(X, Y, r * (1 + fresh * 0.6), 0, 7);
      ctx.fillStyle = col; ctx.fill();
      if (fresh > 0) { ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 12 * fresh; ctx.strokeStyle = `rgba(255,255,255,${fresh})`; ctx.lineWidth = 1; ctx.stroke(); ctx.shadowBlur = 0; }
    }
    ctx.globalAlpha = 1;
  }

  // label boxes already drawn this frame, so later labels can dodge them
  const placed = [];
  function textBox(text, x, y, size, weight, align) {
    ctx.font = `${weight || 600} ${size}px "Inter", "Segoe UI", "DejaVu Sans", sans-serif`;
    const w = ctx.measureText(text).width + 6;
    const x0 = align === 'left' ? x - 3 : align === 'right' ? x - w + 3 : x - w / 2;
    return { x0, y0: y - 2, x1: x0 + w, y1: y + size + 2 };
  }
  function hits(b) { return placed.some((p) => b.x0 < p.x1 && b.x1 > p.x0 && b.y0 < p.y1 && b.y1 > p.y0); }
  function claim(b) { placed.push(b); }
  function label(text, x, y, size, color, weight, alpha, align) {
    ctx.font = `${weight || 600} ${size}px "Inter", "Segoe UI", "DejaVu Sans", sans-serif`;
    ctx.textAlign = align || 'center'; ctx.textBaseline = 'top';
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(9,18,32,.85)'; ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color; ctx.fillText(text, x, y);
    ctx.globalAlpha = 1;
  }

  function drawLabel(n, force) {
    if (n.kind === 'file') return;
    const a = force ? 1 : nodeAlpha(n);
    const z = Z();
    if (!force && cam.k < 0.55 && (n.kind === 'leaf' || n.kind === 'folder')) return;
    const rr = n.r * z * (hover === n ? 1.22 : 1);
    const X = sx(n.x), Y = sy(n.y) + rr + (n.kind === 'project' || n.kind === 'folder' ? 9 : 5);
    let t = n.label; if (t.length > 26) t = t.slice(0, 24) + '…';
    if (n.kind === 'folder') {
      const f = sim.folders.find((x) => x.id === n.id);
      if (f && f.planned) t = `${f.name} ${f.doneTonight}/${f.planned}`;
    }
    const size = (n.kind === 'project' || n.kind === 'core' || n.kind === 'hub' ? 12 : 10.5) * z;
    const weight = n.kind === 'leaf' ? 500 : 650;
    for (const y0 of [Y, sy(n.y) - rr - 7 - size]) {
      const b = textBox(t, X, y0, size, weight);
      if (!force && hits(b)) continue;
      claim(b);
      label(t, X, y0, size, n.kind === 'leaf' ? '#b9c7da' : '#eef4fc', weight, a);
      return;
    }
  }

  function drawTank() {
    const tk = tank();
    const c = sim.tasks.length ? S.counts(sim) : { tank: 0, ready: 0, blocked: 0, attention: 0 };
    const g = ctx.createRadialGradient(tk.x - tk.R * 0.3, tk.y - tk.R * 0.3, tk.R * 0.1, tk.x, tk.y, tk.R);
    g.addColorStop(0, 'rgba(70,140,200,.2)'); g.addColorStop(1, 'rgba(56,120,170,.04)');
    blob(tk.x, tk.y, tk.R, 1.3, 0.025);
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(140,190,235,.42)'; ctx.lineWidth = 1.5; ctx.stroke();
    blob(tk.x, tk.y, tk.R * 0.93, 2.1, 0.02);
    ctx.strokeStyle = 'rgba(140,190,235,.12)'; ctx.lineWidth = 1; ctx.stroke();
    // a glassy highlight
    ctx.beginPath(); ctx.arc(tk.x, tk.y, tk.R * 0.82, Math.PI * 1.1, Math.PI * 1.45);
    ctx.strokeStyle = 'rgba(220,240,255,.18)'; ctx.lineWidth = 3; ctx.stroke();
    // icon and count above the tank
    const y = tk.y - tk.R - 16;
    I.draw(ctx, 'inbox', tk.x - 14, y, 16, '#cfe3f7', 2);
    label(String(c.tank), tk.x + 2, y - 8, 14, '#eef4fc', 700, 1, 'left');
    if (c.attention) { ctx.beginPath(); ctx.arc(tk.x + 30, y, 4, 0, 7); ctx.fillStyle = '#ff6b7d'; ctx.fill(); }
  }

  function drawCells() {
    // comet tails first, so seeds sit on top
    ctx.globalCompositeOperation = 'lighter';
    for (const t of sim.tasks) {
      const c = cells.get(t.id);
      if (!c || c.gone || c.a <= 0.01 || c.trail.length < 6) continue;
      const mc = t.status === 'running' ? (t.kind === 'cpu' ? MODEL_COL.cpu : MODEL_COL[t.model]) : PROJ_COL[t.project];
      const n = c.trail.length / 2;
      for (let i = 1; i < n; i++) {
        ctx.beginPath(); ctx.moveTo(c.trail[(i - 1) * 2], c.trail[(i - 1) * 2 + 1]); ctx.lineTo(c.trail[i * 2], c.trail[i * 2 + 1]);
        ctx.strokeStyle = hexA(mc, (i / n) * 0.45 * c.a); ctx.lineWidth = 1 + (i / n) * 2; ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const t of sim.tasks) {
      const c = cells.get(t.id);
      if (!c || c.gone || c.a <= 0.01 || c.delay > 0) continue;
      const pc = PROJ_COL[t.project];
      const running = t.status === 'running';
      const mc = t.kind === 'cpu' ? MODEL_COL.cpu : MODEL_COL[t.model];
      let r = Math.max(3.4, Math.min(7.5, 2.8 + t.duration / 4));
      const inProj = !IN_TANK(t.status);
      if (inProj) r = Math.max(4, r * Math.max(0.8, Math.min(1.3, cam.k)));
      let a = c.a;
      if (focusProject && t.project !== focusProject) a *= 0.25;
      ctx.globalAlpha = a;
      ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, 7);
      if (t.status === 'attention') {
        ctx.fillStyle = '#ff6b7d'; ctx.fill();
      } else if (t.status === 'queued' && !S.isReady(sim, t)) {
        ctx.fillStyle = hexA(pc, 0.12); ctx.fill();
        ctx.strokeStyle = hexA(pc, 0.7); ctx.lineWidth = 1.3; ctx.stroke();
      } else if (running) {
        const fill = t.model === 'art' ? `hsl(${(time * 140 + c.ph * 50) % 360},95%,72%)` : mc;
        ctx.fillStyle = fill; ctx.shadowColor = fill; ctx.shadowBlur = 18; ctx.fill(); ctx.shadowBlur = 0;
        ctx.beginPath(); ctx.arc(c.x, c.y, r + 3 + Math.sin(time * 6 + c.ph) * 1.2, 0, 7);
        ctx.strokeStyle = typeof fill === 'string' && fill[0] === '#' ? hexA(fill, 0.5) : 'rgba(255,255,255,.4)'; ctx.lineWidth = 1; ctx.stroke();
      } else if (t.status === 'waiting' || t.status === 'picking') {
        ctx.fillStyle = hexA(pc, 0.55); ctx.fill();
        ctx.strokeStyle = hexA(mc, 0.8); ctx.lineWidth = 1.2; ctx.stroke();
      } else if (t.status === 'finished' || t.status === 'filing' || t.status === 'done') {
        ctx.fillStyle = '#ffffff'; ctx.shadowColor = pc; ctx.shadowBlur = 14; ctx.fill(); ctx.shadowBlur = 0;
      } else {
        const gg = ctx.createRadialGradient(c.x - r * 0.3, c.y - r * 0.3, 0.5, c.x, c.y, r);
        gg.addColorStop(0, '#ffffff'); gg.addColorStop(0.35, hexA(pc, 0.95)); gg.addColorStop(1, hexA(pc, 0.6));
        ctx.fillStyle = gg; ctx.fill();
        if (t.retry) { ctx.strokeStyle = '#ffb454'; ctx.lineWidth = 1.5; ctx.stroke(); }
      }
      ctx.globalAlpha = 1;
    }
  }

  // ---------- panels ----------
  function setText(el, v) { if (el.textContent !== v) el.textContent = v; }
  let lastPanel = 0;
  const PHASE_TXT = { incoming: 'Attack at the gate', isolated: 'Steered into the decoy cluster', decoy: 'Feeding it decoy data', analysing: 'Analysing the attack', contained: 'Contained' };
  const STEPS = [['incoming', 'Detect'], ['isolated', 'Redirect'], ['decoy', 'Decoy'], ['analysing', 'Analyse'], ['contained', 'Contain']];
  function updatePanels(force) {
    if (!force && time - lastPanel < 0.2) return;
    lastPanel = time;
    setText($('#clock'), S.clock(sim.t));
    const st = sim.stopped ? 'stopped' : sim.finished ? 'done for the night' : paused ? 'paused' : sim.tasks.length ? 'running' : 'waiting for tasks';
    const stEl = $('#studioState');
    if (stEl.dataset.s !== st) { stEl.dataset.s = st; stEl.title = 'Studio: ' + st; stEl.className = 'state ' + st.split(' ')[0]; }
    const orb = $('#studioOrb');
    orb.classList.toggle('paused', paused && !sim.stopped);
    orb.classList.toggle('stopped', sim.stopped);
    const pb = $('#btnPause');
    const pi = paused ? 'play' : 'pause';
    if (pb.dataset.i !== pi) { pb.dataset.i = pi; pb.innerHTML = I.svg(pi, 18); pb.title = paused ? 'Run' : 'Pause'; pb.setAttribute('aria-label', pb.title); }
    const stop = $('#btnStop');
    stop.classList.toggle('on', sim.stopped);
    const stt = sim.stopped ? 'Restart the studio' : 'Emergency stop: drop every lease, unload the GPU and put unfinished work back in the tank';
    if (stop.title !== stt) { stop.title = stt; stop.setAttribute('aria-label', sim.stopped ? 'Restart the studio' : 'Emergency stop'); }

    const gs = S.gpuStatus(sim);
    for (const [m, av, stx] of [['gemma', '#avGemma', '#stGemma'], ['qwen', '#avQwen', '#stQwen'], ['art', '#avArt', '#stArt']]) {
      const el = $(av);
      const on = gs.state === 'running' && gs.model === m;
      const loading = gs.state === 'loading' && gs.model === m;
      el.classList.toggle('on', on);
      el.classList.toggle('loading', loading);
      setText($(stx), on ? 'working' : loading ? 'loading' : gs.loaded === m ? 'loaded' : 'idle');
    }
    setText($('#gpuHead'), gs.headline);
    setText($('#gpuText'), gs.text);
    const crew = S.agents(sim).map((a) => `<div class="crew${a.doing ? ' busy' : ''}" title="${esc(a.role)}"><b><i style="background:${AGENT_COL[a.id]};color:${AGENT_COL[a.id]}"></i>${esc(a.name)}</b><div class="st">${a.ready != null ? `${a.ready} ready, ` : ''}${a.doing ? esc(a.doing) : a.id === 'sentinel' ? 'watching the bubble' : 'idle'}</div></div>`).join('');
    const crewEl = $('#crew');
    if (crewEl.dataset.h !== crew) { crewEl.innerHTML = crew; crewEl.dataset.h = crew; }

    const c = S.counts(sim);
    setText($('#doneN'), String(c.done));
    setText($('#doneOf'), `/ ${c.total}`);
    const r = S.report(sim);
    setText($('#tonightMeta'), sim.tasks.length ? `${r.files} files · ${r.foldersMade} new folders · GPU ${r.gpuBusyPct}%` : "waiting for Claude's hand-over");
    const sec = sim.security;
    setText($('#shieldN'), String(sec.contained));
    $('#shieldStat').title = `Security bubble: ${sec.contained} attack${sec.contained === 1 ? '' : 's'} contained tonight, ${sec.blocked} hits blocked`;
    $('#btnAttack').disabled = !!sec.active || sim.finished;
    const badge = $('#attnBadge');
    badge.hidden = !c.attention; setText(badge, String(c.attention));
    renderSec();
    if (tab !== 'map') renderDrawer();
  }

  // the incident card: what is attacking, what the bubble is doing about it, and what it learned
  function renderSec() {
    const box = $('#sec');
    const inc = sim.security.active || (time < secCard.until ? secCard.inc : null);
    if (!inc) { if (!box.hidden) { box.hidden = true; box.dataset.h = ''; } return; }
    const pi = STEPS.findIndex(([k]) => k === inc.phase);
    const steps = STEPS.map(([k, l], i) => `<li class="${i < pi || inc.phase === 'contained' ? 'done' : i === pi ? 'now' : ''}">${I.svg(i < pi || inc.phase === 'contained' ? 'check' : ['alert', 'lock', 'bolt', 'eye', 'shieldCheck'][i], 13)}<span>${l}</span></li>`).join('');
    const finds = inc.findings.map((f) => `<li>${esc(f)}</li>`).join('');
    const h = `<div class="sec-head ${inc.phase}">${I.svg(inc.phase === 'contained' ? 'shieldCheck' : 'shield', 20)}<div><b>${esc(inc.title)}</b><small>${esc(PHASE_TXT[inc.phase])}</small></div></div>
      <ol class="sec-steps">${steps}</ol>
      <div class="sec-nums"><div><b>${inc.hits}</b><span>${esc(inc.unit)} blocked</span></div><div><b>${inc.decoys}</b><span>decoys fed</span></div></div>
      ${inc.phase === 'decoy' ? `<p class="sec-note">Sentinel feeds it ${esc(inc.decoy)} while the studio keeps working.</p>` : inc.phase === 'incoming' ? `<p class="sec-note">${esc(inc.what)}</p>` : ''}
      ${finds ? `<ul class="sec-finds">${finds}</ul>` : ''}`;
    if (box.dataset.h !== h) { box.innerHTML = h; box.dataset.h = h; }
    // on wide screens, sit beside the models panel when its details are open so neither covers the other
    const ai = $('#aiPanel');
    const beside = W > 700 && ai && ai.offsetHeight > 200;
    box.style.right = beside ? `${ai.offsetWidth + 24}px` : '';
    box.style.top = beside ? `${ai.offsetTop}px` : '';
    box.hidden = false;
  }

  // ---------- tabs (simple lists from the same night) ----------
  function renderDrawer() {
    const d = $('#drawer');
    let h = '';
    const close = '<button class="close" data-close aria-label="Back to the map">×</button>';
    if (tab === 'computers') {
      const gs = S.gpuStatus(sim);
      const r = S.report(sim);
      h = `<h2>Computers</h2><p class="sub">The studio box runs the program and the GPU. Spare computers on the network take the work that does not need the GPU.</p>
        <div class="row"><div><b>studio box</b><small>GPU desk: ${esc(gs.headline)}</small></div><div class="r">GPU busy ${r.gpuBusyPct}%</div></div>` +
        sim.machines.map((m) => { const t = m.task && S.byId(sim, m.task); const b = r.machineBusy.find((x) => x.name === m.name); return `<div class="row"><div><b>${esc(m.name)}</b><small>${t ? `${t.status === 'running' ? 'Running' : 'Reserved for'}: ${esc(t.title)}` : 'idle'}</small></div><div class="r">busy ${b ? b.pct : 0}%</div></div>`; }).join('');
    } else if (tab === 'projects') {
      h = `<h2>Projects</h2><p class="sub">Tonight's progress, and the folders Wayfinder files results into.</p>` +
        sim.projects.map((p) => {
          const ts = sim.tasks.filter((t) => t.project === p.id);
          const fs = sim.folders.filter((f) => f.project === p.id);
          return `<div class="row"><div><b><span class="dot" style="background:${PROJ_COL[p.id]}"></span>${esc(p.name)}</b><small>${fs.map((f) => `${esc(f.name)} (${f.prior + f.files.length})${f.made != null ? ' new' : ''}`).join(' · ')}</small></div><div class="r">${ts.filter((t) => t.status === 'done').length} / ${ts.length} tonight</div></div>`;
        }).join('');
    } else if (tab === 'files') {
      const fs = sim.files.slice(-40).reverse();
      h = `<h2>Files made tonight</h2><p class="sub">${sim.files.length} new files, newest first.</p>` +
        (fs.length ? fs.map((f) => { const fo = sim.folders.find((x) => x.id === f.folder); return `<div class="row"><div><b>${esc(f.name)}</b><small>${esc(S.projectName(sim, f.project))} / ${esc(fo ? fo.name : '')}</small></div><div class="r">${S.clock(f.at)}<small>${f.model ? esc(S.MODELS[f.model].name) : 'spare computer'}</small></div></div>`; }).join('') : '<p class="sub">Nothing yet. Files appear here as Wayfinder files results.</p>');
    } else if (tab === 'attention') {
      const ts = sim.tasks.filter((t) => t.status === 'attention' || t.retry);
      h = `<h2>Needs attention</h2><p class="sub">A task that fails goes back in the tank once. If it fails again it waits here for a person.</p>` +
        (ts.length ? ts.map((t) => `<div class="row"><div><b>${esc(t.title)}</b><small>${esc(S.projectName(sim, t.project))} · ${t.status === 'attention' ? 'failed twice, waiting for you' : t.status === 'done' ? 'failed once, worked on retry' : 'failed once, retrying'}</small></div><div class="r">${t.status === 'attention' ? '<span style="color:#ff8a9a">needs a look</span>' : 'ok'}</div></div>`).join('') : '<p class="sub">Nothing needs you right now.</p>');
    }
    h = close + h;
    if (d.dataset.h !== h) { d.innerHTML = h; d.dataset.h = h; }
  }
  function setTab(name) {
    tab = name;
    document.querySelectorAll('#tabs button').forEach((b) => { const on = b.dataset.tab === name; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    const d = $('#drawer');
    d.hidden = name === 'map';
    if (name !== 'map') renderDrawer();
  }

  // ---------- toasts ----------
  function toast(text, kind) {
    if (tourOn && kind !== 'good') return;
    const box = $('#toasts');
    const el = document.createElement('div');
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.textContent = text;
    box.appendChild(el);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => el.remove(), 4200);
  }

  // ---------- report ----------
  function openReport() {
    const r = S.report(sim);
    $('#repTitle').textContent = sim.finished
      ? (r.allDone ? `All ${r.done} tasks done by ${r.ended}` : `${r.done} of ${r.total} tasks done by ${r.ended}`)
      : `So far: ${r.done} of ${r.total} tasks done at ${S.clock(sim.t)}`;
    $('#repLede').textContent = sim.finished
      ? `The studio started at ${r.started} with Claude's hand-over and ${r.allDone ? 'finished everything' : `stopped at ${r.ended} with ${r.carried} task${r.carried === 1 ? '' : 's'} carried to tomorrow night`}. The results are filed and ready for the morning.`
      : 'The night is still running. This is the report as it stands.';
    const tiles = [
      [`${r.gpuBusyPct}%`, 'GPU busy'], [r.swaps, 'model swaps'], [r.files, 'new files'], [r.foldersMade, 'new folders'],
      [r.retries, 'retries'], [r.followUps, 'follow-ups added'], [r.security.contained, 'attacks contained'], [r.security.decoys, 'decoys fed'],
    ];
    $('#repTiles').innerHTML = tiles.map(([v, l]) => `<div class="tile"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('');
    $('#repProjects').innerHTML = r.perProject.map((p) => bar(p.name, p.done, p.total, PROJ_COL[p.id], `${p.done} / ${p.total}`)).join('');
    const tot = Math.max(1, r.byModel.gemma + r.byModel.qwen + r.byModel.art + r.byModel.cpu);
    $('#repModels').innerHTML = [['Gemma 4', r.byModel.gemma, MODEL_COL.gemma], ['Qwen', r.byModel.qwen, MODEL_COL.qwen], ['Art AI', r.byModel.art, MODEL_COL.art], ['Spare computers', r.byModel.cpu, MODEL_COL.cpu]]
      .map(([n, v, col]) => bar(n, v, tot, col, `${v} task${v === 1 ? '' : 's'}`)).join('');
    const bits = [];
    if (r.longest) bits.push(`Longest task: ${r.longest.title} (${r.longest.minutes} min).`);
    bits.push(`The local models spent ${r.llmMinutes} minutes on work that would otherwise wait for daytime.`);
    if (r.attention.length) bits.push(`Needs a look: ${r.attention.join(', ')}.`);
    if (r.security.contained) bits.push(`The security bubble contained ${r.security.contained} attack${r.security.contained === 1 ? '' : 's'} (${r.security.kinds.join(', ').toLowerCase()}) and blocked ${r.security.blocked} hits without stopping the work.`);
    $('#repNote').textContent = bits.join(' ') + ' Made-up sample data.';
    $('#report').hidden = false;
    $('#repNew').focus();
  }
  function bar(name, v, total, col, right) {
    const pct = total ? Math.round(100 * v / total) : 0;
    return `<div class="bar"><div class="lab"><span>${esc(name)}</span><span>${esc(right)}</span></div><div class="track"><div class="fill" style="width:${pct}%;background:${col}"></div></div></div>`;
  }
  function closeReport() { $('#report').hidden = true; }

  // ---------- hover / tap ----------
  function statusText(t) {
    const m = t.kind === 'cpu' ? null : S.MODELS[t.model].name;
    switch (t.status) {
      case 'queued': {
        if (S.isReady(sim, t)) return t.retry ? 'Back in the tank to retry' : 'Waiting in the tank, ready to go';
        const dep = t.deps.map((id) => S.byId(sim, id)).find((x) => x.status !== 'done');
        return `Waiting for "${dep.title}" to finish first`;
      }
      case 'picking': return 'Captain is planning it';
      case 'waiting': return `Waiting for the GPU (${m})`;
      case 'running': return t.kind === 'cpu' ? `Running on the ${S.MACHINES.find((x) => x.id === t.machine).name}, about ${Math.max(1, Math.ceil(t.left))} min left` : `${m} is working on it, about ${Math.max(1, Math.ceil(t.left))} min left`;
      case 'finished': case 'filing': return 'Done. Wayfinder is filing the result';
      case 'done': return `Done at ${S.clock(t.doneAt)}`;
      case 'attention': return 'Failed twice and needs a look';
      default: return t.status;
    }
  }
  function hit(mx, my) {
    // task cells first (screen space)
    let best = null, bd = 14;
    for (const t of sim.tasks) {
      const c = cells.get(t.id);
      if (!c || c.gone || c.a < 0.2) continue;
      const d = Math.hypot(c.x - mx, c.y - my);
      if (d < bd) { bd = d; best = { type: 'task', t }; }
    }
    if (best) return best;
    let bn = null; bd = 14;
    for (const n of nodes) {
      const d = Math.hypot(sx(n.x) - mx, sy(n.y) - my) - n.r * cam.k;
      if (d < bd) { bd = d; bn = n; }
    }
    if (bn) return { type: 'node', n: bn };
    const g = byId.get('gpu');
    for (const p of pods) {
      const k = p.life / p.max;
      const X = sx(g.x + Math.cos(p.a + k * 0.6) * p.d), Y = sy(g.y + Math.sin(p.a + k * 0.6) * p.d);
      if (Math.hypot(X - mx, Y - my) < 8) return { type: 'pod', p };
    }
    const tk = tank();
    if (Math.hypot(mx - tk.x, my - tk.y) < tk.R) return { type: 'tank' };
    const B = bubble();
    if (Math.hypot(mx - B.inet.x, my - B.inet.y) < 18) return { type: 'inet' };
    if (Math.hypot(mx - B.gate.x, my - B.gate.y) < 16) return { type: 'gate' };
    if (pocket.r > 4 && Math.hypot(mx - B.pocket.x, my - B.pocket.y) < pocket.r) return { type: 'pocket' };
    return null;
  }
  function tipHtml(h) {
    if (h.type === 'task') {
      const t = h.t;
      return `<b>${esc(t.title)}</b><span class="k">${esc(S.projectName(sim, t.project))} / ${esc(t.folder)} · ${t.kind === 'cpu' ? 'spare computer' : esc(S.MODELS[t.model].name)}</span><br>${esc(statusText(t))}${t.followUp ? '<br><span class="k">Follow-up added by Captain</span>' : ''}`;
    }
    if (h.type === 'pod') return `<b>llm.chat</b>One call from ${esc(S.MODELS[h.p.model].name)} while it works`;
    if (h.type === 'inet') return '<b>Internet</b>Claude\'s hand-overs and ordinary traffic come in over this link.';
    if (h.type === 'gate') { const inc = sim.security.active; return `<b>Security gate</b>The only way through the bubble. Sentinel checks everything here.<br><span class="k">${inc ? esc(PHASE_TXT[inc.phase]) : `${sim.security.contained} attacks contained tonight`}</span>`; }
    if (h.type === 'pocket') return '<b>Decoy cluster</b>The attack is steered in here, fed fake data and held by antibodies while Sentinel studies it. Nothing real lives here.';
    if (h.type === 'tank') { const c = S.counts(sim); return `<b>Task tank</b>Tasks handed over by Claude wait here. ${c.ready} ready, ${c.blocked} waiting on another task. Hollow cells are waiting on another task.`; }
    const n = h.n;
    if (n.kind === 'folder') {
      const f = sim.folders.find((x) => x.id === n.id);
      return `<b>${esc(S.projectName(sim, f.project))} / ${esc(f.name)}</b>${f.prior + f.files.length} files inside${f.planned ? ` · ${f.doneTonight} of ${f.planned} tonight` : ''}${f.made != null ? '<br><span class="k">Made tonight by Wayfinder</span>' : ''}`;
    }
    if (n.kind === 'file') {
      if (n.junk) return '<b>Junk file</b><span class="k">Made-up data for an attacker to waste time on</span>';
      if (n.old) return '<b>Older file</b><span class="k">From an earlier night</span>';
      const f = n.file, fo = sim.folders.find((x) => x.id === f.folder);
      return `<b>${esc(f.name)}</b>${esc(S.projectName(sim, f.project))} / ${esc(fo.name)}<br><span class="k">Made at ${S.clock(f.at)}${f.model ? ` by ${esc(S.MODELS[f.model].name)}` : ' on a spare computer'}</span>`;
    }
    if (n.kind === 'project') {
      const ts = sim.tasks.filter((t) => t.project === n.project);
      return `<b>${esc(n.label)}</b>${ts.filter((t) => t.status === 'done').length} of ${ts.length} tasks done tonight. A seed floats inside while a task for this project is being worked on.`;
    }
    return `<b>${esc(n.label)}</b>${esc(n.desc || '')}`;
  }
  let tipPinned = false;
  function showTip(mx, my, pinned) {
    const h = hit(mx, my);
    const tip = $('#tip');
    if (!h) { if (!tipPinned || pinned) { tip.hidden = true; tipPinned = false; } return; }
    tipPinned = !!pinned;
    tip.innerHTML = tipHtml(h);
    tip.hidden = false;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let x = mx + 14, y = my + 14;
    if (x + tw > W - 8) x = mx - tw - 14;
    if (y + th > H - 8) y = my - th - 14;
    tip.style.left = Math.max(8, x) + 'px'; tip.style.top = Math.max(8, y) + 'px';
  }

  // ---------- input: pan, zoom, hover ----------
  const pointers = new Map();
  let dragMoved = 0, pinchD = 0;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    dragMoved = 0;
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinchD = Math.hypot(a.x - b.x, a.y - b.y); }
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) {
      if (e.pointerType === 'mouse') { const h = hit(e.offsetX, e.offsetY); hover = h && h.type === 'node' ? h.n : null; canvas.style.cursor = h ? 'pointer' : ''; if (!tipPinned) showTip(e.offsetX, e.offsetY); }
      return;
    }
    const dx = e.offsetX - p.x, dy = e.offsetY - p.y;
    p.x = e.offsetX; p.y = e.offsetY;
    if (pointers.size === 1) {
      dragMoved += Math.abs(dx) + Math.abs(dy);
      if (dragMoved > 4) {
        manual = true; canvas.classList.add('drag');
        cam.x -= dx / cam.k; cam.y -= dy / cam.k; camT.x = cam.x; camT.y = cam.y; camT.k = cam.k;
        $('#tip').hidden = true;
      }
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchD) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinchD);
      pinchD = d; dragMoved = 99;
    }
  });
  function endPointer(e) {
    if (pointers.has(e.pointerId) && dragMoved <= 4 && pointers.size === 1) showTip(e.offsetX, e.offsetY, e.pointerType !== 'mouse');
    pointers.delete(e.pointerId);
    if (!pointers.size) canvas.classList.remove('drag');
    pinchD = 0;
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('pointerleave', () => { hover = null; if (!tipPinned) $('#tip').hidden = true; });
  function zoomAt(mx, my, f) {
    manual = true;
    const x = wx(mx), y = wy(my);
    cam.k = Math.max(0.3, Math.min(4, cam.k * f));
    cam.x = x - (mx - W / 2) / cam.k; cam.y = y - (my - H / 2) / cam.k;
    camT.x = cam.x; camT.y = cam.y; camT.k = cam.k;
  }
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
  canvas.addEventListener('dblclick', () => { manual = false; });

  // ---------- controls ----------
  function setArea(a) {
    area = a; focusProject = null; manual = false;
    document.querySelectorAll('#areaChips button').forEach((b) => b.classList.toggle('on', b.dataset.area === a));
    document.querySelectorAll('#projChips button').forEach((b) => b.classList.toggle('on', b.dataset.project === 'all'));
  }
  function setProject(p) {
    focusProject = p === 'all' ? null : p; area = 'all'; manual = false;
    document.querySelectorAll('#areaChips button').forEach((b) => b.classList.toggle('on', b.dataset.area === 'all'));
    document.querySelectorAll('#projChips button').forEach((b) => b.classList.toggle('on', b.dataset.project === p));
  }
  $('#areaChips').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setArea(b.dataset.area); });
  $('#projChips').insertAdjacentHTML('beforeend', S.PROJECTS.map((p) => `<button data-project="${p.id}" title="${esc(p.name)}" aria-label="${esc(p.name)}" style="--c:${PROJ_COL[p.id]}">${I.svg(PROJ_ICON[p.id], 16)}</button>`).join('') + `<button data-project="all" class="on" title="All projects" aria-label="All projects">${I.svg('layers', 16)}</button>`);
  $('#projChips').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setProject(b.dataset.project); });
  $('#tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setTab(b.dataset.tab); });
  $('#drawer').addEventListener('click', (e) => { if (e.target.closest('[data-close]')) setTab('map'); });

  function setSpeed(v) {
    speed = v;
    document.querySelectorAll('.speed button').forEach((b) => b.classList.toggle('on', +b.dataset.speed === v));
  }
  document.querySelector('.speed').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { setSpeed(+b.dataset.speed); if (paused) setPaused(false); } });
  function setPaused(p) { paused = p; updatePanels(true); }
  $('#btnPause').addEventListener('click', () => setPaused(!paused));
  $('#studioOrb').addEventListener('click', () => { if (sim.stopped) { S.resume(sim); setPaused(false); } else setPaused(!paused); });
  $('#btnStop').addEventListener('click', () => {
    if (sim.stopped) { S.resume(sim); toast('Studio restarted. Captain is taking tasks from the tank again.', 'good'); }
    else { S.emergencyStop(sim); toast('Emergency stop: GPU unloaded, leases dropped and unfinished work back in the tank', 'warn'); }
    updatePanels(true);
  });
  $('#btnReport').addEventListener('click', openReport);
  function setNames(on) { showNames = on; const b = $('#btnNames'); b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.classList.toggle('on', on); }
  $('#btnNames').addEventListener('click', () => setNames(!showNames));
  setNames(showNames);
  function attack(kind) { const inc = S.triggerAttack(sim, kind); if (inc) handleEvents(); updatePanels(true); return inc; }
  $('#btnAttack').addEventListener('click', () => attack());
  $('#btnNew').addEventListener('click', () => newNight());
  $('#repClose').addEventListener('click', closeReport);
  $('#repKeep').addEventListener('click', closeReport);
  $('#repNew').addEventListener('click', () => { closeReport(); newNight(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (!$('#report').hidden) closeReport(); else if (tab !== 'map') setTab('map'); $('#tip').hidden = true; tipPinned = false; }
    if (e.key === ' ' && e.target === document.body) { e.preventDefault(); setPaused(!paused); }
  });

  function newNight(s) {
    seed = s != null ? s : Math.floor(Math.random() * 1e6);
    sim = S.createNight(seed);
    reportShown = false;
    buildWorld();
    manual = false;
    fitTarget(); Object.assign(cam, camT);
    $('#toasts').innerHTML = '';
    updatePanels(true);
  }

  // ---------- sizing and loop ----------
  function resize() {
    const r = stage.getBoundingClientRect();
    W = Math.max(300, r.width); H = Math.max(300, r.height);
    DPR = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    makeStars();
  }
  if (window.ResizeObserver) new ResizeObserver(resize).observe(stage);
  window.addEventListener('resize', resize);

  let last = null;
  function frame(now) {
    const dt = last == null ? 0.016 : Math.min(0.05, (now - last) / 1000);
    last = now;
    advance(dt);
    requestAnimationFrame(frame);
  }
  function advance(dt) {
    time += dt;
    if (!paused) S.step(sim, dt * speed);
    handleEvents();
    physics(dt);
    if (!manual) fitTarget();
    const k = 1 - Math.exp(-dt * 2.2);
    if (!manual) { cam.x += (camT.x - cam.x) * k; cam.y += (camT.y - cam.y) * k; cam.k += (camT.k - cam.k) * k; }
    updateCells(dt);
    updateEffects(dt);
    updateSecurity(dt);
    draw();
    updatePanels();
  }

  // ---------- start ----------
  resize();
  newNight(seed);
  if (params.get('speed')) setSpeed(+params.get('speed'));
  if (params.get('details') === '1') $('#details').open = true;
  // let the physics settle before the first frame is seen
  for (let i = 0; i < 120; i++) { time += 1 / 60; physics(1 / 60); }
  fitTarget(); Object.assign(cam, camT);
  requestAnimationFrame(frame);

  // hooks for the tour and for tests
  window.neuralmap = {
    getSpeed: () => speed, setSpeed, setPaused, isPaused: () => paused,
    setTour: (on) => { tourOn = on; },
    sim: () => sim, advance, newNight, setArea, setProject, setTab, openReport, closeReport, attack, setNames,
    rectOf(what) {
      const st = stage.getBoundingClientRect();
      if (what === 'bubble' || what === 'gate') {
        const B = bubble();
        if (what === 'gate') { const x0 = Math.min(B.inet.x, B.gate.x) - 26, y0 = Math.min(B.inet.y, B.gate.y) - 26; return { left: st.left + Math.max(0, x0), top: st.top + Math.max(0, y0), width: Math.abs(B.gate.x - B.inet.x) + 52, height: Math.abs(B.gate.y - B.inet.y) + 52 }; }
        return { left: st.left + B.cx - B.a - 6, top: st.top + B.cy - B.b - 6, width: B.a * 2 + 12, height: B.b * 2 + 12 };
      }
      if (what === 'tank') { const t = tank(); return { left: st.left + t.x - t.R - 10, top: st.top + t.y - t.R - 44, width: t.R * 2 + 20, height: t.R * 2 + 54 }; }
      const ids = what === 'projects' ? nodes.filter((n) => n.area === 'projects').map((n) => n.id)
        : what === 'core' ? ['core'] : what === 'gpu' ? ['gpu']
        : what === 'others' ? nodes.filter((n) => ['machine', 'network', 'services', 'management'].includes(n.area)).map((n) => n.id) : [];
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const id of ids) { const n = byId.get(id); if (!n) continue; x0 = Math.min(x0, sx(n.x)); x1 = Math.max(x1, sx(n.x)); y0 = Math.min(y0, sy(n.y)); y1 = Math.max(y1, sy(n.y)); }
      const pad = what === 'gpu' ? 70 * cam.k : what === 'core' ? 40 : 34;
      x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W, x1 + pad); y1 = Math.min(H, y1 + pad + 16);
      return { left: st.left + x0, top: st.top + y0, width: x1 - x0, height: y1 - y0 };
    },
  };
})();
