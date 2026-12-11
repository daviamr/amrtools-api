/**
 * Lê a latest release pública do GitHub (amrtools-releases).
 * Token opcional (GITHUB_TOKEN) — o IP do Render estoura o limite anônimo fácil.
 */

const DEFAULT_REPO = "daviamr/amrtools-releases";

let cache = { at: 0, payload: null };
const CACHE_MS = 5 * 60_000;

const DEFAULT_ASSET = "4MR.Tools.exe";

function repoSlug() {
  return (process.env.GITHUB_RELEASES_REPO || DEFAULT_REPO).trim();
}

function assetFileName() {
  return (process.env.GITHUB_RELEASES_ASSET || DEFAULT_ASSET).trim();
}

function githubToken() {
  return (
    process.env.GITHUB_TOKEN ||
    process.env.GH_TOKEN ||
    process.env.GITHUB_RELEASES_TOKEN ||
    ""
  ).trim();
}

function githubHeaders() {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "amrtools-api",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  const token = githubToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function normalizeVersion(tag) {
  return String(tag || "")
    .trim()
    .replace(/^v/i, "");
}

function assetKey(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[._]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function pickExeAsset(assets) {
  if (!Array.isArray(assets)) return null;
  const preferred = ["4mr tools.exe", "4mrtools.exe", "amrtools.exe"];
  for (const want of preferred) {
    const hit = assets.find((a) => a && assetKey(a.name) === want && a.browser_download_url);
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

function payloadFromRelease(data) {
  const asset = pickExeAsset(data?.assets);
  // URL estável do github.com: o próprio GitHub redireciona pra uma SAS fresca
  // a cada download. Nunca resolvemos a SAS aqui, pois ela expira em ~1h e
  // deixava o client antigo preso no "Conectando…".
  const rawUrl = asset?.browser_download_url || null;
  return {
    ok: true,
    latestVersion: normalizeVersion(data?.tag_name) || null,
    downloadUrl: rawUrl,
    releaseUrl: data?.html_url || null,
    publishedAt: data?.published_at || null,
    assetName: asset?.name || null,
    message: asset ? "OK" : "Release sem EXE anexado.",
  };
}

async function githubGet(path) {
  const url = path.startsWith("http") ? path : `https://api.github.com${path}`;
  const res = await fetch(url, { headers: githubHeaders() });
  const text = await res.text().catch(() => "");
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { res, text, json };
}

/**
 * Fallback sem rate limit: o feed Atom e a URL releases/latest/download são
 * servidos pelo github.com (web), não pela api.github.com (limitada por IP).
 * Usado quando a API do GitHub estoura o limite e não há token configurado.
 */
async function fetchFromAtom() {
  const repo = repoSlug();
  try {
    const res = await fetch(`https://github.com/${repo}/releases.atom`, {
      headers: { "User-Agent": "amrtools-api", Accept: "application/atom+xml" },
    });
    if (!res.ok) {
      return { ok: false, status: res.status, message: `Atom HTTP ${res.status}` };
    }
    const xml = await res.text();
    // Primeira tag na lista = release mais recente.
    const m = xml.match(/\/releases\/tag\/([^"'<\s]+)/);
    const tag = m ? m[1] : null;
    if (!tag) return { ok: true, empty: true };

    const asset = assetFileName();
    const payload = {
      ok: true,
      latestVersion: normalizeVersion(tag),
      // URL estável: sempre aponta pro asset do release mais recente e o
      // GitHub redireciona pra SAS fresca a cada download.
      downloadUrl: `https://github.com/${repo}/releases/latest/download/${encodeURIComponent(asset)}`,
      releaseUrl: `https://github.com/${repo}/releases/tag/${tag}`,
      publishedAt: null,
      assetName: asset,
      message: "OK (atom)",
    };
    return { ok: true, payload };
  } catch (err) {
    return { ok: false, status: 0, message: "Atom unreachable. " + (err?.message || "") };
  }
}

async function fetchLatestRelease() {
  const repo = repoSlug();
  const latest = await githubGet(`/repos/${repo}/releases/latest`);
  if (latest.res.ok && latest.json?.tag_name) return { ok: true, data: latest.json };

  if (latest.res.status === 404) {
    const list = await githubGet(`/repos/${repo}/releases?per_page=5`);
    if (list.res.ok && Array.isArray(list.json)) {
      const published = list.json.find((r) => r && !r.draft && r.tag_name);
      if (published) return { ok: true, data: published };
      return { ok: true, empty: true };
    }
    if (list.res.status === 404) return { ok: true, empty: true };
    return {
      ok: false,
      status: list.res.status,
      message: `GitHub releases HTTP ${list.res.status}. ${list.text.slice(0, 200)}`,
    };
  }

  return {
    ok: false,
    status: latest.res.status,
    message: `GitHub releases HTTP ${latest.res.status}. ${latest.text.slice(0, 200)}`,
  };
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
 * } | { ok: false, code: string, message: string, status: number }>}
 */
export async function getLatestUpdate(clientVersion) {
  const now = Date.now();
  if (cache.payload && now - cache.at < CACHE_MS) {
    return withClientCompare(cache.payload, clientVersion);
  }

  let fetched;
  try {
    fetched = await fetchLatestRelease();
  } catch (err) {
    if (cache.payload) return withClientCompare(cache.payload, clientVersion);
    return {
      ok: false,
      code: "github_unreachable",
      message: "Não foi possível consultar releases no GitHub. " + (err?.message || ""),
      status: 502,
    };
  }

  if (fetched.empty) {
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

  if (!fetched.ok) {
    // API do GitHub falhou (ex.: rate limit por IP no Render). Tenta o feed
    // Atom público, que não passa pelo limite da api.github.com.
    const atom = await fetchFromAtom().catch(() => ({ ok: false }));
    if (atom.ok && atom.payload) {
      cache = { at: now, payload: atom.payload };
      return withClientCompare(atom.payload, clientVersion);
    }
    if (atom.ok && atom.empty) {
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
    if (cache.payload) return withClientCompare(cache.payload, clientVersion);
    return {
      ok: false,
      code: "github_error",
      message: fetched.message,
      status: 502,
    };
  }

  const payload = payloadFromRelease(fetched.data);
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
    hasAsset && latest && clientVersion && compareVersions(latest, clientVersion) > 0;

  return {
    ...payload,
    currentVersion: normalizeVersion(clientVersion) || null,
    updateAvailable: Boolean(updateAvailable),
  };
}
