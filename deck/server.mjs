// Workshop deck server: serves the slides and runs demo commands, streaming output to the slide.
// No dependencies. Start with: node deck/server.mjs   (then open http://localhost:4321)
// Hot reload: open decks reload when a slide file changes. To also restart the server when
// server.mjs or .env changes, start it with: npm run deck   (node --watch, see package.json)
//
// Every successful live run is recorded to deck/backup/<task>.jsonl. If a live run fails or
// stalls during the workshop, the deck replays that recording instead (key: R, or B for all).
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, statSync, readdirSync, rmSync, watch } from "node:fs";
import { join, extname, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRedactor, protectProcessOutput, readDotEnv, SECRET_NAME } from "../shared/redact.mjs";

const DECK = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(DECK, "..");
const CONTRACTS = join(ROOT, "contracts");
const SDK = join(ROOT, "sdk-demo");
const BACKUP = join(DECK, "backup");
const PORT = Number(process.env.PORT ?? 4321);

// ── .env (root) ──────────────────────────────────────────────────────────────
const dotenv = readDotEnv();
for (const [name, value] of Object.entries(dotenv)) if (!(name in process.env)) process.env[name] = value;
const RPC = process.env.BSC_TESTNET_RPC_URL ?? process.env.BNB_SMART_CHAIN_RPC_URL ?? "https://bsc-testnet.bnbchain.org";
process.env.BSC_TESTNET_RPC_URL = RPC;
// The browser (and MetaMask's "add network" prompt, which shows the URL) gets a public RPC,
// never the private one from .env with its API key
const PUBLIC_RPC = "https://bsc-testnet.bnbchain.org";

// ── Redaction: nothing private reaches the screen ───────────────────────────
// Every line a task prints passes through a redactor (shared/redact.mjs) before it is shown or
// recorded, and so does every line a recording replays. The server's own console output, error
// responses and crashes are redacted too. It hides every secret in .env and the environment, the
// private RPC URL and its parts, local paths, and the user's login, name, email and machine name.
const redactAll = createRedactor();
protectProcessOutput(redactAll);
// guess prints the player's guess. A right guess is the password, and showing it is the game.
const redactorFor = (task) => (task === "guess" ? createRedactor({ keep: ["VAULT_PASSWORD"] }) : createRedactor());
const stripContracts = (line) => line.split(CONTRACTS + "/").join("");

// Secrets go only to the tasks that need them: the AI run and the tests never see them.
const SECRET_ENV = new Set(["PRIVATE_KEY", "BSC_TESTNET_RPC_URL", "BNB_SMART_CHAIN_RPC_URL", "VAULT_PASSWORD",
  ...Object.keys(dotenv).filter((name) => SECRET_NAME.test(name))]);
const CHAIN = ["PRIVATE_KEY", "BSC_TESTNET_RPC_URL"];

// Read on every run, so an edited prompt is used without a restart
const aiPrompt = () => readFileSync(join(DECK, "ai-prompt.md"), "utf8").trim();

// ── Tasks the slides can run ────────────────────────────────────────────────
const TASKS = {
  inspect: { cwd: ROOT, cmd: "sh", args: [join(DECK, "live/inspect.sh")], stallMs: 60_000 },
  transfer: { cwd: CONTRACTS, cmd: "forge", args: ["test", "--match-test", "test_confidentialTransfer", "-vv"], stallMs: 60_000 },
  overdraft: { cwd: CONTRACTS, cmd: "forge", args: ["test", "--match-test", "test_transferAboveBalanceMovesZero", "-vv"], stallMs: 60_000 },
  peek: { cwd: ROOT, cmd: "sh", args: [join(DECK, "live/peek.sh")], secrets: ["BSC_TESTNET_RPC_URL"], stallMs: 60_000 },
  deploy: {
    cwd: CONTRACTS,
    cmd: "forge",
    // Pin a legacy gas price: forge's EIP-1559 estimate on BSC testnet can come back as 1 wei, and that never gets mined.
    args: ["script", "script/Deploy.s.sol", "--rpc-url", "bsc_testnet", "--broadcast", "--slow", "--legacy", "--with-gas-price", "1000000000"],
    secrets: CHAIN,
    stallMs: 90_000,
    after: saveDeployment,
  },
  "vault-test": { cwd: CONTRACTS, cmd: "forge", args: ["test", "--match-contract", "CrackTheVault", "-vv"], stallMs: 60_000 },
  "vault-deploy": {
    cwd: CONTRACTS,
    // Deploy and fill the vault, then encrypt VAULT_PASSWORD (from .env) and set it. No shell input from the browser.
    cmd: "sh",
    args: ["-c", "forge script script/DeployVault.s.sol --rpc-url bsc_testnet --broadcast --slow --legacy --with-gas-price 1000000000 && ../sdk-demo/node_modules/.bin/tsx ../sdk-demo/src/set-password.ts"],
    env: () => ({ CHUSD: readJson(join(BACKUP, "deployment.json"))?.cHUSD ?? "" }),
    secrets: [...CHAIN, "VAULT_PASSWORD"],
    stallMs: 120_000,
    after: saveVault,
  },
  guess: {
    cwd: SDK,
    cmd: join(SDK, "node_modules/.bin/tsx"),
    // The guess comes from the slide's text box: /api/run/guess?p=open%20sesame (passed as one argv entry, no shell)
    args: (url) => ["src/guess.ts", (url.searchParams.get("p") ?? "").slice(0, 32) || "password"],
    secrets: CHAIN,
    stallMs: 120_000,
  },
  sdk: { cwd: SDK, cmd: join(SDK, "node_modules/.bin/tsx"), args: ["src/demo.ts"], secrets: CHAIN, stallMs: 180_000 },
  ai: {
    cwd: CONTRACTS,
    cmd: "claude",
    args: () => [
      "-p", aiPrompt(),
      "--output-format", "stream-json", "--verbose",
      "--permission-mode", "acceptEdits",
      // Keep the run on the allowed path, so no refused command shows up on stage
      "--append-system-prompt", "Change files only with the Write and Edit tools. The only shell commands you can run are forge build, forge test, ls, cat and find; any other command is refused. Never read .env files. Use paths relative to the current folder.",
      // No secrets in its environment (see SECRET_ENV). Also keep it out of .env and of forge's
      // cache/ and broadcast/, where forge stores the RPC URL.
      "--disallowedTools",
      `Read(/${ROOT}/.env*)`, `Read(/${CONTRACTS}/cache/**)`, `Read(/${CONTRACTS}/broadcast/**)`,
      ...[".env", "../.env", `${ROOT}/.env`, "cache", "./cache", "broadcast", "./broadcast", `${CONTRACTS}/cache`, `${CONTRACTS}/broadcast`]
        .flatMap((p) => [`Bash(cat ${p}:*)`, `Bash(find ${p}:*)`, `Bash(ls ${p}:*)`]),
      "--allowedTools", "Read,Write,Edit,Glob,Grep,Skill,Bash(forge build:*),Bash(forge test:*),Bash(ls:*),Bash(cat:*),Bash(find:*)",
    ],
    stallMs: 120_000,
    before: resetAi,
    after: saveAiBackup, // the recording and the files the next slide tests always match
    format: formatClaudeEvent,
  },
  "ai-test": { cwd: CONTRACTS, cmd: "forge", args: ["test", "--match-path", "test/ConfidentialPayroll.t.sol", "-vv"], stallMs: 60_000 },
};

function resetAi() {
  // Sources and their build output: stale artifacts make forge print a warning on the next deploy.
  for (const f of ["src/ConfidentialPayroll.sol", "test/ConfidentialPayroll.t.sol", "out/ConfidentialPayroll.sol", "out/ConfidentialPayroll.t.sol"]) {
    rmSync(join(CONTRACTS, f), { force: true, recursive: true });
  }
}

// After a successful run, keep what Claude wrote: replaying the recording restores these files,
// so "Check the AI's work" tests the same contract the audience watched being written.
function saveAiBackup() {
  for (const [from, to] of [["src/ConfidentialPayroll.sol", "ConfidentialPayroll.sol"], ["test/ConfidentialPayroll.t.sol", "ConfidentialPayroll.t.sol"]]) {
    if (existsSync(join(CONTRACTS, from))) writeFileSync(join(DECK, "ai-backup", to), readFileSync(join(CONTRACTS, from)));
  }
}

// The plan-B files live in deck/ai-backup, outside contracts/, so the live AI run can't read them.
function restoreAiBackup() {
  writeFileSync(join(CONTRACTS, "src/ConfidentialPayroll.sol"), readFileSync(join(DECK, "ai-backup/ConfidentialPayroll.sol")));
  writeFileSync(join(CONTRACTS, "test/ConfidentialPayroll.t.sol"), readFileSync(join(DECK, "ai-backup/ConfidentialPayroll.t.sol")));
}

function saveVault() {
  const run = join(CONTRACTS, "broadcast/DeployVault.s.sol/97/run-latest.json");
  const file = join(BACKUP, "deployment.json");
  const dep = readJson(file);
  if (!existsSync(run) || !dep) return;
  const j = JSON.parse(readFileSync(run, "utf8"));
  const vault = j.transactions.find((t) => t.transactionType === "CREATE" && t.contractName === "CrackTheVault");
  dep.vault = vault?.contractAddress;
  dep.vaultTxs = j.transactions.map((t) => ({ name: t.contractName ?? t.function, hash: t.hash }));
  writeFileSync(file, JSON.stringify(dep, null, 2));
}

function saveDeployment() {
  const run = join(CONTRACTS, "broadcast/Deploy.s.sol/97/run-latest.json");
  if (!existsSync(run)) return;
  const j = JSON.parse(readFileSync(run, "utf8"));
  const created = j.transactions.filter((t) => t.transactionType === "CREATE");
  const by = (name) => created.find((t) => t.contractName === name);
  const out = {
    chainId: 97,
    at: new Date().toISOString(),
    deployer: created[0]?.transaction?.from,
    hUSD: by("HackUSD")?.contractAddress,
    cHUSD: by("ConfidentialHackUSD")?.contractAddress,
    txs: j.transactions.map((t) => ({ name: t.contractName ?? t.function, hash: t.hash })),
  };
  writeFileSync(join(BACKUP, "deployment.json"), JSON.stringify(out, null, 2));
}

// Turn Claude Code's stream-json events into short, readable lines.
function formatClaudeEvent(raw) {
  let e;
  try { e = JSON.parse(raw); } catch { return [raw]; }
  const lines = [];
  if (e.type === "system" && e.subtype === "init") lines.push(`● Claude Code · ${e.model ?? ""}`);
  if (e.type === "assistant") {
    for (const c of e.message?.content ?? []) {
      if (c.type === "text" && c.text.trim()) lines.push(...c.text.trim().replace(/\*\*/g, "").split("\n").map((l) => `  ${l}`));
      if (c.type === "tool_use") {
        const i = c.input ?? {};
        const target = i.file_path?.replace(CONTRACTS + "/", "") ?? i.command ?? i.pattern ?? i.skill ?? "";
        const short = String(target).split("\n")[0];
        lines.push(`⏺ ${c.name}(${short.length > 80 ? short.slice(0, 77) + "…" : short})`);
      }
    }
  }
  if (e.type === "user") {
    for (const c of e.message?.content ?? []) {
      if (c.type === "tool_result") {
        const text = Array.isArray(c.content) ? c.content.map((x) => x.text ?? "").join("\n") : String(c.content ?? "");
        const pass = text.match(/Suite result:.*|\d+ tests? passed.*|Compiler run successful!?/g);
        if (pass) lines.push(...pass.map((l) => `  ⎿ ${l}`));
        else if (c.is_error) lines.push(`  ⎿ error: ${text.split("\n")[0].slice(0, 140)}`);
      }
    }
  }
  if (e.type === "result") lines.push(`✓ Done in ${Math.round((e.duration_ms ?? 0) / 1000)} s`);
  return lines;
}

// ── Hot reload ───────────────────────────────────────────────────────────────
// Open decks keep a connection here. When a deck file changes, they get "reload" and reload the
// page once no terminal is running. BOOT changes on every server start, so a deck that reconnects
// after a restart (npm run deck restarts on server.mjs or .env changes) reloads too.
const BOOT = String(Date.now());
const reloadClients = new Set();
function liveReload(req, res) {
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" });
  res.write(`event: hello\ndata: ${BOOT}\n\n`);
  reloadClients.add(res);
  const ping = setInterval(() => res.write(": ping\n\n"), 15_000);
  req.on("close", () => { clearInterval(ping); reloadClients.delete(res); });
}
const WATCHED = /\.(md|css|js|html|svg|png|woff2)$/;
const IGNORED = /^(backup|ai-backup|guide|live)\//;
let reloadTimer;
watch(DECK, { recursive: true }, (_, file) => {
  if (!file || !WATCHED.test(file) || IGNORED.test(file)) return;
  clearTimeout(reloadTimer); // editors write in bursts: send one reload
  reloadTimer = setTimeout(() => {
    console.log(`↻ ${file} changed: reloading ${reloadClients.size} open deck(s)`);
    for (const res of reloadClients) res.write("event: reload\ndata: {}\n\n");
  }, 200);
});

// Start clean: the payroll contract only appears once the AI segment (or its replay) runs.
resetAi();

// ── HTTP ─────────────────────────────────────────────────────────────────────
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".md": "text/markdown", ".json": "application/json", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".png": "image/png" };

let running = null; // one live task at a time
let runningChild = null;
// When the server stops, stop its task too, so an orphaned claude doesn't keep writing files.
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { runningChild?.kill("SIGTERM"); process.exit(0); });

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname.startsWith("/api/run/")) return runTask(url.pathname.slice(9), url, req, res);
    if (url.pathname.startsWith("/api/replay/")) return replay(url.pathname.slice(12), res);
    if (url.pathname === "/api/live-reload") return liveReload(req, res);
    if (url.pathname === "/api/health") return json(res, await health());
    if (url.pathname === "/api/deployment") return json(res, readJson(join(BACKUP, "deployment.json")) ?? {});
    if (url.pathname === "/api/backups") return json(res, backupsInfo());
    if (url.pathname === "/api/config") return json(res, { rpcUrl: PUBLIC_RPC, defaultRecipient: readJson(join(BACKUP, "sdk-result.json"))?.bob ?? "" });
    return serveStatic(url.pathname, res);
  } catch (err) {
    res.writeHead(500).end(redactAll(String(err)));
  }
}).listen(PORT, "127.0.0.1", () => {
  console.log(`Deck on http://localhost:${PORT}  (${RPC === PUBLIC_RPC ? "public RPC" : "private RPC from .env"})`);
});

function serveStatic(path, res) {
  const file = join(DECK, path === "/" ? "index.html" : decodeURIComponent(path));
  if (!file.startsWith(DECK) || !existsSync(file) || statSync(file).isDirectory()) return res.writeHead(404).end("not found");
  res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
  res.end(readFileSync(file));
}

const json = (res, body) => {
  res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
};
const readJson = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null);

function sse(res) {
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
  return (event, data) => { if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); };
}

function runTask(name, url, req, res) {
  const task = TASKS[name];
  if (!task) return res.writeHead(404).end("unknown task");
  const send = sse(res);
  if (running) {
    send("line", { line: `✗ "${running}" is still running` });
    send("end", { code: 1 });
    return res.end();
  }
  running = name;
  task.before?.();
  const started = Date.now();
  const recorded = [];
  const redact = redactorFor(name);
  let last = Date.now();
  const emit = (raw) => {
    const line = redact(stripContracts(raw));
    last = Date.now();
    recorded.push({ t: last - started, line });
    send("line", { line });
  };

  const args = typeof task.args === "function" ? task.args(url) : task.args;
  const env = { ...process.env, ...(task.env?.() ?? {}), FORCE_COLOR: "0", NO_COLOR: "1" };
  for (const key of SECRET_ENV) if (!task.secrets?.includes(key)) delete env[key];
  const child = spawn(task.cmd, args, { cwd: task.cwd, stdio: ["ignore", "pipe", "pipe"], env });
  runningChild = child;
  let buf = { out: "", err: "" };
  const onData = (key) => (chunk) => {
    buf[key] += chunk.toString();
    const parts = buf[key].split(/\r?\n/);
    buf[key] = parts.pop();
    for (const p of parts) {
      const clean = p.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "");
      if (!clean.trim()) continue;
      for (const l of task.format ? task.format(clean) : [clean]) emit(l);
    }
  };
  child.stdout.on("data", onData("out"));
  child.stderr.on("data", onData("err"));

  // The SSE comment is a heartbeat: it keeps the stream from looking idle while Claude thinks.
  const watchdog = setInterval(() => {
    if (!res.writableEnded) res.write(": ping\n\n");
    if (Date.now() - last > task.stallMs) send("stall", { seconds: Math.round((Date.now() - last) / 1000) });
  }, 5_000);

  let finished = false; // a failed spawn can emit both "error" and "close"
  const finish = (code) => {
    if (finished) return;
    finished = true;
    clearInterval(watchdog);
    running = null;
    runningChild = null;
    if (code === 0) {
      try { task.after?.(); } catch (e) { emit(`(could not save deployment: ${e.message})`); }
      writeFileSync(join(BACKUP, `${name}.jsonl`), recorded.map((r) => JSON.stringify(r)).join("\n"));
    }
    send("end", { code, ms: Date.now() - started });
    res.end();
  };
  child.on("error", (e) => { emit(`✗ ${e.message}`); finish(127); });
  child.on("close", (code) => finish(code ?? 1));
  req.on("close", () => { if (running === name && child.exitCode === null) child.kill("SIGTERM"); });
}

function replay(name, res) {
  const file = join(BACKUP, `${name}.jsonl`);
  if (!existsSync(file)) return json(res, { lines: [], missing: true });
  if (name === "ai") restoreAiBackup(); // the follow-up "ai-test" step then finds the contract
  const redact = redactorFor(name);
  const lines = readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l))
    .map((r) => ({ ...r, line: redact(stripContracts(r.line)) }));
  return json(res, { lines, recordedAt: statSync(file).mtime.toISOString() });
}

function backupsInfo() {
  const out = {};
  for (const f of readdirSync(BACKUP)) {
    if (f.endsWith(".jsonl")) out[f.replace(".jsonl", "")] = statSync(join(BACKUP, f)).mtime.toISOString();
  }
  return out;
}

async function health() {
  const rpc = async (method, params = []) => {
    const r = await fetch(RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(5_000),
    });
    return (await r.json()).result;
  };
  const out = { rpc: false, chainId: null, block: null, balance: null, relayer: false, key: Boolean(process.env.PRIVATE_KEY) };
  try {
    out.chainId = parseInt(await rpc("eth_chainId"), 16);
    out.block = parseInt(await rpc("eth_blockNumber"), 16);
    out.rpc = out.chainId === 97;
    const dep = readJson(join(BACKUP, "deployment.json"));
    const who = dep?.deployer ?? process.env.DEPLOYER_ADDRESS;
    if (who) out.balance = Number(BigInt(await rpc("eth_getBalance", [who, "latest"]))) / 1e18;
  } catch {}
  try {
    const r = await fetch("https://relayer.testnet.zama.org/v2/keyurl", { signal: AbortSignal.timeout(5_000) });
    out.relayer = r.ok;
  } catch {}
  return out;
}
