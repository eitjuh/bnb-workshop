// The vault owner sets the password, encrypted on this machine. Reads VAULT_PASSWORD from .env.
import { EXPLORER, VAULT_ABI, clients, passwordToUint256, run, vaultAddress } from "./vault.js";

run(async () => {
  const password = process.env.VAULT_PASSWORD;
  if (!password) throw new Error("Set VAULT_PASSWORD in .env");
  const vault = vaultAddress();
  const { account, publicClient, walletClient, sdk } = clients();

  console.log(`▸ Setting the password of ${EXPLORER}/address/${vault}`);
  const { encryptedValues, inputProof } = await sdk.encrypt({
    values: [{ type: "euint256", value: passwordToUint256(password) }],
    contractAddress: vault,
    userAddress: account.address,
  });
  console.log(`  ✓ Password encrypted on this machine: ${encryptedValues[0].slice(0, 18)}…`);
  const hash = await walletClient.writeContract({ address: vault, abi: VAULT_ABI, functionName: "setPassword", args: [encryptedValues[0], inputProof] });
  await publicClient.waitForTransactionReceipt({ hash });
  console.log(`  ✓ Password set · ${EXPLORER}/tx/${hash}`);
  console.log("  On-chain it's a handle. Nobody can decrypt it, not even the owner's wallet.");
});
