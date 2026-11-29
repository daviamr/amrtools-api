import { admin, getDb } from "./firebase.js";
import { requireActiveLicense } from "./license.js";

const CODE_RE = /^\s*(\d{1,4})\s*[-–]\s*(\d{1,4})\s*$/;

export function parseCCode(raw) {
  const match = CODE_RE.exec(String(raw ?? ""));
  if (!match) return null;
  const a = Number.parseInt(match[1], 10);
  const b = Number.parseInt(match[2], 10);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return `${a}-${b}`;
}

function parseGid(value) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n) || n < 1_000_000 || n > 99_000_000) return 0;
  return n;
}

function parseJob(value) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000) return 0;
  return n;
}

function parseNick(value) {
  const text = String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .replace(/\s+/g, " ");
  if (!text) return "";
  return text.slice(0, 24);
}

function toPayload(code, data) {
  return {
    ok: true,
    found: true,
    code,
    gid: Number(data.gid) || 0,
    job: Number(data.job) || 0,
    nick: parseNick(data.nick),
  };
}

/**
 * GET: devolve GID/job se alguém já cadastrou esse C-Code.
 */
export async function lookupCCode({ uuid, hwid, code }) {
  const license = await requireActiveLicense({ uuid, hwid });
  if (!license.ok) return license;

  const id = parseCCode(code);
  if (!id) return fail(400, "invalid_code", "C-Code inválido.");

  const snap = await getDb().collection("ccodes").doc(id).get();
  if (!snap.exists) {
    return { ok: true, status: 200, found: false, code: id, gid: 0, job: 0, nick: "" };
  }

  return { status: 200, ...toPayload(id, snap.data() || {}) };
}

/**
 * PUT: primeiro cadastro grava. Mesmo GID só atualiza o job.
 * GID diferente não sobrescreve — evita um bind errado estragar a lista.
 */
export async function upsertCCode({ uuid, hwid, code, gid, job, nick }) {
  const license = await requireActiveLicense({ uuid, hwid });
  if (!license.ok) return license;

  const id = parseCCode(code);
  if (!id) return fail(400, "invalid_code", "C-Code inválido.");
  const nextGid = parseGid(gid);
  const nextJob = parseJob(job);
  const nextNick = parseNick(nick);
  if (!nextGid && !nextNick) return fail(400, "invalid_gid", "Informe GID ou nick.");

  const ref = getDb().collection("ccodes").doc(id);
  const result = await getDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) {
      tx.set(ref, {
        code: id,
        gid: nextGid,
        job: nextJob,
        nick: nextNick,
        reports: 1,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      return {
        ok: true,
        created: true,
        code: id,
        gid: nextGid,
        job: nextJob,
        nick: nextNick,
      };
    }

    const data = snap.data() || {};
    const currentGid = Number(data.gid) || 0;
    const currentNick = parseNick(data.nick);
    if (currentGid && nextGid && currentGid !== nextGid) {
      const nickPatch = !currentNick && nextNick
        ? { nick: nextNick, updatedAt: admin.firestore.FieldValue.serverTimestamp() }
        : null;
      if (nickPatch) tx.update(ref, nickPatch);
      return {
        ok: true,
        created: false,
        kept: true,
        code: id,
        gid: currentGid,
        job: Number(data.job) || 0,
        nick: currentNick || nextNick,
      };
    }

    const patch = {
      reports: admin.firestore.FieldValue.increment(1),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };
    if (!currentGid && nextGid) patch.gid = nextGid;
    if (nextJob > 0 && nextJob !== (Number(data.job) || 0))
      patch.job = nextJob;
    if (nextNick && !currentNick) patch.nick = nextNick;
    tx.update(ref, patch);
    return {
      ok: true,
      created: false,
      kept: false,
      code: id,
      gid: currentGid || nextGid,
      job: nextJob || Number(data.job) || 0,
      nick: currentNick || nextNick,
    };
  });

  return { status: 200, ...result };
}

/**
 * GET: GIDs padrão (GM e afins) pra marcar sem C-Code na lista do usuário.
 */
export async function listKnownGids({ uuid, hwid }) {
  const license = await requireActiveLicense({ uuid, hwid });
  if (!license.ok) return license;

  const snap = await getDb().collection("gids").get();
  const items = [];
  snap.forEach((doc) => {
    const data = doc.data() || {};
    const gid = Number(data.gid) || Number.parseInt(doc.id, 10);
    if (!Number.isFinite(gid) || gid < 1_000_000) return;
    items.push({
      gid,
      nick: parseNick(data.nick) || "GM",
    });
  });
  items.sort((a, b) => a.gid - b.gid);
  return { ok: true, status: 200, items };
}

function fail(status, code, message) {
  return { ok: false, status, code, message };
}
