/**
 * Grava nicks (e GID se houver) em ccodes/{code}.
 *
 * Uso: node scripts/push-ccodes.js
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { initFirebase, getDb, admin } from "../src/firebase.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rows = JSON.parse(
  readFileSync(resolve(__dirname, "../seed-data/ccodes.json"), "utf8")
);

initFirebase();
const db = getDb();

for (const row of rows) {
  const code = String(row.code || "").trim();
  if (!code) continue;
  const patch = {
    code,
    nick: String(row.nick || "").trim(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };
  if (Number(row.gid) > 0) patch.gid = Number(row.gid);
  if (Number(row.job) > 0) patch.job = Number(row.job);
  await db.collection("ccodes").doc(code).set(patch, { merge: true });
  console.log(`OK ccodes/${code} ${patch.nick}`);
}

process.exit(0);
