// leeda's web page: edit a design, run leeda's subcommands through web/serve.py, show the results.
"use strict";

const $ = (id) => document.getElementById(id);
const ed = $("editor"), gutter = $("gutter");
let examples = [], current = null, vcd = null, scale = 4, busy = false;

// ---- editor ----

function lines() { return ed.value.split("\n").length; }

function renderGutter(bad) {
  const n = lines();
  let s = "";
  for (let i = 1; i <= n; i++) s += (bad && bad.has(i) ? `<span class="bad">${i}</span>` : i) + "\n";
  gutter.innerHTML = s;
  gutter.scrollTop = ed.scrollTop;
}

ed.addEventListener("input", () => { renderGutter(); save(); refreshSelects(); });
ed.addEventListener("scroll", () => { gutter.scrollTop = ed.scrollTop; });
ed.addEventListener("keydown", (e) => {
  if (e.key === "Tab") {
    e.preventDefault();
    const a = ed.selectionStart;
    ed.setRangeText("  ", a, ed.selectionEnd, "end");
    ed.dispatchEvent(new Event("input"));
  } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    runCmd("sim");
  } else if (e.key === "Enter") {
    // keep the indentation of the line
    const a = ed.selectionStart;
    const start = ed.value.lastIndexOf("\n", a - 1) + 1;
    const indent = ed.value.slice(start).match(/^ */)[0];
    e.preventDefault();
    ed.setRangeText("\n" + indent, a, ed.selectionEnd, "end");
    ed.dispatchEvent(new Event("input"));
  }
});

function gotoLine(n, col) {
  const ls = ed.value.split("\n");
  let pos = 0;
  for (let i = 0; i < n - 1 && i < ls.length; i++) pos += ls[i].length + 1;
  pos += Math.max(0, (col || 1) - 1);
  ed.focus();
  ed.setSelectionRange(pos, pos);
  ed.scrollTop = Math.max(0, (n - 5) * 13 * 1.45);
}

// ---- designs: examples, kept edits ----

function key(name) { return "leeda:" + name; }
function save() { if (current) localStorage.setItem(key(current.name), ed.value); }

function load(name) {
  current = examples.find((x) => x.name === name) || examples[0];
  ed.value = localStorage.getItem(key(current.name)) ?? current.text;
  $("fileName").textContent = current.name + ".lee";
  $("example").value = current.name;
  localStorage.setItem("leeda:current", current.name);
  renderGutter();
  refreshSelects();
  clearResults();
}

/** The `def NAME : Module` / `def NAME : Test` declarations of the source. */
function decls(kind) {
  const re = new RegExp("^def\\s+([A-Za-z_][A-Za-z0-9_']*)\\s*:\\s*" + kind + "\\b", "gm");
  return [...ed.value.matchAll(re)].map((m) => m[1]);
}

function fillSelect(sel, items, allLabel) {
  const old = sel.value;
  sel.replaceChildren(...[[allLabel, ""], ...items.map((x) => [x, x])].map(([t, v]) => {
    const o = document.createElement("option");
    o.textContent = t; o.value = v; return o;
  }));
  if (items.includes(old)) sel.value = old;
}

function refreshSelects() {
  const mods = decls("Module"), tests = decls("Test");
  fillSelect($("test"), tests, tests.length > 1 ? "全部測試" : tests.length ? "測試" : "（沒有測試）");
  fillSelect($("top"), mods, mods.length > 1 ? "頂層：自動" : "頂層");
}

$("example").addEventListener("change", () => { save(); load($("example").value); });
$("revert").addEventListener("click", () => {
  if (!confirm("把 " + current.name + ".lee 還原成範例原文？（目前的修改會不見）")) return;
  localStorage.removeItem(key(current.name));
  load(current.name);
});
$("download").addEventListener("click", () => downloadText(current.name + ".lee", ed.value));

// ---- results ----

function showTab(t) {
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("cur", b.dataset.tab === t));
  document.querySelectorAll(".tab").forEach((d) => d.classList.toggle("hidden", d.id !== "tab-" + t));
  if (t === "wave") redrawWave();
}
document.querySelectorAll("#tabs button").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));

function mark(tab, on) { document.querySelector(`#tabs button[data-tab=${tab}]`).classList.toggle("has", on); }

function clearResults() {
  for (const id of ["argv", "out", "err", "verilog", "netlist", "fpga", "asic"]) $(id).textContent = "";
  $("netstats").replaceChildren(); $("fpgastats").replaceChildren(); $("asicstats").replaceChildren();
  $("files").replaceChildren();
  $("wave").replaceChildren(); $("waveInfo").textContent = "";
  ["wave", "verilog", "netlist", "fpga", "asic"].forEach((t) => mark(t, false));
  vcd = null;
  banner(null);
}

function banner(kind, text) {
  const b = $("banner");
  b.className = kind ? kind : "hidden";
  b.textContent = text || "";
}

function escapeHtml(s) { return s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]); }

/** Errors as `name.lee:LINE:COL: …`, with the locations clickable. */
function showErr(text) {
  const bad = new Set();
  const name = current.name + ".lee";
  const re = new RegExp("(" + name.replace(/\./g, "\\.") + "):(\\d+):(\\d+)", "g");
  $("err").innerHTML = escapeHtml(text).replace(re, (m, f, l, c) => {
    bad.add(parseInt(l, 10));
    return `<span class="loc" data-l="${l}" data-c="${c}">${m}</span>`;
  });
  $("err").querySelectorAll(".loc").forEach((s) => s.addEventListener("click", () => gotoLine(+s.dataset.l, +s.dataset.c)));
  renderGutter(bad);
}

function downloadText(name, text) { downloadBlob(name, new Blob([text], { type: "text/plain" })); }
function downloadBlob(name, blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function fileLinks(files) {
  const box = $("files");
  box.replaceChildren();
  for (const [name, body] of Object.entries(files)) {
    const a = document.createElement("a");
    a.href = "#";
    a.textContent = "⬇ " + name;
    a.addEventListener("click", (e) => {
      e.preventDefault();
      if (body.startsWith("base64:")) {
        const bin = Uint8Array.from(atob(body.slice(7)), (c) => c.charCodeAt(0));
        downloadBlob(current.name + "-" + name, new Blob([bin]));
      } else downloadText(current.name + "-" + name, body);
    });
    box.appendChild(a);
  }
}

function table(el, head, rows) {
  const t = document.createElement("table");
  t.className = "stats";
  const tr = (cells, th) => {
    const r = document.createElement("tr");
    cells.forEach((c, i) => { const d = document.createElement(th || i === 0 ? "th" : "td"); d.textContent = c; r.appendChild(d); });
    t.appendChild(r);
  };
  if (head) tr(head, true);
  rows.forEach((r) => tr(r));
  el.replaceChildren(t);
}

/** Cell counts of a yosys JSON netlist. */
function cellCounts(json) {
  try {
    const mods = JSON.parse(json).modules;
    const counts = {};
    for (const m of Object.values(mods))
      for (const c of Object.values(m.cells || {})) counts[c.type] = (counts[c.type] || 0) + 1;
    return Object.entries(counts).sort();
  } catch (e) { return []; }
}

function redrawWave() {
  if (!vcd) return;
  drawWave($("wave"), vcd, scale, parseInt($("radix").value, 10));
  $("waveInfo").textContent = `${vcd.signals.length} 個訊號，0–${vcd.end} ns`;
}
$("zoomIn").addEventListener("click", () => { scale *= 2; redrawWave(); });
$("zoomOut").addEventListener("click", () => { scale = Math.max(0.01, scale / 2); redrawWave(); });
$("zoomFit").addEventListener("click", () => { fitWave(); redrawWave(); });
$("radix").addEventListener("change", redrawWave);
function fitWave() { if (vcd) scale = Math.max(0.01, ($("wave").clientWidth - 160) / Math.max(1, vcd.end)); }

// ---- running ----

const LABELS = { check: "檢查", sim: "模擬", verilog: "Verilog", synth: "合成", gatesim: "閘級模擬", equiv: "等價證明", fpga: "FPGA 流程", asic: "ASIC 對映", formal: "形式驗證" };

function opts(cmd) {
  const [device, pkg] = $("device").value.split("/");
  return { test: $("test").value, top: $("top").value, arch: $("arch").value,
           device: cmd === "fpga" ? device : "", package: cmd === "fpga" ? pkg : "" };
}

async function runCmd(cmd) {
  if (busy) return;
  busy = true;
  document.querySelectorAll("header button").forEach((b) => (b.disabled = true));
  save();
  clearResults();
  banner("run", LABELS[cmd] + "中…（第一次執行要編譯，約十幾秒）");
  $("status").textContent = "";
  const t0 = performance.now();
  try {
    const r = await fetch("api/run", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cmd, name: current.name, source: ed.value, opts: opts(cmd) }),
    });
    const res = await r.json();
    if (!r.ok) throw new Error(res.error || r.statusText);
    show(cmd, res);
  } catch (e) {
    banner("fail", "無法執行：" + e.message + "（leeda serve 還在跑嗎？）");
  } finally {
    busy = false;
    document.querySelectorAll("header button").forEach((b) => (b.disabled = false));
    $("status").textContent = ((performance.now() - t0) / 1000).toFixed(1) + " s";
  }
}

function show(cmd, res) {
  $("argv").textContent = "$ " + res.argv.join(" ");
  $("out").textContent = res.out;
  showErr(res.err);
  const ok = res.code === 0;
  const outLines = res.out.trim().split("\n");
  // the summary: the last line, except for asic (cells and area come first)
  const lastLine = ((cmd === "asic" ? outLines[0] : outLines.pop()) || "").slice(0, 160);
  banner(ok ? "pass" : "fail", (ok ? "✔ " : "✘ ") + LABELS[cmd] + (ok ? "成功" : res.code === 3 ? "：不確定" : "失敗") +
    (lastLine ? " — " + lastLine : ""));
  const f = res.files || {};
  fileLinks(f);
  let tab = "out";
  if (f["wave.vcd"]) {
    vcd = parseVcd(f["wave.vcd"]);
    mark("wave", true);
    if (ok) { tab = "wave"; }
  }
  if (f["design.v"]) { $("verilog").textContent = f["design.v"]; mark("verilog", true); if (ok) tab = "verilog"; }
  if (f["netlist.json"]) {
    table($("netstats"), ["元件", "數量"], cellCounts(f["netlist.json"]));
    $("netlist").textContent = f["netlist.v"] || "";
    mark("netlist", true);
    if (ok) tab = "netlist";
  }
  if (f["ice40.json"]) {
    table($("fpgastats"), ["元件", "數量"], cellCounts(f["ice40.json"]));
    $("fpga").textContent = res.out;
    mark("fpga", true);
    if (ok) tab = "fpga";
  }
  if (f["sky130.v"]) {
    // leeda asic prints "  CELL  COUNT" lines after the summary
    const rows = res.out.split("\n").map((l) => l.trim().split(/\s+/)).filter((p) => p.length === 2 && /^\d+$/.test(p[1]));
    table($("asicstats"), ["元件", "數量"], rows);
    // the summary line and the timing report (the lines that are not cell counts)
    const report = res.out.split("\n").filter((l) => !/^\s+\S+\s+\d+$/.test(l)).join("\n");
    $("asic").textContent = report + "\n" + f["sky130.v"];
    mark("asic", true);
    if (ok) tab = "asic";
  }
  showTab(tab);
  if (tab === "wave") { fitWave(); redrawWave(); }
}

for (const cmd of ["check", "sim", "verilog", "synth", "gatesim", "equiv", "fpga", "asic", "formal"])
  $("cmd" + cmd[0].toUpperCase() + cmd.slice(1)).addEventListener("click", () => runCmd(cmd));

// ---- start ----

(async function start() {
  try {
    examples = await (await fetch("api/examples")).json();
  } catch (e) {
    banner("fail", "讀不到範例：請用 `leeda serve` 開這一頁");
    return;
  }
  $("example").replaceChildren(...examples.map((x) => {
    const o = document.createElement("option");
    o.value = x.name; o.textContent = x.name + ".lee"; return o;
  }));
  load(localStorage.getItem("leeda:current") || "counter");
})();
