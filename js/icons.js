/*
 * Neural Map icons: one small line-icon set used both on the canvas map and in the page.
 * Each icon is a list of drawing commands on a 24 x 24 grid:
 *   ['M', x, y]  ['L', x, y]  ['C', x1, y1, x2, y2, x, y]  ['Z']     path pieces
 *   ['O', cx, cy, r]          circle        ['R', x, y, w, h]  rectangle
 *   ['A', cx, cy, r, from, to] arc in degrees, clockwise          ['D', x, y]  dot
 * Hand-drawn for this demo.
 */
(function (root) {
  'use strict';
  const P = (s) => s.trim().split(/\s*;\s*/).filter(Boolean).map((c) => {
    const [k, ...n] = c.split(/[\s,]+/);
    return [k, ...n.map(Number)];
  });

  const ICONS = {
    // areas
    nucleus: P('M 12 2.5; L 20.2 7.25; L 20.2 16.75; L 12 21.5; L 3.8 16.75; L 3.8 7.25; Z; O 12 12 3.4'),
    clipboard: P('R 5.5 4.5 13 16.5; R 9 2.8 6 3.4; M 8.8 12; L 10.8 14; L 15.2 9.6; M 8.8 17.3; L 15.2 17.3'),
    chip: P('R 6 6 12 12; R 9.5 9.5 5 5; M 9 2.5; L 9 6; M 15 2.5; L 15 6; M 9 18; L 9 21.5; M 15 18; L 15 21.5; M 2.5 9; L 6 9; M 2.5 15; L 6 15; M 18 9; L 21.5 9; M 18 15; L 21.5 15'),
    gear: P('O 12 12 3.5; M 12 3; L 12 6.2; M 12 17.8; L 12 21; M 3 12; L 6.2 12; M 17.8 12; L 21 12; M 5.6 5.6; L 7.9 7.9; M 16.1 16.1; L 18.4 18.4; M 5.6 18.4; L 7.9 16.1; M 16.1 7.9; L 18.4 5.6'),
    network: P('O 12 5.5 2.5; O 5 18.5 2.5; O 19 18.5 2.5; M 10.8 7.7; L 6.2 16.3; M 13.2 7.7; L 17.8 16.3; M 7.5 18.5; L 16.5 18.5'),
    monitor: P('R 3 4 18 12; M 8 20.5; L 16 20.5; M 12 16; L 12 20.5'),
    folder: P('M 3 6; L 9.5 6; L 11.5 8.5; L 21 8.5; L 21 19; L 3 19; Z'),
    // projects
    book: P('M 12 6.5; C 10 5 7 4.5 3.5 5; L 3.5 18.5; C 7 18 10 18.5 12 20; C 14 18.5 17 18 20.5 18.5; L 20.5 5; C 17 4.5 14 5 12 6.5; Z; M 12 6.5; L 12 20'),
    gamepad: P('M 7 8; L 17 8; C 19.5 8 21.5 10 21.5 12.5; L 21.5 15; C 21.5 17.8 18 18.8 16.2 16.6; L 15 15; L 9 15; L 7.8 16.6; C 6 18.8 2.5 17.8 2.5 15; L 2.5 12.5; C 2.5 10 4.5 8 7 8; Z; M 7.5 10.2; L 7.5 13.8; M 5.7 12; L 9.3 12; D 16 11; D 18 13'),
    palette: P('M 12 3; C 6.5 3 2.8 7 2.8 12; C 2.8 17 7 21 12 21; C 13.4 21 14 20.1 14 19.2; C 14 18 13 17.5 13 16.4; C 13 15.3 13.9 14.6 15 14.6; L 17 14.6; C 19.4 14.6 21.2 12.8 21.2 10.4; C 21.2 6.3 17.2 3 12 3; Z; D 7.5 11.5; D 9.5 7.6; D 14.3 7.2; D 17.6 10'),
    server: P('R 4 4 16 6.5; R 4 13.5 16 6.5; D 7.5 7.25; D 7.5 16.75; M 11 7.25; L 16.5 7.25; M 11 16.75; L 16.5 16.75'),
    // studio parts
    database: P('M 5 6; C 5 3.5 19 3.5 19 6; C 19 8.5 5 8.5 5 6; Z; M 5 6; L 5 18; C 5 20.5 19 20.5 19 18; L 19 6; M 5 12; C 5 14.5 19 14.5 19 12'),
    doc: P('M 6 3; L 14 3; L 19 8; L 19 21; L 6 21; Z; M 14 3; L 14 8; L 19 8; M 9 13; L 16 13; M 9 17; L 16 17'),
    list: P('M 9 6; L 20 6; M 9 12; L 20 12; M 9 18; L 20 18; D 5 6; D 5 12; D 5 18'),
    power: P('A 12 13 7.5 -55 235; M 12 3; L 12 12'),
    eye: P('M 2.5 12; C 5.5 6.5 18.5 6.5 21.5 12; C 18.5 17.5 5.5 17.5 2.5 12; Z; O 12 12 3'),
    stack: P('M 4 8; L 12 4; L 20 8; L 12 12; Z; M 4 12; L 12 16; L 20 12; M 4 16; L 12 20; L 20 16'),
    tower: P('R 7 2.5 10 19; O 12 16 1.6; M 9.5 6; L 14.5 6; M 9.5 9; L 14.5 9'),
    cube: P('M 12 2.8; L 20 7.2; L 20 16.8; L 12 21.2; L 4 16.8; L 4 7.2; Z; M 4 7.2; L 12 11.6; L 20 7.2; M 12 11.6; L 12 21.2'),
    disk: P('O 12 12 9; O 12 12 2.5; M 15.5 5.5; C 17.5 6.5 18.6 8 18.8 9.5'),
    threads: P('M 3 7; C 7 3 9 11 13 7; C 17 3 19 11 21 7; M 3 12; C 7 8 9 16 13 12; C 17 8 19 16 21 12; M 3 17; C 7 13 9 21 13 17; C 17 13 19 21 21 17'),
    ram: P('R 2.5 7 19 8; R 5.5 9.5 3.5 3; R 10.25 9.5 3.5 3; R 15 9.5 3.5 3; M 6 15; L 6 18; M 10 15; L 10 18; M 14 15; L 14 18; M 18 15; L 18 18'),
    globe: P('O 12 12 9; M 3 12; L 21 12; M 12 3; C 8 7 8 17 12 21; M 12 3; C 16 7 16 17 12 21'),
    clock: P('O 12 12 9; M 12 7; L 12 12; L 15.5 14'),
    // folders
    text: P('M 5 6; L 19 6; M 5 10; L 19 10; M 5 14; L 19 14; M 5 18; L 13 18'),
    tag: P('M 3 12; L 11 4; L 20 4; L 20 13; L 12 21; Z; D 15.5 8.5'),
    person: P('O 12 8 4; M 4.5 21; C 4.5 15.5 19.5 15.5 19.5 21'),
    code: P('M 8.5 7; L 3.5 12; L 8.5 17; M 15.5 7; L 20.5 12; L 15.5 17; M 13.5 4.5; L 10.5 19.5'),
    check: P('O 12 12 9; M 7.5 12.5; L 10.5 15.5; L 16.5 9'),
    map: P('M 3 6; L 9 3.5; L 15 6; L 21 3.5; L 21 18; L 15 20.5; L 9 18; L 3 20.5; Z; M 9 3.5; L 9 18; M 15 6; L 15 20.5'),
    alert: P('M 12 3.5; L 21.5 20; L 2.5 20; Z; M 12 9.5; L 12 14; D 12 17'),
    pen: P('M 4 20; L 5 15.5; L 16 4.5; L 19.5 8; L 8.5 19; Z; M 14 6.5; L 17.5 10'),
    image: P('R 3 4.5 18 15; O 8.5 9.5 1.8; M 3 17; L 9 12; L 13.5 16; L 16.5 13.5; L 21 17.5'),
    sparkle: P('M 12 3; L 13.8 10.2; L 21 12; L 13.8 13.8; L 12 21; L 10.2 13.8; L 3 12; L 10.2 10.2; Z'),
    grid: P('R 3.5 3.5 7 7; R 13.5 3.5 7 7; R 3.5 13.5 7 7; R 13.5 13.5 7 7'),
    archive: P('R 3 4 18 5; M 5 9; L 5 20; L 19 20; L 19 9; M 10 13; L 14 13'),
    pulse: P('M 3 12; L 7 12; L 10 5; L 14 19; L 17 12; L 21 12'),
    chart: P('M 4 20.5; L 20 20.5; R 6 11 3 7.5; R 10.5 6 3 12.5; R 15 13 3 5.5'),
    shield: P('M 12 2.5; L 20 5.5; L 20 11.5; C 20 16.5 16.5 20 12 21.5; C 7.5 20 4 16.5 4 11.5; L 4 5.5; Z'),
    shieldCheck: P('M 12 2.5; L 20 5.5; L 20 11.5; C 20 16.5 16.5 20 12 21.5; C 7.5 20 4 16.5 4 11.5; L 4 5.5; Z; M 8.5 12; L 11 14.5; L 15.5 9.5'),
    lock: P('R 5 10.5 14 10; M 8 10.5; L 8 7.5; C 8 2.5 16 2.5 16 7.5; L 16 10.5; D 12 15.5'),
    bolt: P('M 13 2.5; L 5 13.5; L 11.5 13.5; L 10.5 21.5; L 19 10; L 12.5 10; Z'),
    // page controls
    compass: P('O 12 12 9; M 15.5 8.5; L 13.5 13.5; L 8.5 15.5; L 10.5 10.5; Z'),
    moon: P('M 19.5 14.5; C 15 16.5 8 13.5 9.5 4.5; C 5 6 3 10.5 4.2 14.5; C 5.8 19.5 12 22 16.5 19; C 17.8 17.8 18.8 16.3 19.5 14.5; Z; M 17 4; L 17 8; M 15 6; L 19 6'),
    play: P('M 8 5; L 19 12; L 8 19; Z'),
    pause: P('M 9 5; L 9 19; M 15 5; L 15 19'),
    stop: P('R 6 6 12 12'),
    labels: P('M 3 18; L 8 5; L 13 18; M 4.8 13.5; L 11.2 13.5; M 15 11; C 17 9.5 21 10 21 12.5; L 21 18; M 21 14; C 17.5 13.5 15 14.2 15 16; C 15 18.5 19.5 18.6 21 16'),
    layers: P('M 12 3; L 21 8; L 12 13; L 3 8; Z; M 3 12.5; L 12 17.5; L 21 12.5; M 3 16.5; L 12 21.5; L 21 16.5'),
    inbox: P('M 3 13; L 6 5; L 18 5; L 21 13; L 21 19; L 3 19; Z; M 3 13; L 8.5 13; L 10 15.5; L 14 15.5; L 15.5 13; L 21 13'),
  };

  function svgPath(cmds) {
    let d = '';
    for (const c of cmds) {
      const [k, a, b, r, w, h, f, g] = c;
      if (k === 'M' || k === 'L') d += `${k}${a} ${b}`;
      else if (k === 'C') d += `C${a} ${b} ${r} ${w} ${h} ${f}`;
      else if (k === 'Z') d += 'Z';
      else if (k === 'O') d += `M${a - r} ${b}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
      else if (k === 'R') d += `M${a} ${b}h${r}v${w}h${-r}Z`;
      else if (k === 'D') d += `M${a} ${b}h.01`;
      else if (k === 'A') {
        const s = (w * Math.PI) / 180, e = (h * Math.PI) / 180;
        const x0 = a + Math.cos(s) * r, y0 = b + Math.sin(s) * r, x1 = a + Math.cos(e) * r, y1 = b + Math.sin(e) * r;
        d += `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${h - w > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
      }
    }
    return d;
  }

  function svg(name, size) {
    const c = ICONS[name];
    if (!c) return '';
    return `<svg class="ico" viewBox="0 0 24 24" width="${size || 18}" height="${size || 18}" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${svgPath(c)}"/></svg>`;
  }

  // draw on a 2D canvas, centred on (x, y), `size` pixels across
  function draw(ctx, name, x, y, size, color, width) {
    const c = ICONS[name];
    if (!c) return;
    const k = size / 24;
    ctx.save();
    ctx.translate(x - size / 2, y - size / 2);
    ctx.scale(k, k);
    ctx.lineWidth = (width || 2);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = color;
    ctx.beginPath();
    for (const cm of c) {
      const [t, a, b, r, w, h, f] = cm;
      if (t === 'M') ctx.moveTo(a, b);
      else if (t === 'L') ctx.lineTo(a, b);
      else if (t === 'C') ctx.bezierCurveTo(a, b, r, w, h, f);
      else if (t === 'Z') ctx.closePath();
      else if (t === 'O') { ctx.moveTo(a + r, b); ctx.arc(a, b, r, 0, Math.PI * 2); }
      else if (t === 'R') { ctx.moveTo(a, b); ctx.lineTo(a + r, b); ctx.lineTo(a + r, b + w); ctx.lineTo(a, b + w); ctx.closePath(); }
      else if (t === 'D') { ctx.moveTo(a, b); ctx.lineTo(a + 0.01, b); }
      else if (t === 'A') { const s = (w * Math.PI) / 180, e = (h * Math.PI) / 180; ctx.moveTo(a + Math.cos(s) * r, b + Math.sin(s) * r); ctx.arc(a, b, r, s, e); }
    }
    ctx.stroke();
    ctx.restore();
  }

  // fill <i data-icon="name"> placeholders in the page
  function hydrate(scope) {
    (scope || document).querySelectorAll('[data-icon]').forEach((el) => {
      if (el.dataset.done) return;
      el.innerHTML = svg(el.dataset.icon, +el.dataset.size || 18);
      el.dataset.done = '1';
    });
  }

  root.NMIcons = { ICONS, svg, draw, hydrate, has: (n) => !!ICONS[n] };
  if (typeof document !== 'undefined') hydrate();
})(typeof self !== 'undefined' ? self : this);
