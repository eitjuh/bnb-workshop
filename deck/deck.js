// Workshop deck: renders slides.md, runs live terminals through server.mjs, falls back to recordings.
const stage = document.getElementById("stage");
const state = { slides: [], i: 0, backupMode: false, health: null, notesWin: null, prompt: "" };

// ── Markdown (the small subset the slides use) ──────────────────────────────
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function inline(s) {
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(esc(c)) - 1}\u0000`);
  s = esc(s)
    .replace(/==(.+?)==/g, "<mark>$1</mark>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/\[(.+?)\]\((.+?)\)/g, '<a href="$2" target="_blank">$1</a>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, n) => `<code>${codes[n]}</code>`);
}

const KEYWORDS = /^(contract|is|function|returns?|external|public|private|internal|view|pure|memory|calldata|constructor|import|from|pragma|const|let|await|async|new|if|else|for|emit|event|mapping|address|uint256|bool|euint64|ebool|externalEuint64|bytes)$/;
function highlight(code) {
  const re = /(\/\/[^\n]*|#[^\n]*$)|("[^"\n]*"|'[^'\n]*')|\b(\d[\d_]*n?)\b|\b([A-Za-z_]\w*)\b/gm;
  let out = "", last = 0, m;
  while ((m = re.exec(code))) {
    out += esc(code.slice(last, m.index));
    const [t, c, s, n, w] = m;
    if (c) out += `<span class="tok-c">${esc(t)}</span>`;
    else if (s) out += `<span class="tok-s">${esc(t)}</span>`;
    else if (n) out += `<span class="tok-n">${esc(t)}</span>`;
    else if (KEYWORDS.test(w)) out += `<span class="tok-k">${esc(t)}</span>`;
    else if (/^(FHE|ERC7984|ERC7984ERC20Wrapper|ZamaBscConfig|IERC20|sdk|token)$/.test(w)) out += `<span class="tok-t">${esc(t)}</span>`;
    else out += esc(t);
    last = m.index + t.length;
  }
  return out + esc(code.slice(last));
}

function blocks(md) {
  const lines = md.split("\n");
  let html = "", i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^```/.test(line)) {
      const lang = line.slice(3).trim();
      const body = [];
      for (i++; i < lines.length && !/^```/.test(lines[i]); i++) body.push(lines[i]);
      i++;
      if (lang.startsWith("run:")) html += terminal(lang.slice(4), body.join("\n"));
      else html += `<pre><code>${highlight(body.join("\n"))}</code></pre>`;
      continue;
    }
    if (line.startsWith(":::cols")) {
      const body = [];
      for (i++; i < lines.length && lines[i].trim() !== ":::"; i++) body.push(lines[i]);
      i++;
      html += `<div class="cols">${body.join("\n").split(/^\|\|\|$/m).map((c) => `<div>${blocks(c)}</div>`).join("")}</div>`;
      continue;
    }
    if (/^#{1,2} /.test(line)) { const h = line.startsWith("## ") ? "h2" : "h1"; html += `<${h}>${inline(line.replace(/^#+ /, ""))}</${h}>`; i++; continue; }
    if (/^(- |\d+\. )/.test(line)) {
      const ordered = /^\d/.test(line);
      const items = [];
      for (; i < lines.length && /^(- |\d+\. )/.test(lines[i]); i++) items.push(`<li><span>${inline(lines[i].replace(/^(- |\d+\. )/, ""))}</span></li>`);
      html += ordered ? `<ol>${items.join("")}</ol>` : `<ul>${items.join("")}</ul>`;
      continue;
    }
    if (/^<div data-/.test(line)) { html += line; i++; continue; }
    if (line.trim() && !line.startsWith("<!--")) {
      const para = [];
      for (; i < lines.length && lines[i].trim() && !/^(```|#|- |\d+\. |:::|<)/.test(lines[i]); i++) para.push(lines[i]);
      html += `<p>${inline(para.join(" "))}</p>`;
      continue;
    }
    i++;
  }
  return html;
}

const slideTitle = (content) => content.match(/^#+ (.*)$/m)?.[1].replace(/==/g, "").trim() ?? "";

// Speaker notes live in notes.local.md (gitignored), one "=== <slide title>" block per slide.
function parseNotes(text) {
  const blocks = text.split(/^=== /m).slice(1);
  return new Map(blocks.map((b) => { const [title, ...body] = b.split("\n"); return [title.trim(), body.join("\n").trim()]; }));
}

function parse(md, notes) {
  return md.split(/^---$/m).map((raw) => {
    const meta = {};
    const m = raw.match(/<!--([^]*?)-->/);
    if (m) for (const kv of m[1].split(";")) { const [k, v] = kv.split(":").map((x) => x?.trim()); if (k && v) meta[k] = v; }
    const content = raw.replace(/<!--[^]*?-->/g, "").trim();
    return { layout: meta.layout ?? "content", section: meta.section ?? "", content, notes: notes.get(slideTitle(content)) ?? "" };
  });
}

// ── Terminals ────────────────────────────────────────────────────────────────
function terminal(task, cmd) {
  return `<div class="term" data-task="${task}">
    <div class="term-bar"><span class="term-cmd">${esc(cmd)}</span>${task === "guess" ? '<input class="term-input" type="text" maxlength="32" placeholder="your guess" spellcheck="false" autocomplete="off" aria-label="Your password guess">' : ""}
      <span class="term-tag" hidden></span><span class="term-status">Ready</span>
      <button class="secondary" data-act="replay" hidden>Play recorded run</button>
      <button data-act="run">Run</button></div>
    <div class="term-log"></div></div>`;
}

function classify(line) {
  if (/^▸ STEP|^⏺|^● /.test(line)) return "step";
  if (/^✓|\[PASS\]|Suite result: ok|ONCHAIN EXECUTION COMPLETE|Compiler run successful|^\s*⎿ .*passed/.test(line)) return "good";
  if (/^✗|\[FAIL|Error|error:|failed/i.test(line) && !/0 failed/.test(line)) return "bad";
  if (/^\s*(Compiling|Solc|No files changed|Chain \d+|Estimated|Paid|Transactions saved|Sensitive values|##)/.test(line)) return "dim";
  return "";
}

function appendLine(log, line) {
  const div = document.createElement("div");
  const cls = classify(line);
  if (cls) div.className = cls;
  div.innerHTML = esc(line).replace(/(https?:\/\/[^\s]+)/g, '<a href="$1" target="_blank">$1</a>');
  log.appendChild(div);
  log.scrollTop = log.scrollHeight;
}

function setStatus(term, text, cls = "") {
  const s = term.querySelector(".term-status");
  s.textContent = text;
  s.className = `term-status ${cls}`;
}

function runTerm(term) {
  if (term.dataset.busy) return;
  if (PLAY_RECORDED.has(term.dataset.task)) return playRecorded(term);
  if (state.backupMode) return replayTerm(term);
  const task = term.dataset.task;
  const log = term.querySelector(".term-log");
  const replayBtn = term.querySelector('[data-act="replay"]');
  log.innerHTML = "";
  term.querySelector(".term-tag").hidden = true;
  replayBtn.hidden = true;
  term.dataset.busy = "1";
  const t0 = Date.now();
  const timer = setInterval(() => setStatus(term, `Running · ${Math.round((Date.now() - t0) / 1000)} s`), 500);
  setStatus(term, "Running");
  const input = term.querySelector(".term-input");
  const es = new EventSource(`/api/run/${task}${input ? `?p=${encodeURIComponent(input.value)}` : ""}`);
  es.addEventListener("line", (e) => appendLine(log, JSON.parse(e.data).line));
  es.addEventListener("stall", () => { replayBtn.hidden = false; });
  es.addEventListener("end", (e) => {
    es.close(); clearInterval(timer); delete term.dataset.busy;
    const { code, ms } = JSON.parse(e.data);
    if (code === 0) { setStatus(term, `Done · ${(ms / 1000).toFixed(1)} s`, "ok"); onTaskDone(task); }
    else { setStatus(term, `Exit ${code}`, "err"); replayBtn.hidden = false; }
  });
  // Close at once: EventSource would reconnect by itself and re-hit /api/run, starting the task again.
  es.onerror = () => {
    es.close(); clearInterval(timer); delete term.dataset.busy;
    setStatus(term, "Connection lost · deck server stopped?", "err"); replayBtn.hidden = false;
  };
}

// Tasks the deck plays from their recording, even when you press Run. The AI run takes a minute
// and writes different code every time, so the stream shows a rehearsed run at its real speed.
// To record a new one: curl -N localhost:4321/api/run/ai (with the deck server running).
const PLAY_RECORDED = new Set(["ai"]);

async function playRecorded(term) {
  const task = term.dataset.task;
  const log = term.querySelector(".term-log");
  const r = await fetch(`/api/replay/${task}`).then((x) => x.json());
  if (r.missing) { setStatus(term, "No recording yet", "err"); return; }
  log.innerHTML = "";
  term.querySelector(".term-tag").hidden = true;
  term.querySelector('[data-act="replay"]').hidden = true;
  term.dataset.busy = "1";
  const t0 = Date.now();
  const timer = setInterval(() => setStatus(term, `Running · ${Math.round((Date.now() - t0) / 1000)} s`), 500);
  setStatus(term, "Running");
  for (const { t, line } of r.lines) {
    await new Promise((ok) => setTimeout(ok, Math.max(0, t - (Date.now() - t0)))); // real timing
    appendLine(log, line);
  }
  clearInterval(timer);
  delete term.dataset.busy;
  setStatus(term, `Done · ${((Date.now() - t0) / 1000).toFixed(1)} s`, "ok");
  onTaskDone(task);
}

async function replayTerm(term) {
  const task = term.dataset.task;
  const log = term.querySelector(".term-log");
  const tag = term.querySelector(".term-tag");
  term.querySelector('[data-act="replay"]').hidden = true;
  const r = await fetch(`/api/replay/${task}`).then((x) => x.json());
  if (r.missing) { setStatus(term, "No recording yet", "err"); return; }
  log.innerHTML = "";
  term.dataset.busy = "1";
  const when = new Date(r.recordedAt);
  tag.textContent = `Recorded run · ${when.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} ${when.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
  tag.hidden = false;
  setStatus(term, "Playing");
  let prev = 0;
  for (const { t, line } of r.lines) {
    await new Promise((ok) => setTimeout(ok, Math.min(t - prev, 1200) * 0.8));
    prev = t;
    appendLine(log, line);
  }
  delete term.dataset.busy;
  setStatus(term, "Done", "ok");
  onTaskDone(task);
}

function onTaskDone(task) {
  if (["deploy", "sdk", "vault-deploy"].includes(task)) { renderDeployment(); renderVaultCommand(); }
}

// ── Live data blocks ─────────────────────────────────────────────────────────
async function renderDeployment() {
  const els = document.querySelectorAll("[data-deployment]");
  if (!els.length) return;
  const [d, sdk] = await Promise.all([
    fetch("/api/deployment").then((r) => r.json()),
    fetch("/backup/sdk-result.json").then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);
  const x = "https://testnet.bscscan.com";
  const row = (label, href, text) => (href ? `<p><span>${label}</span><a href="${href}" target="_blank">${text}</a></p>` : "");
  // Show only what the deck has introduced by this slide: the tokens (Build), plus the transfer (dApp), or the vault (Vault).
  const html = (el) => {
    const section = el.closest(".slide")?.querySelector(".rail .label")?.textContent ?? "";
    return `<div class="deployment">
    ${row("hUSD · ERC-20", d.hUSD && `${x}/address/${d.hUSD}`, d.hUSD)}
    ${row("cHUSD · ERC-7984", d.cHUSD && `${x}/address/${d.cHUSD}`, d.cHUSD)}
    ${section === "Vault" ? row("CrackTheVault", d.vault && `${x}/address/${d.vault}`, d.vault) : ""}
    ${section === "dApp" ? row("Encrypted transfer", sdk?.transferTx && `${x}/tx/${sdk.transferTx}`, sdk?.transferTx) : ""}
    ${section === "dApp" ? row("Bob's balance", sdk?.bobHandle && `${x}/address/${sdk?.cHUSD}`, sdk?.bobHandle) : ""}
  </div>`;
  };
  els.forEach((el) => (el.innerHTML = d.cHUSD ? html(el) : "<p><em>Run the deploy first.</em></p>"));
}

// The audience version of the guess: commands with the live vault address.
async function renderVaultCommand() {
  const els = document.querySelectorAll("[data-vault-command]");
  if (!els.length) return;
  const d = await fetch("/api/deployment").then((r) => r.json());
  const vault = d.vault ?? "0x… (deploy the vault first)";
  els.forEach((el) => (el.innerHTML = `
    <ol>
      <li>Get test BNB for a fresh wallet: <a href="https://www.bnbchain.org/en/testnet-faucet" target="_blank">bnbchain.org/en/testnet-faucet</a></li>
      <li>Clone the workshop repo (link in the chat), then run:</li>
    </ol>
    <pre><code>cd sdk-demo && npm install
PRIVATE_KEY=0x… VAULT=${vault} \\
  npm run guess -- "your guess"</code></pre>
    <p>Your guess is encrypted on your laptop. Only you will see the result.</p>`));
}

// ── Navigation, scaling, notes ───────────────────────────────────────────────
function render() {
  stage.innerHTML = state.slides.map((s, n) => `
    <section class="slide ${s.layout}" data-n="${n}">
      <div class="rail"><div class="mark">Zama</div>${s.section ? `<div class="label">${esc(s.section)}</div>` : ""}<div class="dot"></div><div class="num">${String(n + 1).padStart(2, "0")}</div></div>
      <div class="body">${blocks(s.content)}</div>
    </section>`).join("");
  stage.querySelectorAll("[data-prompt]").forEach((el) => (el.outerHTML = `<div class="prompt">${esc(state.prompt)}</div>`));
  stage.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const term = btn.closest(".term");
    btn.dataset.act === "run" ? runTerm(term) : replayTerm(term);
  });
  renderDeployment(); renderVaultCommand();
  mountDapps();
  updateDots();
}

// The confidential-wallet dApp (dapp/ → deck/dapp/dapp.js), loaded only when its slide exists.
async function mountDapps() {
  const els = stage.querySelectorAll("[data-dapp]");
  if (!els.length) return;
  const [{ mountDapp }, config, deployment] = await Promise.all([
    import("./dapp/dapp.js"),
    fetch("/api/config").then((r) => r.json()),
    fetch("/api/deployment").then((r) => r.json()),
  ]);
  els.forEach((el) => mountDapp(el, { rpcUrl: config.rpcUrl, deployment, defaultRecipient: config.defaultRecipient }));
}

function go(n) {
  state.i = Math.max(0, Math.min(state.slides.length - 1, n));
  stage.querySelectorAll(".slide").forEach((el) => el.classList.toggle("active", Number(el.dataset.n) === state.i));
  history.replaceState(null, "", `#${state.i + 1}`);
  updateNotes();
}

function fit() {
  const s = Math.min(innerWidth / 1920, innerHeight / 1080);
  stage.style.transform = `translate(-50%, -50%) scale(${s})`;
}

function updateNotes() {
  const w = state.notesWin;
  if (!w || w.closed) return;
  const s = state.slides[state.i], next = state.slides[state.i + 1];
  const title = (x) => x?.content.match(/^#+ (.*)$/m)?.[1].replace(/==/g, "") ?? "";
  w.document.body.innerHTML = `<h3>${state.i + 1} / ${state.slides.length} · ${esc(title(s))}</h3>
    <pre>${esc(s.notes || "(no notes)")}</pre><p class="next">Next: ${esc(title(next) || "end")}</p>
    <p class="mode">${state.backupMode ? "BACKUP MODE: terminals play recordings" : "Live mode"}</p>`;
}

function openNotes() {
  state.notesWin = window.open("", "zama-notes", "width=760,height=640");
  state.notesWin.document.head.innerHTML = `<title>Speaker notes</title><style>body{font:22px/1.45 system-ui;padding:24px;background:#111;color:#eee}pre{white-space:pre-wrap;font:inherit}.next{color:#999}.mode{color:#ffd209}</style>`;
  updateNotes();
}

async function updateDots() {
  try { state.health = await fetch("/api/health").then((r) => r.json()); } catch { state.health = null; }
  const ok = state.health?.rpc && state.health?.relayer;
  stage.querySelectorAll(".rail .dot").forEach((d) => (d.className = `dot ${state.backupMode ? "backup" : ok ? "ok" : "bad"}`));
}

async function preflight() {
  const el = document.getElementById("preflight");
  if (!el.hidden) return (el.hidden = true);
  await updateDots();
  const h = state.health ?? {};
  const b = await fetch("/api/backups").then((r) => r.json());
  const d = await fetch("/api/deployment").then((r) => r.json());
  const mark = (v) => (v ? "✓" : "✗");
  el.textContent = [
    `${mark(h.rpc)} BSC testnet RPC   chain ${h.chainId ?? "?"} · block ${h.block ?? "?"}`,
    `${mark(h.relayer)} Zama relayer (testnet)`,
    `${mark(h.key)} PRIVATE_KEY in .env`,
    `${mark(h.balance > 0.05)} Deployer balance  ${h.balance?.toFixed(4) ?? "?"} tBNB`,
    `${mark(d.cHUSD)} Last deployment   ${d.cHUSD ?? "none"}`,
    ...["test", "deploy", "sdk", "ai", "ai-test"].map((t) => `${mark(b[t])} Recording "${t}"  ${b[t] ? new Date(b[t]).toLocaleString("en-GB") : "missing: run it once live"}`),
    "",
    state.backupMode ? "Mode: BACKUP (B to switch to live)" : "Mode: live (B to switch to backup)",
  ].join("\n");
  el.hidden = false;
}

addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.target.closest?.("input, textarea")) return; // typing in the dApp
  const term = stage.querySelector(".slide.active .term");
  switch (e.key) {
    case "ArrowRight": case "PageDown": case " ": e.preventDefault(); go(state.i + 1); break;
    case "ArrowLeft": case "PageUp": go(state.i - 1); break;
    case "Home": go(0); break;
    case "End": go(state.slides.length - 1); break;
    // A: jump to the appendix (backups and extras), and A again to jump back
    case "a": case "A": {
      const appendix = state.slides.findIndex((sl) => sl.section === "Appendix");
      if (appendix < 0) break;
      if (state.i < appendix) { state.returnTo = state.i; go(appendix); } else go(state.returnTo ?? appendix - 1);
      break;
    }
    case "Enter": if (term) runTerm(term); break;
    case "r": case "R": if (term) replayTerm(term); break;
    case "b": case "B": state.backupMode = !state.backupMode; updateDots(); updateNotes(); break;
    case "n": case "N": openNotes(); break;
    case "h": case "H": preflight(); break;
    case "f": case "F": document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); break;
    case "?": document.getElementById("help").hidden ^= 1; break;
  }
});
addEventListener("resize", fit);
setInterval(updateDots, 30_000);

const [md, prompt, notes] = await Promise.all([
  fetch("slides.md").then((r) => r.text()),
  fetch("ai-prompt.md").then((r) => r.text()),
  fetch("notes.local.md").then((r) => (r.ok ? r.text() : "")), // absent in a public clone
]);
state.prompt = prompt.trim();
state.slides = parse(md, parseNotes(notes));
render();
fit();
go((parseInt(location.hash.slice(1)) || 1) - 1);

// Hot reload: the server says "reload" when a deck file changes, or sends a new boot id after a
// restart. Wait for running terminals first, so a live run on screen is never cut off.
const live = new EventSource("/api/live-reload");
let boot = null;
function reloadWhenIdle() {
  if (stage.querySelector(".term[data-busy]")) return setTimeout(reloadWhenIdle, 500);
  location.reload();
}
live.addEventListener("hello", (e) => { if (boot && boot !== e.data) reloadWhenIdle(); boot = e.data; });
live.addEventListener("reload", reloadWhenIdle);

// Rehearsal hook: ?autorun=run|replay runs the terminal on the opening slide (used for screenshots).
const auto = new URLSearchParams(location.search).get("autorun");
const autoTerm = stage.querySelector(".slide.active .term");
if (auto && autoTerm) auto === "replay" ? replayTerm(autoTerm) : runTerm(autoTerm);

// The guess terminal: Enter in its number box runs the guess.
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.classList?.contains("term-input")) runTerm(e.target.closest(".term"));
});
