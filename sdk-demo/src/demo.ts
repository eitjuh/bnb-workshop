// Live SDK demo on BNB Smart Chain testnet: shield → encrypted transfer → decrypt.
// Based on the official zama-ai/sdk examples/node-viem (v3.9.2).
//
// Env: PRIVATE_KEY, BSC_TESTNET_RPC_URL, and the addresses that the deploy step wrote
// to ../deck/backup/deployment.json (or HUSD_ADDRESS / CHUSD_ADDRESS).
import "./safe-output.js"; // first: hides secrets in all output
import { readFileSync, writeFileSync } from "node:fs";
import { createPublicClient, createWalletClient, formatUnits, http, parseAbi } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet as viemBscTestnet } from "viem/chains";
import { MemoryStorage, ZamaSDK, type Address } from "@zama-fhe/sdk";
import { bscTestnet, type FheChain } from "@zama-fhe/sdk/chains";
import { createConfig } from "@zama-fhe/sdk/viem";
import { node } from "@zama-fhe/sdk/node";

const DEPLOYMENT_FILE = new URL("../../deck/backup/deployment.json", import.meta.url);
const RESULT_FILE = new URL("../../deck/backup/sdk-result.json", import.meta.url);
const EXPLORER = "https://testnet.bscscan.com";

const DECIMALS = 6;
const SHIELD_AMOUNT = 1_000n * 10n ** 6n; // 1,000 hUSD → cHUSD
const TRANSFER_AMOUNT = 250n * 10n ** 6n; //   250 cHUSD, encrypted, to a fresh account

const fmt = (v: bigint, sym: string) => `${formatUnits(v, DECIMALS)} ${sym}`;
const step = (n: number, title: string) => console.log(`\n▸ STEP ${n} · ${title}`);
const tx = (label: string, hash: string) => console.log(`  ${label}: ${EXPLORER}/tx/${hash}`);

function loadAddresses(): { hUSD: Address; cHUSD: Address } {
  if (process.env.HUSD_ADDRESS && process.env.CHUSD_ADDRESS) {
    return { hUSD: process.env.HUSD_ADDRESS as Address, cHUSD: process.env.CHUSD_ADDRESS as Address };
  }
  const d = JSON.parse(readFileSync(DEPLOYMENT_FILE, "utf8"));
  return { hUSD: d.hUSD, cHUSD: d.cHUSD };
}

async function main() {
  const PRIVATE_KEY = process.env.PRIVATE_KEY as `0x${string}` | undefined;
  const RPC = process.env.BSC_TESTNET_RPC_URL ?? bscTestnet.network;
  if (!PRIVATE_KEY) throw new Error("Missing env: PRIVATE_KEY");
  const { hUSD, cHUSD } = loadAddresses();

  step(1, "Set up the Zama SDK for BNB Smart Chain testnet");
  const alice = privateKeyToAccount(PRIVATE_KEY);
  const bob = privateKeyToAccount(generatePrivateKey()); // fresh account: decrypting needs no gas
  console.log(`  Alice (sender):    ${alice.address}`);
  console.log(`  Bob (fresh wallet): ${bob.address}`);
  console.log(`  cHUSD (ERC-7984):  ${EXPLORER}/address/${cHUSD}`);

  const transport = http(RPC);
  const chain = { ...bscTestnet, network: RPC } as const satisfies FheChain;
  const publicClient = createPublicClient({ chain: viemBscTestnet, transport });
  const sdkFor = (account: typeof alice) =>
    new ZamaSDK(
      createConfig({
        chains: [chain],
        publicClient,
        walletClient: createWalletClient({ account, chain: viemBscTestnet, transport }),
        storage: new MemoryStorage(),
        relayers: { [chain.id]: node() },
      }),
    );
  using sdkAlice = sdkFor(alice);
  using sdkBob = sdkFor(bob);
  const tokenAlice = sdkAlice.createWrappedToken(cHUSD);
  const tokenBob = sdkBob.createToken(cHUSD);

  const erc20 = parseAbi(["function balanceOf(address) view returns (uint256)", "function mint(address,uint256)"]);
  let publicBalance = await publicClient.readContract({ address: hUSD, abi: erc20, functionName: "balanceOf", args: [alice.address] });
  if (publicBalance < SHIELD_AMOUNT) {
    const walletAlice = createWalletClient({ account: alice, chain: viemBscTestnet, transport });
    const hash = await walletAlice.writeContract({ address: hUSD, abi: erc20, functionName: "mint", args: [alice.address, 10_000n * 10n ** 6n] });
    await publicClient.waitForTransactionReceipt({ hash });
    tx("Minted 10,000 hUSD", hash);
    publicBalance = await publicClient.readContract({ address: hUSD, abi: erc20, functionName: "balanceOf", args: [alice.address] });
  }
  console.log(`  Alice public hUSD: ${fmt(publicBalance, "hUSD")}  ← anyone can read this`);

  step(2, `Shield ${fmt(SHIELD_AMOUNT, "hUSD")} into confidential cHUSD`);
  const shield = await tokenAlice.shield(SHIELD_AMOUNT, {
    onApprovalSubmitted: (h) => tx("Approve", h),
    onShieldSubmitted: (h) => tx("Shield ", h),
  });
  console.log(`  ✓ Shielded in tx ${shield.txHash.slice(0, 10)}…`);

  step(3, `Send ${fmt(TRANSFER_AMOUNT, "cHUSD")} to Bob, amount encrypted on this machine`);
  const transfer = await tokenAlice.confidentialTransfer(bob.address, TRANSFER_AMOUNT, {
    onEncryptComplete: () => console.log("  ✓ Amount encrypted locally (FHE), proof attached"),
    onTransferSubmitted: (h) => tx("Transfer", h),
  });
  const handle = await tokenAlice.confidentialBalanceOf(bob.address);
  console.log(`  On-chain, Bob's balance is only a handle: ${handle.slice(0, 18)}…`);
  console.log(`  → Open the transfer on BscScan: no amount anywhere.`);

  step(4, "Decrypt: each owner reads only their own balance");
  const aliceBalance = await tokenAlice.balanceOf(alice.address);
  console.log(`  Alice decrypts her balance: ${fmt(aliceBalance, "cHUSD")}`);
  const bobBalance = await tokenBob.balanceOf(bob.address);
  console.log(`  Bob decrypts his balance:   ${fmt(bobBalance, "cHUSD")}`);
  console.log("\n✓ DONE · encrypted DeFi on BNB Smart Chain testnet");

  writeFileSync(
    RESULT_FILE,
    JSON.stringify(
      { at: new Date().toISOString(), alice: alice.address, bob: bob.address, cHUSD, shieldTx: shield.txHash, transferTx: transfer.txHash, bobHandle: handle, aliceBalance: aliceBalance.toString(), bobBalance: bobBalance.toString() },
      null,
      2,
    ),
  );
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(`\n✗ ${err?.name ?? "Error"}: ${err?.message ?? err}`);
    process.exit(1);
  },
);
