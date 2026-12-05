import "dotenv/config";
import Fastify from "fastify";
import { initFirebase } from "./firebase.js";
import { activateLicense } from "./license.js";
import { lookupCCode, upsertCCode, listKnownGids } from "./ccode.js";
import { getLatestUpdate } from "./update.js";

const port = Number(process.env.PORT || 8787);
const app = Fastify({ logger: true });

initFirebase();

app.get("/health", async () => ({ ok: true, service: "amrtools-api" }));

/**
 * GET /v1/update?current=1.0.0
 * Lê latest release pública: github.com/daviamr/amrtools-releases
 */
app.get("/v1/update", async (req, reply) => {
  const current = (req.query && req.query.current) || "";
  const result = await getLatestUpdate(current);
  if (!result.ok) {
    req.log.warn(
      { code: result.code, message: result.message },
      "GET /v1/update falhou (GitHub)"
    );
    return reply.code(result.status || 502).send({
      ok: false,
      code: result.code,
      message: result.message,
    });
  }
  return reply.send(result);
});

/**
 * POST /v1/activate
 * body: { uuid, hwid, profile? }  profile = "game" | "rfclient"
 *
 * Sucesso: { ok, uuid, expiresAt, hwidBound, hwidFirstBind, profile, premium, offsets }
 * Erro:    { ok:false, code, message }
 */
app.post("/v1/activate", async (req, reply) => {
  const body = req.body || {};
  const result = await activateLicense({
    uuid: body.uuid,
    hwid: body.hwid,
    profile: body.profile,
  });

  if (!result.ok) {
    return reply.code(result.status).send({
      ok: false,
      code: result.code,
      message: result.message,
    });
  }

  return reply.send({
    ok: true,
    uuid: result.uuid,
    expiresAt: result.expiresAt,
    hwidBound: result.hwidBound,
    hwidFirstBind: result.hwidFirstBind,
    profile: result.profile,
    premium: result.premium === true,
    offsets: result.offsets,
  });
});

/**
 * GET /v1/ccode/:code?uuid=&hwid=
 * C-Code que alguém já cadastrou: devolve gid + job.
 */
app.get("/v1/ccode/:code", async (req, reply) => {
  const query = req.query || {};
  const result = await lookupCCode({
    uuid: query.uuid,
    hwid: query.hwid,
    code: req.params && req.params.code,
  });
  if (!result.ok) {
    return reply.code(result.status || 400).send({
      ok: false,
      code: result.code,
      message: result.message,
    });
  }
  return reply.send(result);
});

/**
 * PUT /v1/ccode
 * body: { uuid, hwid, code, gid, job? }
 */
app.put("/v1/ccode", async (req, reply) => {
  const body = req.body || {};
  const result = await upsertCCode({
    uuid: body.uuid,
    hwid: body.hwid,
    code: body.code,
    gid: body.gid,
    job: body.job,
    nick: body.nick,
  });
  if (!result.ok) {
    return reply.code(result.status || 400).send({
      ok: false,
      code: result.code,
      message: result.message,
    });
  }
  return reply.send(result);
});

/**
 * GET /v1/gids?uuid=&hwid=
 * GIDs padrão (GM).
 */
app.get("/v1/gids", async (req, reply) => {
  const query = req.query || {};
  const result = await listKnownGids({
    uuid: query.uuid,
    hwid: query.hwid,
  });
  if (!result.ok) {
    return reply.code(result.status || 400).send({
      ok: false,
      code: result.code,
      message: result.message,
    });
  }
  return reply.send(result);
});

app.listen({ port, host: "0.0.0.0" }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});
