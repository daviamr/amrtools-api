import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import admin from "firebase-admin";

let db;

export function initFirebase() {
  if (db) return db;

  const inline = process.env.FIREBASE_SERVICE_ACCOUNT;
  let raw;
  if (inline && inline.trim()) {
    raw = JSON.parse(inline);
  } else {
    const credPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    if (!credPath) {
      throw new Error(
        "Defina FIREBASE_SERVICE_ACCOUNT (JSON) ou GOOGLE_APPLICATION_CREDENTIALS (arquivo)."
      );
    }
    raw = JSON.parse(readFileSync(resolve(credPath), "utf8"));
  }
  const projectId = process.env.FIREBASE_PROJECT_ID || raw.project_id;

  admin.initializeApp({
    credential: admin.credential.cert(raw),
    projectId,
  });

  db = admin.firestore();
  return db;
}

export function getDb() {
  if (!db) throw new Error("Firebase não inicializado.");
  return db;
}

export { admin };
