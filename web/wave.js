// VCD parsing and an SVG waveform view.
"use strict";

/** Parses a VCD into {signals: [{id, name, width, changes: [[t, value(BigInt|null)]]}], end}. */
function parseVcd(text) {
  const byId = new Map();
  const signals = [];
  const scopes = [];
  const toks = text.split(/\s+/);
  let i = 0, t = 0, end = 0;
  const val = (s) => (/^[01]+$/.test(s) ? BigInt("0b" + s) : null);  // x / z: unknown
  while (i < toks.length) {
    const k = toks[i++];
    if (k === "") continue;
    if (k === "$scope") { scopes.push(toks[i + 1]); i += 3; continue; }
    if (k === "$upscope") { scopes.pop(); i += 1; continue; }
    if (k === "$var") {
      const width = parseInt(toks[i + 1], 10), id = toks[i + 2], name = toks[i + 3];
      while (i < toks.length && toks[i] !== "$end") i++;
      i++;
      if (!byId.has(id)) {
        const s = { id, name, width, changes: [], scope: scopes.join(".") };
        byId.set(id, [s]); signals.push(s);
      } else byId.get(id).push({ id, name, width, changes: null });
      continue;
    }
    if (k[0] === "$") {  // $timescale, $enddefinitions, $dumpvars …
      if (k === "$dumpvars" || k === "$end") continue;
      while (i < toks.length && toks[i] !== "$end") i++;
      i++;
      continue;
    }
    if (k[0] === "#") { t = parseInt(k.slice(1), 10); if (t > end) end = t; continue; }
    let v, id;
    if (k[0] === "b" || k[0] === "B") { v = val(k.slice(1)); id = toks[i++]; }
    else { v = val(k[0]); id = k.slice(1); }
    const ss = byId.get(id);
    if (!ss) continue;
    const ch = ss[0].changes;
    if (ch.length && ch[ch.length - 1][0] === t) ch[ch.length - 1][1] = v;
    else if (!ch.length || ch[ch.length - 1][1] !== v) ch.push([t, v]);
  }
  return { signals, end };
}

function fmtVal(v, width, radix) {
  if (v === null) return "x";
  if (radix === 2) return v.toString(2).padStart(width, "0");
  if (radix === 10) return v.toString(10);
  return v.toString(16).padStart(Math.ceil(width / 4), "0");
}

/** Draws the waves into `el`; `scale` is pixels per time unit. */
function drawWave(el, vcd, scale, radix) {
  const nameW = 130, rowH = 26, top = 22, pad = 6;
  const w = Math.max(200, Math.ceil(vcd.end * scale) + 20);
  const h = top + vcd.signals.length * rowH + 4;
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("width", nameW + w);
  svg.setAttribute("height", h);
  const add = (tag, attrs, text) => {
    const e = document.createElementNS(ns, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    svg.appendChild(e);
    return e;
  };
  // time axis: a tick every ~80 px, at a round number of time units
  const raw = 80 / scale;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw;
  for (let t = 0; t <= vcd.end; t += step) {
    const x = nameW + t * scale;
    add("line", { x1: x, y1: top - 4, x2: x, y2: h, stroke: "#2c3746", "stroke-width": 1 });
    add("text", { x: x + 2, y: 13, fill: "#7f93aa", "font-size": 10 }, String(t));
  }
  vcd.signals.forEach((s, r) => {
    const y0 = top + r * rowH, yh = y0 + pad, yl = y0 + rowH - pad, ym = (yh + yl) / 2;
    add("text", { x: 6, y: ym + 4, fill: "#c9d4e2", "font-size": 12 }, s.name + (s.width > 1 ? `[${s.width - 1}:0]` : ""));
    const ch = s.changes;
    for (let j = 0; j < ch.length; j++) {
      const t0 = ch[j][0], t1 = j + 1 < ch.length ? ch[j + 1][0] : vcd.end;
      const x0 = nameW + t0 * scale, x1 = nameW + t1 * scale, v = ch[j][1];
      if (s.width === 1) {
        const y = v === null ? ym : v ? yh : yl;
        const col = v === null ? "#ff8a75" : "#6fe39a";
        add("line", { x1: x0, y1: y, x2: x1, y2: y, stroke: col, "stroke-width": 1.5 });
        if (j + 1 < ch.length) {
          const vn = ch[j + 1][1];
          const yn = vn === null ? ym : vn ? yh : yl;
          add("line", { x1: x1, y1: y, x2: x1, y2: yn, stroke: col, "stroke-width": 1.5 });
        }
      } else {
        const e = Math.min(3, (x1 - x0) / 2);
        const col = v === null ? "#ff8a75" : "#7ec3ff";
        add("polygon", { points: `${x0},${ym} ${x0 + e},${yh} ${x1 - e},${yh} ${x1},${ym} ${x1 - e},${yl} ${x0 + e},${yl}`,
          fill: v === null ? "#46241f" : "#1f3347", stroke: col, "stroke-width": 1 });
        const label = fmtVal(v, s.width, radix);
        if (x1 - x0 > label.length * 7 + 6)
          add("text", { x: x0 + 5, y: ym + 4, fill: "#dce1e8", "font-size": 11 }, label);
      }
    }
  });
  el.replaceChildren(svg);
}
