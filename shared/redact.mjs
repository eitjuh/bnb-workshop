// Hides secrets and personal details in text before it reaches a screen, a log or a recording.
// Used by the deck server (deck/server.mjs) and the SDK scripts (sdk-demo/src/safe-output.ts).
// No dependencies.
//
// It hides:
// - the value of every secret-looking variable in .env and in the environment (private key with
//   and without 0x, passwords, tokens, API keys);
// - the private RPC URL, and also its host, its API key segment and its query values on their own;
// - local paths (the repo becomes ".", the home folder "~");
// - the login name, full name, git name and email, and machine name.
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir, hostname, userInfo } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const SECRET_NAME = /KEY|SECRET|TOKEN|PASSWORD|PASSPHRASE|MNEMONIC|SEED|PRIVATE|RPC|API/i;
const RPC_NAME = /RPC/i;
const PUBLIC_HOSTS = new Set(["bsc-testnet.bnbchain.org", "data-seed-prebsc-1-s1.bnbchain.org", "data-seed-prebsc-2-s1.bnbchain.org"]);

/** The root .env as an object. Does not change process.env. */
export function readDotEnv() {
  const out = {};
  const file = join(ROOT, ".env");
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

const sh = (cmd, args) => {
  try {
    return execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 2000 }).trim();
  } catch {
    return "";
  }
};

let identityCache;
/** [text, label] pairs for the user's login, names, email and machine. Read once per process. */
function identity() {
  if (identityCache) return identityCache;
  const pairs = [];
  const user = userInfo().username;
  const names = new Set();
  names.add(sh("id", ["-F"])); // macOS full name
  names.add((sh("getent", ["passwd", user]).split(":")[4] ?? "").split(",")[0]); // Linux full name
  names.add(sh("git", ["config", "--get", "user.name"]));
  for (const name of names) {
    if (!name || name.length < 3) continue;
    pairs.push([name, "<name>"]);
    for (const part of name.split(/\s+/)) if (part.length >= 3) pairs.push([part, "<name>"]);
  }
  const email = sh("git", ["config", "--get", "user.email"]);
  if (email.includes("@")) pairs.push([email, "<email>"], [email.split("@")[0], "<name>"]);
  const host = hostname().replace(/\.local$/i, "");
  if (host.length >= 3) pairs.push([hostname(), "<host>"], [host, "<host>"]);
  if (user.length >= 3) pairs.push([user, "user"]);
  return (identityCache = pairs);
}

/** [text, label] pairs for one secret variable. */
function secretPairs(name, value) {
  const label = `<${name}>`;
  const pairs = [[value, label]];
  if (/^0x[0-9a-f]+$/i.test(value)) pairs.push([value.slice(2), label]);
  if (RPC_NAME.test(name) && /^(https?|wss?):\/\//i.test(value)) {
    try {
      const url = new URL(value);
      pairs.push([value.replace(/\/+$/, ""), label], [encodeURIComponent(value), label], [url.href, label]);
      if (!PUBLIC_HOSTS.has(url.hostname)) pairs.push([url.host, "<rpc-host>"]);
      for (const seg of url.pathname.split("/")) if (seg.length >= 12) pairs.push([seg, "<rpc-key>"]);
      for (const v of url.searchParams.values()) if (v.length >= 8) pairs.push([v, "<rpc-key>"]);
      if (url.password) pairs.push([url.password, "<rpc-key>"]);
      if (url.username.length >= 6) pairs.push([url.username, "<rpc-key>"]);
    } catch {}
  }
  return pairs;
}

// A safety net for RPC keys that are not in .env: common provider URL shapes and key-like query values.
const PROVIDER_KEY = /((?:alchemy\.com\/v2|infura\.io\/v3|nodereal\.io\/v1|ankr\.com\/[a-z_]+|quiknode\.pro|blastapi\.io|getblock\.io|chainstack\.com|drpc\.org\/ogrpc\?network=[^&\s]+&dkey=)\/?)[A-Za-z0-9_-]{8,}/gi;
const QUERY_KEY = /([?&](?:api[_-]?key|apikey|key|token|access[_-]?token|dkey)=)[^&\s"'<>]+/gi;

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Returns a function that redacts a string.
 * keep: variable names whose value may be shown (the vault password, when showing it is the game).
 */
export function createRedactor({ keep = [] } = {}) {
  const pairs = [];
  const vars = { ...readDotEnv(), ...process.env };
  for (const [name, value] of Object.entries(vars)) {
    if (!value || value.length < 6 || !SECRET_NAME.test(name) || keep.includes(name)) continue;
    pairs.push(...secretPairs(name, value));
  }
  pairs.push([ROOT, "."], [homedir(), "~"], ...identity());

  // Longest first, so that a path or URL is replaced whole before its parts. Case is ignored.
  const labels = new Map();
  for (const [text, label] of pairs) {
    const key = text.toLowerCase();
    if (text.length >= 3 && !labels.has(key)) labels.set(key, label);
  }
  const needles = [...labels.keys()].sort((a, b) => b.length - a.length);
  const re = needles.length ? new RegExp(needles.map(escape).join("|"), "gi") : null;

  return (text) => {
    let out = String(text).replace(PROVIDER_KEY, "$1<rpc-key>").replace(QUERY_KEY, "$1<redacted>");
    if (re) out = out.replace(re, (m) => labels.get(m.toLowerCase()) ?? "<redacted>");
    return out;
  };
}

/**
 * Sends everything this process writes to stdout and stderr through redact, including
 * console.log, console.error and crash messages for uncaught errors.
 */
export function protectProcessOutput(redact) {
  for (const stream of [process.stdout, process.stderr]) {
    const write = stream.write.bind(stream);
    stream.write = (chunk, encoding, cb) => {
      if (typeof encoding === "function") [cb, encoding] = [encoding, undefined];
      const isText = typeof chunk === "string";
      const text = isText ? chunk : Buffer.from(chunk).toString("utf8");
      return write(redact(text), isText ? encoding : "utf8", cb);
    };
  }
  // Node prints a fatal error without going through process.stderr.write, so print it ourselves.
  const crash = (err) => {
    process.stderr.write(`✗ ${err?.stack ?? err}\n`);
    process.exit(1);
  };
  process.on("uncaughtException", crash);
  process.on("unhandledRejection", crash);
}
