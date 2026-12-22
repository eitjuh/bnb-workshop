"""Writes GUIDE.md from the real contracts and the app scripts in this folder.
Usage: python3 deck/guide/build.py [fresh-folder-to-verify-in]
"""
import os, sys, pathlib
G=pathlib.Path(__file__).resolve().parent; R=G.parent.parent  # deck/guide → repo root
rd=lambda p:(R/p).read_text().rstrip()+'\n'
gd=lambda p:(G/p).read_text().rstrip()+'\n'
files={
 'foundry.toml':'''[profile.default]
libs = []
solc_version = "0.8.28"   # FHE.sol needs 0.8.24 or newer
evm_version = "cancun"    # the FHEVM contracts require it

[rpc_endpoints]
bsc_testnet = "${BSC_TESTNET_RPC_URL}"
''',
 'remappings.txt':rd('contracts/remappings.txt'),
 '.env':'''# A testnet-only wallet that holds tBNB
PRIVATE_KEY=0x...
BSC_TESTNET_RPC_URL=https://bsc-testnet.bnbchain.org
''',
 'src/HackUSD.sol':rd('contracts/src/HackUSD.sol'),
 'src/ConfidentialHackUSD.sol':rd('contracts/src/ConfidentialHackUSD.sol'),
 'test/ConfidentialHackUSD.t.sol':rd('contracts/test/ConfidentialHackUSD.t.sol'),
 'script/Deploy.s.sol':rd('contracts/script/Deploy.s.sol'),
 'app/config.ts':gd('app_config.ts'),
 'app/token.ts':gd('app_token.ts'),
 'src/CrackTheVault.sol':rd('contracts/src/CrackTheVault.sol'),
 'test/CrackTheVault.t.sol':rd('contracts/test/CrackTheVault.t.sol'),
 'script/DeployVault.s.sol':rd('contracts/script/DeployVault.s.sol').replace('/// Then set the password: cd ../sdk-demo && npm run set-password','/// Then set the password: npx tsx --env-file=.env app/vault.ts set "your password"'),
 'app/vault.ts':gd('app_vault.ts'),
 'tsconfig.json':'''{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "skipLibCheck": true,
    "types": ["node"],
    "noEmit": true
  },
  "include": ["app"]
}
''',
}
lang={'.sol':'solidity','.ts':'ts','.toml':'toml','.txt':'text','.json':'json','':'bash'}
def f(path, intro=''):
    ext=pathlib.Path(path).suffix if not path.startswith('.env') else ''
    return (intro+'\n\n' if intro else '')+f"**`{path}`**\n\n```{lang.get(ext,'text')}\n{files[path]}```\n"
INSTALL='''npm install @fhevm/solidity@0.14.9 @fhevm/forge@0.14.2 encrypted-types \\
  @openzeppelin/contracts @openzeppelin/confidential-contracts \\
  github:foundry-rs/forge-std#v1.11.0 --legacy-peer-deps'''
APPINSTALL='npm install @zama-fhe/sdk@3.9.2 viem tsx typescript @types/node --legacy-peer-deps'
md=f'''# Build it yourself: confidential DeFi on BNB Smart Chain testnet

Everything from the Zama workshop at the BNB Chain Hackathon (22 December 2026), step by step. You end with a confidential stablecoin on BNB Smart Chain testnet, a script that shields, sends and decrypts it, and the "crack the vault" game.

Zama runs on BNB Smart Chain **testnet** (chain ID 97). Use a wallet that holds only test funds.

## 0 · What you need

- Node.js 20 or newer
- Foundry: `curl -L https://foundry.paradigm.xyz | bash && foundryup`
- A wallet with test BNB from the faucet: https://www.bnbchain.org/en/testnet-faucet
- Optional, for your coding agent: the Zama skills. In Claude Code: `/plugin marketplace add zama-ai/skills`, then `/plugin install zama-protocol@zama-skills`. For Cursor, Codex and other agents: `npx skills add zama-ai/skills`

## 1 · Set up the project

```bash
mkdir confidential-hackathon && cd confidential-hackathon && npm init -y
{INSTALL}
mkdir -p src test script app
```

`--legacy-peer-deps` is needed because `@openzeppelin/confidential-contracts` 0.5.3 still lists `@fhevm/solidity` 0.11 as a peer. It builds and tests fine with 0.14.

{f('foundry.toml')}
{f('remappings.txt')}
{f('.env','Never commit this file. Foundry reads it automatically; the app scripts load it with `--env-file`.')}
## 2 · A public token: hUSD

A normal ERC-20 demo stablecoin with 6 decimals and an open mint, for testnet only.

{f('src/HackUSD.sol')}
## 3 · Its confidential twin: cHUSD

An ERC-7984 token, backed 1:1 by hUSD. `ZamaBscConfig` points the FHE library at Zama's contracts on BNB Smart Chain; there are no addresses to copy. OpenZeppelin's wrapper gives you `wrap` (shield), `confidentialTransfer` and `unwrap` (unshield).

{f('src/ConfidentialHackUSD.sol')}
## 4 · Test it, encrypted

`TestFhevm` from `@fhevm/forge` runs a full FHEVM in memory: encrypt inputs, call, and decrypt as a given user, with the same access checks as the real network.

{f('test/ConfidentialHackUSD.t.sol')}
```bash
forge test -vv
```

## 5 · Deploy to BNB Smart Chain testnet

{f('script/Deploy.s.sol')}
```bash
forge script script/Deploy.s.sol --rpc-url bsc_testnet --broadcast --legacy --with-gas-price 1gwei
```

Copy the two printed addresses into `.env` as `HUSD=0x...` and `CHUSD=0x...`. Keep the fixed gas price: on BSC testnet, forge's fee estimate can come back as 1 wei, and that transaction never gets mined.

## 6 · Use it from code: shield, send, decrypt

The same calls a wallet app makes, with `@zama-fhe/sdk`. In a browser, swap `node()` for `web()` from `@zama-fhe/sdk/web` and use a wallet signer (see the SDK's `react-viem` example).

```bash
{APPINSTALL}
```

{f('tsconfig.json')}
{f('app/config.ts')}
{f('app/token.ts')}
```bash
npx tsx --env-file=.env app/token.ts
```

Open the transfer on BscScan: you see the sender, the recipient and a 32-byte handle. No amount.

## 7 · Level up: crack the vault

A vault of cHUSD locked with a password that is stored encrypted. Players send encrypted guesses; only they learn whether they were right, and the right guess takes the vault.

{f('src/CrackTheVault.sol')}
{f('test/CrackTheVault.t.sol')}
{f('script/DeployVault.s.sol')}
{f('app/vault.ts')}
```bash
forge test --match-contract CrackTheVault
forge script script/DeployVault.s.sol --rpc-url bsc_testnet --broadcast --legacy --with-gas-price 1gwei
# add VAULT=0x... (the printed address) to .env, then:
npx tsx --env-file=.env app/vault.ts set "your password"
npx tsx --env-file=.env app/vault.ts guess "a wrong guess"
```

## 8 · Getting values out

- **Unshield:** `unwrap(from, to, amount)` burns the encrypted amount and marks it for public decryption; `finalizeUnwrap(id, amount, proof)` checks the KMS proof and sends the hUSD. In the SDK, `token.unshield(amount)` does both.
- **Reveal a result to everyone** (auctions, votes): `FHE.makePubliclyDecryptable(handle)` in the contract, fetch the value and proof with `sdk.decryption.decryptPublicValues`, then verify on-chain with `FHE.checkSignatures` before using it.

## 9 · When something goes wrong

| Symptom | Fix |
|---|---|
| `npm install` fails with ERESOLVE | Add `--legacy-peer-deps` (see step 1) |
| A deploy hangs forever | Use `--legacy --with-gas-price 1gwei`. Replace a stuck transaction by sending 0 tBNB to yourself with the same nonce and a 1 gwei gas price |
| Decryption fails right after a transaction | The coprocessors compute after the block. Retry after a few seconds |
| The next transaction can't use a stored value | You forgot `FHE.allowThis(value)` after storing it |
| A user can't decrypt their value | The contract never called `FHE.allow(value, user)` |
| You need `if (encryptedCondition)` | Use `FHE.select(condition, a, b)`; never branch or revert on encrypted values |

## Learn more

- Docs: https://docs.zama.org/protocol (for agents: https://docs.zama.org/protocol/llms.txt)
- The four core ideas: [supported types](https://docs.zama.org/protocol/solidity-guides/confidential-smart-contracts/types), [encrypted inputs](https://docs.zama.org/protocol/solidity-guides/confidential-smart-contracts/inputs), [access control](https://docs.zama.org/protocol/solidity-guides/confidential-smart-contracts/acl), [branching with `FHE.select`](https://docs.zama.org/protocol/solidity-guides/confidential-smart-contracts/logics/conditions)
- Foundry testing: https://github.com/zama-ai/fhevm-forge · Hardhat: https://github.com/zama-ai/fhevm-hardhat-template
- SDK examples: https://github.com/zama-ai/sdk/tree/main/examples
- Help: https://community.zama.ai and https://discord.com/invite/zama
'''
(R/'GUIDE.md').write_text(md)
# test project
if len(sys.argv) < 2: print('wrote GUIDE.md'); sys.exit(0)
# Optional: also write the guide's files into a fresh folder, to verify the guide
T=pathlib.Path(sys.argv[1]); T.mkdir(parents=True, exist_ok=True)
for p,c in files.items():
    (T/p).parent.mkdir(parents=True, exist_ok=True); (T/p).write_text(c)
print('ok', len(md.splitlines()),'lines')
