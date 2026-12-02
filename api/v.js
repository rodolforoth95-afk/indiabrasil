// Função da Vercel (/api/v): recebe os eventos de visita do site (assets/js/visit.js) e grava em site_visits
// junto com o IP, país, estado e cidade, que a Vercel informa nos cabeçalhos da requisição.
// Usa só a chave publishable (a mesma do site): a tabela aceita inserir, mas só administradores leem.
// Sem dependências; o navegador nunca escolhe o IP nem a cidade (vêm daqui).

const SUPABASE_URL = "https://fwlgkmtttaelntnibifd.supabase.co";
const KEY = "sb_publishable_rOCe8m9bS5WTyUhS59fsQA_FEoMGE4C";
const EVENTS = ["view", "click", "register_step", "lead", "signup", "engaged"];
const SOURCES = ["direct", "search", "social", "referral", "campaign"];
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|whatsapp|curl|wget|python-requests/i;

function s(v, max) { return typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null; }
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
    const value = Number.isFinite(r.value) ? Math.max(0, Math.min(86400, Math.round(r.value))) : null;
    return {
      event: EVENTS.indexOf(r.event) > -1 ? r.event : "view",
      label: s(r.label, 120), value: value,
      session: s(r.session, 64), visitor: s(r.visitor, 64),
      page: s(r.page, 120) || "/", host: s(r.host, 80),
      source: SOURCES.indexOf(r.source) > -1 ? r.source : null,
      referrer: s(r.referrer, 200), utm_source: s(r.utm_source, 100), utm_campaign: s(r.utm_campaign, 100),
      device: r.device === "mobile" || r.device === "desktop" ? r.device : null,
      tz: s(r.tz, 60), lang: s(r.lang, 20), screen: s(r.screen, 20),
      user_agent: s(ua, 400), ip: ip, country: geo.country, region: geo.region, city: geo.city,
    };
  });

  try {
    const r = await fetch(SUPABASE_URL + "/rest/v1/site_visits", {
      method: "POST",
      headers: { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify(rows),
    });
    res.statusCode = r.ok ? 204 : 502;
    if (!r.ok) console.error("site_visits insert failed", r.status, (await r.text()).slice(0, 300));
  } catch (e) {
    console.error("site_visits insert error", e && e.message);
    res.statusCode = 502;
  }
  res.end();
};
