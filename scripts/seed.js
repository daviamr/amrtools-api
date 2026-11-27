/**
 * Cria/atualiza offsets e uma licença de teste no Firestore.
 *
 * Uso:
 *   cp .env.example .env
 *   # coloque serviceAccount.json e ajuste o caminho
 *   npm run seed
 *
 * Opcional:
 *   SEED_UUID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
 *   SEED_DAYS=30
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { initFirebase, admin, getDb } from "../src/firebase.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const seedData = resolve(root, "seed-data");

function loadJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

initFirebase();
const db = getDb();

const game = loadJson(resolve(seedData, "offsets-game.json"));
const rf = loadJson(resolve(seedData, "offsets-rfclient.json"));

await db.collection("offsets").doc("game").set(game, { merge: true });
await db.collection("offsets").doc("rfclient").set(rf, { merge: true });

const uuid = (process.env.SEED_UUID || randomUUID()).toLowerCase();
const days = Number(process.env.SEED_DAYS || 30);
const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

await db.collection("licenses").doc(uuid).set(
  {
    active: true,
    expiresAt: admin.firestore.Timestamp.fromDate(expiresAt),
    hwid: null,
    note: "seed",
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  },
  { merge: true }
);

console.log("Seed OK");
console.log("  offsets/game + offsets/rfclient");
console.log(`  licenses/${uuid}`);
console.log(`  expiresAt: ${expiresAt.toISOString()}`);
console.log("");
console.log("Teste:");
console.log(
  `  curl -s http://127.0.0.1:8787/v1/activate -H "content-type: application/json" -d "{\\"uuid\\":\\"${uuid}\\",\\"hwid\\":\\"TEST-MACHINE-001\\",\\"profile\\":\\"game\\"}"`
);

process.exit(0);
