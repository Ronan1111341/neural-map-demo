// Tests for the overnight studio rules and whole simulated nights (node:test, Node 18+).
const test = require('node:test');
const assert = require('node:assert');
const S = require('../js/sim.js');

function runNight(seed, check) {
  const s = S.createNight(seed);
  while (!s.finished) {
    S.step(s, 1);
    if (check) check(s);
  }
  return s;
}

test('the tank is empty until Claude hands over, then fills', () => {
  const s = S.createNight(7);
  assert.strictEqual(s.tasks.length, 0);
  S.step(s, 1);
  assert.ok(s.tasks.length > 20);
  assert.ok(S.drain(s).some((e) => e.type === 'handoff'));
});

test('only one task holds the GPU lease at a time, and it matches the loaded model', () => {
  runNight(11, (s) => {
    const running = s.tasks.filter((t) => t.kind === 'llm' && t.status === 'running');
    assert.ok(running.length <= 1);
    if (running.length) {
      assert.strictEqual(s.gpu.lease, running[0].id);
      assert.strictEqual(s.gpu.model, running[0].model);
      assert.strictEqual(s.gpu.loading, null);
    }
  });
});

test('each spare computer runs at most one task', () => {
  runNight(12, (s) => {
    for (const m of S.MACHINES) {
      assert.ok(s.tasks.filter((t) => t.kind === 'cpu' && t.machine === m.id && t.status === 'running').length <= 1);
    }
  });
});

test('a task never starts before the tasks it depends on are done', () => {
  runNight(13, (s) => {
    for (const t of s.tasks) {
      if (['queued', 'attention'].includes(t.status)) continue;
      for (const d of t.deps) assert.strictEqual(S.byId(s, d).status, 'done', `${t.title} started early`);
    }
  });
});

test('Captain never lets more than the limit queue up for the GPU', () => {
  runNight(14, (s) => {
    const n = s.tasks.filter((t) => t.kind === 'llm' && ['picking', 'waiting', 'running'].includes(t.status)).length;
    assert.ok(n <= S.MAX_LLM_IN_FLIGHT);
  });
});

test('Conductor keeps the loaded model when it has work for it', () => {
  const s = S.createNight(3);
  S.step(s, 1);
  // force a state: Gemma loaded, one Gemma and one Qwen task waiting
  s.tasks.forEach((t) => { t.status = 'done'; });
  const g = s.tasks.find((t) => t.model === 'gemma');
  const q = s.tasks.find((t) => t.model === 'qwen');
  q.status = 'waiting'; g.status = 'waiting';
  s.tasks.splice(s.tasks.indexOf(q), 1); s.tasks.unshift(q); // Qwen first in line
  s.gpu.model = 'gemma';
  S.step(s, 0.25);
  assert.strictEqual(s.gpu.lease, g.id);
  assert.strictEqual(s.gpu.swaps, 0);
});

test('Wayfinder makes a new folder the first time a result needs one', () => {
  const s = runNight(21);
  const made = s.folders.filter((f) => f.made != null).map((f) => f.name).sort();
  assert.ok(made.includes('summaries'));
  assert.ok(made.includes('build notes'));
  for (const f of s.folders) assert.strictEqual(s.folders.filter((x) => x.id === f.id).length, 1);
});

test('every finished task leaves files in its own folder', () => {
  const s = runNight(22);
  for (const t of s.tasks.filter((x) => x.status === 'done')) {
    const files = s.files.filter((f) => f.task === t.id);
    assert.ok(files.length >= 1);
    for (const f of files) assert.strictEqual(f.folder, S.folderOf(s, t.project, t.folder).id);
  }
});

test('emergency stop drops every lease and puts work back in the tank', () => {
  const s = S.createNight(5);
  S.step(s, 40);
  assert.ok(s.tasks.some((t) => ['picking', 'waiting', 'running'].includes(t.status)));
  S.emergencyStop(s);
  assert.ok(!s.tasks.some((t) => ['picking', 'waiting', 'running'].includes(t.status)));
  assert.strictEqual(s.gpu.lease, null);
  assert.strictEqual(s.gpu.model, null);
  const t0 = s.t;
  S.step(s, 30);
  assert.strictEqual(s.t, t0, 'clock stays still while stopped');
  S.resume(s);
  while (!s.finished) S.step(s, 5);
  assert.strictEqual(S.report(s).carried, 0);
});

test('the same seed gives the same night', () => {
  const a = S.report(runNight(99));
  const b = S.report(runNight(99));
  assert.deepStrictEqual(a, b);
});

test('whole nights finish before 06:00 with every task accounted for', () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const s = runNight(seed);
    const r = S.report(s);
    assert.ok(s.endedAt <= S.NIGHT_END);
    assert.strictEqual(r.done + r.attention.length + r.carried, r.total);
    assert.ok(r.gpuBusyPct > 50 && r.gpuBusyPct <= 100);
    assert.ok(r.done >= r.total - 2);
  }
});

test('security bubble: planned attacks are isolated, fed decoys, analysed and filed', () => {
  const s = S.createNight(11);
  const phases = new Set();
  while (!s.finished) {
    S.step(s, 0.5);
    if (s.security.active) phases.add(s.security.active.phase);
  }
  for (const p of ['incoming', 'isolated', 'decoy', 'analysing']) assert.ok(phases.has(p), `saw ${p}`);
  assert.equal(s.security.contained, 3);
  assert.ok(s.security.decoys > 0 && s.security.blocked > 0);
  const f = S.folderOf(s, 'ops', 'security');
  assert.ok(f && f.files.length === 3);
  for (const inc of s.security.log) assert.equal(inc.findings.length, inc.total);
  assert.equal(S.agents(s).find((a) => a.id === 'sentinel').doing, null);
});

test('a test attack can be sent at any time, one at a time, without changing the task results', () => {
  const a = S.createNight(5), b = S.createNight(5);
  S.step(a, 10); S.step(b, 10);
  assert.ok(S.triggerAttack(b, 'login'));
  assert.equal(S.triggerAttack(b, 'scan'), null);
  while (!a.finished) S.step(a, 1);
  while (!b.finished) S.step(b, 1);
  assert.deepEqual(a.tasks.map((t) => t.status + t.doneAt), b.tasks.map((t) => t.status + t.doneAt));
});
