import { admin, getDb } from "./firebase.js";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function normalizeUuid(uuid) {
  return String(uuid ?? "").trim().toLowerCase();
}

export function normalizeHwid(hwid) {
  return String(hwid ?? "").trim();
}

export function isValidUuid(uuid) {
  return UUID_RE.test(uuid);
}

function toIso(value) {
  if (!value) return null;
  if (value.toDate) return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function isExpired(expiresAt) {
  if (!expiresAt) return true;
  const d = expiresAt.toDate ? expiresAt.toDate() : new Date(expiresAt);
  return Number.isNaN(d.getTime()) || d.getTime() <= Date.now();
}

/**
 * Licença ativa e HWID bate. Não amarra máquina nova.
 */
export async function requireActiveLicense({ uuid, hwid }) {
  const id = normalizeUuid(uuid);
  const machine = normalizeHwid(hwid);

  if (!isValidUuid(id)) {
    return fail(400, "invalid_uuid", "UUID inválido.");
  }
  if (machine.length < 8) {
    return fail(400, "invalid_hwid", "HWID inválido (mín. 8 caracteres).");
  }

  const snap = await getDb().collection("licenses").doc(id).get();
  if (!snap.exists) {
    return fail(404, "not_found", "Licença não encontrada.");
  }

  const data = snap.data() || {};
  if (data.active === false) {
    return fail(403, "inactive", "Licença desativada.");
  }
  if (isExpired(data.expiresAt)) {
    return fail(403, "expired", "Licença expirada.");
  }

  const bound = normalizeHwid(data.hwid);
  if (bound && bound !== machine) {
    return fail(
      403,
      "hwid_mismatch",
      "Esta licença já está vinculada a outra máquina."
    );
  }

  return { ok: true, status: 200, uuid: id };
}

/**
 * Valida UUID + amarra 1 HWID.
 * Primeiro uso grava hwid; depois só a mesma máquina passa.
 */
export async function activateLicense({ uuid, hwid, profile = "game" }) {
  const id = normalizeUuid(uuid);
  const machine = normalizeHwid(hwid);
  const clientProfile = profile === "rfclient" ? "rfclient" : "game";

  if (!isValidUuid(id)) {
    return fail(400, "invalid_uuid", "UUID inválido.");
  }
  if (machine.length < 8) {
    return fail(400, "invalid_hwid", "HWID inválido (mín. 8 caracteres).");
  }

  const db = getDb();
  const licenseRef = db.collection("licenses").doc(id);

  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(licenseRef);
    if (!snap.exists) {
      return fail(404, "not_found", "Licença não encontrada.");
    }

    const data = snap.data() || {};
    if (data.active === false) {
      return fail(403, "inactive", "Licença desativada.");
    }
    if (isExpired(data.expiresAt)) {
      return fail(403, "expired", "Licença expirada.");
    }

    const bound = normalizeHwid(data.hwid);
    if (bound && bound !== machine) {
      return fail(
        403,
        "hwid_mismatch",
        "Esta licença já está vinculada a outra máquina."
      );
    }

    const patch = {
      lastSeenAt: admin.firestore.FieldValue.serverTimestamp(),
    };
    if (!bound) {
      patch.hwid = machine;
      patch.boundAt = admin.firestore.FieldValue.serverTimestamp();
    }

    tx.update(licenseRef, patch);

    return {
      ok: true,
      status: 200,
      uuid: id,
      expiresAt: toIso(data.expiresAt),
      hwidBound: true,
      hwidFirstBind: !bound,
      profile: clientProfile,
      // Ausente ou false = acesso normal. true libera Radar e MvP Tracker.
      premium: isPremium(data.premium),
    };
  });

  if (!result.ok) return result;

  const offsetsSnap = await db.collection("offsets").doc(clientProfile).get();
  if (!offsetsSnap.exists) {
    return fail(
      503,
      "offsets_missing",
      `Offsets do perfil "${clientProfile}" ainda não foram publicados.`
    );
  }

  return {
    ...result,
    offsets: offsetsSnap.data(),
  };
}

function isPremium(value) {
  if (value === true) return true;
  if (typeof value === "string" && value.trim().toLowerCase() === "true") return true;
  return false;
}

function fail(status, code, message) {
  return { ok: false, status, code, message };
}
