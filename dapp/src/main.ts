// Confidential wallet: what a user does with cHUSD on BNB Smart Chain testnet, in the browser.
// Built with @zama-fhe/sdk (web transport) + viem + MetaMask. Mounted into the deck by mountDapp().
// Each action shows, in the code pane, the SDK code it is running.
import { createPublicClient, createWalletClient, custom, formatUnits, getAddress, http, parseAbi, parseUnits, type EIP1193Provider } from "viem";
import { bscTestnet as viemBscTestnet } from "viem/chains";
import { IndexedDBStorage, ZamaSDK, createConfig, type Address, type WrappedToken } from "@zama-fhe/sdk";
import { bscTestnet } from "@zama-fhe/sdk/chains";
import { web } from "@zama-fhe/sdk/web";
import { ViemProvider, ViemSigner } from "@zama-fhe/sdk/viem";

const EXPLORER = "https://testnet.bscscan.com";
const DECIMALS = 6;
const ERC20 = parseAbi(["function balanceOf(address) view returns (uint256)", "function mint(address,uint256)"]);

type Deployment = { hUSD: Address; cHUSD: Address };
type Ctx = { account: Address; sdk: ZamaSDK; token: WrappedToken; deployment: Deployment; publicClient: ReturnType<typeof createPublicClient>; ethereum: EIP1193Provider };

const fmt = (v: bigint) => Number(formatUnits(v, DECIMALS)).toLocaleString("en-US", { maximumFractionDigits: 2 });
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

// The code each button runs, as the audience should write it.
const CODE: Record<string, string> = {
  connect: `// Connect MetaMask on chain 97, then create the SDK
const sdk = new ZamaSDK(createConfig({
  chains: [bscTestnet],                 // Zama's chain-97 preset
  provider: new ViemProvider({ publicClient }),       // reads
  signer: new ViemSigner({ walletClient, ethereum }), // signs
  relayers: { [bscTestnet.id]: web() },  // encrypts in a worker
  storage: new IndexedDBStorage("app"),  // keeps permits, keys
}));
const token = sdk.createWrappedToken(cHUSD);  // cHUSD + shield`,
  mint: `// A plain ERC-20 call with viem: nothing confidential yet
// 1_000n * 10n ** 6n = 1,000 hUSD (6 decimals)
await walletClient.writeContract({        // MetaMask signs 1 tx
  address: hUSD, abi: erc20Abi,
  functionName: "mint", args: [account, 1_000n * 10n ** 6n],
});
// Anyone can read this balance on BscScan
const pub = await publicClient.readContract({ address: hUSD,
  abi: erc20Abi, functionName: "balanceOf", args: [account] });`,
  shield: `// Shield: approve hUSD, then wrap it into cHUSD (two transactions)
// 100n * 10n ** 6n = 100,000,000 units = 100 hUSD (6 decimals)
await token.shield(100n * 10n ** 6n, {
  onApprovalSubmitted: (tx) => log("Approve", tx),  // tx 1
  onShieldSubmitted:   (tx) => log("Shield", tx),   // tx 2
});
// Your cHUSD balance is now an encrypted handle on-chain`,
  send: `// Send: the SDK encrypts the amount here, in the browser,
// for this contract and this sender, and attaches a proof
// 25n * 10n ** 6n = 25,000,000 units = 25 cHUSD (6 decimals)
await token.confidentialTransfer(recipient, 25n * 10n ** 6n, {
  onEncryptComplete:   () => log("Encrypted"),  // proof built
  onTransferSubmitted: (tx) => log("Sent", tx), // tx hash
});
// On-chain: from, to, and a handle. No amount.`,
  decrypt: `// 1 · Permit: one EIP-712 signature, no gas, scoped to cHUSD
await sdk.permits.grantPermit([cHUSD]);

// 2 · Decrypt: the relayer returns it re-encrypted for your
//     local key, and the SDK decrypts it in the browser
const balance = await token.balanceOf(account);  // a bigint`,
  clear: `// Delete the permit and the browser's decryption key (no gas).
// The next decrypt asks for a new signature.
await sdk.permits.clear();

// Or only the permits for some contracts:
// await sdk.permits.revokePermits([cHUSD]);`,
};

export function mountDapp(root: HTMLElement, opts: { rpcUrl: string; deployment: Deployment; defaultRecipient?: string }) {
  root.innerHTML = `
  <div class="dapp">
    <div class="dapp-head">
      <div><p class="dapp-title">Confidential wallet</p><p class="dapp-sub">BNB Smart Chain testnet · cHUSD</p></div>
      <button class="dapp-btn primary" data-act="connect">Connect MetaMask</button>
    </div>
    <div class="dapp-grid">
      <div class="dapp-card">
        <p class="dapp-label">hUSD · public ERC-20</p>
        <p class="dapp-figure" data-out="pub">—</p>
        <button class="dapp-btn" data-act="mint" disabled>Get 1,000 hUSD</button>
      </div>
      <div class="dapp-card conf">
        <p class="dapp-label">cHUSD · confidential</p>
        <p class="dapp-figure" data-out="conf">••••••</p>
        <div class="dapp-row"><button class="dapp-btn" data-act="decrypt" disabled>Decrypt</button><button class="dapp-btn" data-act="clear" disabled>Clear permit</button></div>
      </div>
      <div class="dapp-card">
        <p class="dapp-label">Shield hUSD → cHUSD</p>
        <input class="dapp-input" data-in="shield" value="100" inputmode="decimal">
        <button class="dapp-btn" data-act="shield" disabled>Shield</button>
      </div>
      <div class="dapp-card">
        <p class="dapp-label">Send cHUSD, amount encrypted</p>
        <input class="dapp-input" data-in="to" placeholder="0x… recipient" value="${opts.defaultRecipient ?? ""}">
        <input class="dapp-input" data-in="amount" value="25" inputmode="decimal">
        <button class="dapp-btn" data-act="send" disabled>Encrypt and send</button>
      </div>
    </div>
    <div class="dapp-bottom">
      <pre class="dapp-code" data-out="code"></pre>
      <div class="dapp-log" data-out="log"></div>
    </div>
  </div>`;

  const $ = <T extends HTMLElement>(sel: string) => root.querySelector(sel) as T;
  const log = (html: string, cls = "") => {
    const p = document.createElement("p");
    p.className = cls;
    p.innerHTML = html;
    $("[data-out=log]").prepend(p);
  };
  const showCode = (act: string) => ($("[data-out=code]").innerHTML = `<code>${esc(CODE[act]).replace(/(\/\/[^\n]*)/g, '<span class="tok-c">$1</span>')}</code>`);
  const txLink = (label: string, hash: string) => log(`${label} · <a href="${EXPLORER}/tx/${hash}" target="_blank">${short(hash)}</a>`);
  let ctx: Ctx | null = null;

  const setBusy = (busy: boolean) =>
    root.querySelectorAll<HTMLButtonElement>("[data-act]").forEach((b) => (b.disabled = busy || (!ctx && b.dataset.act !== "connect")));

  const reset = (why: string) => {
    ctx = null;
    $("[data-act=connect]").textContent = "Connect MetaMask";
    $("[data-out=pub]").textContent = "—";
    $("[data-out=conf]").textContent = "••••••";
    log(`${why}. Connect again.`);
    setBusy(false);
  };

  async function refreshPublic() {
    if (!ctx) return;
    const bal = await ctx.publicClient.readContract({ address: ctx.deployment.hUSD, abi: ERC20, functionName: "balanceOf", args: [ctx.account] });
    $("[data-out=pub]").textContent = `${fmt(bal)} hUSD`;
    $("[data-out=conf]").textContent = "••••••"; // any change makes a decrypted value stale
  }

  async function connect() {
    const ethereum = (window as unknown as { ethereum?: EIP1193Provider }).ethereum;
    if (!ethereum) return log("No wallet found. Install MetaMask.", "bad");
    // Switch chain first, then ask for accounts: MetaMask grants account access per chain.
    try {
      await ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x61" }] });
    } catch (err: any) {
      if (err?.code !== 4902) throw err;
      await ethereum.request({
        method: "wallet_addEthereumChain",
        params: [{ chainId: "0x61", chainName: "BNB Smart Chain Testnet", nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 }, rpcUrls: [opts.rpcUrl], blockExplorerUrls: [EXPLORER] }],
      });
    }
    const [raw] = (await ethereum.request({ method: "eth_requestAccounts" })) as string[];
    const account = getAddress(raw) as Address;
    const publicClient = createPublicClient({ chain: viemBscTestnet, transport: http(opts.rpcUrl) });
    const walletClient = createWalletClient({ account, chain: viemBscTestnet, transport: custom(ethereum) });
    const chain = { ...bscTestnet, network: opts.rpcUrl } as const;
    const sdk = new ZamaSDK(
      createConfig({
        chains: [chain],
        provider: new ViemProvider({ publicClient }),
        signer: new ViemSigner({ walletClient, ethereum }),
        storage: new IndexedDBStorage("zama-workshop"),
        permitStorage: new IndexedDBStorage("zama-workshop-permits"),
        relayers: { [chain.id]: web() },
      }),
    );
    ctx = { account, sdk, token: sdk.createWrappedToken(opts.deployment.cHUSD), deployment: opts.deployment, publicClient, ethereum };
    // Never show a value decrypted for another account or chain.
    const e = ethereum as any;
    e.on?.("accountsChanged", (a: string[]) => ctx && getAddress(a[0] ?? "0x0000000000000000000000000000000000000000") !== ctx.account && reset("Account changed"));
    e.on?.("chainChanged", (c: string) => ctx && c !== "0x61" && reset("Network changed"));
    $("[data-act=connect]").textContent = short(account);
    log(`Connected ${short(account)} on BNB Smart Chain testnet`, "good");
    await refreshPublic();
  }

  const actions: Record<string, () => Promise<void>> = {
    connect,
    async mint() {
      const walletClient = createWalletClient({ account: ctx!.account, chain: viemBscTestnet, transport: custom(ctx!.ethereum) });
      const hash = await walletClient.writeContract({ address: ctx!.deployment.hUSD, abi: ERC20, functionName: "mint", args: [ctx!.account, parseUnits("1000", DECIMALS)] });
      txLink("Minted 1,000 hUSD", hash);
      await ctx!.publicClient.waitForTransactionReceipt({ hash });
      await refreshPublic();
    },
    async decrypt() {
      log("Sign the decryption permit in MetaMask (no gas)…");
      await ctx!.sdk.permits.grantPermit([ctx!.deployment.cHUSD]);
      log("Permit signed. Decrypting…");
      const v = await ctx!.token.balanceOf(ctx!.account);
      $("[data-out=conf]").textContent = `${fmt(v)} cHUSD`;
      log(`Decrypted locally: ${fmt(v)} cHUSD`, "good");
    },
    async clear() {
      await ctx!.sdk.permits.clear();
      $("[data-out=conf]").textContent = "••••••";
      log("Permit and decryption key deleted. Decrypt will ask for a new signature.");
    },
    async shield() {
      const amount = parseUnits($<HTMLInputElement>("[data-in=shield]").value, DECIMALS);
      log(`Shielding ${fmt(amount)} hUSD: approve, then wrap…`);
      await ctx!.token.shield(amount, {
        onApprovalSubmitted: (h) => txLink("Approve", h),
        onShieldSubmitted: (h) => txLink("Shield", h),
      });
      log(`Shielded ${fmt(amount)} hUSD into cHUSD`, "good");
      await refreshPublic();
    },
    async send() {
      const to = getAddress($<HTMLInputElement>("[data-in=to]").value.trim()) as Address;
      const amount = parseUnits($<HTMLInputElement>("[data-in=amount]").value, DECIMALS);
      log(`Encrypting ${fmt(amount)} cHUSD in your browser…`);
      await ctx!.token.confidentialTransfer(to, amount, {
        onEncryptComplete: () => log("Encrypted (FHE) with a proof. Only the ciphertext leaves this page."),
        onTransferSubmitted: (h) => txLink(`Sent to ${short(to)}, amount hidden`, h),
      });
      log("Transfer confirmed. Open it on BscScan: no amount.", "good");
      $("[data-out=conf]").textContent = "••••••";
    },
  };

  // MetaMask error 4100: the account isn't authorized for this site on this chain. Ask again, retry once.
  const isUnauthorized = (err: any): boolean => !!err && (err.code === 4100 || isUnauthorized(err.cause));
  async function run(act: string) {
    try {
      await actions[act]();
    } catch (err) {
      if (!ctx || !isUnauthorized(err)) throw err;
      log("MetaMask needs to authorize this account again…");
      await ctx.ethereum.request({ method: "wallet_requestPermissions", params: [{ eth_accounts: {} }] } as any);
      await actions[act]();
    }
  }

  root.addEventListener("click", async (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-act]");
    if (!btn || btn.disabled) return;
    showCode(btn.dataset.act!);
    setBusy(true);
    try {
      await run(btn.dataset.act!);
    } catch (err: any) {
      log(`✗ ${err?.shortMessage ?? err?.message ?? err}`, "bad");
    } finally {
      setBusy(false);
    }
  });
  showCode("connect");
  setBusy(false);
}
