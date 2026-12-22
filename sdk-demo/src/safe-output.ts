// Every script imports this first. It hides .env secrets, the private RPC URL, local paths and
// the user's name in everything the process prints, including errors and crashes.
import { basename } from "node:path";
import { createRedactor, protectProcessOutput } from "../../shared/redact.mjs";

// guess.ts prints the player's guess. A right guess is the password, and showing it is the game.
const keep = basename(process.argv[1] ?? "") === "guess.ts" ? ["VAULT_PASSWORD"] : [];
protectProcessOutput(createRedactor({ keep }));
