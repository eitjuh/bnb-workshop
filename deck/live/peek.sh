#!/bin/sh
# Live version of "Why private isn't private": read a naive vault's storage, then our vault's.
set -e
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT/contracts"

echo "▸ STEP 1 · A naive vault: string private password"
forge script script/Peek.s.sol 2>&1 | sed -n '/== Logs ==/,$p' | sed '1d' | sed 's/^  //' | grep -v '^$'
echo "✗ Anyone can read it. No hacking needed."

VAULT=$(node -p "require('$ROOT/deck/backup/deployment.json').vault")
echo "▸ STEP 2 · Our CrackTheVault on BNB Smart Chain testnet"
echo "\$ cast storage $VAULT 0"
cast storage "$VAULT" 0 --rpc-url "$BSC_TESTNET_RPC_URL"
echo "✓ Only a handle: a pointer to a ciphertext. Nothing in it decodes to the password."
