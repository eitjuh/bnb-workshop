# Build it yourself: confidential DeFi on BNB Smart Chain testnet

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
npm install @fhevm/solidity@0.14.9 @fhevm/forge@0.14.2 encrypted-types \
  @openzeppelin/contracts @openzeppelin/confidential-contracts \
  github:foundry-rs/forge-std#v1.11.0 --legacy-peer-deps
mkdir -p src test script app
```

`--legacy-peer-deps` is needed because `@openzeppelin/confidential-contracts` 0.5.3 still lists `@fhevm/solidity` 0.11 as a peer. It builds and tests fine with 0.14.

**`foundry.toml`**

```toml
[profile.default]
libs = []
solc_version = "0.8.28"   # FHE.sol needs 0.8.24 or newer
evm_version = "cancun"    # the FHEVM contracts require it

[rpc_endpoints]
bsc_testnet = "${BSC_TESTNET_RPC_URL}"
```

**`remappings.txt`**

```text
forge-std/=node_modules/forge-std/src/
@fhevm/forge/=node_modules/@fhevm/forge/src/
@fhevm/solidity/=node_modules/@fhevm/solidity/
encrypted-types/=node_modules/encrypted-types/
@openzeppelin/contracts/=node_modules/@openzeppelin/contracts/
@openzeppelin/confidential-contracts/=node_modules/@openzeppelin/confidential-contracts/
```

Never commit this file. Foundry reads it automatically; the app scripts load it with `--env-file`.

**`.env`**

```bash
# A testnet-only wallet that holds tBNB
PRIVATE_KEY=0x...
BSC_TESTNET_RPC_URL=https://bsc-testnet.bnbchain.org
```

## 2 · A public token: hUSD

A normal ERC-20 demo stablecoin with 6 decimals and an open mint, for testnet only.

**`src/HackUSD.sol`**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Plain ERC-20 demo stablecoin for the workshop. Anyone can mint: testnet only.
contract HackUSD is ERC20 {
    uint256 public constant MAX_MINT = 1_000_000e6;

    error MintTooLarge();

    constructor() ERC20("Hackathon USD", "hUSD") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        if (amount > MAX_MINT) revert MintTooLarge();
        _mint(to, amount);
    }
}
```

## 3 · Its confidential twin: cHUSD

An ERC-7984 token, backed 1:1 by hUSD. `ZamaBscConfig` points the FHE library at Zama's contracts on BNB Smart Chain; there are no addresses to copy. OpenZeppelin's wrapper gives you `wrap` (shield), `confidentialTransfer` and `unwrap` (unshield).

**`src/ConfidentialHackUSD.sol`**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {ERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/token/ERC7984/extensions/ERC7984ERC20Wrapper.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @notice Confidential hUSD: an ERC-7984 token with encrypted balances, 1:1 backed by hUSD.
/// Shield = wrap hUSD into cHUSD. Unshield = unwrap back to public hUSD.
contract ConfidentialHackUSD is ZamaBscConfig, ERC7984ERC20Wrapper {
    constructor(IERC20 hUSD)
        ERC7984("Confidential Hackathon USD", "cHUSD", "")
        ERC7984ERC20Wrapper(hUSD)
    {}
}
```

## 4 · Test it, encrypted

`TestFhevm` from `@fhevm/forge` runs a full FHEVM in memory: encrypt inputs, call, and decrypt as a given user, with the same access checks as the real network.

**`test/ConfidentialHackUSD.t.sol`**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {console} from "forge-std/console.sol";
import {HackUSD} from "../src/HackUSD.sol";
import {ConfidentialHackUSD} from "../src/ConfidentialHackUSD.sol";

contract ConfidentialHackUSDTest is TestFhevm {
    HackUSD internal hUSD;
    ConfidentialHackUSD internal cHUSD;
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");

    function setUp() public override {
        super.setUp();
        hUSD = new HackUSD();
        cHUSD = new ConfidentialHackUSD(hUSD);
        hUSD.mint(alice, 1_000e6);
        vm.startPrank(alice);
        hUSD.approve(address(cHUSD), 1_000e6);
        cHUSD.wrap(alice, 1_000e6);
        vm.stopPrank();
    }

    function test_shieldGivesEncryptedBalance() public {
        assertEq(hUSD.balanceOf(alice), 0);
        assertEq(hUSD.balanceOf(address(cHUSD)), 1_000e6);
        assertEq(decrypt(cHUSD.confidentialBalanceOf(alice), address(cHUSD), "alice"), 1_000e6);
    }

    function test_confidentialTransfer() public {
        console.log("Alice has 1,000 cHUSD. She sends Bob 250 (encrypted).");
        (externalEuint64 amount, bytes memory proof) = encryptUint64(250e6, address(cHUSD), alice);
        vm.prank(alice);
        cHUSD.confidentialTransfer(bob, amount, proof);
        console.log("On-chain, the amount and both balances are only handles.");

        uint64 aliceAfter = decrypt(cHUSD.confidentialBalanceOf(alice), address(cHUSD), "alice");
        uint64 bobAfter = decrypt(cHUSD.confidentialBalanceOf(bob), address(cHUSD), "bob");
        console.log("Alice decrypts her balance (cHUSD):", aliceAfter / 1e6);
        console.log("Bob decrypts his balance (cHUSD):  ", bobAfter / 1e6);
        assertEq(aliceAfter, 750e6);
        assertEq(bobAfter, 250e6);
    }

    function test_transferAboveBalanceMovesZero() public {
        console.log("Alice has 1,000 cHUSD. She tries to send Bob 5,000 (encrypted).");
        (externalEuint64 amount, bytes memory proof) = encryptUint64(5_000e6, address(cHUSD), alice);
        vm.prank(alice);
        cHUSD.confidentialTransfer(bob, amount, proof); // does not revert: amounts are secret
        console.log("No revert: a revert would tell everyone her balance is under 5,000.");

        uint64 aliceAfter = decrypt(cHUSD.confidentialBalanceOf(alice), address(cHUSD), "alice");
        uint64 bobAfter = decrypt(cHUSD.confidentialBalanceOf(bob), address(cHUSD), "bob");
        console.log("Alice decrypts her balance (cHUSD):", aliceAfter / 1e6);
        console.log("Bob decrypts his balance (cHUSD):  ", bobAfter / 1e6);
        console.log("FHE.select moved an encrypted 0. Only Alice and Bob can tell.");
        assertEq(aliceAfter, 1_000e6);
        assertEq(bobAfter, 0);
    }

    function test_bobCannotDecryptAliceBalance() public {
        vm.expectRevert();
        this.decryptAliceBalanceAs("bob");
    }

    function decryptAliceBalanceAs(string memory user) external returns (uint64) {
        return decrypt(cHUSD.confidentialBalanceOf(alice), address(cHUSD), user);
    }
}
```

```bash
forge test -vv
```

## 5 · Deploy to BNB Smart Chain testnet

**`script/Deploy.s.sol`**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console} from "forge-std/Script.sol";
import {HackUSD} from "../src/HackUSD.sol";
import {ConfidentialHackUSD} from "../src/ConfidentialHackUSD.sol";

/// forge script script/Deploy.s.sol --rpc-url bsc_testnet --broadcast --legacy --with-gas-price 1gwei
contract Deploy is Script {
    function run() external {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(pk);
        console.log("Deployer:", deployer);
        console.log("Chain id:", block.chainid);

        vm.startBroadcast(pk);
        HackUSD hUSD = new HackUSD();
        ConfidentialHackUSD cHUSD = new ConfidentialHackUSD(hUSD);
        hUSD.mint(deployer, 10_000e6);
        vm.stopBroadcast();

        console.log("hUSD  (ERC-20):   ", address(hUSD));
        console.log("cHUSD (ERC-7984): ", address(cHUSD));
        console.log("Minted 10,000 hUSD to deployer");
    }
}
```

```bash
forge script script/Deploy.s.sol --rpc-url bsc_testnet --broadcast --legacy --with-gas-price 1gwei
```

Copy the two printed addresses into `.env` as `HUSD=0x...` and `CHUSD=0x...`. Keep the fixed gas price: on BSC testnet, forge's fee estimate can come back as 1 wei, and that transaction never gets mined.

## 6 · Use it from code: shield, send, decrypt

The same calls a wallet app makes, with `@zama-fhe/sdk`. In a browser, swap `node()` for `web()` from `@zama-fhe/sdk/web` and use a wallet signer (see the SDK's `react-viem` example).

```bash
npm install @zama-fhe/sdk@3.9.2 viem tsx typescript @types/node --legacy-peer-deps
```

**`tsconfig.json`**

```json
{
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
```

**`app/config.ts`**

```ts
// Shared setup: viem clients and the Zama SDK for BNB Smart Chain testnet.
import { createPublicClient, createWalletClient, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet as viemBscTestnet } from "viem/chains";
import { MemoryStorage, ZamaSDK } from "@zama-fhe/sdk";
import { bscTestnet, type FheChain } from "@zama-fhe/sdk/chains";
import { createConfig } from "@zama-fhe/sdk/viem";
import { node } from "@zama-fhe/sdk/node";

export const EXPLORER = "https://testnet.bscscan.com";

export function setup() {
  const rpc = process.env.BSC_TESTNET_RPC_URL ?? bscTestnet.network;
  const account = privateKeyToAccount(process.env.PRIVATE_KEY as Hex);
  const transport = http(rpc);
  const chain = { ...bscTestnet, network: rpc } as const satisfies FheChain; // Zama preset for chain 97
  const publicClient = createPublicClient({ chain: viemBscTestnet, transport });
  const walletClient = createWalletClient({ account, chain: viemBscTestnet, transport });
  const sdk = new ZamaSDK(
    createConfig({
      chains: [chain],
      publicClient,
      walletClient,
      storage: new MemoryStorage(),
      relayers: { [chain.id]: node() }, // encryption runs in worker threads
    }),
  );
  return { account, publicClient, walletClient, sdk };
}

export function run(main: () => Promise<void>) {
  main().then(
    () => process.exit(0),
    (err) => {
      console.error(`✗ ${err?.shortMessage ?? err?.message ?? err}`);
      process.exit(1);
    },
  );
}
```

**`app/token.ts`**

```ts
// Shield hUSD into cHUSD, send cHUSD with an encrypted amount, decrypt your balance.
// Usage: npx tsx --env-file=.env app/token.ts
import { formatUnits, parseAbi, type Address } from "viem";
import { EXPLORER, run, setup } from "./config.js";

const hUSD = process.env.HUSD as Address;
const cHUSD = process.env.CHUSD as Address;
const RECIPIENT = (process.env.RECIPIENT ?? "0x000000000000000000000000000000000000dEaD") as Address;
const erc20 = parseAbi(["function mint(address to, uint256 amount)", "function balanceOf(address) view returns (uint256)"]);
const units = (n: bigint) => n * 10n ** 6n; // hUSD and cHUSD have 6 decimals: 1 token = 1,000,000 units

run(async () => {
  const { account, publicClient, walletClient, sdk } = setup();
  const token = sdk.createWrappedToken(cHUSD); // the ERC-7984 wrapper

  // 1 · Public: mint test hUSD (anyone can read this balance)
  const mint = await walletClient.writeContract({ address: hUSD, abi: erc20, functionName: "mint", args: [account.address, units(1_000n)] });
  await publicClient.waitForTransactionReceipt({ hash: mint });
  console.log(`Minted 1,000 hUSD: ${EXPLORER}/tx/${mint}`);

  // 2 · Shield: approve + wrap. From here on, the balance is encrypted.
  const shield = await token.shield(units(100n));
  console.log(`Shielded 100 hUSD into cHUSD: ${EXPLORER}/tx/${shield.txHash}`);

  // 3 · Send: the SDK encrypts 25 on this machine, with a proof for this token and this sender
  const transfer = await token.confidentialTransfer(RECIPIENT, units(25n));
  console.log(`Sent 25 cHUSD, amount encrypted: ${EXPLORER}/tx/${transfer.txHash}`);

  // 4 · Decrypt your own balance: the SDK signs a permit (no gas) and decrypts locally
  const balance = await token.balanceOf(account.address);
  console.log(`Your cHUSD balance, decrypted: ${formatUnits(balance, 6)}`);
});
```

```bash
npx tsx --env-file=.env app/token.ts
```

Open the transfer on BscScan: you see the sender, the recipient and a 32-byte handle. No amount.

## 7 · Level up: crack the vault

A vault of cHUSD locked with a password that is stored encrypted. Players send encrypted guesses; only they learn whether they were right, and the right guess takes the vault.

**`src/CrackTheVault.sol`**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64, euint256, externalEuint256} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";

/// @notice A vault of cHUSD locked with a password that is stored encrypted on-chain.
/// Guess it with an encrypted guess. Only you learn whether you were right.
/// The right password takes everything in the vault. Nobody else can see who won.
contract CrackTheVault is ZamaBscConfig {
    IERC7984 public immutable token;
    address public immutable owner;
    euint256 private password; // up to 32 characters, packed into 256 bits
    bool public passwordSet;
    mapping(address player => ebool) private results;

    event Guessed(address indexed player);

    error NotOwner();
    error PasswordAlreadySet();
    error PasswordNotSet();

    constructor(IERC7984 token_) {
        token = token_;
        owner = msg.sender;
    }

    /// @notice The owner sets the password once, encrypted on their machine.
    function setPassword(externalEuint256 encryptedPassword, bytes calldata proof) external {
        require(msg.sender == owner, NotOwner());
        require(!passwordSet, PasswordAlreadySet());
        password = FHE.fromExternal(encryptedPassword, proof);
        FHE.allowThis(password); // only this contract may use it: nobody can decrypt it
        passwordSet = true;
    }

    function guess(externalEuint256 encryptedGuess, bytes calldata proof) external {
        require(passwordSet, PasswordNotSet());
        euint256 attempt = FHE.fromExternal(encryptedGuess, proof);

        // Compare without decrypting: the contract never learns the answer either
        ebool cracked = FHE.eq(attempt, password);
        results[msg.sender] = cracked;
        FHE.allowThis(cracked);
        FHE.allow(cracked, msg.sender); // only the player can read their result

        // Pay out the whole vault if cracked, otherwise an encrypted zero. Same transaction either way.
        euint64 payout = FHE.select(cracked, token.confidentialBalanceOf(address(this)), FHE.asEuint64(0));
        FHE.allowTransient(payout, address(token));
        token.confidentialTransfer(msg.sender, payout);

        emit Guessed(msg.sender);
    }

    /// @notice Your latest result (encrypted true/false), as a handle. Decrypt it with the Zama SDK.
    function resultOf(address player) external view returns (ebool) {
        return results[player];
    }
}
```

**`test/CrackTheVault.t.sol`**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {externalEuint256} from "encrypted-types/EncryptedTypes.sol";
import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {HackUSD} from "../src/HackUSD.sol";
import {ConfidentialHackUSD} from "../src/ConfidentialHackUSD.sol";
import {CrackTheVault} from "../src/CrackTheVault.sol";

contract CrackTheVaultTest is TestFhevm {
    HackUSD internal hUSD;
    ConfidentialHackUSD internal cHUSD;
    CrackTheVault internal vault;
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");

    // A password is packed into 256 bits, like bytes32("..."). The SDK client does the same.
    // forge-lint: disable-next-line(unsafe-typecast)
    uint256 internal constant PASSWORD = uint256(bytes32("open sesame"));

    function setUp() public override {
        super.setUp();
        hUSD = new HackUSD();
        cHUSD = new ConfidentialHackUSD(hUSD);
        vault = new CrackTheVault(cHUSD);

        // The owner (this test contract) sets the password, encrypted
        (externalEuint256 pw, bytes memory proof) = encryptUint256(PASSWORD, address(vault), address(this));
        vault.setPassword(pw, proof);

        // Fill the vault with 100 cHUSD (100e6 = 100 with 6 decimals)
        hUSD.mint(address(this), 100e6);
        hUSD.approve(address(cHUSD), 100e6);
        cHUSD.wrap(address(vault), 100e6);
    }

    function test_wrongPasswordGetsNothing() public {
        _guess(alice, "password123");
        assertFalse(decrypt(vault.resultOf(alice), address(vault), "alice"));
        assertEq(decrypt(cHUSD.confidentialBalanceOf(alice), address(cHUSD), "alice"), 0);
    }

    function test_rightPasswordTakesTheVault() public {
        _guess(alice, "open sesame");
        assertTrue(decrypt(vault.resultOf(alice), address(vault), "alice"));
        assertEq(decrypt(cHUSD.confidentialBalanceOf(alice), address(cHUSD), "alice"), 100e6);
    }

    function test_secondWinnerGetsNothing() public {
        _guess(alice, "open sesame");
        _guess(bob, "open sesame");
        assertTrue(decrypt(vault.resultOf(bob), address(vault), "bob"));
        assertEq(decrypt(cHUSD.confidentialBalanceOf(bob), address(cHUSD), "bob"), 0);
    }

    function test_bobCannotReadAliceResult() public {
        _guess(alice, "open sesame");
        vm.expectRevert();
        this.decryptResultAs(alice, "bob");
    }

    function test_storageHoldsNoPassword() public view {
        // A `string private password` would be readable here. This slot holds only a handle.
        bytes32 slot0 = vm.load(address(vault), bytes32(uint256(0)));
        assertTrue(slot0 != bytes32(0));
        assertTrue(uint256(slot0) != PASSWORD);
    }

    function test_onlyOwnerSetsPasswordOnce() public {
        (externalEuint256 pw, bytes memory proof) = encryptUint256(1, address(vault), alice);
        vm.prank(alice);
        vm.expectRevert(CrackTheVault.NotOwner.selector);
        vault.setPassword(pw, proof);

        (pw, proof) = encryptUint256(1, address(vault), address(this));
        vm.expectRevert(CrackTheVault.PasswordAlreadySet.selector);
        vault.setPassword(pw, proof);
    }

    function decryptResultAs(address player, string memory user) external returns (bool) {
        return decrypt(vault.resultOf(player), address(vault), user);
    }

    function _guess(address player, bytes32 attempt) internal {
        (externalEuint256 g, bytes memory proof) = encryptUint256(uint256(attempt), address(vault), player);
        vm.prank(player);
        vault.guess(g, proof);
    }
}
```

**`script/DeployVault.s.sol`**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console} from "forge-std/Script.sol";
import {HackUSD} from "../src/HackUSD.sol";
import {ConfidentialHackUSD} from "../src/ConfidentialHackUSD.sol";
import {CrackTheVault} from "../src/CrackTheVault.sol";

/// CHUSD=0x… forge script script/DeployVault.s.sol --rpc-url bsc_testnet --broadcast --legacy --with-gas-price 1gwei
/// Then set the password: npx tsx --env-file=.env app/vault.ts set "your password"
/// Deploys CrackTheVault for an existing cHUSD and fills it with 100 cHUSD.
contract DeployVault is Script {
    uint256 internal constant PRIZE = 100e6; // 100 cHUSD (6 decimals)

    function run() external {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        ConfidentialHackUSD cHUSD = ConfidentialHackUSD(vm.envAddress("CHUSD"));
        HackUSD hUSD = HackUSD(address(cHUSD.underlying()));

        vm.startBroadcast(pk);
        CrackTheVault vault = new CrackTheVault(cHUSD); // draws the secret code
        hUSD.mint(vm.addr(pk), PRIZE);
        hUSD.approve(address(cHUSD), PRIZE);
        cHUSD.wrap(address(vault), PRIZE); // shield 100 hUSD straight into the vault
        vm.stopBroadcast();

        console.log("CrackTheVault:", address(vault));
        console.log("Prize: 100 cHUSD, amount now encrypted inside the vault");
    }
}
```

**`app/vault.ts`**

```ts
// CrackTheVault from the command line.
// Owner:  npx tsx --env-file=.env app/vault.ts set "math not magic"
// Player: npx tsx --env-file=.env app/vault.ts guess "abracadabra"
import { hexToBigInt, parseAbi, stringToHex, type Address } from "viem";
import { EXPLORER, run, setup } from "./config.js";

const VAULT = process.env.VAULT as Address;
const abi = parseAbi([
  "function setPassword(bytes32 encryptedPassword, bytes proof)",
  "function guess(bytes32 encryptedGuess, bytes proof)",
  "function resultOf(address player) view returns (bytes32)",
]);

// "Math Not Magic" → 256 bits, exactly like bytes32("math not magic") in Solidity
function toUint256(text: string): bigint {
  const clean = text.trim().toLowerCase();
  if (!clean || new TextEncoder().encode(clean).length > 32) throw new Error("1 to 32 characters");
  return hexToBigInt(stringToHex(clean, { size: 32 }));
}

run(async () => {
  const [command, ...words] = process.argv.slice(2);
  if (command !== "set" && command !== "guess") throw new Error('Use: set "password" or guess "password"');
  const { account, publicClient, walletClient, sdk } = setup();

  // Encrypt for this vault and this sender. Only the handle and the proof go on-chain.
  const { encryptedValues, inputProof } = await sdk.encrypt({
    values: [{ type: "euint256", value: toUint256(words.join(" ")) }],
    contractAddress: VAULT,
    userAddress: account.address,
  });
  const functionName = command === "set" ? "setPassword" : "guess";
  const hash = await walletClient.writeContract({ address: VAULT, abi, functionName, args: [encryptedValues[0], inputProof] });
  await publicClient.waitForTransactionReceipt({ hash });
  console.log(`${functionName}: ${EXPLORER}/tx/${hash}`);
  if (command === "set") return;

  // Decrypt your private result. The coprocessors may need a few seconds after the receipt.
  await sdk.permits.grantPermit([VAULT]);
  const handle = await publicClient.readContract({ address: VAULT, abi, functionName: "resultOf", args: [account.address] });
  for (let attempt = 1; ; attempt++) {
    try {
      const out = await sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: VAULT }]);
      console.log(out[handle] ? "🔓 Cracked! The vault's cHUSD is yours." : "🔒 Wrong password.");
      return;
    } catch (err) {
      if (attempt === 10) throw err;
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
});
```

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
