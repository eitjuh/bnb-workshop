# Build with Zama on BNB Smart Chain testnet: Zama workshop

BNB Chain Hackathon workshop, 22 December 2026, StreamYard, 45 to 60 minutes and recorded.

The deck is a local web page. Its terminals run the real commands (forge, the Zama SDK, Claude Code), so you present from one browser tab and never switch windows.

## Set up (once)

```bash
cp .env.example .env            # then fill in PRIVATE_KEY and the BSC testnet RPC
cd contracts && npm install --legacy-peer-deps && forge test && cd ..
cd sdk-demo && npm install && cd ..
cd dapp && npm install && npm run build && cd ..   # builds the wallet into deck/dapp/
npm run deck            # open http://localhost:4321
```

Claude Code must be installed and logged in, with the Zama skills:
`/plugin marketplace add zama-ai/skills` then `/plugin install zama-protocol@zama-skills`.

## The wallet slide (MetaMask)

The "Try it: a confidential wallet" slide is a real dApp (`dapp/src/main.ts`, built with `@zama-fhe/sdk` in the browser).

- Use a MetaMask account with some tBNB. The deployer account works.
- The dApp switches MetaMask to BNB Smart Chain testnet (chain 97), or adds it.
- The order: Connect → Get 1,000 hUSD → Shield → Encrypt and send → Decrypt balance.
- It's not recorded. If MetaMask or the relayer misbehaves, go to the next slide: it runs the same calls from Node, with a recording.
- After you change `dapp/src`, rebuild: `cd dapp && npm run build`.

## Rehearse (this records the backups)

Each successful live run is saved to `deck/backup/<task>.jsonl`. Those recordings are your plan B.

1. Open the deck and press `H`: every line of the preflight should show ✓.
2. Go through the deck and click **Run** on each terminal: `test`, `deploy`, `sdk`, `ai`, `ai-test`.
3. Press `H` again: all five recordings now show a date.
4. Re-run them on the morning of 22 December, so the recordings and the deployment are fresh.

## On the day

- 30 minutes before: start the server, press `H`. Check the deployer balance is above 0.05 tBNB.
- In StreamYard, share the browser **tab** with the deck. Press `F` for full screen.
- Press `N` to open speaker notes in a separate window. Keep it on your other screen and don't share it.
- Press `Enter` on a slide with a terminal to run it.

## When something breaks

| Problem | Do this |
|---|---|
| A run fails or stalls | A **Play recorded run** button appears. Click it or press `R`. |
| The testnet looks down before you start | Press `B`: every terminal plays its recording. The rail dot turns black. |
| The AI run goes off track | Press `R`. It plays the rehearsal and restores the rehearsal contract, so the next slide's `forge test` still passes. |
| Deploy fails, but the network is up | Go on: the SDK demo uses the last good deployment in `deck/backup/deployment.json`. |

Recorded runs are labelled "Recorded run" with the date and time. Say so out loud ("here's the run from this morning"): the stream is recorded.

The rail dot shows status: green means the RPC and the Zama relayer respond, red means one of them is down, black means backup mode.

## Keys

`←` `→` slides · `Enter` run · `R` recorded run · `B` backup mode · `A` appendix (again to return) · `N` notes · `H` preflight · `F` full screen · `?` help

## Edit the slides

Edit `deck/slides.md` and reload the page. Slides are separated by `---`. A ```` ```run:<task> ```` block becomes a live terminal, and the tasks are defined in `deck/server.mjs`. Speaker notes are in `deck/notes.local.md`, one `=== <slide title>` block per slide. That file is gitignored, so notes stay private. `==text==` marks the one yellow highlight on a slide.

## Sources for the facts in the deck

- Architecture: https://docs.zama.org/protocol/protocol/overview
- Chains (BSC testnet 97): https://docs.zama.org/protocol/protocol-contracts/chains
- Addresses: https://github.com/zama-ai/protocol-registry
- Foundry testing: https://github.com/zama-ai/fhevm-forge
- Hardhat testing: https://github.com/zama-ai/fhevm-mocks (`@fhevm/hardhat-plugin`) and https://github.com/zama-ai/fhevm-hardhat-template
- SDK and examples: https://github.com/zama-ai/sdk (v3.9.2, `examples/node-viem`)
- Skills for agents: https://github.com/zama-ai/skills
- ERC-7984: https://github.com/OpenZeppelin/openzeppelin-confidential-contracts

## Crack the vault (section 05)

- Put the password in `.env` as `VAULT_PASSWORD=...` (case-insensitive, up to 32 characters). It is never shown on screen.
- `Run the vault tests` runs `forge test --match-contract CrackTheVault` (6 tests, local).
- `Deploy the vault, fill it, set the password` deploys `CrackTheVault` for the cHUSD in `deck/backup/deployment.json`, shields 100 hUSD into it, then encrypts `VAULT_PASSWORD` and calls `setPassword` (5 transactions). The vault address is added to `deployment.json`.
- `Your turn: crack the password` has a text box. Each guess encrypts the text, sends it, and decrypts your private result (about 25 s). Run a wrong and a right guess in rehearsal so the recording exists, then deploy a fresh vault for the stream.
- If you deploy the token again, deploy the vault again too: a vault is tied to one cHUSD.

## Gas price on BNB Smart Chain testnet

Both deploy buttons pass `--legacy --with-gas-price 1000000000` (1 gwei). On 19 Dec 2026, forge's EIP-1559 estimate through the RPC came back as a 1 wei max fee. The network never mines such a transaction, and every later transaction from the deployer queues behind it. If it happens anyway, replace the stuck nonce: `cast send <deployer> --value 0 --nonce <n> --legacy --gas-price 1000000000 --private-key $PRIVATE_KEY --rpc-url $BSC_TESTNET_RPC_URL`.

## GUIDE.md (for attendees)

`GUIDE.md` is the step-by-step version of the workshop for attendees: every file and command, from an empty folder to a deployed vault. It inlines the real contracts, tests and deploy scripts from `contracts/`. If you change a contract, run `python3 deck/guide/build.py` to regenerate it. To verify, pass an empty folder (`python3 deck/guide/build.py /tmp/check`), then follow the guide's commands there.

## Appendix slides

After "Questions?" the deck has backups and extras: the vault tests, "Crack it from your own laptop" (needs a public repo), and the Node version of the wallet flow. Press `A` to jump there (for example if MetaMask fails on the wallet slide) and `A` again to jump back.

## Hot reload

`npm run deck` starts the deck server with hot reload. When you save a slide, style, script or `ai-prompt.md`, the open deck reloads on the same slide, after any running terminal finishes. When you save `server.mjs` or `.env`, the server restarts by itself and the deck reloads. Avoid editing those two during the stream: a restart stops a live run in progress.

## Nothing private on screen

Every line a terminal shows passes through `redact()` in `deck/server.mjs`, live or replayed. It replaces local paths with relative ones, the home folder with `~`, the user name with `user`, and the value of every `.env` variable whose name contains KEY, SECRET, TOKEN, PASSWORD, MNEMONIC, RPC or API with `<NAME>`. The vault password stays visible on the guess slide only. The wallet slide gives MetaMask a public RPC (`https://bsc-testnet.bnbchain.org`), because MetaMask's "add network" prompt shows the URL. Claude Code is told not to read `.env`, and is blocked from it.

## The AI slide plays a recording

"Claude Code writes a confidential payroll" plays its recording at real speed when you press Run, and restores the contract from that run (`deck/ai-backup/`), so "Check the AI's work" tests the same code. To record a new run: `curl -N localhost:4321/api/run/ai` with the deck server running. A successful run saves both the recording and its files.
