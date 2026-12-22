<!-- layout: cover -->
<!--
  BNB Chain Hackathon workshop deck. One slide per block, separated by a line with three dashes.
  Each slide can start with an HTML comment: layout (cover | divider | statement | content) and section.
  ```run:<task>``` blocks become live terminals. Tasks live in deck/server.mjs.
  <div data-dapp></div> mounts the confidential-wallet dApp (built from dapp/).
  Speaker notes are in notes.local.md (gitignored; press N for the notes window).
-->

# Build with ==Zama== on BNB Smart Chain testnet

BNB Chain Hackathon · Zama workshop

Zama · 22 December 2026

---
<!-- section: Agenda -->

## Agenda

1. Why Zama on BNB Chain
2. The building blocks: concepts and the Zama toolkit
3. Build a confidential token and deploy it live
4. Build the dApp: wallet, shield, encrypted send, decrypt
5. Game time: crack an encrypted password vault
6. Build with AI
7. Hackathon ideas, then Q&A

---
<!-- layout: divider; section: Why Zama -->

# 01 · Why Zama

---
<!-- section: Why Zama -->

## On a public chain, ==everyone== sees everything

- Every balance
- Every transfer amount
- Every trade and position
- Every salary paid on-chain

Open BscScan and look up any wallet: its whole history is there.

---
<!-- layout: statement; section: Why Zama -->

# Zama lets smart contracts compute on ==encrypted data==

Fully Homomorphic Encryption (FHE): values stay encrypted on-chain, during computation too.

---
<!-- section: Why Zama -->

## Encrypted from end to end

:::cols
**1 · Encrypt in the client**

The user's app encrypts the amount, with a proof, for one contract and one user.

**2 · Compute on-chain**

The contract adds, compares and selects on encrypted values. It never sees the clear value.

|||

**3 · Control who can read**

Each encrypted value has an access list. The contract decides who's on it.

**4 · Decrypt by permission**

A user signs a permit and decrypts their own values off-chain. Nobody else can.
:::

---
<!-- section: Why Zama -->

## How it works

:::cols
**On BNB Smart Chain**

- Your contract uses encrypted types: `euint64`, `ebool`, `eaddress`
- Host contracts keep the access control list (ACL)
- The chain stores 32-byte *handles*, not values

|||

**Off-chain, Zama Protocol**

- Coprocessors run the FHE computation
- The Gateway coordinates inputs and decryptions
- The KMS, a threshold MPC network, decrypts only for allowed users
- The relayer connects your dApp to the Gateway
:::

---
<!-- section: Why Zama -->

## Live on ==BNB Smart Chain testnet==

:::cols
**Network**

- BNB Smart Chain testnet, chain ID 97
- Free tBNB from the BNB Chain faucet
- Zama's testnet relayer for encryption and decryption

|||

**Built in**

- Contracts: inherit `ZamaBscConfig`
- Apps: the SDK's `bscTestnet` preset
- No protocol addresses to copy by hand
:::

---
<!-- section: Why Zama -->

## Confidential, not anonymous

- Addresses, timing and which function ran stay public
- Values are encrypted: balances, amounts, bids, salaries
- Compliance stays possible: OpenZeppelin's ERC-7984 extensions add observer access, freezing and transfer restrictions

Privacy for users, accountability for the system.

---
<!-- layout: divider; section: Toolkit -->

# 02 · The building blocks

---
<!-- section: Toolkit -->

## Four ideas you need

:::cols
**Encrypted types and handles**

`euint8` to `euint256`, `ebool`, `eaddress`. The contract stores a handle; the coprocessors hold the ciphertext. [Docs: Supported types ↗](https://docs.zama.org/protocol/solidity-guides/confidential-smart-contracts/types)

**Encrypted inputs**

`FHE.fromExternal(input, proof)` imports a value the user encrypted for this contract. [Docs: Encrypted inputs ↗](https://docs.zama.org/protocol/solidity-guides/confidential-smart-contracts/inputs)

|||

**Access control**

`FHE.allowThis(x)` lets the contract reuse `x`. `FHE.allow(x, user)` lets a user decrypt it. [Docs: Access Control List ↗](https://docs.zama.org/protocol/solidity-guides/confidential-smart-contracts/acl)

**No branching on secrets**

No `if` or `require` on encrypted values. Compute both outcomes, pick one with `FHE.select`. [Docs: Branching ↗](https://docs.zama.org/protocol/solidity-guides/confidential-smart-contracts/logics/conditions)
:::

All four: `docs.zama.org/protocol` → Solidity guides → Confidential smart contracts

---
<!-- section: Toolkit -->

## The toolkit

:::cols
**Contracts**

- `@fhevm/solidity` · the `FHE` library and chain configs
- `@openzeppelin/confidential-contracts` · ERC-7984 tokens

**Apps**

- `@zama-fhe/sdk` · encrypt, decrypt, confidential tokens
- `@zama-fhe/react-sdk` · React hooks · viem or ethers

|||

**Test with Foundry**

- `@fhevm/forge` · encrypt, call and decrypt in `forge test`
- `github.com/zama-ai/fhevm-forge`

**Or test with Hardhat**

- `@fhevm/hardhat-plugin` · the FHEVM mock runtime for Hardhat
- `github.com/zama-ai/fhevm-mocks`
- Starter: `github.com/zama-ai/fhevm-hardhat-template`
:::

---
<!-- section: Toolkit -->

## Getting values out

:::cols
**Unshield: cHUSD back to hUSD**

- `unwrap(from, to, amount)` burns the encrypted amount and marks it for public decryption
- `finalizeUnwrap(id, amount, proof)` checks the decryption proof, then sends the hUSD
- In the SDK, `token.unshield(amount)` runs both steps

|||

**Reveal a result to everyone**

- `FHE.makePubliclyDecryptable(handle)`: for example an auction's winning bid
- Anyone fetches the clear value and a KMS proof off-chain: `sdk.decryption.decryptPublicValues`
- The contract checks the proof with `FHE.checkSignatures` before it uses the value
:::

Decrypting is always a two-step trip: the chain asks, the KMS answers with a proof.

---
<!-- layout: divider; section: Build -->

# 03 · Build it, ==live==

---
<!-- section: Build -->

## What we're building

:::cols
**Two contracts**

- **hUSD**: a plain ERC-20 demo stablecoin, 6 decimals, open mint for testing
- **cHUSD**: its confidential twin, an ERC-7984 token backed 1:1 by hUSD

|||

**Three moves for a user**

- **Shield**: lock hUSD, receive cHUSD with an encrypted balance
- **Send**: transfer cHUSD, amount encrypted in the browser
- **Unshield**: burn cHUSD, get public hUSD back
:::

This is the pattern for a confidential stablecoin: wrap a public token people already hold.

No need to type along: **GUIDE.md** has every file and command from today, step by step.

---
<!-- section: Build -->

## Step 1 · Set up a Foundry project

```bash
mkdir confidential-hackathon && cd confidential-hackathon && npm init -y  # new project
# FHE library + types, Foundry test runtime, OpenZeppelin tokens, forge-std
npm install @fhevm/solidity@0.14.9 @fhevm/forge@0.14.2 encrypted-types \
  @openzeppelin/contracts @openzeppelin/confidential-contracts \
  github:foundry-rs/forge-std#v1.11.0 --legacy-peer-deps  # OZ lists an old peer
```

```toml
# foundry.toml
solc_version = "0.8.28"            # FHE.sol needs 0.8.24 or newer
evm_version  = "cancun"            # the FHEVM contracts require it

[rpc_endpoints]                    # names you can pass to --rpc-url
bsc_testnet = "${BSC_TESTNET_RPC_URL}"   # URL read from your .env
```

Plus `remappings.txt` and `.env`. Every file and command is in **GUIDE.md**, step 1.

---
<!-- section: Build -->

## Step 2 · The public token

```solidity
contract HackUSD is ERC20 {                         // OpenZeppelin's standard ERC-20
    uint256 public constant MAX_MINT = 1_000_000e6; // at most 1M hUSD per mint

    constructor() ERC20("Hackathon USD", "hUSD") {} // name and symbol

    function decimals() public pure override returns (uint8) {
        return 6;                                   // like USDC: 1 hUSD = 10^6 units
    }

    function mint(address to, uint256 amount) external {  // anyone can mint: testnet only
        if (amount > MAX_MINT) revert MintTooLarge();     // keep demo amounts sane
        _mint(to, amount);                                // public: BscScan shows it
    }
}
```

Nothing confidential yet: a normal ERC-20, like the stablecoins you use today.

---
<!-- section: Build -->

## Step 3 · The confidential token, in ==6 lines==

```solidity
// ZamaBscConfig: points FHE at the protocol contracts on BNB Smart Chain testnet
// ERC7984ERC20Wrapper: adds wrap (shield) and unwrap (unshield)
contract ConfidentialHackUSD is ZamaBscConfig, ERC7984ERC20Wrapper {
    constructor(IERC20 hUSD)                                // the public token to wrap
        ERC7984("Confidential Hackathon USD", "cHUSD", "")  // encrypted balances
        ERC7984ERC20Wrapper(hUSD)                           // 1 hUSD locked = 1 cHUSD
    {}
}
```

---
<!-- section: Build -->

## What those 6 lines give you

```run:inspect
forge build && forge inspect ConfidentialHackUSD abi
```

---
<!-- section: Build -->

## Inside a confidential transfer

```solidity
euint64 amount = FHE.fromExternal(encryptedAmount, inputProof); // check the proof
ebool ok = FHE.ge(balance[from], amount);                       // enough? (encrypted)
euint64 moved = FHE.select(ok, amount, FHE.asEuint64(0));       // too little? move 0

balance[from] = FHE.sub(balance[from], moved);                  // math on ciphertexts
FHE.allowThis(balance[from]);                                   // contract can reuse it
FHE.allow(balance[from], from);                                 // sender can decrypt it

balance[to] = FHE.add(balance[to], moved);                      // nobody sees the totals
FHE.allowThis(balance[to]);                                     // contract can reuse it
FHE.allow(balance[to], to);                                     // receiver can decrypt it
```

Simplified from OpenZeppelin ERC7984 0.5.3. No `if` on secrets, and every new handle gets its own `allowThis` and `allow`.

---
<!-- section: Build -->

## Step 4 · Test it, encrypted

```solidity
function test_confidentialTransfer() public {
    (externalEuint64 amount, bytes memory proof) =        // 1 · Alice has 1,000
        encryptUint64(250e6, address(cHUSD), alice);      // encrypts 250 for cHUSD

    vm.prank(alice);                                      // next call: from alice
    cHUSD.confidentialTransfer(bob, amount, proof);       // 2 · send it

    assertEq(decrypt(cHUSD.confidentialBalanceOf(alice),  // 3 · decrypt as alice
        address(cHUSD), "alice"), 750e6);                 // 1,000 - 250
    assertEq(decrypt(cHUSD.confidentialBalanceOf(bob),    // decrypt as bob
        address(cHUSD), "bob"), 250e6);                   // received 250
}
```

`TestFhevm` runs a full FHEVM in memory. `decrypt(…, "bob")` reverts if Bob isn't allowed, like the real network.

---
<!-- section: Build -->

## Run it: a normal transfer

```run:transfer
forge test --match-test test_confidentialTransfer -vv
```

---
<!-- section: Build -->

## Now send more than you have

```solidity
function test_transferAboveBalanceMovesZero() public {
    (externalEuint64 amount, bytes memory proof) =        // 1 · Alice has 1,000
        encryptUint64(5_000e6, address(cHUSD), alice);    // encrypts 5,000 for cHUSD

    vm.prank(alice);                                      // next call: from alice
    cHUSD.confidentialTransfer(bob, amount, proof);       // 2 · no revert

    assertEq(decrypt(cHUSD.confidentialBalanceOf(alice),  // 3 · decrypt as alice
        address(cHUSD), "alice"), 1_000e6);               // still 1,000
    assertEq(decrypt(cHUSD.confidentialBalanceOf(bob),    // decrypt as bob
        address(cHUSD), "bob"), 0);                       // received 0
}
```

Same test, one change: 5,000 instead of 250. On a public ERC-20 this reverts.

---
<!-- section: Build -->

## Run it: send more than you have

```run:overdraft
forge test --match-test test_transferAboveBalanceMovesZero -vv
```

---
<!-- section: Build -->

## Step 5 · The deploy script

```solidity
contract Deploy is Script {                       // a normal Foundry script
    function run() external {                     // forge script calls this
        uint256 pk = vm.envUint("PRIVATE_KEY");   // deployer key, from .env
        vm.startBroadcast(pk);                    // calls below become real transactions

        HackUSD hUSD = new HackUSD();                              // tx 1: deploy hUSD
        ConfidentialHackUSD cHUSD = new ConfidentialHackUSD(hUSD); // tx 2: deploy cHUSD
        hUSD.mint(vm.addr(pk), 10_000e6);                          // tx 3: 10,000 hUSD

        vm.stopBroadcast();                       // stop sending transactions
    }
}
```

---
<!-- section: Build -->

## Deploy hUSD and cHUSD to BNB Smart Chain testnet

```run:deploy
forge script script/Deploy.s.sol --rpc-url bsc_testnet --broadcast
```

---
<!-- section: Build -->

## What we just deployed

<div data-deployment></div>

Both contracts are on BNB Smart Chain testnet now. hUSD balances are public; cHUSD balances won't be.

---
<!-- layout: divider; section: dApp -->

# 04 · Build the ==dApp==

---
<!-- section: dApp -->

## The user's journey

1. **Connect a wallet** on BNB Smart Chain testnet
2. **Get hUSD**, a normal public ERC-20 balance
3. **Shield** 100 hUSD: approve, then wrap into cHUSD
4. **Send** 25 cHUSD: the browser encrypts the amount, the wallet signs the transaction
5. **Decrypt**: sign a permit (no gas) and read your own balance

Next: the code for each step. Then you'll see it run in a real wallet.

---
<!-- section: dApp -->

## App 1 · Install and connect the wallet

```bash
npm install @zama-fhe/sdk viem    # the Zama SDK, plus viem for chain calls
```

```ts
// Switch MetaMask to BNB Smart Chain testnet (chain 97), then ask for the account
await ethereum.request({
  method: "wallet_switchEthereumChain", params: [{ chainId: "0x61" }],   // 0x61 = 97
});
const [account] = await ethereum.request({ method: "eth_requestAccounts" }); // user OKs

// Reads go straight to an RPC node
const publicClient = createPublicClient({ chain: bscTestnet, transport: http(rpcUrl) });
const walletClient = createWalletClient({                  // writes: MetaMask signs
  account, chain: bscTestnet, transport: custom(ethereum),
});
```

Plain viem so far. Any wallet that speaks EIP-1193 works; React apps can use wagmi.

---
<!-- section: dApp -->

## App 2 · Create the Zama SDK

```ts
import { ZamaSDK, createConfig, IndexedDBStorage } from "@zama-fhe/sdk";   // core
import { bscTestnet } from "@zama-fhe/sdk/chains";     // Zama preset for chain 97
import { web } from "@zama-fhe/sdk/web";               // browser transport
import { ViemProvider, ViemSigner } from "@zama-fhe/sdk/viem";   // viem adapters

const sdk = new ZamaSDK(createConfig({                 // one SDK for the whole app
  chains: [bscTestnet],                                // protocol addresses + relayer URL
  provider: new ViemProvider({ publicClient }),        // reads
  signer: new ViemSigner({ walletClient, ethereum }),  // MetaMask signs
  relayers: { [bscTestnet.id]: web() },                // encryption in a web worker
  storage: new IndexedDBStorage("app"),                // permits and keys survive reloads
}));

const token = sdk.createWrappedToken(cHUSD);           // our ERC-7984 wrapper
```

---
<!-- section: dApp -->

## App 3 · Read the balances

```ts
// Public: a normal ERC-20 read. Anyone can do this for any address.
const pub = await publicClient.readContract({   // a plain number, e.g. 1000_000000n
  address: hUSD, abi: erc20Abi, functionName: "balanceOf", args: [account],
});

// Confidential: what the chain stores is a 32-byte handle
const handle = await token.confidentialBalanceOf(account);   // 0x8bc1d1ac…, no gas

// The number behind it needs a permit: that's step 6
```

Same question, two very different answers.

---
<!-- section: dApp -->

## App 4 · Shield hUSD into cHUSD

```ts
// 6 decimals: 100n * 10n ** 6n = 100,000,000 units = 100 hUSD
await token.shield(100n * 10n ** 6n, {             // public hUSD in, encrypted cHUSD out
  onApprovalSubmitted: (tx) => log("Approve", tx),   // fires with tx 1: approve
  onShieldSubmitted:   (tx) => log("Shield", tx),    // fires with tx 2: wrap
});
```

- hUSD is a plain ERC-20, so it takes two transactions: `approve`, then `wrap`
- The wrapper takes 100 hUSD and credits 100 cHUSD as an encrypted balance
- The amount you shield is public. Everything after that is not.

---
<!-- section: dApp -->

## App 5 · Send with an encrypted amount

```ts
// 25n * 10n ** 6n = 25,000,000 units = 25 cHUSD
await token.confidentialTransfer(recipient, 25n * 10n ** 6n, {   // recipient is public
  onEncryptComplete:   () => log("Encrypted"),       // fires once the proof is built
  onTransferSubmitted: (tx) => log("Sent", tx),      // fires with the tx hash
});
```

- The SDK encrypts 25 in the browser, for this token contract and this sender, with a proof
- The transaction carries only the ciphertext handle and the proof
- The contract runs `FHE.fromExternal`, then the encrypted transfer we saw in Solidity

---
<!-- section: dApp -->

## App 6 · Decrypt with a permit

```ts
// 1 · One EIP-712 signature, no gas, scoped to this contract
await sdk.permits.grantPermit([cHUSD]);           // MetaMask pops up once

// 2 · Decrypt your own balance
const balance = await token.balanceOf(account);   // 75_000000n = 75 cHUSD
```

- The permit proves you're asking for your own balance
- The relayer returns the value re-encrypted for a key only your browser holds
- The SDK decrypts it locally. The clear number never touches the chain.

---
<!-- section: dApp -->

## Try it: a confidential wallet

<div data-dapp></div>

---
<!-- section: dApp -->

## What BscScan sees

<div data-deployment></div>

The transfer is public. The amount is a handle. Only the sender and the recipient can decrypt it.

---
<!-- layout: statement; section: Vault -->

# 05 · Game time: ==crack the vault==

---
<!-- section: Vault -->

## The game

- A vault holds **100 cHUSD**, locked with a **password**
- I set the password, **encrypted on my laptop**. On-chain it's only a handle.
- You send an **encrypted guess**. Only you learn if you were right.
- Crack it and you take everything in the vault. Nobody else can see who won.

One contract shows the whole toolkit: encrypted inputs, comparisons, `FHE.select`, access control and an ERC-7984 payout.

---
<!-- section: Vault -->

## Why `private` isn't private

```solidity
contract NaiveVault {
    string private password = "open sesame";   // ❌ stored in slot 0, in the clear
}
```

```bash
cast storage <NaiveVault> 0 --rpc-url bsc_testnet   # read raw storage slot 0
# 0x6f70656e20736573616d6500…16   ← "open sesame", in plain hex
```

`private` only hides a variable from other contracts. Every node stores it in the clear.

---
<!-- section: Vault -->

## Peek at storage, live

```run:peek
cast storage <NaiveVault> 0 && cast storage <CrackTheVault> 0
```

---
<!-- section: Vault -->

## "Just store a ==hash==, then?"

```solidity
bytes32 public passwordHash = keccak256("…");           // the password itself stays hidden

function guess(string calldata attempt) external {       // ❌ the guess is in clear text
    if (keccak256(bytes(attempt)) == passwordHash) payOut(msg.sender);
}
```

- **Frontrunning**: the right guess waits in the public mempool, in clear text. A bot copies it with a higher gas price and takes the prize first.
- **Offline guessing**: the hash is public. Anyone can hash a list of likely passwords on a laptop, for free, without sending a transaction.
- **With FHE**: the guess is encrypted, and its proof is bound to the sender, so a copied guess fails `FHE.fromExternal`. Every check is an on-chain transaction, and only the guesser learns the result.

---
<!-- section: Vault -->

## A password nobody can read

```solidity
contract CrackTheVault is ZamaBscConfig {          // FHE set up for BSC testnet
    IERC7984 public immutable token;               // cHUSD: the prize
    address public immutable owner;                // the deployer: sets the password
    euint256 private password;                     // encrypted, up to 32 characters
    // The owner encrypts the password on their laptop and sends it here
    function setPassword(externalEuint256 encryptedPassword, bytes calldata proof) external {
        require(msg.sender == owner, NotOwner());  // plain values: require is fine
        require(!passwordSet, PasswordAlreadySet());          // set once, never changed
        password = FHE.fromExternal(encryptedPassword, proof); // check the proof
        FHE.allowThis(password);                   // only this contract may use it
        passwordSet = true;                        // public flag: the game is on
    }
```

The text is packed into 256 bits, like `bytes32("open sesame")`, then encrypted by the SDK.

---
<!-- section: Vault -->

## Compare without decrypting

```solidity
// Anyone can guess. The guess arrives encrypted, with its proof
function guess(externalEuint256 encryptedGuess, bytes calldata proof) external {
    euint256 attempt = FHE.fromExternal(encryptedGuess, proof);   // proof: vault + you

    ebool cracked = FHE.eq(attempt, password);       // encrypted true/false

    results[msg.sender] = cracked;                   // your latest result
    FHE.allowThis(cracked);                          // the vault keeps access
    FHE.allow(cracked, msg.sender);                  // only you can read it
```

- The contract never learns whether you were right. Neither does anyone watching.
- No `if`, no `require` on the result: that would leak it

---
<!-- section: Vault -->

## Pay out, without an `if`

```solidity
    // cracked ? whole vault : encrypted zero
    euint64 payout = FHE.select(cracked,
        token.confidentialBalanceOf(address(this)),    // the vault's encrypted balance
        FHE.asEuint64(0));                             // an encrypted 0

    FHE.allowTransient(payout, address(token));        // let cHUSD use it, this tx only
    token.confidentialTransfer(msg.sender, payout);    // runs every time: all or 0
}
```

- Every guess sends a transfer. A wrong one moves an encrypted 0.
- On BscScan, a winning guess and a losing guess look exactly the same

---
<!-- section: Vault -->

## Deploy the vault, fill it, set the password

```run:vault-deploy
forge script script/DeployVault.s.sol --broadcast && npm run set-password
```

---
<!-- section: Vault -->

## A guess, from code

```ts
const value = hexToBigInt(stringToHex("open sesame", { size: 32 })); // text → 256 bits
const { encryptedValues, inputProof } = await sdk.encrypt({          // 1 · encrypt here
  values: [{ type: "euint256", value }],                             // what guess() takes
  contractAddress: vault, userAddress: account,                      // proof: vault + you
});
await walletClient.writeContract({ address: vault, abi,              // 2 · send it
  functionName: "guess", args: [encryptedValues[0], inputProof] });  // handle + proof
await sdk.permits.grantPermit([vault]);                              // 3 · permit, no gas
const handle = await publicClient.readContract({ address: vault,     // encrypted result
  abi, functionName: "resultOf", args: [account] });
const cracked = (await sdk.decryption.decryptValues(                 // only you can
  [{ encryptedValue: handle, contractAddress: vault }]))[handle];    // true or false
```

---
<!-- section: Vault -->

## Crack the password, live

```run:guess
npm run guess --
```

---
<!-- layout: divider; section: AI -->

# 06 · Build with ==AI==

---
<!-- section: AI -->

## Zama is built for coding agents

:::cols
**Zama skills for your agent**

```bash
# In Claude Code: add Zama's plugins
/plugin marketplace add zama-ai/skills
# then install the protocol skills
/plugin install zama-protocol@zama-skills
```

Also: `npx skills add zama-ai/skills` for Cursor, Codex and other agents

|||

**Docs your agent can read**

- `docs.zama.org/protocol/llms.txt`
- Every page as Markdown: add `.md`
- Docs MCP server: `docs.zama.org/protocol/~gitbook/mcp`
:::

---
<!-- section: AI -->

## Claude Code writes a confidential payroll

<div data-prompt></div>

```run:ai
claude -p "$(cat deck/ai-prompt.md)"
```

---
<!-- section: AI -->

## Check the AI's work

```run:ai-test
forge test --match-path test/ConfidentialPayroll.t.sol -vv
```

Always read and test what an agent writes. The salary stays encrypted end to end.

---
<!-- layout: divider; section: Hack -->

# 07 · Your turn

---
<!-- section: Hack -->

## Ideas for this hackathon

:::cols
- **Confidential payroll**: encrypted salaries, like the AI built today
- **Sealed-bid auction**: `FHE.gt` on bids, reveal only the winner
- **Private voting**: encrypted tallies, public result at the end
|||
- **Confidential RWA**: ERC-7984 plus an observer for compliance
- **Rewards and loyalty**: points users keep to themselves
- **Your own idea**: what should stay private?
:::

---
<!-- section: Hack -->

## Start in 5 minutes

1. Get tBNB: `bnbchain.org/en/testnet-faucet`
2. Rebuild today's project with **GUIDE.md**: every file and command, from an empty folder to a deployed vault
3. Give your agent the Zama skills: `zama-ai/skills`
4. Start your own: Foundry `github.com/zama-ai/fhevm-forge` · Hardhat `github.com/zama-ai/fhevm-hardhat-template`
5. Docs: `docs.zama.org/protocol` · Help: `community.zama.ai` and `discord.com/invite/zama`

---
<!-- layout: statement; section: Q&A -->

# Questions?

Let's build with ==Zama== on BNB Smart Chain testnet.

---
<!-- layout: divider; section: Appendix -->

# Appendix · backups and extras
---
<!-- section: Vault -->

## Test it

```solidity
uint256 constant PASSWORD = uint256(bytes32("open sesame"));   // text → 256 bits

function test_rightPasswordTakesTheVault() public {
    (externalEuint256 g, bytes memory proof) =                 // 1. alice encrypts the
        encryptUint256(PASSWORD, address(vault), alice);       //    right password
    vm.prank(alice);                                           // next call is from alice
    vault.guess(g, proof);                                     // 2. one encrypted guess

    // 3. Alice decrypts her result: true
    assertTrue(decrypt(vault.resultOf(alice), address(vault), "alice"));
    assertEq(decrypt(cHUSD.confidentialBalanceOf(alice),       // 4. she holds the vault:
                     address(cHUSD), "alice"), 100e6);   // 100e6 = 100 cHUSD (6 decimals)
}
```

---
<!-- section: Vault -->

## Run the vault tests

```run:vault-test
forge test --match-contract CrackTheVault
```

---
<!-- section: Vault -->

## Crack it from your own laptop

<div data-vault-command></div>

---
<!-- section: Appendix -->

## The same SDK in a backend

```ts
const alice = privateKeyToAccount(process.env.PRIVATE_KEY);   // a key, not MetaMask
const sdk = new ZamaSDK(createConfig({            // createConfig from @zama-fhe/sdk/viem
  chains: [bscTestnet],                           // same Zama preset as the browser
  publicClient,                                   // reads; the wallet client signs
  walletClient: createWalletClient({ account: alice, chain, transport }),
  storage: new MemoryStorage(),                   // keys live only in this process
  relayers: { [bscTestnet.id]: node() },          // worker threads in Node
}));

const token = sdk.createWrappedToken(cHUSD);      // same token API as the dApp
await token.shield(1_000n * 10n ** 6n);           // 1,000 hUSD → cHUSD
await token.confidentialTransfer(bob.address, 250n * 10n ** 6n);   // 250 cHUSD

// Bob has his own SDK instance and key. He decrypts with no gas.
const bobBalance = await sdkBob.createToken(cHUSD).balanceOf(bob.address);
```

Only the setup changes: a key instead of MetaMask, `node()` instead of `web()`.

---
<!-- section: Appendix -->

## Run it from Node

```run:sdk
npm run demo
```

