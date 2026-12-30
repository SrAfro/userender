// Edge Function "enviar-avisos"
// Envia por e-mail os avisos importantes da fila (public.email_fila), juntando num só e-mail
// os avisos de uma mesma pessoa criados em poucos minutos. Chamada pelo agendamento do banco
// (pg_cron + pg_net, a cada 2 minutos) com o cabeçalho x-avisos-token.
//
// Publicar com "Verify JWT" DESLIGADO: quem protege é o x-avisos-token, conferido com public.sistema.
// Secrets: os mesmos da função enviar-convite (SMTP_HOST, SMTP_PORT=465, SMTP_USER, SMTP_PASS, APP_URL, SMTP_FROM opcional).

import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import nodemailer from "npm:nodemailer@6.9.16";

const env = (k: string) => (Deno.env.get(k) ?? "").trim();
const APP_URL = env("APP_URL").replace(/#.*$/, "");
const JSONH = { "Content-Type": "application/json; charset=utf-8" };
const resp = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers: JSONH });
const LOGO_EMAIL = "https://userende.app/assets/email-cabecalho.png";
const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const ROTAS: Record<string, string> = { meus: "Ver e confirmar", trocas: "Ver proposta", ofertas: "Ver ofertas", solic: "Ver solicitações", notifs: "Ver avisos", painel: "Abrir o app" };
const ESPERA_S = 120; // avisos criados nesse intervalo saem juntos

type Aviso = { id: number; user_id: string; email: string; nome: string; assunto: string; texto: string; rota: string; criado_em: string };

function igual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function montar(appNome: string, nome: string, itens: Aviso[]) {
  const link = (rota: string) => APP_URL + "#" + encodeURIComponent(ROTAS[rota] ? rota : "painel");
  const assunto = itens.length === 1 ? itens[0].assunto : `Você tem ${itens.length} avisos — ${appNome}`;
  const ola = `Olá${nome ? ", " + nome.split(" ")[0] : ""}!`;
  const texto = [ola, "", ...itens.flatMap((a) => [`• ${a.assunto}`, `  ${a.texto}`, `  ${ROTAS[a.rota] ?? ROTAS.painel}: ${link(a.rota)}`, ""]),
    `Você recebe estes avisos porque participa de uma escala no ${appNome}.`].join("\n");
  const blocos = itens.map((a) => `
<tr><td style="padding:14px 0;border-top:1px solid #e3edf6">
<div style="font-weight:700;font-size:15px;margin:0 0 4px">${esc(a.assunto)}</div>
<div style="font-size:14px;color:#33475b;margin:0 0 10px">${esc(a.texto)}</div>
<a href="${esc(link(a.rota))}" style="display:inline-block;background:#1050E0;color:#ffffff;text-decoration:none;font-weight:700;padding:10px 16px;border-radius:8px;font-size:14px">${esc(ROTAS[a.rota] ?? ROTAS.painel)}</a>
</td></tr>`).join("");
  const html = `<!DOCTYPE html><html lang="pt-BR"><body style="margin:0;background:#f4f8fc;font-family:Arial,Helvetica,sans-serif;color:#0a2540">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f8fc;padding:24px 0"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#ffffff;padding:16px 24px 12px;border-bottom:4px solid #1050E0"><img src="${LOGO_EMAIL}" width="195" height="80" alt="Rendê" style="display:block;border:0;outline:none;text-decoration:none;font-family:Arial,Helvetica,sans-serif;font-size:30px;font-weight:700;line-height:80px;color:#1050E0;background:#ffffff"><div style="font-size:13px;color:#4f6478;margin-top:4px">Escalas de plantão</div></td></tr>
<tr><td style="padding:20px 24px 8px"><p style="margin:0 0 6px;font-size:16px">${esc(ola)}</p>
<p style="margin:0;font-size:14px;color:#4f6478">${itens.length === 1 ? "Você tem um aviso novo:" : `Você tem ${itens.length} avisos novos:`}</p></td></tr>
<tr><td style="padding:0 24px 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${blocos}</table></td></tr>
<tr><td style="padding:12px 24px 20px;font-size:12px;color:#8094a8">Você recebe estes avisos porque participa de uma escala no ${esc(appNome)}.</td></tr>
</table></td></tr></table></body></html>`;
  return { assunto, texto, html };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return resp(405, { error: "metodo" });
  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  // Só o agendamento do banco pode chamar
  const token = req.headers.get("x-avisos-token") ?? "";
  const { data: sis } = await db.from("sistema").select("avisos_token").eq("id", 1).maybeSingle();
  if (!token || !sis?.avisos_token || !igual(token, sis.avisos_token)) return resp(401, { error: "token" });

  const smtp = { host: env("SMTP_HOST"), port: Number(env("SMTP_PORT") || "465"), user: env("SMTP_USER"), pass: Deno.env.get("SMTP_PASS") ?? "" };
  if (!smtp.host || !smtp.user || !smtp.pass || !APP_URL) return resp(500, { error: "config", message: "Faltam secrets SMTP_HOST, SMTP_USER, SMTP_PASS ou APP_URL." });

  const { data: lista, error } = await db.rpc("pegar_avisos", { espera_s: ESPERA_S, limite: 50 });
  if (error) return resp(500, { error: "banco", message: error.message });
  const avisos = (lista ?? []) as Aviso[];
  if (!avisos.length) return resp(200, { ok: true, emails: 0 });

  const { data: cfg } = await db.from("config").select("dados").eq("id", 1).maybeSingle();
  const appNome = String(cfg?.dados?.appNome ?? "Rendê");
  const porPessoa = new Map<string, Aviso[]>();
  for (const a of avisos) porPessoa.set(a.user_id, [...(porPessoa.get(a.user_id) ?? []), a]);

  const transporte = nodemailer.createTransport({
    host: smtp.host, port: smtp.port, secure: true, pool: true, maxConnections: 2, // SSL direto (porta 465)
    auth: { user: smtp.user, pass: smtp.pass }, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000,
  });
  let enviados = 0, falhas = 0;
  for (const itens of porPessoa.values()) {
    const ids = itens.map((a) => a.id);
    try {
      const m = montar(appNome, itens[0].nome, itens);
      await transporte.sendMail({ from: { name: appNome, address: env("SMTP_FROM") || smtp.user }, to: itens[0].email, subject: m.assunto, text: m.texto, html: m.html });
      await db.rpc("marcar_avisos", { ids, ok: true });
      enviados++;
    } catch (e) {
      await db.rpc("marcar_avisos", { ids, ok: false, msg: String((e as Error)?.message ?? e) });
      falhas++;
    }
  }
  transporte.close();
  return resp(200, { ok: true, emails: enviados, falhas, avisos: avisos.length });
});
