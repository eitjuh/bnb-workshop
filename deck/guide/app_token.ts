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
