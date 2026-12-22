#!/bin/sh
# Live version of "The confidential token, in 6 lines": compile, then list what cHUSD inherits.
set -e
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT/contracts"
echo "\$ forge build"
forge build 2>&1 | grep -v "^ *$"
echo "\$ forge inspect ConfidentialHackUSD abi"
forge inspect ConfidentialHackUSD abi --json | node -e '
  const abi = JSON.parse(require("fs").readFileSync(0, "utf8"));
  const fns = abi.filter((x) => x.type === "function");
  const sig = (f) => `${f.name}(${f.inputs.map((i) => i.internalType.replace(/^(contract|struct) /, "")).join(", ")})`;
  const write = fns.filter((f) => !["view", "pure"].includes(f.stateMutability)).map(sig).sort();
  const read = fns.filter((f) => ["view", "pure"].includes(f.stateMutability)).map(sig).sort();
  console.log(`▸ ${fns.length} functions from 6 lines of code`);
  console.log("  Transactions:"); write.forEach((s) => console.log("    " + s));
  console.log(`  Reads: ${read.map((s) => s.replace(/\(.*/, "")).join(", ")}`);
'
