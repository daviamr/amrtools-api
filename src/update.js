/**
 * Lê a latest release pública do GitHub (amrtools-releases).
 * Sem token — repo público.
 */

const DEFAULT_REPO = "daviamr/amrtools-releases";

let cache = { at: 0, payload: null };
const CACHE_MS = 60_000;

function repoSlug() {
  return (process.env.GITHUB_RELEASES_REPO || DEFAULT_REPO).trim();
}

function normalizeVersion(tag) {
  return String(tag || "")
    .trim()
    .replace(/^v/i, "");
}

function pickExeAsset(assets) {
  if (!Array.isArray(assets)) return null;
  const preferred = ["4mr tools.exe", "4mrtools.exe", "amrtools.exe"];
  for (const want of preferred) {
    const hit = assets.find(
      (a) =>
        a &&
        typeof a.name === "string" &&
        a.name.toLowerCase() === want &&
        a.browser_download_url
    );
    if (hit) return hit;
  }
  return assets.find(
    (a) =>
      a &&
      typeof a.name === "string" &&
      a.name.toLowerCase().endsWith(".exe") &&
      a.browser_download_url
  );
}

/**
 * @returns {Promise<{
 *   ok: true,
 *   updateAvailable?: boolean,
 *   latestVersion: string | null,
 *   downloadUrl: string | null,
 *   releaseUrl: string | null,
 *   publishedAt: string | null,
 *   assetName: string | null,
 *   message?: string
 * }>}
 */
export async function getLatestUpdate(clientVersion) {
  const now = Date.now();
  if (cache.payload && now - cache.at < CACHE_MS) {
    return withClientCompare(cache.payload, clientVersion);
  }

  const repo = repoSlug();
  const url = `https://api.github.com/repos/${repo}/releases/latest`;

  let res;
  try {
    res = await fetch(url, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "amrtools-api",
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });
  } catch (err) {
    return {
      ok: false,
      code: "github_unreachable",
      message: "Não foi possível consultar releases no GitHub. " + (err?.message || ""),
      status: 502,
    };
  }

  if (res.status === 404) {
    const empty = {
      ok: true,
      latestVersion: null,
      downloadUrl: null,
      releaseUrl: null,
      publishedAt: null,
      assetName: null,
      message: "Nenhum release publicado ainda.",
    };
    cache = { at: now, payload: empty };
    return withClientCompare(empty, clientVersion);
  }

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    return {
      ok: false,
      code: "github_error",
      message: `GitHub releases HTTP ${res.status}. ${text.slice(0, 200)}`,
      status: 502,
    };
  }

  const data = await res.json();
  const asset = pickExeAsset(data.assets);
  const payload = {
    ok: true,
    latestVersion: normalizeVersion(data.tag_name) || null,
    downloadUrl: asset?.browser_download_url || null,
    releaseUrl: data.html_url || null,
    publishedAt: data.published_at || null,
    assetName: asset?.name || null,
    message: asset ? "OK" : "Release sem AMRtools.exe anexado.",
  };

  cache = { at: now, payload };
  return withClientCompare(payload, clientVersion);
}

function parseParts(v) {
  const n = normalizeVersion(v);
  if (!n) return null;
  const parts = n.split(".").map((p) => Number.parseInt(p, 10));
  if (parts.some((x) => Number.isNaN(x))) return null;
  while (parts.length < 3) parts.push(0);
  return parts.slice(0, 3);
}

/** @returns {number} negative if a<b, 0 equal, positive if a>b */
export function compareVersions(a, b) {
  const pa = parseParts(a);
  const pb = parseParts(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

function withClientCompare(payload, clientVersion) {
  if (!payload.ok) return payload;
  const latest = payload.latestVersion;
  const hasAsset = Boolean(payload.downloadUrl);
  const updateAvailable =
    hasAsset &&
    latest &&
    clientVersion &&
    compareVersions(latest, clientVersion) > 0;

  return {
    ...payload,
    currentVersion: normalizeVersion(clientVersion) || null,
    updateAvailable: Boolean(updateAvailable),
  };
}
