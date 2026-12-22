// E2E harness: a fake EIP-1193 wallet (throwaway testnet key from the URL hash) + scripted clicks.
import { createWalletClient, createPublicClient, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

const key = new URLSearchParams(location.hash.slice(1)).get("k") as Hex;
const rpc = new URLSearchParams(location.hash.slice(1)).get("rpc")!;
const account = privateKeyToAccount(key);
const wallet = createWalletClient({ account, chain: bscTestnet, transport: http(rpc) });
const pub = createPublicClient({ chain: bscTestnet, transport: http(rpc) });

(window as any).ethereum = {
  async request({ method, params }: { method: string; params?: any[] }) {
    switch (method) {
      case "eth_requestAccounts": case "eth_accounts": return [account.address];
      case "eth_chainId": return "0x61";
      case "wallet_switchEthereumChain": case "wallet_addEthereumChain": return null;
      case "eth_signTypedData_v4": { const td = JSON.parse(params![1]); delete td.types.EIP712Domain; return account.signTypedData(td); }
      case "personal_sign": return account.signMessage({ message: { raw: params![0] } });
      case "eth_sendTransaction": {
        const t = params![0];
        return wallet.sendTransaction({ to: t.to, data: t.data, value: t.value ? BigInt(t.value) : undefined, gas: t.gas ? BigInt(t.gas) : undefined });
      }
      default: return pub.request({ method: method as any, params: params as any });
    }
  },
  on() {}, removeListener() {},
};

const out = document.getElementById("result")!;
const say = (s: string) => { out.textContent += s + "\n"; };
const { mountDapp } = await import("../dapp/dapp.js" as any);
const [config, deployment] = await Promise.all([fetch("/api/config").then((r) => r.json()), fetch("/api/deployment").then((r) => r.json())]);
const root = document.getElementById("app")!;
mountDapp(root, { rpcUrl: config.rpcUrl, deployment, defaultRecipient: config.defaultRecipient });

const click = async (act: string, timeoutMs = 240_000) => {
  const btn = root.querySelector<HTMLButtonElement>(`[data-act=${act}]`)!;
  btn.click();
  const t0 = Date.now();
  await new Promise((r) => setTimeout(r, 300));
  while (Date.now() - t0 < timeoutMs && btn.disabled) await new Promise((r) => setTimeout(r, 500));
  say(`${act} done in ${Math.round((Date.now() - t0) / 1000)} s`);
};
for (const a of ["connect", "mint", "shield", "send", "decrypt"]) await click(a);
say("LOG:\n" + root.querySelector("[data-out=log]")!.textContent);
say("CONF: " + root.querySelector("[data-out=conf]")!.textContent + " PUB: " + root.querySelector("[data-out=pub]")!.textContent);
say("FINISHED");
