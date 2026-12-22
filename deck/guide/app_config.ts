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
