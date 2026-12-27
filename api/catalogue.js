// Função da Vercel (/api/catalogue): o agente de WhatsApp envia o CATÁLOGO de um fornecedor já
// cadastrado (IB-XXXX). O arquivo vai para o bucket privado "catalogues" do Supabase e o caminho
// é anexado em suppliers.catalogue_files — entrando no mesmo fluxo da equipe (download → resumo
// pela IA → publicar), igual a um catálogo enviado pelo site.
//
// Tipos aceitos: PDF, Excel (.xls/.xlsx), PowerPoint (.ppt/.pptx), imagem (.jpg/.png) e e-mail (.eml).
//
// DOIS MODOS:
//  A) Arquivo pequeno (até ~4 MB): mande os bytes em base64 no campo `content_base64`. A API sobe
//     o arquivo na hora e já confirma (resposta com uploaded:true).
//  B) Qualquer tamanho (até 25 MB): mande SÓ os metadados (sem base64). A API devolve uma URL de
//     upload ASSINADA e descartável (`upload_url`); o agente envia os bytes com um PUT direto ao
//     Supabase (sem passar pela função — evita o limite de ~4,5 MB de corpo da Vercel).
//
// Mesma proteção da /api/supplier: Authorization: Bearer <SUPPLIER_API_KEY> (+ lista de IPs).
// Reaproveita as variáveis já configuradas (SUPABASE_SECRET_KEY, SUPPLIER_API_KEY, SUPPLIER_API_ALLOWED_IPS).

const crypto = require("crypto");

const SUPABASE_URL = process.env.SUPABASE_URL || "https://fwlgkmtttaelntnibifd.supabase.co";
const SECRET = process.env.SUPABASE_SECRET_KEY || "";
const API_KEY = process.env.SUPPLIER_API_KEY || "";
const ALLOWED_IPS = (process.env.SUPPLIER_API_ALLOWED_IPS || "")
  .split(",").map(function (x) { return x.trim(); }).filter(Boolean);

const BUCKET = "catalogues";
const REF_RE = /^IB-[A-Z0-9]{6}$/;
const MAX_INLINE = 4 * 1000 * 1000;        // ~4 MB: acima disso, use o modo URL assinada
const EXT_MIME = {
  pdf: "application/pdf",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", eml: "message/rfc822",
};
const ALLOWED_MIME = {};
Object.keys(EXT_MIME).forEach(function (k) { ALLOWED_MIME[EXT_MIME[k]] = true; });

function send(res, code, obj) {
  res.statusCode = code;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(obj));
}
function str(v, max) {
  if (v == null) return null;
  const t = String(v).trim();
  return t ? t.slice(0, max || 500) : null;
}
function clientIp(req) {
  return String(req.headers["x-forwarded-for"] || req.headers["x-real-ip"] || "").split(",")[0].trim();
}
function safeEqual(a, b) {
  const ba = Buffer.from(String(a)), bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  try { return crypto.timingSafeEqual(ba, bb); } catch (e) { return false; }
}
function bearer(req) {
  const h = String(req.headers["authorization"] || "");
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : (str(req.headers["x-api-key"]) || "");
}
function safeName(n) {
  n = String(n || "").split("/").pop().split("\\").pop();
  n = n.replace(/[^A-Za-z0-9._-]/g, "_").replace(/_+/g, "_").replace(/^[._]+/, "");
  n = n.slice(-120);
  return n || "catalogo";
}
async function sb(path, opts) {
  opts = opts || {};
  const headers = Object.assign({
    apikey: SECRET, Authorization: "Bearer " + SECRET, Accept: "application/json",
  }, opts.headers || {});
  if (opts.json !== undefined) { headers["Content-Type"] = "application/json"; }
  return fetch(SUPABASE_URL + path, {
    method: opts.method || "GET", headers: headers,
    body: opts.json !== undefined ? JSON.stringify(opts.json) : opts.body,
  });
}
async function appendCatalogueFile(sid, path) {
  const r = await sb("/rest/v1/suppliers?id=eq." + sid + "&select=catalogue_files");
  let cur = [];
  if (r.ok) { const rows = await r.json(); cur = (rows[0] && rows[0].catalogue_files) || []; }
  if (cur.indexOf(path) === -1) cur = cur.concat([path]);
  await sb("/rest/v1/suppliers?id=eq." + sid, {
    method: "PATCH", headers: { Prefer: "return=minimal" }, json: { catalogue_files: cur },
  });
}

module.exports = async function (req, res) {
  if (!SECRET || !API_KEY) return send(res, 503, { ok: false, error: "api_not_configured" });
  if (!safeEqual(bearer(req), API_KEY)) return send(res, 401, { ok: false, error: "unauthorized" });
  if (ALLOWED_IPS.length) {
    const ip = clientIp(req);
    if (ALLOWED_IPS.indexOf(ip) === -1) return send(res, 403, { ok: false, error: "forbidden_ip", ip: ip });
  }
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return send(res, 405, { ok: false, error: "method_not_allowed" }); }

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = null; } }
  if (Buffer.isBuffer(body)) { try { body = JSON.parse(body.toString("utf8")); } catch (e) { body = null; } }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return send(res, 400, { ok: false, error: "invalid_body", detail: "Envie um JSON com reference, filename e (opcional) content_base64." });
  }

  const reference = body.reference ? String(body.reference).trim().toUpperCase() : null;
  if (!reference || !REF_RE.test(reference)) {
    return send(res, 422, { ok: false, error: "invalid_reference", detail: "reference deve ser um IB-XXXX válido." });
  }
  const fname = safeName(body.filename || body.name);
  const ext = ((fname.match(/\.([A-Za-z0-9]+)$/) || [])[1] || "").toLowerCase();
  let ctype = str(body.content_type, 120);
  if (!ctype || !ALLOWED_MIME[ctype]) ctype = EXT_MIME[ext] || null;
  if (!ctype) {
    return send(res, 422, {
      ok: false, error: "unsupported_type",
      detail: "Tipo não suportado. Use PDF, Excel, PowerPoint, imagem (jpg/png) ou e-mail (.eml), e inclua a extensão no filename.",
    });
  }

  // O fornecedor precisa existir (e o caminho usa o IB-XXXX dele).
  const sup = await sb("/rest/v1/suppliers?reference=eq." + encodeURIComponent(reference) + "&select=id,merged_into&limit=1");
  if (!sup.ok) return send(res, 502, { ok: false, error: "supabase_error" });
  const supRows = await sup.json();
  if (!supRows || !supRows.length) return send(res, 404, { ok: false, error: "supplier_not_found" });
  const sid = supRows[0].merged_into || supRows[0].id;   // juntado a outro: o arquivo vai para o principal

  const path = reference + "/" + Date.now() + "-" + fname;
  const objPath = encodeURIComponent(reference) + "/" + encodeURIComponent(Date.now() + "-" + fname);

  try {
    // MODO A — arquivo em base64 no corpo.
    if (body.content_base64) {
      let buf;
      try { buf = Buffer.from(String(body.content_base64), "base64"); } catch (e) { buf = null; }
      if (!buf || !buf.length) return send(res, 422, { ok: false, error: "invalid_base64" });
      if (buf.length > MAX_INLINE) {
        return send(res, 413, {
          ok: false, error: "file_too_large_inline",
          detail: "Arquivo acima de ~4 MB. Chame de novo SEM content_base64 para receber uma upload_url e enviar por PUT.",
        });
      }
      const up = await sb("/storage/v1/object/" + BUCKET + "/" + objPath, {
        method: "POST", headers: { "Content-Type": ctype, "x-upsert": "true" }, body: buf,
      });
      if (!up.ok) {
        console.error("storage upload failed", up.status, (await up.text()).slice(0, 300));
        return send(res, 502, { ok: false, error: "upload_failed" });
      }
      await appendCatalogueFile(sid, path);
      return send(res, 201, { ok: true, uploaded: true, reference: reference, path: path, size: buf.length });
    }

    // MODO B — URL de upload assinada (o agente envia os bytes por PUT).
    const signed = await sb("/storage/v1/object/upload/sign/" + BUCKET + "/" + objPath, { method: "POST", json: {} });
    if (!signed.ok) {
      console.error("sign upload url failed", signed.status, (await signed.text()).slice(0, 300));
      return send(res, 502, { ok: false, error: "sign_failed" });
    }
    const sj = await signed.json();           // { url: "/object/upload/sign/...&token=...", token }
    await appendCatalogueFile(sid, path);
    return send(res, 200, {
      ok: true, uploaded: false, reference: reference, path: path,
      upload_url: SUPABASE_URL + "/storage/v1" + sj.url,
      upload_method: "PUT",
      upload_headers: { "Content-Type": ctype },
      note: "Faça um PUT em upload_url com o arquivo no corpo e o header Content-Type indicado. A URL é de uso único e expira.",
    });
  } catch (e) {
    console.error("catalogue error", e && e.message);
    return send(res, 502, { ok: false, error: "upstream_error" });
  }
};
