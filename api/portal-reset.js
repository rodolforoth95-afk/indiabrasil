// Função da Vercel (/api/portal-reset): envia o link de "esqueci minha senha" pelo Resend,
// sem depender do e-mail nativo do Supabase (que é só de teste e não entrega em volume).
// Gera o link de recuperação com a service_role (admin/generate_link type=recovery) e manda pelo Resend.
// O portal chama este endpoint em vez de sb.auth.resetPasswordForEmail. O link aponta para o Supabase,
// que ao ser clicado redireciona para /portal#type=recovery... e o portal mostra "Choose a new password".
//
//   POST /api/portal-reset   { "email": "..." }
//     200 { ok:true }   -> SEMPRE (existindo conta, o e-mail sai; não existindo, não revela nada)
//     422 { ok:false, code:"invalid" }          -> e-mail inválido
//     503 { ok:false, error:"not_configured" }  -> faltam variáveis no servidor
//
// A service_role do Supabase e a chave do Resend ficam SÓ aqui (variáveis da Vercel). Nunca no site.
// Variáveis: SUPABASE_SECRET_KEY (obrig.), SUPABASE_URL (opc.), RESEND_API_KEY + NOTIFY_FROM (p/ o e-mail),
// NOTIFY_REPLY_TO (opc.).

const SUPABASE_URL = process.env.SUPABASE_URL || "https://fwlgkmtttaelntnibifd.supabase.co";
const SECRET = process.env.SUPABASE_SECRET_KEY || "";
const RESEND_KEY = process.env.RESEND_API_KEY || "";
const FROM = process.env.PORTAL_FROM || process.env.NOTIFY_FROM || "India Brazil <no-reply@indiabrazil.com.br>";
const REPLY_TO = process.env.NOTIFY_REPLY_TO || "ceo@indiabrasil.com.br";

const PORTAL = "https://www.indiabrazil.com.br/portal";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// origens do nosso próprio site (defesa leve contra abuso de outros sites)
const ALLOWED_ORIGINS = /(^https?:\/\/(www\.)?indiabra[sz]il\.com\.br$)|(^https?:\/\/localhost(:\d+)?$)/i;

function send(res, code, obj) {
  res.statusCode = code;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(obj));
}

async function recoveryLink(email) {
  const r = await fetch(SUPABASE_URL + "/auth/v1/admin/generate_link", {
    method: "POST",
    headers: { apikey: SECRET, Authorization: "Bearer " + SECRET, "Content-Type": "application/json" },
    body: JSON.stringify({ type: "recovery", email: email, redirect_to: PORTAL }),
  });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch (e) {}
  return { status: r.status, body: json, raw: text };
}

async function resetEmail(email, link) {
  if (!RESEND_KEY || !FROM) return; // sem Resend configurado: só pula o e-mail
  const text = [
    "Hello,",
    "",
    "We received a request to reset the password for your India Brazil Supplier Centre account.",
    "",
    "Choose a new password here (this link expires in about an hour):",
    link,
    "",
    "If you did not request this, you can safely ignore this e-mail — your password will not change.",
    "",
    "Warm regards,",
    "India Brazil",
  ].join("\n");
  const msg = { from: FROM, to: [email], subject: "Reset your India Brazil Supplier Centre password", text: text };
  if (REPLY_TO) msg.reply_to = REPLY_TO;
  try {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + RESEND_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(msg),
    });
  } catch (e) { console.error("reset email failed", e && e.message); }
}

module.exports = async function (req, res) {
  if (req.method === "OPTIONS") { res.setHeader("Allow", "POST"); return send(res, 204, {}); }
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return send(res, 405, { ok: false, error: "method_not_allowed" }); }
  if (!SECRET) return send(res, 503, { ok: false, error: "not_configured" });

  // defesa leve: só aceita do nosso próprio site (se vier Origin)
  const origin = String(req.headers["origin"] || "");
  if (origin && !ALLOWED_ORIGINS.test(origin)) return send(res, 403, { ok: false, error: "forbidden_origin" });

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  if (Buffer.isBuffer(body)) { try { body = JSON.parse(body.toString("utf8")); } catch (e) { body = {}; } }
  if (!body || typeof body !== "object" || Array.isArray(body)) body = {};

  const email = String(body.email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 200) return send(res, 422, { ok: false, code: "invalid" });

  // Gera o link e manda pelo Resend. Se a conta não existir (404/422), NÃO revela: responde ok mesmo assim.
  try {
    const out = await recoveryLink(email);
    const link = out.body && out.body.action_link;
    if (out.status >= 200 && out.status < 300 && link) {
      await resetEmail(email, link);
    } else {
      // conta inexistente ou outro motivo: não vaza a existência do e-mail
      console.error("reset generate_link non-ok", out.status, String(out.raw || "").slice(0, 160));
    }
  } catch (e) {
    console.error("portal-reset error", e && e.message);
    // ainda assim não revela nada ao cliente
  }

  return send(res, 200, { ok: true });
};
