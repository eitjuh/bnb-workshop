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
