// Função da Vercel (/api/m): recebe os eventos do marketplace (marketplace.html e comprador.html) e grava
// em marketplace_events junto com o IP, país, estado e cidade, que a Vercel informa nos cabeçalhos.
// Usa só a chave publishable (a mesma do site): a tabela aceita inserir, mas só administradores leem.
// Sem dependências; o navegador nunca escolhe o IP nem a cidade (vêm daqui).

const SUPABASE_URL = "https://fwlgkmtttaelntnibifd.supabase.co";
const KEY = "sb_publishable_rOCe8m9bS5WTyUhS59fsQA_FEoMGE4C";
const EVENTS = ["view_home", "search", "view_product", "add_to_list", "start_quote", "quote_sent",
  "sample_sent", "sourcing_sent", "signup", "impressions", "view_supplier", "click_whatsapp"];
const SOURCES = ["direct", "search", "social", "referral", "campaign"];
const DEVICES = ["mobile", "desktop"];
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|whatsapp|curl|wget|python-requests/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function s(v, max) { return typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null; }
function uuid(v) { return typeof v === "string" && UUID.test(v) ? v : null; }
function head(req, name) {
  const v = req.headers[name];
  if (!v) return null;
  try { return decodeURIComponent(String(v)); } catch (e) { return String(v); }
}

module.exports = async function (req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") { res.statusCode = 405; return res.end(); }

  const ua = String(req.headers["user-agent"] || "");
  if (BOT.test(ua)) { res.statusCode = 204; return res.end(); }

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = null; } }
  if (Buffer.isBuffer(body)) { try { body = JSON.parse(body.toString("utf8")); } catch (e) { body = null; } }
  const list = (Array.isArray(body) ? body : body ? [body] : []).slice(0, 20);
  if (!list.length) { res.statusCode = 400; return res.end(); }

  const ip = s(String(req.headers["x-forwarded-for"] || req.headers["x-real-ip"] || "").split(",")[0], 64);
  const geo = {
    country: s(head(req, "x-vercel-ip-country"), 8),
    region: s(head(req, "x-vercel-ip-country-region"), 80),
    city: s(head(req, "x-vercel-ip-city"), 120),
  };

  const rows = list.map(function (r) {
    r = r || {};
    let pids = Array.isArray(r.product_ids) ? r.product_ids.map(uuid).filter(Boolean).slice(0, 120) : null;
    if (pids && !pids.length) pids = null;
    return {
      event: EVENTS.indexOf(r.event) > -1 ? r.event : null,
      session: s(r.session, 64),
      product_id: uuid(r.product_id),
      product_ids: pids,
      supplier_id: uuid(r.supplier_id),
      query: s(r.query, 200),
      source: SOURCES.indexOf(r.source) > -1 ? r.source : null,
      referrer: s(r.referrer, 200), utm_source: s(r.utm_source, 100), utm_campaign: s(r.utm_campaign, 100),
      device: DEVICES.indexOf(r.device) > -1 ? r.device : null,
      ip: ip, country: geo.country, region: geo.region, city: geo.city,
    };
  }).filter(function (r) { return r.event; });
  if (!rows.length) { res.statusCode = 400; return res.end(); }

  async function insert(data) {
    return fetch(SUPABASE_URL + "/rest/v1/marketplace_events", {
      method: "POST",
      headers: { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify(data),
    });
  }

  try {
    let r = await insert(rows);
    // Se as colunas de geo ainda não existem (migração não rodada), grava sem elas em vez de perder o evento
    if (!r.ok) {
      const bare = rows.map(function (x) {
        const y = Object.assign({}, x); delete y.ip; delete y.country; delete y.region; delete y.city; return y;
      });
      r = await insert(bare);
    }
    res.statusCode = r.ok ? 204 : 502;
    if (!r.ok) console.error("marketplace_events insert failed", r.status, (await r.text()).slice(0, 300));
  } catch (e) {
    console.error("marketplace_events insert error", e && e.message);
    res.statusCode = 502;
  }
  res.end();
};
