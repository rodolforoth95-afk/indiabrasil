// Função da Vercel (/api/supplier): API para o agente de WhatsApp da India Brazil.
// Dois usos, protegidos por chave (Authorization: Bearer) e, opcionalmente, lista de IPs:
//
//   POST /api/supplier
//     Cria um cadastro de fornecedor — o MESMO fluxo do register.html. Chama a RPC
//     register_supplier: gera um IB-XXXX, e se já existir um fornecedor NÃO verificado
//     com o mesmo e-mail (stub criado pela equipe), junta nele e o marca verificado.
//
//   GET /api/supplier?id=IB-XXXX  |  ?phone=+91...  |  ?email=...
//     Valida/consulta um fornecedor: se existe, se é verificado, dados do cadastro,
//     quantos produtos tem (publicados e no total), os catálogos e se já tem resumo.
//
// Usa a SECRET key do Supabase (service_role) SÓ aqui no servidor (variável de ambiente da
// Vercel). NUNCA vai para o navegador, nem para o repositório.
//
// Variáveis de ambiente (Vercel > Project > Settings > Environment Variables):
//   SUPABASE_SECRET_KEY        (obrigatória) chave service_role do Supabase
//   SUPPLIER_API_KEY           (obrigatória) chave da API; mande em Authorization: Bearer <...>
//   SUPABASE_URL               (opcional)    padrão: https://fwlgkmtttaelntnibifd.supabase.co
//   SUPPLIER_API_ALLOWED_IPS   (opcional)    IPs liberados, separados por vírgula ("1.2.3.4,5.6.7.8")
//
// Falha fechada: sem SUPABASE_SECRET_KEY ou SUPPLIER_API_KEY, responde 503 (desligada).

const crypto = require("crypto");

const SUPABASE_URL = process.env.SUPABASE_URL || "https://fwlgkmtttaelntnibifd.supabase.co";
const SECRET = process.env.SUPABASE_SECRET_KEY || "";
const API_KEY = process.env.SUPPLIER_API_KEY || "";
const ALLOWED_IPS = (process.env.SUPPLIER_API_ALLOWED_IPS || "")
  .split(",").map(function (x) { return x.trim(); }).filter(Boolean);

const IEC_RE = /^[A-Z0-9]{10}$/;                 // IEC indiano: 10 caracteres A-Z/0-9
const MOBILE_IN_RE = /^\+91[6-9][0-9]{9}$/;      // celular indiano
const MOBILE_INTL_RE = /^\+[1-9][0-9]{6,17}$/;   // internacional (E.164)
const REF_RE = /^IB-[A-Z0-9]{6}$/;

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
function arr(v) {
  if (Array.isArray(v)) return v.map(function (x) { return String(x).trim(); }).filter(Boolean);
  if (typeof v === "string" && v.trim()) return v.split(",").map(function (x) { return x.trim(); }).filter(Boolean);
  return [];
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
async function sb(path, opts) {
  opts = opts || {};
  const headers = Object.assign({
    apikey: SECRET, Authorization: "Bearer " + SECRET,
    "Content-Type": "application/json", Accept: "application/json",
  }, opts.headers || {});
  return fetch(SUPABASE_URL + path, { method: opts.method || "GET", headers: headers, body: opts.body });
}

module.exports = async function (req, res) {
  // Configuração obrigatória — falha fechada.
  if (!SECRET || !API_KEY) return send(res, 503, { ok: false, error: "api_not_configured" });

  // 1) Chave da API (comparação timing-safe).
  if (!safeEqual(bearer(req), API_KEY)) return send(res, 401, { ok: false, error: "unauthorized" });

  // 2) Lista de IPs, se configurada.
  if (ALLOWED_IPS.length) {
    const ip = clientIp(req);
    if (ALLOWED_IPS.indexOf(ip) === -1) return send(res, 403, { ok: false, error: "forbidden_ip", ip: ip });
  }

  if (req.method === "POST") return register(req, res);
  if (req.method === "GET") return lookup(req, res);
  res.setHeader("Allow", "GET, POST");
  return send(res, 405, { ok: false, error: "method_not_allowed" });
};

// ---------------------------------------------------------------------------
// POST — cria o cadastro
// ---------------------------------------------------------------------------
async function register(req, res) {
  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = null; } }
  if (Buffer.isBuffer(body)) { try { body = JSON.parse(body.toString("utf8")); } catch (e) { body = null; } }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return send(res, 400, { ok: false, error: "invalid_body", detail: "Envie um corpo JSON com os dados do fornecedor." });
  }

  let email = str(body.email, 200);
  if (email) email = email.toLowerCase();
  const consent = body.consent === true || body.consent === "true" || body.consent === 1;
  const iec = body.iec ? String(body.iec).trim().toUpperCase() : null;
  const gstin = body.gstin ? String(body.gstin).trim().toUpperCase() : null;
  let mobile = str(body.mobile, 24);
  if (mobile) mobile = mobile.replace(/[^\d+]/g, "");
  let reference = body.reference ? String(body.reference).trim().toUpperCase() : null;
  if (reference && !REF_RE.test(reference)) reference = null; // referência malformada: deixa a RPC gerar

  // Validação amigável (erros claros em vez de erro cru do Postgres).
  const errors = [];
  if (!email || email.indexOf("@") === -1) errors.push("email inválido ou ausente");
  if (!consent) errors.push("consent deve ser true (o fornecedor precisa autorizar o cadastro)");
  if (iec && !IEC_RE.test(iec)) errors.push("iec deve ter 10 caracteres (A-Z e 0-9)");
  if (mobile && !(MOBILE_IN_RE.test(mobile) || MOBILE_INTL_RE.test(mobile)))
    errors.push("mobile deve estar em formato internacional, ex.: +919812345678");
  if (errors.length) return send(res, 422, { ok: false, error: "validation_failed", details: errors });

  const payload = {
    reference: reference,
    company_name: str(body.company_name, 200),
    business_type: str(body.business_type, 80),
    website: str(body.website, 200),
    city: str(body.city, 120),
    state: str(body.state, 120),
    iec: iec,
    gstin: gstin,
    year_established: body.year_established != null && String(body.year_established).trim() !== ""
      ? (parseInt(body.year_established, 10) || null) : null,
    contact_salutation: str(body.contact_salutation, 20),
    contact_name: str(body.contact_name, 160),
    designation: str(body.designation, 120),
    email: email,
    mobile: mobile,
    whatsapp: !(body.whatsapp === false || body.whatsapp === "false"),
    categories: arr(body.categories),
    main_products: str(body.main_products, 4000),
    certifications: arr(body.certifications),
    export_turnover: str(body.export_turnover, 120),
    latam_experience: str(body.latam_experience, 120),
    catalogue_link: str(body.catalogue_link, 500),
    catalogue_files: arr(body.catalogue_files),
    consent: true,
    consent_text: str(body.consent_text, 2000) ||
      "Cadastro feito pelo agente de WhatsApp da India Brazil, com autorização do fornecedor.",
    utm_source: str(body.utm_source, 100) || "whatsapp",
    utm_medium: str(body.utm_medium, 100) || "agent",
    utm_campaign: str(body.utm_campaign, 100),
    user_agent: str(body.user_agent, 300) || "whatsapp-agent",
  };

  try {
    const r = await sb("/rest/v1/rpc/register_supplier", { method: "POST", body: JSON.stringify({ p: payload }) });
    const text = await r.text();
    if (!r.ok) {
      let code = 502, err = "supabase_error";
      if (/consent required/i.test(text)) { code = 422; err = "consent_required"; }
      else if (/email required/i.test(text)) { code = 422; err = "email_required"; }
      else if (/iec_format/i.test(text)) { code = 422; err = "invalid_iec"; }
      else if (/mobile_format/i.test(text)) { code = 422; err = "invalid_mobile"; }
      console.error("register_supplier failed", r.status, text.slice(0, 300));
      return send(res, code, { ok: false, error: err, detail: text.slice(0, 300) });
    }
    let reference2;
    try { reference2 = JSON.parse(text); } catch (e) { reference2 = text; }
    if (typeof reference2 !== "string") reference2 = String(reference2);
    return send(res, 201, { ok: true, reference: reference2, verified: true });
  } catch (e) {
    console.error("register error", e && e.message);
    return send(res, 502, { ok: false, error: "upstream_error" });
  }
}

// ---------------------------------------------------------------------------
// GET — valida / consulta
// ---------------------------------------------------------------------------
async function lookup(req, res) {
  let q = req.query || {};
  if (!q || Object.keys(q).length === 0) {
    try { q = Object.fromEntries(new URL(req.url, "http://x").searchParams); } catch (e) { q = {}; }
  }
  const id = str(q.id || q.reference, 20);
  const phone = str(q.phone || q.mobile, 24);
  const email = str(q.email, 200);

  let filter;
  if (id) filter = "reference=eq." + encodeURIComponent(id.toUpperCase());
  else if (phone) {
    let p = phone.replace(/[^\d+]/g, "");
    if (p[0] !== "+") p = "+" + p;
    filter = "mobile=eq." + encodeURIComponent(p);
  } else if (email) filter = "email=eq." + encodeURIComponent(email.toLowerCase());
  else return send(res, 400, { ok: false, error: "missing_query", detail: "Use ?id=IB-XXXX, ?phone=+91... ou ?email=..." });

  const cols = "id,reference,created_at,status,verified,source,company_name,business_type,website," +
    "city,state,iec,gstin,year_established,contact_name,designation,email,mobile,whatsapp," +
    "categories,certifications,main_products,export_turnover,latam_experience,catalogue_files,catalogue_link,merged_into";

  try {
    const r = await sb("/rest/v1/suppliers?" + filter + "&select=" + encodeURIComponent(cols) + "&order=created_at.asc");
    if (!r.ok) {
      console.error("suppliers lookup failed", r.status, (await r.text()).slice(0, 200));
      return send(res, 502, { ok: false, error: "supabase_error" });
    }
    const rows = await r.json();
    if (!rows || !rows.length) return send(res, 200, { ok: true, found: false });

    // Cadastro juntado a outro (docs/merge-suppliers.sql) responde pelo principal
    const roots = new Set(rows.map(function (x) { return x.merged_into || x.id; }));
    const multiple = roots.size > 1;        // telefone/e-mail podem casar com mais de um cadastro
    let s = rows[rows.length - 1];          // usa o mais recente
    if (s.merged_into) {
      const mr = await sb("/rest/v1/suppliers?id=eq." + s.merged_into + "&select=" + encodeURIComponent(cols));
      const main = mr.ok ? (await mr.json())[0] : null;
      if (!main) return send(res, 502, { ok: false, error: "supabase_error" });
      s = main;
    }

    let products = [];
    const pr = await sb("/rest/v1/products?supplier_id=eq." + s.id +
      "&select=name,name_pt,category,published,price_min,price_max,currency,price_unit&order=created_at.asc&limit=1000");
    if (pr.ok) products = (await pr.json()) || [];
    const publishedN = products.filter(function (p) { return p.published; }).length;

    let hasSummary = false;
    const cs = await sb("/rest/v1/catalogue_summaries?supplier_id=eq." + s.id + "&select=supplier_id&limit=1");
    if (cs.ok) { const csr = await cs.json(); hasSummary = !!(csr && csr.length); }

    return send(res, 200, {
      ok: true, found: true, multiple: multiple,
      supplier: {
        reference: s.reference, verified: s.verified, source: s.source, status: s.status,
        company_name: s.company_name, business_type: s.business_type, website: s.website,
        city: s.city, state: s.state, iec: s.iec, gstin: s.gstin, year_established: s.year_established,
        contact_name: s.contact_name, designation: s.designation, email: s.email,
        mobile: s.mobile, whatsapp: s.whatsapp,
        categories: s.categories || [], certifications: s.certifications || [],
        main_products: s.main_products, export_turnover: s.export_turnover,
        latam_experience: s.latam_experience, created_at: s.created_at,
      },
      catalogue: {
        files: s.catalogue_files || [], link: s.catalogue_link || null,
        files_count: (s.catalogue_files || []).length, has_summary: hasSummary,
      },
      products: {
        total: products.length, published: publishedN,
        items: products.slice(0, 200).map(function (p) {
          return {
            name: p.name_pt || p.name, name_original: p.name, category: p.category,
            published: p.published, price_min: p.price_min, price_max: p.price_max,
            currency: p.currency, price_unit: p.price_unit,
          };
        }),
      },
    });
  } catch (e) {
    console.error("lookup error", e && e.message);
    return send(res, 502, { ok: false, error: "upstream_error" });
  }
}
