// Guess the vault password: encrypt the guess, send it, decrypt your private result.
// Usage: npm run guess -- "open sesame"
import { EXPLORER, VAULT_ABI, clients, passwordToUint256, run, vaultAddress } from "./vault.js";

run(async () => {
  const attempt = process.argv.slice(2).join(" ");
  const value = passwordToUint256(attempt);
  const vault = vaultAddress();
  const { account, publicClient, walletClient, sdk } = clients();

  console.log(`▸ Trying "${attempt.trim().toLowerCase()}" on ${EXPLORER}/address/${vault}`);

  // 1 · Encrypt the guess for this vault and this player
  const { encryptedValues, inputProof } = await sdk.encrypt({
    values: [{ type: "euint256", value }],
    contractAddress: vault,
    userAddress: account.address,
  });
  console.log(`  ✓ Guess encrypted on this machine: ${encryptedValues[0].slice(0, 18)}…`);

  // 2 · Send it. On-chain, nobody can see what you typed.
  const hash = await walletClient.writeContract({ address: vault, abi: VAULT_ABI, functionName: "guess", args: [encryptedValues[0], inputProof] });
  console.log(`  Tx: ${EXPLORER}/tx/${hash}`);
  await publicClient.waitForTransactionReceipt({ hash });
  console.log("  ✓ Mined. The contract compared it to the password, both encrypted");

  // 3 · Decrypt your own result (permit: one signature, no gas)
  await sdk.permits.grantPermit([vault]);
  const handle = await publicClient.readContract({ address: vault, abi: VAULT_ABI, functionName: "resultOf", args: [account.address] });
  let cracked: boolean | undefined;
  for (let i = 0; i < 10 && cracked === undefined; i++) {
    try {
      const out = await sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: vault }]);
      cracked = Boolean(out[handle]);
    } catch (err) {
      if (i === 9) throw err;
      await new Promise((r) => setTimeout(r, 3000)); // the coprocessors may still be computing
    }
  }
  console.log(cracked ? "\n  🔓 CRACKED! The vault's cHUSD is now yours" : "\n  🔒 Wrong password. The vault stays shut");
  console.log("  Only you can decrypt this result. Everyone else sees a handle.");
});
