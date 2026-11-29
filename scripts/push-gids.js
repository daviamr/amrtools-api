/**
 * GIDs padrão (GM) em gids/{gid}. Também atualiza o GID do Zephyr.
 *
 * Uso: node scripts/push-gids.js
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { initFirebase, getDb, admin } from "../src/firebase.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rows = JSON.parse(
  readFileSync(resolve(__dirname, "../seed-data/gids.json"), "utf8")
);

initFirebase();
const db = getDb();
const now = admin.firestore.FieldValue.serverTimestamp();

for (const row of rows) {
  const gid = Number(row.gid);
  if (!Number.isFinite(gid) || gid <= 0) continue;
  const nick = String(row.nick || "GM").trim() || "GM";
  await db.collection("gids").doc(String(gid)).set(
    { gid, nick, kind: "gm", updatedAt: now },
    { merge: true }
  );
  console.log(`OK gids/${gid} ${nick}`);
}

await db.collection("ccodes").doc("813-624").set(
  { code: "813-624", nick: "Zephyr", gid: 2000016, updatedAt: now },
  { merge: true }
);
console.log("OK ccodes/813-624 Zephyr gid=2000016");

process.exit(0);
