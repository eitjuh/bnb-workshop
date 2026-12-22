# BNB Chain Hackathon workshop: confidential DeFi with Zama

Agent guide for this repo. Humans: see README.md.

## Layout

- `contracts/`: Foundry project using `@fhevm/forge` (tests) and `@fhevm/solidity` 0.14.
  - `src/HackUSD.sol`: plain ERC-20 demo stablecoin (6 decimals, open mint, testnet only).
  - `src/ConfidentialHackUSD.sol`: ERC-7984 wrapper (OpenZeppelin) with `ZamaBscConfig`.
  - `src/CrackTheVault.sol`: a game. The owner sets a password encrypted (`euint256`, text packed like `bytes32("...")`); players send encrypted guesses, get a private yes/no, and the vault's cHUSD goes to whoever cracks it via `FHE.select`.
  - `script/DeployVault.s.sol`: deploys the vault for an existing cHUSD (`CHUSD=0x…`) and shields 100 hUSD into it. Then `sdk-demo` `npm run set-password` sets `VAULT_PASSWORD` from `.env`.
  - `script/Deploy.s.sol`: deploys both to BNB Smart Chain testnet (chain 97).
- `sdk-demo/`: Node scripts (`npm run guess -- "open sesame"` tries a vault password) with `@zama-fhe/sdk` 3.9.2: shield, encrypted transfer, decrypt.
- `dapp/`: the confidential-wallet dApp (vanilla TS, `@zama-fhe/sdk` web transport, MetaMask). `npm run build` writes it to `deck/dapp/`.
- `deck/`: the slides (`slides.md`), a no-dependency server (`server.mjs`) that runs demo commands, and recordings in `backup/`. Speaker notes go in `notes.local.md` (gitignored), never in `slides.md`.
  - `ai-backup/`: plan B for the live AI segment (kept outside `contracts/` so the live run can't read it).

## Rules for code in this repo

- Load the Zama skills first (`zama-ai/skills`: zama-protocol, then zama-solidity or zama-typescript).
- Contracts inherit `ZamaBscConfig`. Never hard-code FHEVM addresses.
- Use `FHE.select`, never `if`/`require` on encrypted values.
- Call `FHE.allowThis` on every stored handle and `FHE.allow` for each user who may decrypt.
- Before passing a handle to another contract, grant it `FHE.allowTransient`.
- ERC-7984 transfers move an encrypted zero when the balance is too low. Use the returned amount.
- Client code imports `@zama-fhe/sdk` only. Not `@zama-fhe/relayer-sdk` (deprecated) or `@fhevm/sdk`.
- Nothing private reaches a screen, log or recording: `shared/redact.mjs` hides .env secrets, the RPC URL and its parts, local paths and the user's name. New `sdk-demo` scripts import `./safe-output.js` first. New deck tasks get no secrets unless they list them in `secrets`.

## Commands

```bash
cd contracts && npm install --legacy-peer-deps && forge test   # OZ 0.5.3 still declares @fhevm/solidity 0.11.1 as a peer
cd sdk-demo && npm install && npm run demo                      # needs .env and a deployment
npm run deck                                                    # deck on http://localhost:4321, hot reload
```

Docs for agents: https://docs.zama.org/protocol/llms.txt and the MCP server at https://docs.zama.org/protocol/~gitbook/mcp
