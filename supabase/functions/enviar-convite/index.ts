// Edge Function "enviar-convite"
// Envia por e-mail o convite para criar a conta no app (fluxo "Primeiro acesso").
// NÃO cria a conta: a pessoa cria a própria senha ao abrir o link.
//
// Secrets necessários (Edge Functions → Secrets):
//   SMTP_HOST, SMTP_PORT (465), SMTP_USER, SMTP_PASS, APP_URL
//   SMTP_FROM (opcional: remetente; se vazio, usa SMTP_USER)
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já existem automaticamente.
//
// Corpo da chamada: { "email": "pessoa@exemplo.com", "escala_id": "<uuid opcional>" }

import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import nodemailer from "npm:nodemailer@6.9.16";

const env = (k: string) => (Deno.env.get(k) ?? "").trim();
const APP_URL = env("APP_URL");
const ORIGEM = (() => { try { return new URL(APP_URL).origin; } catch { return "*"; } })();
const CORS = {
  "Access-Control-Allow-Origin": ORIGEM,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const resp = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });
const erro = (status: number, codigo: string, message: string, extra: Record<string, unknown> = {}) =>
  resp(status, { error: codigo, message, ...extra });

const LOGO_EMAIL = "https://userende.app/assets/email-cabecalho.png";
const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const PAPEL: Record<string, string> = { admin: "Administrador", gestor: "Gestor de escala", plantonista: "Plantonista" };
const EMAIL_OK = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const UUID_OK = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ESPERA_MS = 5 * 60 * 1000;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return erro(405, "metodo", "Use POST.");

  const smtp = { host: env("SMTP_HOST"), port: Number(env("SMTP_PORT") || "465"), user: env("SMTP_USER"), pass: Deno.env.get("SMTP_PASS") ?? "" };
  if (!smtp.host || !smtp.user || !smtp.pass || !APP_URL) {
    return erro(500, "config", "Envio de e-mail não configurado: faltam os secrets SMTP_HOST, SMTP_USER, SMTP_PASS ou APP_URL.");
  }

  // 1) Quem está chamando (JWT validado no servidor de autenticação)
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return erro(401, "sessao", "Sessão ausente. Entre no app de novo.");
  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: ud, error: ue } = await db.auth.getUser(token);
  if (ue || !ud?.user) return erro(401, "sessao", "Sessão inválida ou expirada. Entre no app de novo.");
  const { data: eu } = await db.from("profiles").select("id, nome, email, papel, ativo").eq("id", ud.user.id).maybeSingle();
  if (!eu || !eu.ativo || (eu.papel !== "admin" && eu.papel !== "gestor")) {
    return erro(403, "sem_permissao", "Só administrador ou gestor ativo pode enviar convites.");
  }

  // 2) Dados da chamada
  let corpo: { email?: unknown; escala_id?: unknown };
  try { corpo = await req.json(); } catch { return erro(400, "corpo", "Corpo inválido: envie JSON com { email, escala_id? }."); }
  const email = String(corpo?.email ?? "").trim().toLowerCase();
  const escalaId = corpo?.escala_id ? String(corpo.escala_id) : null;
  if (email.length > 254 || !EMAIL_OK.test(email)) return erro(400, "email", "E-mail inválido.");
  if (escalaId && !UUID_OK.test(escalaId)) return erro(400, "escala", "Escala inválida.");

  // 3) Regras: não pode já ter conta; precisa estar convidado; gestor só para os grupos que gerencia
  const [{ data: conta }, { data: convite }, { data: grupos }] = await Promise.all([
    db.from("profiles").select("id").eq("email", email).maybeSingle(),
    db.from("convites").select("papel").eq("email", email).maybeSingle(),
    db.from("escala_grupo").select("escala_id").eq("email", email),
  ]);
  if (conta) return erro(409, "ja_tem_conta", "Este e-mail já tem conta no app. Peça para a pessoa entrar ou usar \"Esqueci minha senha\".");
  const gruposDoEmail = (grupos ?? []).map((g) => g.escala_id as string);

  let escalaMsg: string | null = null;
  if (eu.papel === "admin") {
    if (escalaId) {
      if (!gruposDoEmail.includes(escalaId)) return erro(403, "nao_convidado", "Este e-mail não está no grupo desta escala.");
      escalaMsg = escalaId;
    } else {
      if (!convite && !gruposDoEmail.length) return erro(403, "nao_convidado", "Este e-mail não foi convidado. Cadastre o convite ou adicione ao grupo de uma escala.");
      escalaMsg = gruposDoEmail[0] ?? null;
    }
  } else {
    const { data: minhas } = await db.from("escala_gestores").select("escala_id").eq("user_id", eu.id);
    const gerencio = new Set((minhas ?? []).map((g) => g.escala_id as string));
    const permitidas = gruposDoEmail.filter((id) => gerencio.has(id));
    if (escalaId ? !permitidas.includes(escalaId) : !permitidas.length) {
      return erro(403, "sem_permissao", "Você só pode convidar e-mails do grupo de uma escala que você gerencia.");
    }
    escalaMsg = escalaId ?? permitidas[0];
  }
  const papel = (convite?.papel as string) ?? "plantonista";

  const [{ data: escala }, { data: cfg }, { data: anterior }] = await Promise.all([
    escalaMsg ? db.from("escalas").select("nome, setor").eq("id", escalaMsg).maybeSingle() : Promise.resolve({ data: null }),
    db.from("config").select("dados").eq("id", 1).maybeSingle(),
    db.from("convite_envios").select("enviado_em, envios").eq("email", email).maybeSingle(),
  ]);
  const appNome = String(cfg?.dados?.appNome ?? "Rendê");

  // 4) Limite: 1 envio a cada 5 minutos por e-mail (reserva atômica no banco)
  const { data: reservado, error: re } = await db.rpc("reservar_envio_convite", { endereco: email });
  if (re) return erro(500, "banco", "Não consegui registrar o envio. Rode o schema.sql atualizado no Supabase.");
  if (!reservado) {
    const { data: r } = await db.from("convite_envios").select("tentativa_em").eq("email", email).maybeSingle();
    const falta = Math.max(1, Math.ceil((new Date(r?.tentativa_em ?? Date.now()).getTime() + ESPERA_MS - Date.now()) / 1000));
    return erro(429, "aguarde", `Já houve um envio para este e-mail há pouco. Tente de novo em ${Math.ceil(falta / 60)} min.`, { aguarde_s: falta });
  }

  // 5) Monta e envia
  const link = APP_URL.replace(/#.*$/, "") + "#convite=" + encodeURIComponent(email);
  const quem = eu.nome || eu.email;
  const escTxt = escala ? escala.nome + (escala.setor ? ` (${escala.setor})` : "") : "";
  const assunto = `${quem} convidou você para o ${appNome}`;
  const texto = [
    `Olá!`, ``,
    `${quem} convidou você para usar o ${appNome}.`,
    `Perfil: ${PAPEL[papel] ?? papel}`,
    escTxt ? `Escala: ${escTxt}` : ``,
    ``, `Para criar sua conta, abra o link abaixo e toque em "Primeiro acesso", usando este mesmo e-mail (${email}):`,
    link, ``, `Se você não esperava este convite, ignore esta mensagem.`,
  ].filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");
  const linha = (rot: string, val: string) =>
    `<tr><td style="padding:4px 12px 4px 0;color:#4f6478">${esc(rot)}</td><td style="padding:4px 0;font-weight:600">${esc(val)}</td></tr>`;
  const html = `<!DOCTYPE html><html lang="pt-BR"><body style="margin:0;background:#f4f8fc;font-family:Arial,Helvetica,sans-serif;color:#0a2540">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f8fc;padding:24px 0"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#ffffff;padding:16px 24px 12px;border-bottom:4px solid #1050E0"><img src="${LOGO_EMAIL}" width="195" height="80" alt="Rendê" style="display:block;border:0;outline:none;text-decoration:none;font-family:Arial,Helvetica,sans-serif;font-size:30px;font-weight:700;line-height:80px;color:#1050E0;background:#ffffff"><div style="font-size:13px;color:#4f6478;margin-top:4px">Escalas de plantão</div></td></tr>
<tr><td style="padding:24px">
<p style="margin:0 0 12px;font-size:16px">Olá!</p>
<p style="margin:0 0 16px;font-size:16px"><b>${esc(quem)}</b> convidou você para usar o ${esc(appNome)}.</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:15px;margin:0 0 20px">
${linha("Perfil", PAPEL[papel] ?? papel)}${escTxt ? linha("Escala", escTxt) : ""}${linha("Seu e-mail", email)}
</table>
<p style="margin:0 0 20px"><a href="${esc(link)}" style="display:inline-block;background:#1050E0;color:#ffffff;text-decoration:none;font-weight:700;padding:14px 22px;border-radius:8px;font-size:16px">Criar minha conta</a></p>
<p style="margin:0 0 8px;font-size:13px;color:#4f6478">Use este mesmo e-mail e crie sua própria senha. Se o botão não funcionar, copie o endereço:</p>
<p style="margin:0 0 16px;font-size:13px;word-break:break-all"><a href="${esc(link)}" style="color:#1050E0">${esc(link)}</a></p>
<p style="margin:0;font-size:12px;color:#8094a8">Se você não esperava este convite, ignore esta mensagem.</p>
</td></tr></table></td></tr></table></body></html>`;

  try {
    const transporte = nodemailer.createTransport({
      host: smtp.host, port: smtp.port, secure: true, // SSL direto (porta 465)
      auth: { user: smtp.user, pass: smtp.pass },
      connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000,
    });
    await transporte.sendMail({
      from: { name: appNome, address: env("SMTP_FROM") || smtp.user },
      to: email, subject: assunto, text: texto, html,
    });
  } catch (e) {
    const msg = String((e as Error)?.message ?? e).slice(0, 300);
    // libera o limite de 5 minutos para poder tentar de novo depois de corrigir o problema
    await db.from("convite_envios").update({ tentativa_em: anterior?.enviado_em ?? null, erro: msg }).eq("email", email);
    await db.from("logs").insert({ por: eu.id, texto: `Falha ao enviar convite para ${email}: ${msg}` });
    return erro(502, "smtp", `O e-mail não foi enviado (${msg}). O convite continua válido.`);
  }

  const agora = new Date().toISOString();
  await db.from("convite_envios").update({ enviado_em: agora, enviado_por: eu.id, envios: (anterior?.envios ?? 0) + 1, erro: null }).eq("email", email);
  await db.from("logs").insert({ por: eu.id, texto: `Convite enviado por e-mail: ${email}` });
  return resp(200, { ok: true, enviado_em: agora });
});
