/**
 * Atualiza só offsets/{profile} no Firestore a partir do seed-data.
 *
 * Uso:
 *   node scripts/push-offsets.js rfclient
 *   node scripts/push-offsets.js game
 *   node scripts/push-offsets.js all
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { initFirebase, getDb } from "../src/firebase.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const seedData = resolve(__dirname, "../seed-data");

const arg = (process.argv[2] || "all").toLowerCase();
const profiles =
  arg === "all" ? ["game", "rfclient"] : arg === "game" || arg === "rfclient" ? [arg] : null;

if (!profiles) {
  console.error("Uso: node scripts/push-offsets.js [game|rfclient|all]");
  process.exit(1);
}

initFirebase();
const db = getDb();

for (const profile of profiles) {
  const path = resolve(seedData, `offsets-${profile}.json`);
  const data = JSON.parse(readFileSync(path, "utf8"));
  await db.collection("offsets").doc(profile).set(data, { merge: true });
  console.log(`OK offsets/${profile}`);
}

process.exit(0);
