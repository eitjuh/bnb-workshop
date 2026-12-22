// Shared setup for the CrackTheVault scripts.
import "./safe-output.js"; // first: hides secrets in all output
import { existsSync, readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, hexToBigInt, http, parseAbi, stringToHex, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet as viemBscTestnet } from "viem/chains";
import { MemoryStorage, ZamaSDK, type Address } from "@zama-fhe/sdk";
import { bscTestnet, type FheChain } from "@zama-fhe/sdk/chains";
import { createConfig } from "@zama-fhe/sdk/viem";
import { node } from "@zama-fhe/sdk/node";

export const EXPLORER = "https://testnet.bscscan.com";
export const VAULT_ABI = parseAbi([
  "function setPassword(bytes32 encryptedPassword, bytes proof)",
  "function guess(bytes32 encryptedGuess, bytes proof)",
  "function resultOf(address player) view returns (bytes32)",
  "function passwordSet() view returns (bool)",
]);

/** "Open Sesame" → 256 bits, like bytes32("open sesame") in Solidity. Case and outer spaces don't count. */
export function passwordToUint256(password: string): bigint {
  const clean = password.trim().toLowerCase();
  if (!clean) throw new Error("Empty password");
  if (new TextEncoder().encode(clean).length > 32) throw new Error("Passwords are at most 32 bytes");
  return hexToBigInt(stringToHex(clean, { size: 32 }));
}

/** The vault address: VAULT if set, else the latest vault deploy, else deployment.json. */
export function vaultAddress(): Address {
  if (process.env.VAULT) return process.env.VAULT as Address; // attendees pass the address from the slide
  const run = new URL("../../contracts/broadcast/DeployVault.s.sol/97/run-latest.json", import.meta.url);
  if (existsSync(run)) {
    const j = JSON.parse(readFileSync(run, "utf8"));
    const created = j.transactions.find((t: any) => t.transactionType === "CREATE" && t.contractName === "CrackTheVault");
    if (created) return created.contractAddress;
  }
  const dep = JSON.parse(readFileSync(new URL("../../deck/backup/deployment.json", import.meta.url), "utf8"));
  if (!dep.vault) throw new Error("No vault deployed yet");
  return dep.vault;
}

export function clients() {
  const rpc = process.env.BSC_TESTNET_RPC_URL ?? process.env.BNB_SMART_CHAIN_RPC_URL ?? bscTestnet.network;
  const account = privateKeyToAccount(process.env.PRIVATE_KEY as Hex);
  const transport = http(rpc);
  const chain = { ...bscTestnet, network: rpc } as const satisfies FheChain;
  const publicClient = createPublicClient({ chain: viemBscTestnet, transport });
  const walletClient = createWalletClient({ account, chain: viemBscTestnet, transport });
  const sdk = new ZamaSDK(
    createConfig({ chains: [chain], publicClient, walletClient, storage: new MemoryStorage(), relayers: { [chain.id]: node() } }),
  );
  return { account, publicClient, walletClient, sdk };
}

export function run(main: () => Promise<void>) {
  main().then(
    () => process.exit(0),
    (err) => {
      console.error(`\n✗ ${err?.name ?? "Error"}: ${err?.shortMessage ?? err?.message ?? err}`);
      process.exit(1);
    },
  );
}
