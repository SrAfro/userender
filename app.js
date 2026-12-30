/* Rendê · Escalas de plantão — app (Supabase) */
{
const CFG = window.APP_CONFIG || {};
const DAY = 864e5, H = 36e5;
let sb = null, S = null, me = null, route = 'painel', carregando = false;
const ui = { mes: null, esc: null, trim: null, filtro: '', filtro2: '' };
const $ = s => document.querySelector(s);
const e = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const pISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) };
const addD = (s, n) => { const d = pISO(s); d.setDate(d.getDate() + n); return iso(d) };
const hoje = () => iso(new Date());
const mesDe = s => s.slice(0, 7);
const addM = (m, n) => { const d = pISO(m + '-01'); d.setMonth(d.getMonth() + n); return iso(d).slice(0, 7) };
const diasMes = m => { const d = pISO(m + '-01'), out = []; while (iso(d).slice(0, 7) === m) { out.push(iso(d)); d.setDate(d.getDate() + 1) } return out };
const DOW = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const mesTxt = m => { const [y, mm] = m.split('-').map(Number); return `${MES[mm - 1]} de ${y}` };
const fdata = s => { const d = pISO(s); return `${DOW[d.getDay()]} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}` };
const fdt = ms => { const d = new Date(ms); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}` };
const ini = x => { const d = pISO(x.data); const [h, m] = x.inicio.split(':').map(Number); d.setHours(h, m, 0, 0); return d.getTime() };
const fim = x => ini(x) + x.horas * H;
const brl = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const n1 = v => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const turnoTxt = x => `${x.horas}h ${x.periodo === 'D' ? 'diurno' : 'noturno'} · ${x.inicio}`;
const trimDe = s => { const [y, m] = s.split('-').map(Number); return `${y}-T${Math.ceil(m / 3)}` };
const trimAnt = t => { let [y, q] = t.split('-T').map(Number); q--; if (!q) { q = 4; y-- } return `${y}-T${q}` };
const trimTxt = t => { const [y, q] = t.split('-T'); return `${q}º trimestre de ${y}` };
const ms = v => v ? new Date(v).getTime() : null;
function cdTxt(t) { if (t <= 0) return 'encerrando…'; const s = Math.floor(t / 1e3), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60; return (d ? d + 'd ' : '') + (d || h ? h + 'h ' : '') + pad(m) + 'm ' + pad(ss) + 's' }
function toast(t, dur) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), dur || Math.max(3200, t.length * 60)) }
const histItem = t => ({ em: Date.now(), t });

/* ---------- acesso a dados ---------- */
const U = id => S.users.find(u => u.id === id);
const UE = em => S.users.find(u => u.email === String(em).trim().toLowerCase());
const nome = id => U(id)?.nome || '—';
const ES = id => S.escalas.find(x => x.id === id);
const TP = id => S.config.turnos.find(t => t.id === id);
const CONS = ['CRM', 'CRO', 'COREN', 'CRF', 'CREFITO', 'CRP', 'CRN', 'CRBM', 'Outro'];
const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const regTxt = u => u && u.registro ? `${u.conselho || 'Registro'}${u.uf ? '-' + u.uf : ''} ${u.registro}` : '';
const regDe = id => regTxt(U(id));
const ativos = ['pendente_aceite', 'a_confirmar', 'confirmado', 'devolucao'];
const STL = { pendente_aceite: ['Aguarda aceite (fixa)', 'warn'], a_confirmar: ['A confirmar', 'warn'], confirmado: ['Confirmado', 'ok'], devolucao: ['Devolução em análise', 'bad'], devolvido: ['Devolvido', ''], recusado: ['Recusado', ''] };
const isGest = () => me && (me.papel === 'admin' || me.papel === 'gestor');
const minhasEscGest = () => me.papel === 'admin' ? S.escalas : S.escalas.filter(x => x.gestores.includes(me.id));
const escDoUser = u => S.escalas.filter(x => x.grupo.includes(u.email));
const membros = esc => esc.grupo.map(UE).filter(u => u && u.ativo);
const ativosDe = uid => S.plantoes.filter(p => p.userId === uid && ativos.includes(p.status));
function conflito(uid, x, ignora) { const a = ini(x), b = fim(x); return ativosDe(uid).find(p => p.id !== ignora && ini(p) < b && fim(p) > a) }
function avUlt(uid, escId) { return S.avaliacoes.filter(a => a.userId === uid && a.escalaId === escId).sort((a, b) => b.periodo.localeCompare(a.periodo) || b.em - a.em)[0] }
function nota(uid, escId) { const a = avUlt(uid, escId); return a ? a.nota : Number(S.config.notaPadrao) }
function calcNota(cr) { let s = 0, w = 0; S.config.criterios.forEach(c => { s += (Number(cr[c.id]) || 0) * c.peso; w += c.peso }); return w ? Math.round(s / w * 10) / 10 : 0 }
const peso = n => Math.exp(Number(S.config.vies) * (n - 5) / 5);
const pcache = {};
function probs(list, k) { const key = list.map(x => x.uid + ':' + Number(x.peso).toFixed(3)).join() + '|' + k; if (pcache[key]) return pcache[key]; const c = {}; list.forEach(x => c[x.uid] = 0); const N = 3000; for (let i = 0; i < N; i++)list.map(x => ({ u: x.uid, key: Math.pow(Math.random(), 1 / x.peso) })).sort((a, b) => b.key - a.key).slice(0, k).forEach(o => c[o.u]++); Object.keys(c).forEach(u => c[u] /= N); return pcache[key] = c }
// Valor do plantão: informado por cada usuário (user_prefs, só ele vê). Formato: { t: { turnoId: valor }, fds: % }
function meuValor(escId) { return me?.valores?.[escId] || null }
function temValor(escId, tid) { const v = meuValor(escId); return !!v && ((v.t && v.t[tid] != null && v.t[tid] !== '') || v.hD != null) }
function valorP(p) {
  const v = meuValor(p.escalaId); if (!v) return 0;
  const base = v.t && v.t[p.turnoId] != null && v.t[p.turnoId] !== '' ? Number(v.t[p.turnoId]) : (v.hD != null ? p.horas * Number(p.periodo === 'D' ? v.hD : v.hN) : 0);
  const fds = [0, 6].includes(pISO(p.data).getDay());
  return (base || 0) * (fds ? 1 + (Number(v.fds) || 0) / 100 : 1)
}
function faltaValor(esc) { return esc.turnos.filter(t => TP(t) && !temValor(esc.id, t)) }
const numBR = x => { let t = String(x ?? '').replace(/[^\d.,]/g, ''); t = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : (/^\d+\.\d{1,2}$/.test(t) ? t : t.replace(/\./g, '')); const n = Number(t); return isFinite(n) && n >= 0 ? n : 0 };
function camposValor(esc) { const v = meuValor(esc.id) || {}; return `<div class="f2">${esc.turnos.filter(TP).map(tid => `<div><label for="vt_${esc.id}_${e(tid)}">Plantão ${e(TP(tid).nome)} (R$)</label><input id="vt_${esc.id}_${e(tid)}" inputmode="decimal" placeholder="ex.: 1.500" value="${e(v.t?.[tid] ?? '')}"></div>`).join('')}<div><label for="vf_${esc.id}">Adicional fim de semana (%)</label><input id="vf_${esc.id}" inputmode="decimal" value="${e(v.fds || 0)}"></div></div>` }
function lerValor(esc) { const t = {}; esc.turnos.filter(TP).forEach(tid => { const x = val(`vt_${esc.id}_${tid}`).trim(); if (x !== '') t[tid] = numBR(x) }); return { t, fds: numBR(val('vf_' + esc.id)) } }
async function salvarMeusValores(escs) { const v = { ...(me.valores || {}) }; escs.forEach(esc => { v[esc.id] = lerValor(esc) }); await q(sb.from('user_prefs').upsert({ user_id: me.id, valores: v })); me.valores = v; const u = U(me.id); if (u) u.valores = v }
function pedirValor(escId) {
  const esc = ES(escId); if (!esc || !faltaValor(esc).length || $('#modal').classList.contains('on')) return;
  modal(`<h3>Quanto você recebe por plantão?</h3><p class="mut">${e(esc.nome)}. Informe uma vez: o valor fica gravado para os próximos meses e aparece só para você, na calculadora e no painel.</p><form id="mform">${camposValor(esc)}${btns('<button class="btn p">Salvar</button>').replace('>Cancelar<', '>Agora não<')}</form>`, async () => {
    try { await salvarMeusValores([esc]); fechar(); toast('Valores salvos — só você vê') } catch (x) { toast(msgErro(x)) }
  })
}
async function okRun(fn, msg) { let ok = false; await run(async () => { const r = await fn(); ok = true; return r }, msg); return ok }
function datasFixa(f) { const dias = diasMes(f.mes); if (f.tipo === 'semanal') return dias.filter(d => f.dias.includes(pISO(d).getDay())); const out = []; let d = f.inicio; const step = Math.max(1, Number(f.intervalo) || 15); while (d < dias[0]) d = addD(d, step); while (d <= dias[dias.length - 1]) { out.push(d); d = addD(d, step) } return out }

async function q(p) { const { data, error } = await p; if (error) throw error; return data }
const rpc = (fn, args) => q(sb.rpc(fn, args || {}));
const registrar = t => sb.rpc('registrar', { t }).then(() => { }, () => { });
async function notificar(uids, t) { const rows = [...new Set(uids)].filter(Boolean).map(user_id => ({ user_id, texto: t })); if (rows.length) await q(sb.from('notifs').insert(rows)) }
async function notificarGest(esc, t) { await notificar([...esc.gestores, ...S.users.filter(u => u.papel === 'admin' && u.ativo).map(u => u.id)], `[${esc.nome}] ${t}`) }
function msgErro(x) {
  const m = String(x?.message || x || 'erro');
  if (/Invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos';
  if (/Email not confirmed/i.test(m)) return 'Confirme seu e-mail antes de entrar (veja a caixa de entrada e o spam)';
  if (/User already registered/i.test(m)) return 'Este e-mail já tem conta. Use "Entrar" ou "Esqueci minha senha".';
  if (/AUTOAVALIACAO/.test(m)) return 'Ninguém pode avaliar a si mesmo';
  if (/EMAIL_NAO_CONVIDADO|Database error saving new user/i.test(m)) return 'Este e-mail não foi convidado. Peça ao gestor para incluí-lo no grupo da escala.';
  if (/Password should be at least/i.test(m)) return 'A senha precisa ter pelo menos 6 caracteres';
  if (/rate limit|too many/i.test(m)) return 'Muitas tentativas. Aguarde alguns minutos e tente de novo.';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Sem conexão com o servidor. Verifique a internet.';
  return m.replace(/^.*?ERROR:\s*/, '');
}
async function run(fn, ok) {
  try { const r = await fn(); if (ok) toast(ok); return r } catch (x) { console.error(x); toast(msgErro(x)) } finally { await recarregar() }
}

async function carregar() {
  const isG = me.papel !== 'plantonista', adm = me.papel === 'admin';
  const desde = addD(hoje(), -120), desdeO = addD(hoje(), -62);
  const [cfg, prof, esc, eg, grp, of, cand, sorts, pl, tr, fx, av, nt, lg, pref, conv, envs] = await Promise.all([
    q(sb.from('config').select('dados').eq('id', 1).single()),
    q(sb.from('profiles').select('*').order('nome')),
    q(sb.from('escalas').select('*').order('nome')),
    q(sb.from('escala_gestores').select('*')),
    q(sb.from('escala_grupo').select('*')),
    q(sb.from('ofertas').select('*').gte('data', desdeO).order('data').limit(5000)),
    q(sb.from('candidaturas').select('*').limit(10000)),
    isG ? q(sb.from('sorteios').select('*').limit(5000)) : [],
    q(sb.from('plantoes').select('*').gte('data', desde).order('data').limit(10000)),
    q(sb.from('trocas').select('*').order('em', { ascending: false }).limit(500)),
    q(sb.from('fixas').select('*').order('criada_em', { ascending: false }).limit(500)),
    isG ? q(sb.from('avaliacoes').select('*').limit(5000)) : [],
    q(sb.from('notifs').select('*').eq('user_id', me.id).order('em', { ascending: false }).limit(200)),
    adm ? q(sb.from('logs').select('*').order('em', { ascending: false }).limit(300)) : [],
    q(sb.from('user_prefs').select('*').eq('user_id', me.id).maybeSingle()),
    adm ? q(sb.from('convites').select('*').order('em', { ascending: false })) : [],
    isG ? sb.from('convite_envios').select('*').then(r => r.data || [], () => []) : [],
  ]);
  const sortMap = Object.fromEntries(sorts.map(s => [s.oferta_id, s]));
  const pls = pl.map(p => ({ id: p.id, escalaId: p.escala_id, userId: p.user_id, data: p.data, turnoId: p.turno_id, inicio: p.inicio.slice(0, 5), horas: p.horas, periodo: p.periodo, origem: p.origem, ofertaId: p.oferta_id, fixaId: p.fixa_id, status: p.status, prazo: ms(p.prazo), devolucao: p.devolucao, hist: p.hist || [] }));
  S = {
    config: cfg.dados,
    users: prof.map(u => ({ ...u, valores: u.id === me.id ? (pref?.valores || {}) : {} })),
    escalas: esc.map(x => ({ id: x.id, nome: x.nome, setor: x.setor, turnos: x.turnos || [], valores: x.valores || { hD: 0, hN: 0, fds: 0 }, padrao: x.padrao_oferta || null, gestores: eg.filter(g => g.escala_id === x.id).map(g => g.user_id), grupo: grp.filter(g => g.escala_id === x.id).map(g => g.email) })),
    ofertas: of.map(o => {
      const cs = cand.filter(c => c.oferta_id === o.id).map(c => ({ uid: c.user_id, em: ms(c.em), resultado: c.resultado }));
      const s = sortMap[o.id];
      const escolhidos = s ? s.escolhidos : (isG ? cs.filter(c => c.resultado === 'contemplado').map(c => c.uid) : pls.filter(p => p.ofertaId === o.id).map(p => p.userId));
      return { id: o.id, escalaId: o.escala_id, data: o.data, turnoId: o.turno_id, inicio: o.inicio.slice(0, 5), horas: o.horas, periodo: o.periodo, vagas: o.vagas, status: o.status, abreEm: ms(o.abre_em), fechaEm: ms(o.fecha_em), encerradaEm: ms(o.encerrada_em), n: o.n_candidatos, candidatos: cs, resultado: { sorteio: o.sorteio, escolhidos, lista: s ? s.lista.map(x => ({ ...x, nota: Number(x.nota), peso: Number(x.peso) })) : null, vies: s ? Number(s.vies) : null } };
    }),
    plantoes: pls,
    trocas: tr.map(t => ({ id: t.id, escalaId: t.escala_id, de: t.de, para: t.para, pA: t.pa, pB: t.pb, msg: t.msg, status: t.status, em: ms(t.em), hist: t.hist || [] })),
    fixas: fx.map(f => ({ id: f.id, escalaId: f.escala_id, userId: f.user_id, tipo: f.tipo, dias: f.dias || [], intervalo: f.intervalo, inicio: f.inicio, mes: f.mes, continua: !!f.continua, geradoAte: f.gerado_ate, turnoId: f.turno_id, status: f.status, motivo: f.motivo, criadaEm: ms(f.criada_em) })),
    avaliacoes: av.map(a => ({ id: a.id, escalaId: a.escala_id, userId: a.user_id, periodo: a.periodo, criterios: a.criterios, nota: Number(a.nota), obs: a.obs, em: ms(a.em) })),
    notifs: nt.map(n => ({ id: n.id, uid: n.user_id, t: n.texto, em: ms(n.em), lida: n.lida })),
    log: lg.map(l => ({ em: ms(l.em), por: l.por, t: l.texto })),
    convites: conv,
    envios: envs,
  };
  me = U(me.id) || me;
  if (!me.ativo) { await sb.auth.signOut(); me = null; S = null; toast('Seu acesso está desativado. Fale com o administrador.') }
}
async function recarregar() {
  if (!me || carregando) return;
  carregando = true;
  try { await carregar() } catch (x) { console.error(x); toast(msgErro(x)) } finally { carregando = false }
  if (!$('#modal').classList.contains('on')) render(); else atualizarContagens();
}

/* ---------- convites por e-mail / WhatsApp ---------- */
function zapOfertasTxt(esc, mes) {
  const os = S.ofertas.filter(o => o.escalaId === esc.id && mesDe(o.data) === mes && o.status === 'aberta');
  const vagas = os.reduce((a, o) => a + o.vagas, 0), prazo = os.length ? Math.min(...os.map(o => o.fechaEm)) : null;
  return `*${esc.nome}*: plantões de ${mesTxt(mes)} abertos para candidatura.\n${vagas} vaga(s) em ${os.length} turno(s).\n${prazo ? `Prazo para se candidatar: até ${fdt(prazo)}.\n` : ''}Candidate-se pelo app: ${location.origin + location.pathname}#ofertas`
}
const linkConvite = em => location.origin + location.pathname + '#convite=' + encodeURIComponent(em);
const envioDe = em => (S.envios || []).find(x => x.email === em);
function conviteStatus(em) { const v = envioDe(em); return v?.enviado_em ? `Convite enviado em ${fdt(ms(v.enviado_em))}` : v?.erro ? `Último envio falhou: ${e(v.erro)}` : 'E-mail de convite ainda não enviado' }
function conviteBtns(em, escId) { const v = envioDe(em); return `<button class="btn s" data-a="conviteEnviar" data-em="${e(em)}" data-esc="${e(escId || '')}">${v?.enviado_em ? 'Reenviar e-mail' : 'Enviar e-mail'}</button><button class="btn s" data-a="conviteWhats" data-em="${e(em)}" data-esc="${e(escId || '')}">Enviar pelo WhatsApp</button>` }
async function enviarConvite(email, escala_id) {
  try {
    const { data, error } = await sb.functions.invoke('enviar-convite', { body: escala_id ? { email, escala_id } : { email } });
    if (!error) return { ok: true, em: data?.enviado_em };
    let m = ''; try { m = (await error.context.json()).message } catch (x) { }
    return { ok: false, msg: m || (/Fetch|Relay/.test(error.name || '') ? 'o serviço de e-mail não respondeu (a função enviar-convite foi publicada?)' : error.message) };
  } catch (x) { return { ok: false, msg: msgErro(x) } }
}
const falhaTxt = (em, msg) => `Convite de ${em} salvo, mas o e-mail não foi enviado: ${msg} Use "Reenviar e-mail" ou "Enviar pelo WhatsApp".`;

/* ---------- modal ---------- */
let mSubmit = null;
function modal(html, onSubmit) { $('#mbox').innerHTML = html; $('#modal').classList.add('on'); mSubmit = onSubmit; const f = $('#mbox').querySelector('input,select,textarea,button'); f && f.focus() }
function fechar() { $('#modal').classList.remove('on'); $('#mbox').innerHTML = ''; mSubmit = null; if (me) render() }
const val = id => document.getElementById(id)?.value ?? '';
const sel = (id, opts, cur, attr = '') => `<select id="${id}" ${attr}>${opts.map(([v, t]) => `<option value="${e(v)}" ${v === cur ? 'selected' : ''}>${e(t)}</option>`).join('')}</select>`;
const btns = ok => `<div class="row" style="justify-content:flex-end;margin-top:14px"><button type="button" class="btn" data-a="fechar">Cancelar</button>${ok}</div>`;
function regCampos(u, req) { return `<div class="f2"><div><label for="rgC">Conselho de classe${req ? '' : ' (opcional)'}</label>${sel('rgC', [['', req ? 'Selecione…' : 'Nenhum'], ...CONS.map(c => [c, c])], u?.conselho || '')}</div><div><label for="rgN">Nº do registro</label><input id="rgN" inputmode="numeric" value="${e(u?.registro || '')}" ${req ? 'required' : ''}></div><div><label for="rgU">UF</label>${sel('rgU', [['', ''], ...UFS.map(x => [x, x])], u?.uf || 'CE')}</div></div>` }
function regLer(req) { const c = val('rgC'), n = val('rgN').trim(), uf = val('rgU'); if (req && (!c || !n || !uf)) { toast('Informe conselho, número e UF do registro'); return null } if (n && (!c || !uf)) { toast('Escolha o conselho e a UF do registro'); return null } return { conselho: n ? c : '', registro: n, uf: n ? uf : '' } }

/* ---------- login ---------- */
let appVazio = false;
function telaLogin() {
  const wk = ['D', 'N', 'P', 'D', '', 'N', 'D'];
  return `<div class="login"><div>
    <img class="logo-entrada" src="assets/logo-fundo-escuro.png" alt="Rendê" width="166" height="220">
    <p class="sub">Escalas de plantão</p>
    <h1>Escalas de plantão,<br><em>sem planilha</em><br>e sem grupo de WhatsApp.</h1>
    <p>Ofertas com contagem regressiva, disputa por sorteio quando há mais candidatos que vagas, trocas com aceite dos dois lados e registro de tudo para o gestor.</p>
    <div class="week">${DOW.map((d, i) => `<div>${d}<i class="${wk[i] === 'N' ? 'n' : wk[i] === 'P' ? 'p' : ''}" ${wk[i] ? '' : 'style="opacity:.15"'}></i><i class="n" style="opacity:${i % 2 ? 1 : .3}"></i></div>`).join('')}</div>
  </div>
  <div class="card" style="max-width:440px;width:100%;justify-self:center">
    ${appVazio ? `<div class="note"><b>Primeira configuração:</b> ainda não há usuários. O primeiro cadastro feito em "Primeiro acesso" será o <b>administrador</b>.</div>` : ''}
    <h3 style="font-size:24px;font-weight:300">Entrar</h3>
    <form id="flogin">
      <label for="lem">E-mail</label><input id="lem" type="email" autocomplete="username" required>
      <label for="lpw">Senha</label><input id="lpw" type="password" autocomplete="current-password" required>
      <button class="btn p" style="width:100%;margin-top:14px">Entrar</button>
    </form>
    <div class="auth" style="margin-top:8px"><button class="link" data-a="primeiroAcesso">Primeiro acesso (fui convidado)</button><button class="link" data-a="esqueci">Esqueci minha senha</button></div>
  </div></div>`;
}

/* ---------- navegação ---------- */
// Menu: gestor/admin que também está em algum grupo tem dois modos, "Gestão" e "Meus plantões"
const NAV_P = [['painel', 'Painel'], ['ofertas', 'Ofertas'], ['meus', 'Meus plantões'], ['trocas', 'Trocas'], ['calc', 'Calculadora'], ['perfil', 'Meu perfil'], ['notifs', 'Avisos']];
const NAV_G = [['painel', 'Painel'], ['mapa', 'Mapa da escala'], ['gofertas', 'Ofertar plantões'], ['fixas', 'Escalas fixas'], ['solic', 'Solicitações'], ['aval', 'Avaliações'], ['escalas', 'Escalas e grupos']];
const SO_P = ['ofertas', 'meus', 'trocas', 'calc'];
const temModoPlantao = () => isGest() && escDoUser(me).length > 0;
function modoAtual() { if (!isGest()) return 'plantao'; if (!temModoPlantao()) return 'gestao'; return ui.modo === 'plantao' ? 'plantao' : 'gestao' }
function navPrincipal(m) { if (m === 'plantao') return NAV_P; return me.papel === 'admin' ? [...NAV_G, ['usuarios', 'Usuários']] : NAV_G }
function navMais(m) { if (m === 'plantao') return []; return [...(me.papel === 'admin' ? [['config', 'Configurações'], ['audit', 'Auditoria']] : []), ['perfil', 'Meu perfil'], ['notifs', 'Avisos']] }
function navItens(m = modoAtual()) { return [...navPrincipal(m), ...navMais(m)] }
function setModo(m) { ui.modo = m; try { localStorage.setItem('modo', m) } catch (x) { } }
// escolhe o modo certo para uma aba (ex.: link do e-mail para "Meus plantões")
function irPara(r, m) {
  if (isGest()) {
    if (m && (m === 'gestao' || temModoPlantao())) setModo(m);
    else if (SO_P.includes(r) && temModoPlantao()) setModo('plantao');
    else if (!navItens().some(x => x[0] === r) && navItens('gestao').some(x => x[0] === r)) setModo('gestao');
  }
  route = navItens().some(x => x[0] === r) ? r : 'painel';
}
function menuCelular() {
  const bloco = (titulo, m, itens) => `<div class="menu-lista">${titulo ? `<h4>${titulo}</h4>` : ''}${itens.map(([r, t]) => `<button data-a="go" data-r="${r}" data-m="${m}" class="${modoAtual() === m && route === r ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  const conta = [['perfil', 'Meu perfil'], ['notifs', 'Avisos']];
  let h = '';
  if (!isGest()) h = bloco('', 'plantao', NAV_P);
  else {
    h = bloco(temModoPlantao() ? 'Gestão' : '', 'gestao', [...navPrincipal('gestao'), ...navMais('gestao').filter(x => !conta.some(c => c[0] === x[0]))]);
    if (temModoPlantao()) h += bloco('Meus plantões', 'plantao', NAV_P.filter(x => !conta.some(c => c[0] === x[0])));
    h += bloco('Conta', modoAtual(), conta);
  }
  modal(`<div class="row" style="justify-content:space-between;align-items:center"><h3>Menu</h3><button class="btn s" data-a="fechar">Fechar</button></div>${h}<div class="menu-lista"><button data-a="sair">Sair</button></div>`);
}
const PAP = { admin: 'Administrador master', gestor: 'Gestor de escala', plantonista: 'Plantonista' };
function render() {
  if (!sb) { $('#root').innerHTML = telaSetup(); return }
  if (!me || !S) { $('#root').innerHTML = telaLogin(); return }
  const m = modoAtual(); if (!navItens(m).some(x => x[0] === route)) route = 'painel';
  if (me.papel === 'plantonista' && !me.registro) route = 'perfil';
  const nl = S.notifs.filter(n => !n.lida).length;
  const prin = navPrincipal(m), mais = navMais(m), maisOn = mais.some(x => x[0] === route);
  const modos = temModoPlantao() ? `<div class="modos" role="group" aria-label="Modo">${[['gestao', 'Gestão'], ['plantao', 'Meus plantões']].map(([k, t]) => `<button data-a="modo" data-m="${k}" class="${m === k ? 'on' : ''}" aria-pressed="${m === k}">${t}</button>`).join('')}</div>` : '';
  $('#root').innerHTML = `<header><div class="bar"><h1><img src="assets/horizontal-fundo-escuro.png" alt="Rendê" width="98" height="32"><span>Escalas de plantão</span></h1>${modos}
    <div class="who">${e(me.nome || me.email)}<small>${PAP[me.papel]}${temModoPlantao() ? ` · ${m === 'gestao' ? 'Gestão' : 'Meus plantões'}` : ''}</small></div>
    <button class="ib" data-a="go" data-r="notifs" aria-label="Avisos">Avisos${nl ? `<b>${nl}</b>` : ''}</button>
    <button class="ib sair" data-a="sair">Sair</button>
    <button class="ib menu-btn" data-a="menu" aria-label="Abrir menu">☰ Menu</button></div>
    <nav aria-label="Abas">${prin.map(([r, t]) => `<button data-a="go" data-r="${r}" class="${r === route ? 'on' : ''}">${t}</button>`).join('')}
    ${mais.length ? `<div class="mais"><button data-a="mais" class="${maisOn ? 'on' : ''}" aria-expanded="false" aria-haspopup="true">${maisOn ? e(mais.find(x => x[0] === route)[1]) : 'Mais'} ▾</button><div class="mais-menu" hidden>${mais.map(([r, t]) => `<button data-a="go" data-r="${r}" class="${r === route ? 'on' : ''}">${t}</button>`).join('')}</div></div>` : ''}</nav></header>
    <main>${(V[route] || V.painel)()}</main>`;
}
function telaSetup() { return `<main><div class="card"><h3>Configuração pendente</h3><p>Preencha <code>config.js</code> com o endereço e a chave pública do Supabase (veja o README).</p></div></main>` }
const V = {};
function mesNav() { return `<div class="row"><button class="btn s" data-a="mes" data-d="-1" aria-label="Mês anterior">‹</button><b style="min-width:150px;text-align:center">${mesTxt(ui.mes)}</b><button class="btn s" data-a="mes" data-d="1" aria-label="Próximo mês">›</button></div>` }
function escSel(lista) { if (!lista.length) return ''; if (!lista.some(x => x.id === ui.esc)) ui.esc = lista[0].id; return `<div style="min-width:220px">${sel('selEsc', lista.map(x => [x.id, x.nome]), ui.esc, 'data-c="esc"')}</div>` }
function pRow(p, acts = '', quem = false) {
  const st = STL[p.status] || ['', '']; const esc = ES(p.escalaId);
  return `<div class="item"><div class="grow"><b>${fdata(p.data)}</b> · ${turnoTxt(p)} <span class="chip ${st[1]}">${st[0]}</span>${p.origem === 'fixa' ? ' <span class="chip n">fixa</span>' : ''}
  <div class="mut">${e(esc?.nome)}${quem ? ' · ' + e(nome(p.userId)) : ''}${p.status === 'a_confirmar' && p.prazo ? ` · confirmar até ${fdt(p.prazo)}${p.prazo < Date.now() ? ' <span class="chip bad">prazo vencido</span>' : ''}` : ''}</div>
  ${p.hist?.length ? `<details><summary>Histórico</summary><ul class="hist">${p.hist.map(h => `<li>${fdt(h.em)} — ${e(h.t)}</li>`).join('')}</ul></details>` : ''}</div>${acts}</div>`
}
function vigTxt(f) { return f.continua ? `todo mês a partir de ${mesTxt(f.mes)}, até ser cancelada` : `só ${mesTxt(f.mes)}` }
function fixaTxt(f) { const t = TP(f.turnoId); return (f.tipo === 'semanal' ? 'toda ' + f.dias.map(d => DOW[d]).join(', ') : `a cada ${f.intervalo} dias desde ${fdata(f.inicio)}`) + ' · ' + (t ? turnoTxt(t) : f.turnoId) }
function trocaTxt(t) { const a = S.plantoes.find(p => p.id === t.pA), b = t.pB && S.plantoes.find(p => p.id === t.pB); return `${e(nome(t.de))} passa ${a ? fdata(a.data) + ' ' + turnoTxt(a) : '—'}${t.pB ? ` ⇄ recebe ${b ? fdata(b.data) + ' ' + turnoTxt(b) : 'um plantão'} de ${e(nome(t.para))}` : ` para ${e(nome(t.para))} (repasse, sem contrapartida)`}` }
const TRS = { pendente: ['Aguardando resposta', 'warn'], aguardando_gestor: ['Aguardando gestor', 'warn'], efetivada: ['Efetivada', 'ok'], recusada: ['Recusada', 'bad'], cancelada: ['Cancelada', ''], negada: ['Negada pelo gestor', 'bad'] };
function trocaRow(t, acts = '') { const st = TRS[t.status]; return `<div class="item"><div class="grow"><span class="chip ${st[1]}">${st[0]}</span> <span class="mut">${fdt(t.em)} · ${e(ES(t.escalaId)?.nome)}</span><div>${trocaTxt(t)}</div>${t.msg ? `<div class="note">“${e(t.msg)}”</div>` : ''}<details><summary>Registro</summary><ul class="hist">${t.hist.map(h => `<li>${fdt(h.em)} — ${e(h.t)}</li>`).join('')}</ul></details></div>${acts}</div>` }

/* ---- plantonista ---- */
V.painel = function () {
  if (isGest() && modoAtual() === 'gestao') return painelGestor();
  const pend = S.plantoes.filter(p => p.userId === me.id && p.status === 'a_confirmar');
  const fx = S.fixas.filter(f => f.userId === me.id && f.status === 'pendente');
  const tr = S.trocas.filter(t => t.para === me.id && t.status === 'pendente');
  const prox = ativosDe(me.id).filter(p => fim(p) > Date.now()).sort((a, b) => ini(a) - ini(b));
  const m = hoje().slice(0, 7); const doMes = ativosDe(me.id).filter(p => mesDe(p.data) === m);
  const hrs = doMes.reduce((a, p) => a + p.horas, 0), vl = doMes.reduce((a, p) => a + valorP(p), 0);
  const cand = S.ofertas.filter(o => o.status === 'aberta' && o.candidatos.some(c => c.uid === me.id));
  return `<div class="title"><h2>Olá, ${e((me.nome || '').split(' ').slice(0, 2).join(' '))}</h2><span class="mut">${mesTxt(m)}</span></div>
  ${me.registro ? '' : `<div class="card" style="border-color:var(--pink)"><b>Complete seu cadastro:</b> informe seu registro de classe (CRM, CRO, COREN…). Ele aparece na escala oficial. <button class="btn s pk" data-a="go" data-r="perfil">Completar agora</button></div>`}
  ${escDoUser(me).some(x => faltaValor(x).length) ? `<div class="card"><b>Informe quanto você recebe por plantão</b> para ver sua produção do mês. Só você vê esses valores. <button class="btn s p" data-a="go" data-r="calc">Informar valores</button></div>` : ''}
  ${escDoUser(me).length ? '' : `<div class="card"><b>Você ainda não está em nenhum grupo de escala.</b> <span class="mut">Peça ao gestor para incluir o seu e-mail (${e(me.email)}).</span></div>`}
  <div class="kpis"><div class="kpi"><b>${prox.length}</b><span>plantões futuros</span></div><div class="kpi"><b>${hrs}h</b><span>horas no mês</span></div><div class="kpi"><b>${brl(vl)}</b><span>minha produção estimada no mês</span></div><div class="kpi pk"><b>${cand.length}</b><span>candidaturas em aberto</span></div></div>
  <div class="grid">
  <div class="card"><h3>Pendências</h3>
    ${!pend.length && !fx.length && !tr.length ? '<div class="empty">Nada pendente.</div>' : ''}
    ${fx.map(f => `<div class="item"><div class="grow"><b>Escala fixa proposta</b><div class="mut">${e(ES(f.escalaId)?.nome)} · ${fixaTxt(f)} · ${vigTxt(f)} · ${datasFixa(f).length} plantões em ${mesTxt(f.mes)}</div></div><button class="btn s p" data-a="fixaAceitar" data-id="${f.id}">Aceitar</button><button class="btn s d" data-a="fixaRecusar" data-id="${f.id}">Recusar</button></div>`).join('')}
    ${pend.map(p => pRow(p, `<button class="btn s p" data-a="confirmar" data-id="${p.id}">Confirmar</button>`)).join('')}
    ${tr.map(t => `<div class="item"><div class="grow"><b>Troca proposta por ${e(nome(t.de))}</b><div class="mut">${trocaTxt(t)}</div></div><button class="btn s" data-a="go" data-r="trocas">Ver</button></div>`).join('')}
  </div>
  <div class="card"><h3>Próximos plantões</h3>${prox.slice(0, 6).map(p => pRow(p)).join('') || '<div class="empty">Nenhum plantão futuro.</div>'}</div>
  </div>`;
};
V.ofertas = function () {
  const escs = escDoUser(me);
  if (!escs.length) return `<div class="title"><h2>Ofertas</h2></div><div class="card empty">Você não está em nenhum grupo de escala. Peça ao gestor para incluir o seu e-mail.</div>`;
  const ab = S.ofertas.filter(o => o.status === 'aberta' && escs.some(x => x.id === o.escalaId) && (!ui.filtro || o.escalaId === ui.filtro)).sort((a, b) => ini(a) - ini(b));
  const by = {}; ab.forEach(o => (by[o.data] = by[o.data] || []).push(o));
  const res = S.ofertas.filter(o => o.status === 'encerrada' && o.candidatos.some(c => c.uid === me.id)).sort((a, b) => b.encerradaEm - a.encerradaEm).slice(0, 8);
  return `<div class="title"><h2>Plantões ofertados</h2><div style="min-width:220px">${sel('selFiltro', [['', 'Todas as minhas escalas'], ...escs.map(x => [x.id, x.nome])], ui.filtro, 'data-c="filtro"')}</div></div>
  ${res.length ? `<div class="card"><h3>Resultados recentes</h3>${res.map(o => { const won = o.candidatos.find(c => c.uid === me.id)?.resultado === 'contemplado'; return `<div class="item"><div class="grow"><b>${fdata(o.data)}</b> · ${turnoTxt(o)} · ${e(ES(o.escalaId)?.nome)} <span class="chip ${won ? 'ok' : 'bad'}">${won ? 'Você ficou com a vaga' : 'Não contemplado'}</span>${o.resultado.sorteio ? ' <span class="chip pk">definido por sorteio</span>' : ''}</div></div>` }).join('')}</div>` : ''}
  ${Object.keys(by).length ? Object.entries(by).map(([d, os]) => `<div class="card"><h3>${fdata(d)} <span class="mut" style="font-weight:400">${mesTxt(mesDe(d))}</span></h3>${os.map(ofertaRow).join('')}</div>`).join('') : '<div class="card empty">Nenhuma oferta aberta no momento.</div>'}`;
};
function ofertaRow(o) {
  const esc = ES(o.escalaId), eu = o.candidatos.some(c => c.uid === me.id), n = o.n, disp = n > o.vagas;
  const cf = !eu && conflito(me.id, o);
  return `<div class="item"><div class="grow"><b>${turnoTxt(o)}</b> · ${e(esc.nome)} ${disp ? '<span class="chip pk">Em sorteio</span>' : '<span class="chip ok">Vaga livre</span>'} ${eu ? '<span class="chip n">Você se candidatou</span>' : ''}
   <div class="mut">${o.vagas} vaga(s) · ${n} candidato(s) · encerra em <span class="cd" data-cd="${o.fechaEm}">${cdTxt(o.fechaEm - Date.now())}</span>${cf ? ' · <span class="chip bad">conflito com outro plantão seu</span>' : ''}</div>
   ${eu && disp ? '<div class="mut">Há mais candidatos que vagas: a vaga será definida por sorteio quando o prazo terminar.</div>' : ''}</div>
   ${eu ? `<button class="btn s d" data-a="retirar" data-id="${o.id}">Retirar candidatura</button>` : `<button class="btn s p" data-a="candidatar" data-id="${o.id}" ${cf ? 'disabled' : ''}>Candidatar-me</button>`}</div>`;
}
function sorteioHTML(o) {
  const r = o.resultado; const pr = probs(r.lista, o.vagas);
  return `<h3>Sorteio ponderado</h3><p class="mut">${fdata(o.data)} · ${turnoTxt(o)} · ${e(ES(o.escalaId)?.nome)} · ${o.vagas} vaga(s), ${r.lista.length} candidatos válidos. Peso = e^(viés × (nota − 5) / 5), viés ${n1(r.vies)}. Visível só para gestores e administrador.</p>
  ${r.lista.slice().sort((a, b) => pr[b.uid] - pr[a.uid]).map(x => `<div class="prob"><span>${e(nome(x.uid))}${r.escolhidos.includes(x.uid) ? ' ✔' : ''}</span><div class="meter"><i style="width:${Math.round(pr[x.uid] * 100)}%"></i></div><b>${Math.round(pr[x.uid] * 100)}%</b></div><div class="mut" style="margin:-2px 0 6px">nota ${n1(x.nota)} · peso ${x.peso.toFixed(2)}</div>`).join('')}
  <div class="note">Probabilidades estimadas a partir dos pesos. Contemplado(s): ${r.escolhidos.map(nome).map(e).join(', ') || '—'}. Encerrado em ${fdt(o.encerradaEm)}.</div><div class="row" style="justify-content:flex-end"><button class="btn" data-a="fechar">Fechar</button></div>`
}
V.meus = function () {
  if (!ui.mes) ui.mes = hoje().slice(0, 7);
  const ps = S.plantoes.filter(p => p.userId === me.id && mesDe(p.data) === ui.mes && ativos.includes(p.status)).sort((a, b) => ini(a) - ini(b));
  const fx = S.fixas.filter(f => f.userId === me.id && f.status === 'pendente');
  const ant = S.plantoes.filter(p => p.userId === me.id && mesDe(p.data) === ui.mes && !ativos.includes(p.status));
  const falta = S.plantoes.filter(p => p.userId === me.id && p.status === 'a_confirmar').sort((a, b) => (a.prazo || ini(a)) - (b.prazo || ini(b)));
  return `<div class="title"><h2>Meus plantões</h2>${mesNav()}</div>
  ${falta.length ? `<div class="card" style="border-color:var(--pink)"><h3>Falta confirmar (${falta.length})</h3><p class="mut">Todos os plantões aguardando sua confirmação, de qualquer mês.</p>${falta.map(p => pRow(p, `<button class="btn s p" data-a="confirmar" data-id="${p.id}">Confirmar</button>`)).join('')}</div>` : ''}
  ${fx.map(f => `<div class="card"><h3>Escala fixa aguardando seu aceite</h3><p class="mut">${e(ES(f.escalaId)?.nome)} · ${fixaTxt(f)} · <b>${vigTxt(f)}</b></p><p class="mut">${mesTxt(f.mes)}: ${datasFixa(f).map(fdata).join(', ')}</p>${f.continua ? '<div class="note">Ao aceitar, os próximos meses são reservados automaticamente para você, já confirmados. O gestor pode cancelar a qualquer momento.</div>' : ''}<div class="row"><button class="btn p" data-a="fixaAceitar" data-id="${f.id}">Aceitar escala fixa</button><button class="btn d" data-a="fixaRecusar" data-id="${f.id}">Recusar</button></div></div>`).join('')}
  <div class="card">${ps.map(p => {
    const fut = ini(p) > Date.now(); let a = '';
    if (p.status === 'a_confirmar') a += `<button class="btn s p" data-a="confirmar" data-id="${p.id}">Confirmar</button>`;
    if (fut && ['a_confirmar', 'confirmado'].includes(p.status)) a += `<button class="btn s" data-a="trocaNova" data-id="${p.id}">Trocar / repassar</button><button class="btn s d" data-a="devolver" data-id="${p.id}">Devolver</button>`;
    return pRow(p, a)
  }).join('') || '<div class="empty">Nenhum plantão neste mês.</div>'}</div>
  ${ant.length ? `<div class="card"><h3>Devolvidos / recusados</h3>${ant.map(p => pRow(p)).join('')}</div>` : ''}`;
};
V.trocas = function () {
  const rec = S.trocas.filter(t => t.para === me.id && t.status === 'pendente');
  const env = S.trocas.filter(t => t.de === me.id && ['pendente', 'aguardando_gestor'].includes(t.status));
  const hist = S.trocas.filter(t => (t.de === me.id || t.para === me.id) && !rec.includes(t) && !env.includes(t));
  return `<div class="title"><h2>Trocas de plantão</h2><button class="btn p" data-a="go" data-r="meus">Propor troca a partir de um plantão</button></div>
  <div class="card"><h3>Recebidas</h3>${rec.map(t => trocaRow(t, `<button class="btn s p" data-a="trocaAceitar" data-id="${t.id}">Aceitar</button><button class="btn s d" data-a="trocaRecusar" data-id="${t.id}">Recusar</button>`)).join('') || '<div class="empty">Nenhuma proposta recebida.</div>'}</div>
  <div class="card"><h3>Enviadas em andamento</h3>${env.map(t => trocaRow(t, t.status === 'pendente' ? `<button class="btn s d" data-a="trocaCancelar" data-id="${t.id}">Cancelar</button>` : '')).join('') || '<div class="empty">Nenhuma.</div>'}</div>
  <div class="card"><h3>Histórico</h3>${hist.map(t => trocaRow(t)).join('') || '<div class="empty">Sem registros.</div>'}</div>`;
};
V.calc = function () {
  if (!ui.mes) ui.mes = hoje().slice(0, 7);
  const ps = ativosDe(me.id).filter(p => mesDe(p.data) === ui.mes).sort((a, b) => ini(a) - ini(b));
  const hD = ps.filter(p => p.periodo === 'D').reduce((a, p) => a + p.horas, 0), hN = ps.filter(p => p.periodo === 'N').reduce((a, p) => a + p.horas, 0);
  const conf = ps.filter(p => p.status === 'confirmado').reduce((a, p) => a + valorP(p), 0), tot = ps.reduce((a, p) => a + valorP(p), 0);
  const cand = S.ofertas.filter(o => o.status === 'aberta' && mesDe(o.data) === ui.mes && o.candidatos.some(c => c.uid === me.id));
  const pot = cand.reduce((a, o) => a + valorP({ ...o, userId: me.id }, me.id), 0);
  const escs = escDoUser(me);
  return `<div class="title"><h2>Calculadora de plantões</h2>${mesNav()}</div>
  <div class="kpis"><div class="kpi"><b>${hD + hN}h</b><span>${hD}h diurnas · ${hN}h noturnas</span></div><div class="kpi"><b>${brl(conf)}</b><span>confirmado</span></div><div class="kpi"><b>${brl(tot)}</b><span>total escalado</span></div><div class="kpi pk"><b>${brl(tot + pot)}</b><span>potencial se ganhar as ${cand.length} candidatura(s)</span></div></div>
  <div class="grid">
  <div class="card"><h3>Plantões do mês</h3><div class="scroll"><table><thead><tr><th>Data</th><th>Turno</th><th>Escala</th><th class="r">Horas</th><th class="r">Valor</th></tr></thead><tbody>
  ${ps.map(p => `<tr><td>${fdata(p.data)}</td><td>${p.periodo === 'D' ? 'Diurno' : 'Noturno'} ${p.inicio}</td><td>${e(ES(p.escalaId)?.nome)}</td><td class="r">${p.horas}h</td><td class="r">${brl(valorP(p))}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">Sem plantões.</td></tr>'}
  </tbody></table></div></div>
  <div class="card"><h3>Quanto eu recebo por plantão</h3><p class="mut">Só você vê estes valores. Ficam gravados para os próximos meses.</p>
  ${escs.map(esc => `<div style="margin-top:10px"><b>${e(esc.nome)}</b>${camposValor(esc)}</div>`).join('') || '<div class="empty">Sem escalas.</div>'}
  ${escs.length ? '<div class="row" style="margin-top:12px"><button class="btn p" data-a="salvarValores">Salvar meus valores</button></div>' : ''}</div></div>`;
};
V.notifs = function () {
  const ns = S.notifs;
  return `<div class="title"><h2>Avisos</h2>${ns.some(n => !n.lida) ? '<button class="btn" data-a="lerTudo">Marcar todos como lidos</button>' : ''}</div>
  <div class="card">${ns.map(n => `<div class="item"><div class="grow">${n.lida ? '' : '<span class="chip pk">novo</span> '}${e(n.t)}<div class="mut">${fdt(n.em)}</div></div></div>`).join('') || '<div class="empty">Sem avisos.</div>'}</div>`;
};
V.perfil = function () {
  const req = me.papel === 'plantonista';
  return `<div class="title"><h2>Meu perfil</h2></div>${req && !me.registro ? '<div class="card" style="border-color:var(--pink)"><b>Para continuar, informe seu registro de classe</b> (CRM, CRO, COREN…). Ele aparece na escala oficial.</div>' : ''}<div class="grid">
  <div class="card"><h3>Dados profissionais</h3><form id="fperfil"><label for="pfN">Nome completo</label><input id="pfN" value="${e(me.nome)}" required>
   <label>E-mail</label><input value="${e(me.email)}" disabled>${regCampos(me, req)}
   <div class="mut">${req ? 'Obrigatório para plantonistas — aparece na escala oficial exportada em PDF.' : 'Opcional para gestores e administradores.'}</div>
   <button class="btn p" style="margin-top:12px">Salvar</button></form></div>
  <div class="card"><h3>Trocar senha</h3><form id="fsenha"><label for="psA">Senha atual</label><input id="psA" type="password" autocomplete="current-password" required><label for="psN">Nova senha</label><input id="psN" type="password" autocomplete="new-password" minlength="6" required><label for="psC">Repita a nova senha</label><input id="psC" type="password" autocomplete="new-password" required><button class="btn p" style="margin-top:12px">Trocar senha</button></form></div></div>`;
};

/* ---- gestor ---- */
function painelGestor() {
  const escs = minhasEscGest(); const m = ui.mes || (ui.mes = hoje().slice(0, 7));
  const inE = x => escs.some(s => s.id === x.escalaId);
  const abertas = S.ofertas.filter(o => o.status === 'aberta' && inE(o));
  const disp = abertas.filter(o => o.n > o.vagas);
  const dev = S.plantoes.filter(p => p.status === 'devolucao' && inE(p));
  const trg = S.trocas.filter(t => t.status === 'aguardando_gestor' && inE(t));
  const aconf = S.plantoes.filter(p => p.status === 'a_confirmar' && inE(p));
  const fxr = S.fixas.filter(f => ['pendente', 'recusada'].includes(f.status) && inE(f));
  const prox = abertas.slice().sort((a, b) => a.fechaEm - b.fechaEm).slice(0, 6);
  return `<div class="title"><h2>Painel do gestor</h2>${mesNav()}</div>
  ${!escs.length ? `<div class="card" style="border-color:var(--pink)"><b>Comece por aqui:</b> ${me.papel === 'admin' ? 'crie a primeira escala em <b>Escalas e grupos</b>, defina o gestor e adicione os e-mails dos plantonistas. Para convidar outros gestores, use <b>Usuários</b>.' : 'o administrador ainda não vinculou você a nenhuma escala.'} ${me.papel === 'admin' ? '<button class="btn s pk" data-a="go" data-r="escalas">Criar escala</button>' : ''}</div>` : ''}
  <div class="kpis"><div class="kpi"><b>${abertas.length}</b><span>ofertas abertas</span></div><div class="kpi pk"><b>${disp.length}</b><span>em sorteio</span></div><div class="kpi"><b>${dev.length + trg.length}</b><span>solicitações a decidir</span></div><div class="kpi"><b>${aconf.length}</b><span>aguardando confirmação</span></div></div>
  <div class="grid">${escs.map(esc => { const c = cobertura(esc, m); return `<div class="card"><h3>${e(esc.nome)}</h3><div class="mut">${e(esc.setor)} · ${membros(esc).length} plantonista(s) com conta · ${esc.grupo.length} e-mail(s) no grupo</div>
    <div class="prob" style="margin-top:10px"><span>Cobertura ${mesTxt(m)}</span><div class="meter"><i style="width:${c.pct}%"></i></div><b>${c.pct}%</b></div>
    <div class="mut">${c.ocup} de ${c.total} posições com plantonista · ${c.abertas} em oferta · ${c.desc} descobertas</div></div>` }).join('')}</div>
  <div class="grid">
  <div class="card"><h3>Próximas a encerrar</h3>${prox.map(o => `<div class="item"><div class="grow"><b>${fdata(o.data)}</b> · ${turnoTxt(o)} · ${e(ES(o.escalaId).nome)} ${o.n > o.vagas ? '<span class="chip pk">sorteio</span>' : ''}<div class="mut">${o.n}/${o.vagas} · encerra em <span class="cd" data-cd="${o.fechaEm}">${cdTxt(o.fechaEm - Date.now())}</span></div></div></div>`).join('') || '<div class="empty">Nenhuma oferta aberta.</div>'}</div>
  <div class="card"><h3>Pendências</h3>
   ${dev.length ? `<div class="item"><div class="grow">${dev.length} devolução(ões) aguardando decisão</div><button class="btn s p" data-a="go" data-r="solic">Decidir</button></div>` : ''}
   ${trg.length ? `<div class="item"><div class="grow">${trg.length} troca(s) aguardando aprovação</div><button class="btn s p" data-a="go" data-r="solic">Ver</button></div>` : ''}
   ${fxr.length ? `<div class="item"><div class="grow">${fxr.length} escala(s) fixa(s) pendente(s) ou recusada(s)</div><button class="btn s" data-a="go" data-r="fixas">Ver</button></div>` : ''}
   ${aconf.length ? `<div class="item"><div class="grow">${aconf.length} plantão(ões) ainda não confirmado(s)${aconf.some(p => p.prazo && p.prazo <= Date.now()) ? ` — <span class="chip bad">${aconf.filter(p => p.prazo && p.prazo <= Date.now()).length} com prazo vencido</span>` : ''}</div><button class="btn s" data-a="go" data-r="solic">Ver</button></div>` : ''}
   ${!dev.length && !trg.length && !fxr.length && !aconf.length ? '<div class="empty">Tudo em dia.</div>' : ''}</div></div>`;
}
function cobertura(esc, m) {
  let total = 0, ocup = 0, abertas = 0;
  diasMes(m).forEach(d => esc.turnos.forEach(tid => {
    const os = S.ofertas.filter(o => o.escalaId === esc.id && o.data === d && o.turnoId === tid && o.status !== 'rascunho');
    const ps = S.plantoes.filter(p => p.escalaId === esc.id && p.data === d && p.turnoId === tid && ativos.includes(p.status));
    const ab = os.filter(o => o.status === 'aberta').reduce((a, o) => a + o.vagas, 0);
    const enc = os.filter(o => o.status === 'encerrada').reduce((a, o) => a + o.vagas, 0);
    const fixos = ps.filter(p => p.origem !== 'oferta').length;
    total += Math.max(ps.length, ab + enc + fixos); ocup += ps.length; abertas += ab
  }));
  return { total, ocup, abertas, desc: Math.max(0, total - ocup - abertas), pct: total ? Math.round(ocup / total * 100) : 0 };
}
V.mapa = function () {
  const escs = minhasEscGest(); if (!escs.length) return '<div class="card empty">Nenhuma escala sob sua gestão.</div>';
  if (!ui.mes) ui.mes = hoje().slice(0, 7); const es = escSel(escs); const esc = ES(ui.esc);
  return `<div class="title"><h2>Mapa da escala</h2><div class="row">${es}${mesNav()}<button class="btn pk" data-a="pdf">Exportar PDF</button><button class="btn" data-a="copiarCSV">Copiar CSV</button></div></div>
  <p class="mut">Quem está em cada turno. ✔ confirmado · ? a confirmar · ⚑ devolução em análise · ◌ aguarda aceite da fixa. Toque em “alocar” para escalar alguém diretamente.</p>
  <div class="cal">${diasMes(ui.mes).map(d => {
    const w = pISO(d).getDay(); return `<div class="day ${w === 0 || w === 6 ? 'we' : ''}"><h4><span>${fdata(d)}</span></h4>${esc.turnos.map(tid => {
      const t = TP(tid);
      const ps = S.plantoes.filter(p => p.escalaId === esc.id && p.data === d && p.turnoId === tid && ativos.includes(p.status));
      const ab = S.ofertas.filter(o => o.escalaId === esc.id && o.data === d && o.turnoId === tid && o.status === 'aberta').reduce((a, o) => a + o.vagas, 0);
      return `<div class="slot ${ps.length ? 'en' : ''}" style="display:block"><div class="row" style="gap:4px"><span class="t">${t ? e(t.nome) : e(tid)}</span>${ab ? `<span class="chip">${ab} em oferta</span>` : ''}<button data-a="alocar" data-d="${d}" data-t="${e(tid)}" title="Alocar diretamente" style="width:auto;padding:0 6px">alocar</button></div>
     ${ps.map(p => `<div>${{ confirmado: '✔', a_confirmar: '?', devolucao: '⚑', pendente_aceite: '◌' }[p.status]} ${e(nome(p.userId).replace(/^Dra?\. /, ''))}${regDe(p.userId) ? `<div class="mut" style="font-size:11px;padding-left:14px">${e(regDe(p.userId))}</div>` : ''}</div>`).join('') || '<div class="mut">—</div>'}</div>`
    }).join('')}</div>`
  }).join('')}</div>`;
};
V.gofertas = function () {
  const escs = minhasEscGest(); if (!escs.length) return '<div class="card empty">Nenhuma escala sob sua gestão.</div>';
  if (!ui.mes) ui.mes = addM(hoje().slice(0, 7), 1); const es = escSel(escs); const esc = ES(ui.esc);
  const os = S.ofertas.filter(o => o.escalaId === esc.id && mesDe(o.data) === ui.mes);
  const rasc = os.filter(o => o.status === 'rascunho'), ab = os.filter(o => o.status === 'aberta');
  return `<div class="title"><h2>Ofertar plantões</h2><div class="row">${es}${mesNav()}</div></div>
  <div class="grid"><div class="card"><h3>1. Gerar ofertas do mês</h3><p class="mut">Cria rascunhos com a quantidade de vagas por turno. Vagas já ocupadas (escalas fixas, alocações) são descontadas.</p>
   <div class="f2">${esc.turnos.map(tid => `<div><label for="gv_${e(tid)}">${e(TP(tid)?.nome || tid)} — vagas/dia</label><input id="gv_${e(tid)}" type="number" min="0" max="50" value="${e(esc.padrao?.vagas?.[tid] ?? 2)}"></div>`).join('')}</div>
   <label>Dias da semana</label><div class="row">${DOW.map((d, i) => `<label style="margin:0;display:flex;gap:4px;align-items:center;font-weight:400;color:var(--ink)"><input type="checkbox" id="gd_${i}" ${esc.padrao?.dias ? (esc.padrao.dias[i] ? 'checked' : '') : 'checked'}> ${d}</label>`).join('')}</div>
   ${esc.padrao ? '<div class="mut" style="margin-top:6px">Preenchido com o padrão usado da última vez. Ajuste se este mês for diferente.</div>' : ''}
   <button class="btn p" style="margin-top:12px" data-a="gerar">Gerar rascunhos</button></div>
  <div class="card"><h3>2. Publicar para o grupo</h3><p class="mut">${rasc.length} turno(s) em rascunho · ${rasc.reduce((a, o) => a + o.vagas, 0)} vaga(s). Ao publicar, os ${membros(esc).length} plantonistas com conta são avisados e a contagem regressiva começa.</p>
   <label for="gprazo">Prazo de candidatura (dias)</label><input id="gprazo" type="number" min="0.01" step="0.5" value="${S.config.diasOferta}">
   <div class="row" style="margin-top:12px"><button class="btn pk" data-a="publicar" ${rasc.length ? '' : 'disabled'}>Publicar ${rasc.length} rascunho(s)</button><button class="btn d" data-a="limparRasc" ${rasc.length ? '' : 'disabled'}>Descartar rascunhos</button></div>
   ${ab.length ? `<div class="row" style="margin-top:10px"><button class="btn s pk" data-a="zapOfertas" data-id="${esc.id}" data-m="${ui.mes}">Avisar no WhatsApp</button></div>` : ''}
   ${ab.length ? `<div class="note">${ab.length} oferta(s) abertas neste mês. <button class="btn s" data-a="encerrarTodas">Encerrar todas agora</button></div>` : ''}</div></div>
  <p class="mut">Ajuste vagas dia a dia com − / +. Tracejado = rascunho · azul = aberta · rosa = em sorteio · cheio = encerrada.</p>
  <div class="cal">${diasMes(ui.mes).map(d => {
    const w = pISO(d).getDay(); return `<div class="day ${w === 0 || w === 6 ? 'we' : ''}"><h4><span>${fdata(d)}</span></h4>${esc.turnos.map(tid => {
      const o = os.find(x => x.data === d && x.turnoId === tid && x.status !== 'encerrada') || os.find(x => x.data === d && x.turnoId === tid); const t = TP(tid);
      if (!o) return `<div class="slot"><span class="t">${t ? e(t.nome) : e(tid)}</span><span class="mut">—</span><button data-a="slotAdd" data-d="${d}" data-t="${e(tid)}" aria-label="Adicionar vaga">+</button></div>`;
      const cls = o.status === 'rascunho' ? 'rs' : o.status === 'encerrada' ? 'en' : o.n > o.vagas ? 'dp' : 'ab';
      return `<div class="slot ${cls}"><span class="t">${t ? e(t.nome) : e(tid)}</span>${o.status === 'encerrada' ? `<span>${o.resultado.escolhidos.length}/${o.vagas}</span>${o.resultado.sorteio && o.resultado.lista ? `<button data-a="verSorteio" data-id="${o.id}" style="width:auto;padding:0 5px">sorteio</button>` : ''}` :
        `<button data-a="slotMenos" data-id="${o.id}" aria-label="Menos vagas">−</button><b>${o.vagas}</b><button data-a="slotMais" data-id="${o.id}" aria-label="Mais vagas">+</button>${o.status === 'aberta' ? `<span class="chip" title="candidatos">${o.n}c</span>` : ''}`}</div>
     ${o.status === 'aberta' ? `<div class="mut" style="font-size:12px;padding-left:4px"><span class="cd" data-cd="${o.fechaEm}">${cdTxt(o.fechaEm - Date.now())}</span> <button class="btn s" style="min-height:24px;padding:0 6px;font-size:11px" data-a="encerrarUma" data-id="${o.id}">encerrar já</button></div>` : ''}`
    }).join('')}</div>`
  }).join('')}</div>`;
};
V.fixas = function () {
  const escs = minhasEscGest(); if (!escs.length) return '<div class="card empty">Nenhuma escala sob sua gestão.</div>';
  const es = escSel(escs); const esc = ES(ui.esc); const fx = S.fixas.filter(f => f.escalaId === esc.id);
  const mprox = addM(hoje().slice(0, 7), 1);
  return `<div class="title"><h2>Escalas fixas</h2>${es}</div>
  <div class="grid"><div class="card"><h3>Nova escala fixa</h3>
   <label for="fxU">Plantonista</label>${sel('fxU', membros(esc).map(u => [u.id, u.nome]), '')}
   <div class="f2"><div><label for="fxM">Mês de início</label><input id="fxM" type="month" value="${mprox}"></div><div><label for="fxT">Turno</label>${sel('fxT', esc.turnos.map(t => [t, TP(t)?.nome || t]), esc.turnos[0])}</div></div>
   <label for="fxV">Vigência</label>${sel('fxV', [['continua', 'Contínua — repete todo mês até ser cancelada'], ['mes', 'Só este mês']], 'continua')}
   <label for="fxTipo">Padrão</label>${sel('fxTipo', [['semanal', 'Dias fixos da semana'], ['intervalo', 'A cada N dias (ex.: de 15 em 15)']], 'semanal', 'data-c="fxTipo"')}
   <div id="fxSem"><label>Dias da semana</label><div class="row">${DOW.map((d, i) => `<label style="margin:0;display:flex;gap:4px;align-items:center;font-weight:400;color:var(--ink)"><input type="checkbox" id="fxd_${i}"> ${d}</label>`).join('')}</div></div>
   <div id="fxInt" hidden class="f2"><div><label for="fxN">A cada (dias)</label><input id="fxN" type="number" min="1" value="15"></div><div><label for="fxI">Primeiro plantão</label><input id="fxI" type="date" value="${mprox}-01"></div></div>
   <button class="btn p" style="margin-top:12px" data-a="fixaCriar">Enviar para aceite do plantonista</button>
   <div class="note">O plantonista recebe um aviso e precisa aceitar uma única vez. Na contínua, os meses seguintes são reservados sozinhos (2 meses à frente) e já saem descontados das vagas ofertadas.</div></div>
  <div class="card"><h3>Padrões cadastrados</h3>${fx.map(f => `<div class="item"><div class="grow"><b>${e(nome(f.userId))}</b> <span class="chip ${f.status === 'aceita' ? 'ok' : f.status === 'pendente' ? 'warn' : 'bad'}">${{ aceita: 'Aceita', pendente: 'Aguardando aceite', recusada: 'Recusada', cancelada: 'Cancelada' }[f.status]}</span><div class="mut">${fixaTxt(f)} · ${vigTxt(f)}${f.continua && f.status === 'aceita' ? ` · reservado até ${mesTxt(f.geradoAte || f.mes)}` : ` · ${datasFixa(f).length} plantões`}</div>${f.motivo ? `<div class="note">Motivo: ${e(f.motivo)}</div>` : ''}</div>${['pendente', 'aceita'].includes(f.status) ? `<button class="btn s d" data-a="fixaCancelar" data-id="${f.id}">Cancelar${f.continua ? ' (libera os futuros)' : ''}</button>` : ''}</div>`).join('') || '<div class="empty">Nenhum padrão.</div>'}</div></div>`;
};
V.solic = function () {
  const escs = minhasEscGest(), inE = x => escs.some(s => s.id === x.escalaId);
  const dev = S.plantoes.filter(p => p.status === 'devolucao' && inE(p));
  const trg = S.trocas.filter(t => t.status === 'aguardando_gestor' && inE(t));
  const tra = S.trocas.filter(t => inE(t) && t.status !== 'aguardando_gestor').slice(0, 20);
  const acAll = S.plantoes.filter(p => p.status === 'a_confirmar' && inE(p)).sort((a, b) => a.prazo - b.prazo);
  const venc = acAll.filter(p => p.prazo && p.prazo <= Date.now()), ac = acAll.filter(p => !venc.includes(p));
  return `<div class="title"><h2>Solicitações</h2></div>
  ${venc.length ? `<div class="card" style="border-color:var(--pink)"><h3>Confirmação vencida (${venc.length})</h3><p class="mut">O plantonista não confirmou no prazo. A vaga só é liberada se você decidir. Ele ainda pode confirmar até lá.</p>${venc.map(p => pRow(p, `<button class="btn s pk" data-a="liberarVencido" data-id="${p.id}">Liberar e reofertar</button>`, true)).join('')}</div>` : ''}
  <div class="card"><h3>Devoluções</h3>${dev.map(p => pRow(p, '', true) + `<div class="note">Justificativa: ${e(p.devolucao?.just)} <span class="mut">(${fdt(p.devolucao?.em)})</span></div><div class="row" style="margin-bottom:10px"><button class="btn s p" data-a="devAceitar" data-id="${p.id}">Aceitar e reofertar a vaga</button><button class="btn s" data-a="devAceitarSem" data-id="${p.id}">Aceitar sem reofertar</button><button class="btn s d" data-a="devRecusar" data-id="${p.id}">Recusar</button></div>`).join('') || '<div class="empty">Nenhuma devolução pendente.</div>'}</div>
  <div class="card"><h3>Trocas aguardando aprovação</h3>${trg.map(t => trocaRow(t, `<button class="btn s p" data-a="trocaAprovar" data-id="${t.id}">Aprovar</button><button class="btn s d" data-a="trocaNegar" data-id="${t.id}">Negar</button>`)).join('') || `<div class="empty">Nenhuma. ${S.config.trocaExigeGestor ? '' : '(Hoje as trocas valem com o aceite dos dois plantonistas; o gestor recebe o registro. O administrador pode exigir aprovação do gestor.)'}</div>`}</div>
  <div class="card"><h3>Confirmações pendentes</h3>${ac.map(p => pRow(p, '', true)).join('') || '<div class="empty">Todos confirmaram.</div>'}</div>
  <div class="card"><h3>Registro de trocas</h3>${tra.map(t => trocaRow(t)).join('') || '<div class="empty">Sem registros.</div>'}</div>`;
};
V.aval = function () {
  const escs = minhasEscGest(); if (!escs.length) return '<div class="card empty">Nenhuma escala sob sua gestão.</div>';
  const es = escSel(escs); const esc = ES(ui.esc); if (!ui.trim) ui.trim = trimDe(hoje());
  const ts = [ui.trim, trimAnt(ui.trim), trimAnt(trimAnt(ui.trim))]; const t0 = trimDe(hoje()); const tAll = [t0, trimAnt(t0), trimAnt(trimAnt(t0)), trimAnt(trimAnt(trimAnt(t0)))];
  return `<div class="title"><h2>Avaliações</h2><div class="row">${es}<div style="min-width:200px">${sel('selTrim', tAll.map(t => [t, trimTxt(t)]), ui.trim, 'data-c="trim"')}</div></div></div>
  <p class="mut"><b>Visível apenas para gestores e administrador</b> — os plantonistas não veem notas nem avaliações. Critérios: ${S.config.criterios.map(c => `${e(c.nome)} (×${c.peso})`).join(', ')}. A nota vigente é a da avaliação mais recente; sem avaliação vale ${n1(S.config.notaPadrao)}.</p>
  <div class="card"><div class="scroll"><table><thead><tr><th>Plantonista</th><th class="r">Nota vigente</th><th class="r">Peso no sorteio</th>${ts.map(t => `<th class="r">${t.replace('-', ' ')}</th>`).join('')}<th></th></tr></thead><tbody>
  ${membros(esc).map(u => { const n = nota(u.id, esc.id); return `<tr><td><b>${e(u.nome)}</b><div class="mut">${e(regTxt(u))}</div></td><td class="r"><b>${n1(n)}</b></td><td class="r">${peso(n).toFixed(2)}</td>${ts.map(t => { const a = S.avaliacoes.find(x => x.userId === u.id && x.escalaId === esc.id && x.periodo === t); return `<td class="r">${a ? n1(a.nota) : '—'}</td>` }).join('')}<td class="r">${u.id === me.id ? '<span class="mut">não pode se autoavaliar</span>' : `<button class="btn s p" data-a="avaliar" data-u="${u.id}">${S.avaliacoes.some(x => x.userId === u.id && x.escalaId === esc.id && x.periodo === ui.trim) ? 'Reavaliar' : 'Avaliar'}</button>`}</td></tr>` }).join('') || '<tr><td colspan="7" class="empty">Grupo sem plantonistas com conta.</td></tr>'}
  </tbody></table></div></div>`;
};
V.escalas = function () {
  const escs = minhasEscGest();
  return `<div class="title"><h2>Escalas e grupos</h2>${me.papel === 'admin' ? '<button class="btn p" data-a="escNova">Nova escala</button>' : ''}</div>
  <div class="note">Para convidar um plantonista basta adicionar o e-mail no grupo e enviar o link do aplicativo: ele entra em <b>Primeiro acesso</b> e cria a própria senha.</div>
  <div class="grid">${escs.map(esc => `<div class="card"><h3>${e(esc.nome)}</h3><div class="mut">${e(esc.setor)}</div>
   <div style="margin:8px 0">${esc.turnos.map(t => `<span class="chip">${e(TP(t)?.nome || t)}</span>`).join(' ')}</div>
   <div class="mut">Gestores: ${esc.gestores.map(nome).map(e).join(', ') || '—'}</div>
   <label>Grupo (${esc.grupo.length} e-mails)</label>
   ${esc.grupo.map(em => { const u = UE(em); return `<div class="item" style="padding:6px 0"><div class="grow">${u ? e(u.nome) + (regTxt(u) ? ` <span class="chip">${e(regTxt(u))}</span>` : '') : '<span class="chip warn">convite pendente</span>'} <span class="mut">${e(em)}</span>${u ? '' : `<div class="mut" style="font-size:12px">${conviteStatus(em)}</div>`}</div>${u ? '' : conviteBtns(em, esc.id)}<button class="btn s d" data-a="grupoRem" data-id="${esc.id}" data-em="${e(em)}">Remover</button></div>` }).join('')}
   <div class="row" style="margin-top:8px"><input id="gadd_${esc.id}" type="email" placeholder="email@exemplo.com" style="flex:1 1 180px"><button class="btn s p" data-a="grupoAdd" data-id="${esc.id}">Adicionar</button></div>
   <div class="mut" style="margin-top:4px">Vários de uma vez: separe por vírgula ou espaço.</div>
   <button class="btn s" style="margin-top:10px" data-a="escEditar" data-id="${esc.id}">Editar escala</button></div>`).join('') || '<div class="card empty">Nenhuma escala.</div>'}</div>`;
};

/* ---- admin ---- */
V.usuarios = function () {
  return `<div class="title"><h2>Usuários</h2><button class="btn p" data-a="convidar">Convidar gestor ou usuário</button></div>
  ${(() => {
    const doGrupo = em => S.escalas.filter(x => x.grupo.includes(em));
    const pend = [...S.convites.map(c => ({ email: c.email, papel: c.papel, conv: true })),
      ...[...new Set(S.escalas.flatMap(x => x.grupo))].filter(em => !S.convites.some(c => c.email === em)).map(em => ({ email: em, papel: 'plantonista' }))].filter(x => !UE(x.email));
    return pend.length ? `<div class="card"><h3>Convites pendentes (${pend.length})</h3>${pend.map(c => { const gs = doGrupo(c.email); return `<div class="item"><div class="grow"><b>${e(c.email)}</b> <span class="chip">${PAP[c.papel]}</span>${gs.map(x => ` <span class="chip n">${e(x.nome)}</span>`).join('')}<div class="mut">Ainda não fez o primeiro acesso · ${conviteStatus(c.email)}</div></div>${conviteBtns(c.email, gs[0]?.id)}${c.conv ? `<button class="btn s d" data-a="convRem" data-em="${e(c.email)}">Cancelar</button>` : ''}</div>` }).join('')}</div>` : ''
  })()}
  <div class="card"><div class="scroll"><table><thead><tr><th>Nome completo</th><th>Registro</th><th>E-mail</th><th>Perfil</th><th>Situação</th><th></th></tr></thead><tbody>
  ${S.users.map(u => `<tr><td><b>${e(u.nome)}</b></td><td>${e(regTxt(u)) || (u.papel === 'plantonista' ? '<span class="chip warn">pendente</span>' : '—')}</td><td>${e(u.email)}</td><td>${u.id === me.id ? PAP[u.papel] : sel('pap_' + u.id, Object.entries(PAP), u.papel, `data-c="papel" data-id="${u.id}"`)}</td><td>${u.ativo ? '<span class="chip ok">ativo</span>' : '<span class="chip bad">inativo</span>'}</td>
  <td class="r"><button class="btn s" data-a="userEditar" data-id="${u.id}">Editar</button><button class="btn s" data-a="userSenha" data-id="${u.id}">Redefinir senha</button>${u.id !== me.id ? `<button class="btn s ${u.ativo ? 'd' : ''}" data-a="userAtivo" data-id="${u.id}">${u.ativo ? 'Desativar' : 'Ativar'}</button>` : ''}</td></tr>`).join('')}
  </tbody></table></div></div>`;
};
function viesEx(v) { const a = Math.exp(v), b = Math.exp(v * 2 / 5); return v == 0 ? 'Todos com a mesma chance, independente da nota.' : `Ex.: entre um plantonista nota 10 e um nota 5, o nota 10 tem peso ${a.toFixed(2)}× maior (≈${Math.round(a / (1 + a) * 100)}% × ${Math.round(100 / (1 + a))}% numa vaga). Nota 7 vs 5: ${b.toFixed(2)}×.` }
V.config = function () {
  const c = S.config;
  return `<div class="title"><h2>Configurações</h2></div>
  <div class="grid"><div class="card"><h3>Geral</h3>
   <label for="cNome">Nome do aplicativo</label><input id="cNome" value="${e(c.appNome)}">
   <div class="f2"><div><label for="cDias">Prazo padrão das ofertas (dias)</label><input id="cDias" type="number" min="0.5" step="0.5" value="${e(c.diasOferta)}"></div>
   <div><label for="cConf">Prazo para confirmar (horas)</label><input id="cConf" type="number" min="1" value="${e(c.horasConfirmacao)}"></div>
   <div><label for="cReo">Prazo de reoferta após devolução (dias)</label><input id="cReo" type="number" min="1" step="1" value="${e(c.diasReoferta)}"></div>
   <div><label for="cNP">Nota de quem ainda não foi avaliado</label><input id="cNP" type="number" min="0" max="10" step="0.5" value="${e(c.notaPadrao)}"></div></div>
   <label for="cVies">Viés do sorteio pela nota</label>${sel('cVies', [['0', 'Nenhum — sorteio puro'], ['0.5', 'Leve'], ['1', 'Moderado'], ['1.5', 'Forte'], ['2.5', 'Muito forte']], String(c.vies))}
   <div class="mut" id="cViesEx">${viesEx(Number(c.vies))}</div>
   <label style="display:flex;gap:8px;align-items:center;color:var(--ink);font-weight:400;margin-top:14px"><input type="checkbox" id="cTroca" ${c.trocaExigeGestor ? 'checked' : ''}> Trocas exigem aprovação do gestor (além do aceite dos dois plantonistas)</label>
   <button class="btn p" style="margin-top:14px" data-a="cfgSalvar">Salvar configurações</button></div>
  <div class="card"><h3>Critérios de avaliação</h3>${c.criterios.map((k, i) => `<div class="f2" style="align-items:end"><div><label for="crn_${i}">Critério</label><input id="crn_${i}" value="${e(k.nome)}"></div><div><label for="crp_${i}">Peso</label><input id="crp_${i}" type="number" min="0" step="0.5" value="${e(k.peso)}"></div><div><button class="btn s d" data-a="critRem" data-i="${i}">Remover</button></div></div>`).join('')}
   <div class="row" style="margin-top:12px"><button class="btn" data-a="critAdd">Adicionar critério</button><button class="btn p" data-a="critSalvar">Salvar critérios</button></div></div>
  <div class="card"><h3>Tipos de turno</h3>${c.turnos.map(t => `<div class="item"><div class="grow"><b>${e(t.nome)}</b> <span class="mut">${turnoTxt(t)}</span></div>${S.escalas.some(x => x.turnos.includes(t.id)) ? '<span class="mut">em uso</span>' : `<button class="btn s d" data-a="turnoRem" data-id="${e(t.id)}">Remover</button>`}</div>`).join('')}
   <div class="f2" style="margin-top:8px"><div><label for="tn">Nome</label><input id="tn" placeholder="Ex.: 12h diurno UTI"></div><div><label for="ti">Início</label><input id="ti" type="time" value="07:00"></div><div><label for="th">Carga</label>${sel('th', [['12', '12 horas'], ['6', '6 horas'], ['24', '24 horas']], '12')}</div><div><label for="tp">Período</label>${sel('tp', [['D', 'Diurno'], ['N', 'Noturno']], 'D')}</div></div>
   <button class="btn" style="margin-top:10px" data-a="turnoAdd">Adicionar turno</button></div>
  <div class="card"><h3>Backup</h3><p class="mut">${S.users.length} usuários · ${S.escalas.length} escalas · ${S.plantoes.length} plantões recentes · ${S.ofertas.length} ofertas recentes. O Supabase também guarda backups automáticos.</p>
   <button class="btn" data-a="copiarJSON">Copiar backup (JSON)</button></div></div>`;
};
V.audit = function () {
  const qq = ui.filtro2 || ''; const l = S.log.filter(x => !qq || x.t.toLowerCase().includes(qq.toLowerCase()));
  return `<div class="title"><h2>Auditoria</h2><input id="aq" placeholder="Filtrar…" value="${e(qq)}" style="max-width:280px" data-c="aq"></div>
  <div class="card">${l.slice(0, 300).map(x => `<div class="item"><div class="grow">${e(x.t)}<div class="mut">${fdt(x.em)} · ${x.por ? e(nome(x.por)) : 'sistema'}</div></div></div>`).join('') || '<div class="empty">Sem registros.</div>'}</div>`;
};

/* ---------- PDF ---------- */
function loadJS(src) { return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('não consegui carregar o gerador de PDF')); document.head.appendChild(s) }) }
async function libPDF() { if (!window.jspdf) await loadJS('https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js'); if (!window.jspdf.jsPDF.API.autoTable) await loadJS('https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.4/dist/jspdf.plugin.autotable.min.js'); return window.jspdf.jsPDF }
const STP = { confirmado: 'Confirmado', a_confirmar: 'A confirmar', devolucao: 'Devolução em análise', pendente_aceite: 'Aguarda aceite' };
async function gerarPDF() {
  const esc = ES(ui.esc); if (!esc) return; toast('Gerando PDF…');
  let J; try { J = await libPDF() } catch (x) { return toast(x.message) }
  const doc = new J({ unit: 'mm', format: 'a4' }); const W = doc.internal.pageSize.getWidth(), Hh = doc.internal.pageSize.getHeight();
  const rows = [], tot = {};
  diasMes(ui.mes).forEach(d => esc.turnos.forEach(tid => {
    const t = TP(tid);
    const ps = S.plantoes.filter(p => p.escalaId === esc.id && p.data === d && p.turnoId === tid && ativos.includes(p.status)).sort((a, b) => nome(a.userId).localeCompare(nome(b.userId)));
    const ab = S.ofertas.filter(o => o.escalaId === esc.id && o.data === d && o.turnoId === tid && o.status === 'aberta').reduce((a, o) => a + o.vagas, 0);
    const base = [`${d.slice(8)}/${d.slice(5, 7)}`, DOW[pISO(d).getDay()], t ? t.nome : tid, t ? `${t.inicio} (${t.horas}h)` : ''];
    ps.forEach(p => { rows.push([...base, nome(p.userId), regDe(p.userId) || '—', STP[p.status]]); tot[p.userId] = tot[p.userId] || { n: 0, h: 0 }; tot[p.userId].n++; tot[p.userId].h += p.horas });
    if (ab) rows.push([...base, `Vaga em oferta (${ab})`, '', 'Aberta']);
    if (!ps.length && !ab) rows.push([...base, 'Sem plantonista', '', '—']);
  }));
  const head = () => {
    doc.setFillColor(10, 37, 64); doc.rect(0, 0, W, 24, 'F'); doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text(`${esc.nome} — escala de ${mesTxt(ui.mes)}`, 12, 11);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(`${esc.setor || ''}`, 12, 17); doc.text(`${S.config.appNome} · gerado em ${fdt(Date.now())} por ${me.nome}`, W - 12, 17, { align: 'right' }); doc.setTextColor(10, 37, 64)
  };
  const st = { styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 1.6, textColor: [10, 37, 64] }, headStyles: { fillColor: [10, 37, 64], textColor: [143, 211, 255] }, alternateRowStyles: { fillColor: [233, 244, 253] }, startY: 30, margin: { top: 30, left: 10, right: 10, bottom: 14 }, didDrawPage: () => head() };
  doc.autoTable({ ...st, head: [['Data', 'Dia', 'Turno', 'Horário', 'Plantonista (nome completo)', 'Registro', 'Situação']], body: rows, columnStyles: { 0: { cellWidth: 13 }, 1: { cellWidth: 10 }, 2: { cellWidth: 24 }, 3: { cellWidth: 22 }, 5: { cellWidth: 28 }, 6: { cellWidth: 26 } }, didParseCell: c => { if (c.section === 'body' && /^Sem plantonista|^Vaga em oferta/.test(c.row.raw[4])) c.cell.styles.textColor = [194, 24, 91] } });
  const res = Object.entries(tot).map(([u, v]) => [nome(u), regDe(u) || '—', String(v.n), v.h + 'h']).sort((a, b) => a[0].localeCompare(b[0]));
  doc.addPage(); doc.autoTable({ ...st, styles: { ...st.styles, fontSize: 9 }, head: [['Resumo por plantonista', 'Registro', 'Plantões', 'Horas']], body: res });
  const n = doc.getNumberOfPages(); for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(79, 100, 120); doc.text(`Página ${i} de ${n}`, W - 12, Hh - 6, { align: 'right' }); doc.text('Assinatura do gestor: ______________________________', 10, Hh - 6) }
  doc.save(`escala_${esc.nome.normalize('NFD').replace(/[^\w]+/g, '_')}_${ui.mes}.pdf`);
  registrar(`PDF exportado: ${esc.nome} ${ui.mes}`);
}

/* ---------- ações ---------- */
const O = id => S.ofertas.find(x => x.id === id), P = id => S.plantoes.find(x => x.id === id);
const turnoRow = (esc, d, tid) => { const t = TP(tid); return { escala_id: esc.id, data: d, turno_id: tid, inicio: t.inicio, horas: t.horas, periodo: t.periodo } };
const A = {
  go: d => { if ($('#modal').classList.contains('on')) { $('#modal').classList.remove('on'); $('#mbox').innerHTML = ''; mSubmit = null } irPara(d.r, d.m); ui.mes = null; render(); window.scrollTo(0, 0) },
  modo: d => { setModo(d.m); route = 'painel'; ui.mes = null; render(); window.scrollTo(0, 0) },
  menu: () => menuCelular(),
  mais: (d, b) => { const mm = b.nextElementSibling; const ab = mm.hidden; mm.hidden = !ab; b.setAttribute('aria-expanded', String(ab)); if (ab) mm.querySelector('button')?.focus() },
  sair: async () => { await sb.auth.signOut(); me = null; S = null; render() },
  fechar: () => fechar(),
  mes: d => {
    ui.mes = addM(ui.mes, Number(d.d)); render();
    if (isGest() && ['mapa', 'gofertas', 'painel'].includes(route)) sb.rpc('estender_fixas', { ate_mes: ui.mes }).then(r => { if (r.data > 0) recarregar() }, () => { });
  },
  primeiroAcesso: () => modal(`<h3>Primeiro acesso</h3><p class="mut">${appVazio ? 'Este primeiro cadastro será o <b>administrador</b> do aplicativo.' : 'Use o e-mail que o gestor cadastrou no grupo da escala.'}</p><form id="mform"><label for="paN">Nome completo</label><input id="paN" required autocomplete="name"><label for="paE">E-mail</label><input id="paE" type="email" required autocomplete="email">${regCampos(null, false)}${appVazio ? '' : '<div class="mut">Plantonistas: informe o registro (CRM, CRO, COREN…). Gestores podem deixar em branco.</div>'}<label for="paS">Crie uma senha (mín. 6)</label><input id="paS" type="password" minlength="6" required autocomplete="new-password"><label for="paC">Repita a senha</label><input id="paC" type="password" required autocomplete="new-password">${btns('<button class="btn p">Criar conta</button>')}</form>`, async () => {
    convitePend = null;
    const em = val('paE').trim().toLowerCase(); if (val('paS') !== val('paC')) return toast('As senhas não conferem');
    try {
      if (!(await rpc('email_convidado', { endereco: em }))) return toast('Este e-mail não foi convidado. Peça ao gestor para incluí-lo no grupo da escala.');
      const rg = regLer(false); if (!rg) return;
      const { data, error } = await sb.auth.signUp({ email: em, password: val('paS'), options: { data: { nome: val('paN').trim(), ...rg }, emailRedirectTo: location.origin + location.pathname } });
      if (error) throw error;
      fechar();
      if (!data.session) modal(`<h3>Confira seu e-mail</h3><p>Enviamos um link de confirmação para <b>${e(em)}</b>. Abra o e-mail (veja também o spam), clique no link e depois entre com sua senha.</p><div class="row" style="justify-content:flex-end"><button class="btn p" data-a="fechar">Entendi</button></div>`);
    } catch (x) { toast(msgErro(x)) }
  }),
  esqueci: () => modal(`<h3>Esqueci minha senha</h3><p class="mut">Enviaremos um link para você criar uma nova senha.</p><form id="mform"><label for="esE">E-mail</label><input id="esE" type="email" required autocomplete="email">${btns('<button class="btn p">Enviar link</button>')}</form>`, async () => {
    const { error } = await sb.auth.resetPasswordForEmail(val('esE').trim().toLowerCase(), { redirectTo: location.origin + location.pathname });
    if (error) return toast(msgErro(error)); fechar(); toast('Se o e-mail tiver conta, o link chegará em instantes (veja o spam).')
  }),
  candidatar: async d => { const o = O(d.id); if (await okRun(async () => { const r = await rpc('candidatar', { o: d.id }); toast(r === 'sorteio' ? 'Candidatura registrada — este plantão vai para sorteio' : 'Candidatura registrada') })) pedirValor(o.escalaId) },
  retirar: d => run(() => rpc('retirar', { o: d.id }), 'Candidatura retirada'),
  verSorteio: d => { const o = O(d.id); if (o?.resultado?.lista) modal(sorteioHTML(o)) },
  confirmar: async d => { const p = P(d.id); if (await okRun(() => rpc('confirmar_plantao', { p: d.id }), 'Plantão confirmado')) pedirValor(p.escalaId) },
  devolver: d => { const p = P(d.id); modal(`<h3>Devolver plantão</h3><p class="mut">${fdata(p.data)} · ${turnoTxt(p)} · ${e(ES(p.escalaId).nome)}. O gestor vai aceitar ou recusar.</p><form id="mform"><label for="dj">Justificativa</label><textarea id="dj" rows="4" required minlength="10"></textarea>${btns('<button class="btn pk">Enviar ao gestor</button>')}</form>`, () => { const j = val('dj').trim(); fechar(); run(() => rpc('devolver_plantao', { p: p.id, just: j }), 'Solicitação enviada ao gestor') }) },
  trocaNova: d => {
    const p = P(d.id); trocaAtual = p; const esc = ES(p.escalaId); const cols = membros(esc).filter(u => u.id !== me.id);
    modal(`<h3>Trocar ou repassar</h3><p class="mut">Seu plantão: <b>${fdata(p.data)} · ${turnoTxt(p)}</b> (${e(esc.nome)})</p><form id="mform">
    <label for="tc">Colega</label>${sel('tc', cols.map(u => [u.id, u.nome]), cols[0]?.id)}
    <label for="tt">Tipo</label>${sel('tt', [['troca', 'Troca — recebo um plantão do colega'], ['repasse', 'Repasse — só passo o meu']], 'troca')}
    <div id="tbWrap"><label for="tb">Plantão do colega que eu assumo</label><div id="tbSel">${tbOpts(cols[0]?.id, p)}</div></div>
    <label for="tm">Mensagem (opcional)</label><input id="tm">
    <div class="note">${S.config.trocaExigeGestor ? 'Após o aceite do colega, o gestor precisa aprovar.' : 'A troca vale assim que o colega aceitar. O gestor recebe o registro.'}</div>
    ${btns('<button class="btn p">Enviar proposta</button>')}</form>`, () => {
      const para = val('tc'), tipo = val('tt'), pb = tipo === 'troca' ? val('tb') : null; if (!para) return toast('Escolha um colega'); if (tipo === 'troca' && !pb) return toast('O colega não tem plantão disponível para troca — use repasse');
      const msg = val('tm').trim(); fechar(); run(() => rpc('propor_troca', { pa: p.id, para, pb, msg }), 'Proposta enviada')
    })
  },
  trocaAceitar: async d => { const t = S.trocas.find(x => x.id === d.id); if (await okRun(async () => { const r = await rpc('responder_troca', { t: d.id, aceitar: true }); toast(r === 'aguardando_gestor' ? 'Aceita — aguardando aprovação do gestor' : 'Troca efetivada') })) pedirValor(t.escalaId) },
  trocaRecusar: d => run(() => rpc('responder_troca', { t: d.id, aceitar: false }), 'Troca recusada'),
  trocaCancelar: d => run(() => rpc('cancelar_troca', { t: d.id }), 'Proposta cancelada'),
  trocaAprovar: d => run(() => rpc('decidir_troca', { t: d.id, aprovar: true }), 'Troca aprovada'),
  trocaNegar: d => run(() => rpc('decidir_troca', { t: d.id, aprovar: false }), 'Troca negada'),
  fixaAceitar: async d => { const f = S.fixas.find(x => x.id === d.id); if (await okRun(() => rpc('responder_fixa', { f: d.id, aceitar: true }), 'Escala fixa aceita')) pedirValor(f.escalaId) },
  fixaRecusar: d => modal(`<h3>Recusar escala fixa</h3><form id="mform"><label for="fm">Motivo</label><textarea id="fm" rows="3" required></textarea>${btns('<button class="btn d">Recusar</button>')}</form>`, () => { const m = val('fm').trim(); fechar(); run(() => rpc('responder_fixa', { f: d.id, aceitar: false, mot: m }), 'Escala fixa recusada') }),
  lerTudo: () => run(() => q(sb.from('notifs').update({ lida: true }).eq('user_id', me.id).eq('lida', false))),
  salvarValores: () => run(() => salvarMeusValores(escDoUser(me)), 'Valores salvos — só você vê'),
  // gestor
  gerar: async () => {
    const esc = ES(ui.esc); const dws = DOW.map((_, i) => document.getElementById('gd_' + i).checked); const rows = [];
    const vagas = {}; esc.turnos.forEach(tid => { if (TP(tid)) vagas[tid] = Number(val('gv_' + tid)) || 0 });
    try { await q(sb.from('escalas').update({ padrao_oferta: { vagas, dias: dws } }).eq('id', esc.id)); await rpc('estender_fixas', { ate_mes: ui.mes }); await carregar() } catch (x) { console.error(x) }
    diasMes(ui.mes).forEach(d => {
      if (!dws[pISO(d).getDay()]) return; esc.turnos.forEach(tid => {
        if (!TP(tid)) return; const qv = vagas[tid] || 0;
        if (S.ofertas.some(o => o.escalaId === esc.id && o.data === d && o.turnoId === tid && o.status !== 'encerrada')) return;
        const ocup = S.plantoes.filter(p => p.escalaId === esc.id && p.data === d && p.turnoId === tid && ativos.includes(p.status)).length; const v = Math.max(0, qv - ocup); if (!v) return;
        rows.push({ ...turnoRow(esc, d, tid), vagas: v, status: 'rascunho' })
      })
    });
    if (!rows.length) { render(); return toast('Nada novo a gerar (turnos já ofertados ou cobertos)') }
    run(() => q(sb.from('ofertas').insert(rows)), `${rows.length} rascunho(s) criados`)
  },
  publicar: () => {
    const esc = ES(ui.esc); const dias = Number(val('gprazo')) || S.config.diasOferta; const now = Date.now(); const fecha = new Date(now + dias * DAY).toISOString();
    const rs = S.ofertas.filter(o => o.escalaId === esc.id && mesDe(o.data) === ui.mes && o.status === 'rascunho' && o.vagas > 0);
    const mes = ui.mes;
    okRun(async () => {
      await q(sb.from('ofertas').update({ status: 'aberta', abre_em: new Date(now).toISOString(), fecha_em: fecha }).in('id', rs.map(o => o.id)));
      await notificar(membros(esc).map(u => u.id), `[${esc.nome}] ${rs.length} turno(s) ofertado(s) para ${mesTxt(mes)}. Candidaturas até ${fdt(now + dias * DAY)}.`);
      registrar(`Ofertas publicadas: ${esc.nome} ${mes} (${rs.length})`)
    }).then(ok => {
      if (!ok) return;
      modal(`<h3>Ofertas publicadas</h3><p>O grupo da escala <b>${e(esc.nome)}</b> já recebeu o aviso dentro do app (não sai e-mail para ofertas). Se quiser, avise também no grupo do WhatsApp:</p><textarea rows="6" readonly>${e(zapOfertasTxt(esc, mes))}</textarea><div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" data-a="fechar">Agora não</button><button class="btn pk" data-a="zapOfertas" data-id="${esc.id}" data-m="${mes}">Avisar no WhatsApp</button></div>`)
    })
  },
  zapOfertas: d => { const esc = ES(d.id); window.open('https://wa.me/?text=' + encodeURIComponent(zapOfertasTxt(esc, d.m)), '_blank', 'noopener'); registrar(`Ofertas avisadas no WhatsApp: ${esc.nome} ${d.m}`) },
  limparRasc: () => run(() => q(sb.from('ofertas').delete().eq('escala_id', ui.esc).eq('status', 'rascunho').gte('data', ui.mes + '-01').lte('data', diasMes(ui.mes).pop()))),
  slotAdd: d => run(() => q(sb.from('ofertas').insert({ ...turnoRow(ES(ui.esc), d.d, d.t), vagas: 1, status: 'rascunho' }))),
  slotMais: d => { const o = O(d.id); run(() => q(sb.from('ofertas').update({ vagas: o.vagas + 1 }).eq('id', o.id))) },
  slotMenos: d => { const o = O(d.id); if (o.vagas <= 0) return; run(() => o.status === 'rascunho' && o.vagas === 1 ? q(sb.from('ofertas').delete().eq('id', o.id)) : q(sb.from('ofertas').update({ vagas: o.vagas - 1 }).eq('id', o.id))) },
  encerrarUma: async d => { await run(() => rpc('encerrar_oferta', { o: d.id })); const o = O(d.id); if (o?.resultado?.sorteio && o.resultado.lista) modal(sorteioHTML(o)); else toast('Oferta encerrada') },
  encerrarTodas: () => { const os = S.ofertas.filter(o => o.escalaId === ui.esc && mesDe(o.data) === ui.mes && o.status === 'aberta'); run(async () => { for (const o of os) await rpc('encerrar_oferta', { o: o.id }) }, `${os.length} oferta(s) encerrada(s)`) },
  alocar: d => {
    const esc = ES(ui.esc), t = TP(d.t); const x = { data: d.d, inicio: t.inicio, horas: t.horas }; const msx = membros(esc).filter(u => !conflito(u.id, x));
    modal(`<h3>Alocar diretamente</h3><p class="mut">${fdata(d.d)} · ${turnoTxt(t)} · ${e(esc.nome)}. O plantonista recebe o aviso e precisa confirmar.</p><form id="mform"><label for="alU">Plantonista (sem conflito de horário)</label>${sel('alU', msx.map(u => [u.id, u.nome + ' · nota ' + n1(nota(u.id, esc.id))]), msx[0]?.id)}${btns(`<button class="btn p" ${msx.length ? '' : 'disabled'}>Alocar</button>`)}</form>`, () => {
      const u = val('alU'); fechar(); run(async () => {
        await q(sb.from('plantoes').insert({ ...turnoRow(esc, d.d, d.t), user_id: u, origem: 'direta', status: 'a_confirmar', prazo: new Date(Date.now() + S.config.horasConfirmacao * H).toISOString(), hist: [histItem('Alocado diretamente por ' + me.nome)] }));
        await notificar([u], `${me.nome} escalou você em ${fdata(d.d)} · ${turnoTxt(t)} (${esc.nome}). Confirme em "Meus plantões".`); registrar(`Alocação direta: ${nome(u)} ${d.d} ${d.t}`)
      }, 'Plantonista alocado')
    })
  },
  copiarCSV: () => {
    const esc = ES(ui.esc); const rows = [['Data', 'Dia', 'Turno', 'Início', 'Horas', 'Plantonista', 'Registro', 'Situação']];
    S.plantoes.filter(p => p.escalaId === esc.id && mesDe(p.data) === ui.mes && ativos.includes(p.status)).sort((a, b) => ini(a) - ini(b)).forEach(p => rows.push([p.data, DOW[pISO(p.data).getDay()], TP(p.turnoId)?.nome || p.turnoId, p.inicio, p.horas, nome(p.userId), regDe(p.userId), STL[p.status][0]]));
    copiar(rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n'), 'CSV copiado — cole no Excel ou Google Planilhas')
  },
  pdf: () => gerarPDF(),
  fixaCriar: () => {
    const esc = ES(ui.esc); const tipo = val('fxTipo');
    const f = { escala_id: esc.id, user_id: val('fxU'), tipo, dias: DOW.map((_, i) => i).filter(i => document.getElementById('fxd_' + i)?.checked), intervalo: Number(val('fxN')) || 15, inicio: val('fxI') || null, mes: val('fxM'), turno_id: val('fxT'), status: 'pendente', por: me.id, continua: val('fxV') === 'continua' };
    if (!f.user_id) return toast('Escolha o plantonista'); if (!f.mes) return toast('Escolha o mês'); if (tipo === 'semanal' && !f.dias.length) return toast('Marque ao menos um dia'); if (tipo === 'intervalo' && !f.inicio) return toast('Informe o primeiro plantão');
    const t = TP(f.turno_id); const ds = datasFixa({ tipo, dias: f.dias, intervalo: f.intervalo, inicio: f.inicio, mes: f.mes }); const ok = ds.filter(d => !conflito(f.user_id, { data: d, inicio: t.inicio, horas: t.horas }));
    if (!ok.length) return toast('Nenhuma data disponível (conflitos)');
    run(async () => {
      const [nf] = await q(sb.from('fixas').insert(f).select());
      await q(sb.from('plantoes').insert(ok.map(d => ({ ...turnoRow(esc, d, f.turno_id), user_id: f.user_id, origem: 'fixa', fixa_id: nf.id, status: 'pendente_aceite', hist: [histItem('Gerado pela escala fixa')] }))));
      await notificar([f.user_id], `${me.nome} incluiu você numa escala fixa ${f.continua ? `contínua, a partir de ${mesTxt(f.mes)}` : `em ${mesTxt(f.mes)}`} (${ok.length} plantões no primeiro mês). Aceite ou recuse em "Meus plantões".`); registrar(`Fixa criada: ${nome(f.user_id)} ${f.mes}${f.continua ? ' (contínua)' : ''}`)
    }, `Enviada para aceite (${ok.length} plantões${ds.length > ok.length ? `, ${ds.length - ok.length} data(s) ignoradas por conflito` : ''})`)
  },
  fixaCancelar: d => {
    const f = S.fixas.find(x => x.id === d.id); run(async () => {
      await q(sb.from('fixas').update({ status: 'cancelada' }).eq('id', f.id));
      const ids = S.plantoes.filter(p => p.fixaId === f.id && ativos.includes(p.status) && ini(p) > Date.now()).map(p => p.id);
      for (const id of ids) { const p = P(id); await q(sb.from('plantoes').update({ status: 'recusado', hist: [...p.hist, histItem('Escala fixa cancelada pelo gestor')] }).eq('id', id)) }
      await notificar([f.userId], `O gestor cancelou sua escala fixa (${vigTxt(f)}). Os plantões futuros dela foram liberados.`); registrar(`Fixa cancelada: ${nome(f.userId)}`)
    }, 'Escala fixa cancelada')
  },
  liberarVencido: d => { const p = P(d.id); modal(`<h3>Liberar e reofertar</h3><p>${e(nome(p.userId))} não confirmou <b>${fdata(p.data)} · ${turnoTxt(p)}</b> no prazo.</p><p class="mut">O plantão sai da escala dele, ele é avisado, e a vaga volta a ser ofertada para o grupo${ini(p) - Date.now() > H ? '' : ' (o plantão começa em menos de 1 hora, então não haverá nova oferta)'}.</p>${btns(`<button class="btn pk" data-a="liberarSim" data-id="${p.id}">Liberar e reofertar</button>`)}`) },
  liberarSim: d => { fechar(); run(() => rpc('liberar_vencido', { p: d.id, reofertar: true }), 'Vaga liberada e reofertada') },
  devAceitar: d => run(() => rpc('decidir_devolucao', { p: d.id, aceitar: true, reofertar: true }), 'Devolução aceita — vaga reofertada'),
  devAceitarSem: d => run(() => rpc('decidir_devolucao', { p: d.id, aceitar: true, reofertar: false }), 'Devolução aceita'),
  devRecusar: d => modal(`<h3>Recusar devolução</h3><form id="mform"><label for="dm">Motivo (o plantonista verá)</label><textarea id="dm" rows="3" required></textarea>${btns('<button class="btn d">Recusar</button>')}</form>`, () => { const m = val('dm').trim(); fechar(); run(() => rpc('decidir_devolucao', { p: d.id, aceitar: false, reofertar: false, mot: m }), 'Devolução recusada') }),
  avaliar: d => {
    if (d.u === me.id) return toast('Ninguém pode avaliar a si mesmo');
    const u = U(d.u), esc = ES(ui.esc); const a = S.avaliacoes.find(x => x.userId === u.id && x.escalaId === esc.id && x.periodo === ui.trim) || avUlt(u.id, esc.id);
    modal(`<h3>Avaliar ${e(u.nome)}</h3><p class="mut">${e(esc.nome)} · ${trimTxt(ui.trim)}. Notas de 0 a 10. Visível só para gestores e administrador.</p><form id="mform">${S.config.criterios.map(c => `<label for="cr_${e(c.id)}">${e(c.nome)} <span class="mut">(peso ${c.peso})</span> — <b id="crv_${e(c.id)}">${n1(a?.criterios?.[c.id] ?? 7)}</b></label><input type="range" id="cr_${e(c.id)}" min="0" max="10" step="0.5" value="${a?.criterios?.[c.id] ?? 7}" data-c="cr">`).join('')}
    <label for="cro">Observações internas</label><textarea id="cro" rows="2">${e(a && a.periodo === ui.trim ? a.obs : '')}</textarea>
    <div class="kpi" style="margin-top:12px"><span>Nota final</span><b id="crN">—</b></div>${btns('<button class="btn p">Salvar avaliação</button>')}</form>`, () => {
      const cr = {}; S.config.criterios.forEach(c => cr[c.id] = Number(val('cr_' + c.id))); const nt = calcNota(cr); const obs = val('cro').trim(); fechar();
      run(async () => { await q(sb.from('avaliacoes').upsert({ escala_id: esc.id, user_id: u.id, periodo: ui.trim, criterios: cr, nota: nt, obs, por: me.id, em: new Date().toISOString() }, { onConflict: 'escala_id,user_id,periodo' })); registrar(`Avaliação: ${u.nome} ${esc.nome} ${ui.trim}`) }, 'Avaliação salva')
    }); crNota()
  },
  grupoAdd: d => {
    const esc = ES(d.id); const ems = [...new Set(val('gadd_' + d.id).split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(x => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)))].filter(x => !esc.grupo.includes(x));
    if (!ems.length) return toast('Informe e-mail(s) válido(s) que ainda não estão no grupo');
    run(async () => {
      await q(sb.from('escala_grupo').insert(ems.map(email => ({ escala_id: esc.id, email })))); await notificar(ems.map(UE).filter(Boolean).map(u => u.id), `Você foi incluído no grupo da escala ${esc.nome}.`); registrar(`Grupo ${esc.nome}: +${ems.join(', ')}`);
      const novos = ems.filter(x => !UE(x)); const falhas = [];
      if (novos.length) toast(`Enviando ${novos.length} convite(s) por e-mail…`);
      for (const em of novos) { const r = await enviarConvite(em, esc.id); if (!r.ok) falhas.push([em, r.msg]) }
      toast(`${ems.length} e-mail(s) adicionado(s).` + (novos.length ? ` Convite enviado para ${novos.length - falhas.length} de ${novos.length}.` : '') + (falhas.length ? ` Falhou: ${falhas.map(f => f[0]).join(', ')} (${falhas[0][1]}) — os convites continuam válidos; use "Reenviar e-mail" ou "Enviar pelo WhatsApp".` : ''), falhas.length ? 12000 : 0)
    })
  },
  grupoRem: d => { const esc = ES(d.id); run(async () => { await q(sb.from('escala_grupo').delete().eq('escala_id', esc.id).eq('email', d.em)); const u = UE(d.em); if (u) await notificar([u.id], `Você foi removido do grupo da escala ${esc.nome}. Plantões já confirmados continuam válidos.`); registrar(`Grupo ${esc.nome}: −${d.em}`) }, 'Removido do grupo') },
  escNova: () => escForm(null), escEditar: d => escForm(ES(d.id)),
  convidar: () => modal(`<h3>Convidar</h3><p class="mut">A pessoa recebe um e-mail com o botão "Criar minha conta" e cria a própria senha em <b>Primeiro acesso</b>. Você também pode mandar o convite pelo WhatsApp. (Plantonistas também podem ser convidados só adicionando o e-mail no grupo da escala.)</p><form id="mform"><label for="cvE">E-mail</label><input id="cvE" type="email" required><label for="cvP">Perfil</label>${sel('cvP', [['gestor', 'Gestor de escala'], ['plantonista', 'Plantonista'], ['admin', 'Administrador master']], 'gestor')}${btns('<button class="btn p">Convidar</button>')}</form>`, () => {
    const em = val('cvE').trim().toLowerCase(), pap = val('cvP'); if (UE(em)) return toast('Este e-mail já tem conta — mude o perfil na tabela'); fechar();
    run(async () => {
      await q(sb.from('convites').upsert({ email: em, papel: pap, criado_por: me.id })); registrar(`Convite: ${em} (${pap})`);
      toast('Convite registrado. Enviando e-mail…'); const r = await enviarConvite(em);
      toast(r.ok ? `Convite enviado por e-mail para ${em}` : falhaTxt(em, r.msg), r.ok ? 0 : 12000)
    })
  }),
  conviteEnviar: d => run(async () => { toast('Enviando…'); const r = await enviarConvite(d.em, d.esc); toast(r.ok ? `Convite enviado por e-mail para ${d.em}` : `E-mail não enviado: ${r.msg} O convite continua válido — tente de novo ou use o WhatsApp.`, r.ok ? 0 : 12000) }),
  conviteWhats: d => {
    const esc = ES(d.esc); const txt = `Olá! ${me.nome || 'O gestor'} convidou você para o app ${S.config.appNome}${esc ? ` (escala ${esc.nome})` : ''}. Para criar sua conta, abra o link e toque em "Criar conta", usando este e-mail: ${d.em}\n${linkConvite(d.em)}`;
    window.open('https://wa.me/?text=' + encodeURIComponent(txt), '_blank', 'noopener'); registrar(`Convite por WhatsApp: ${d.em}`)
  },
  convRem: d => run(() => q(sb.from('convites').delete().eq('email', d.em)), 'Convite cancelado'),
  userEditar: d => { const u = U(d.id); modal(`<h3>Editar ${e(u.nome)}</h3><form id="mform"><label for="ueN">Nome completo</label><input id="ueN" value="${e(u.nome)}" required><label>E-mail</label><input value="${e(u.email)}" disabled>${regCampos(u, u.papel === 'plantonista')}${btns('<button class="btn p">Salvar</button>')}</form>`, () => { const rg = regLer(u.papel === 'plantonista'); if (!rg) return; const nm = val('ueN').trim() || u.nome; fechar(); run(async () => { await q(sb.from('profiles').update({ nome: nm, ...rg }).eq('id', u.id)); registrar(`Cadastro editado: ${u.email}`) }, 'Cadastro salvo') }) },
  userSenha: d => { const u = U(d.id); run(async () => { const { error } = await sb.auth.resetPasswordForEmail(u.email, { redirectTo: location.origin + location.pathname }); if (error) throw error; registrar(`Redefinição de senha enviada: ${u.email}`) }, `Link de redefinição enviado para ${u.email}`) },
  userAtivo: d => { const u = U(d.id); run(async () => { await q(sb.from('profiles').update({ ativo: !u.ativo }).eq('id', u.id)); registrar(`${u.ativo ? 'Desativado' : 'Ativado'}: ${u.email}`) }, u.ativo ? 'Usuário desativado' : 'Usuário ativado') },
  cfgSalvar: () => { const c = { ...S.config }; c.appNome = val('cNome').trim() || c.appNome; c.diasOferta = Number(val('cDias')) || 5; c.horasConfirmacao = Math.round(Number(val('cConf'))) || 48; c.diasReoferta = Math.max(1, Math.round(Number(val('cReo')))) || 2; c.notaPadrao = Math.min(10, Math.max(0, Number(val('cNP')))); c.vies = Number(val('cVies')); c.trocaExigeGestor = $('#cTroca').checked; salvarCfg(c, 'Configurações salvas') },
  critAdd: () => { const c = { ...S.config, criterios: critLer() }; c.criterios.push({ id: 'c' + Date.now().toString(36), nome: 'Novo critério', peso: 1 }); salvarCfg(c) },
  critRem: d => { const cr = critLer(); if (cr.length <= 1) return toast('Mantenha ao menos um critério'); cr.splice(Number(d.i), 1); salvarCfg({ ...S.config, criterios: cr }) },
  critSalvar: () => { const c = { ...S.config, criterios: critLer() }; run(async () => { await q(sb.from('config').update({ dados: c }).eq('id', 1)); S.config = c; for (const a of S.avaliacoes) { const n = calcNota(a.criterios); if (n !== a.nota) await q(sb.from('avaliacoes').update({ nota: n }).eq('id', a.id)) } registrar('Critérios de avaliação alterados') }, 'Critérios salvos — notas recalculadas') },
  turnoAdd: () => { const nm = val('tn').trim(); if (!nm) return toast('Dê um nome ao turno'); const c = { ...S.config, turnos: [...S.config.turnos, { id: 't' + Date.now().toString(36), nome: nm, inicio: val('ti') || '07:00', horas: Number(val('th')), periodo: val('tp') }] }; salvarCfg(c, 'Turno adicionado') },
  turnoRem: d => salvarCfg({ ...S.config, turnos: S.config.turnos.filter(t => t.id !== d.id) }),
  copiarJSON: () => copiar(JSON.stringify(S), 'Backup copiado'),
};
let trocaAtual = null;
function salvarCfg(c, msg) { run(async () => { await q(sb.from('config').update({ dados: c }).eq('id', 1)); registrar('Configurações alteradas') }, msg) }
function tbOpts(uid, p) {
  const l = uid ? S.plantoes.filter(x => x.userId === uid && x.escalaId === p.escalaId && ['confirmado', 'a_confirmar'].includes(x.status) && ini(x) > Date.now()).sort((a, b) => ini(a) - ini(b)) : [];
  return l.length ? sel('tb', l.map(x => [x.id, `${fdata(x.data)} · ${turnoTxt(x)}`]), l[0].id) : '<div class="mut">Este colega não tem plantões futuros nesta escala — use repasse.</div>'
}
function escForm(esc) {
  const g = S.users.filter(u => u.papel !== 'plantonista' && u.ativo);
  modal(`<h3>${esc ? 'Editar escala' : 'Nova escala'}</h3><form id="mform"><label for="efN">Nome da escala</label><input id="efN" value="${e(esc?.nome || '')}" placeholder="Ex.: Cirurgia Geral" required><label for="efS">Setor / descrição</label><input id="efS" value="${e(esc?.setor || '')}" placeholder="Ex.: Centro cirúrgico">
  <label>Turnos usados</label><div class="row">${S.config.turnos.map(t => `<label style="margin:0;display:flex;gap:4px;align-items:center;font-weight:400;color:var(--ink)"><input type="checkbox" id="eft_${e(t.id)}" ${esc?.turnos.includes(t.id) ? 'checked' : ''}> ${e(t.nome)}</label>`).join('')}</div>
  <div class="mut" style="margin-top:6px">O valor de cada plantão é informado por cada plantonista e só ele vê.</div>
  ${me.papel === 'admin' ? `<label>Gestores desta escala</label><div class="row">${g.map(u => `<label style="margin:0;display:flex;gap:4px;align-items:center;font-weight:400;color:var(--ink)"><input type="checkbox" id="efg_${u.id}" ${(esc?.gestores || []).includes(u.id) ? 'checked' : ''}> ${e(u.nome)}</label>`).join('')}</div><div class="mut">Só aparecem usuários com perfil gestor ou administrador. Convide gestores em "Usuários".</div>` : ''}
  ${btns('<button class="btn p">Salvar</button>')}</form>`, () => {
    const turnos = S.config.turnos.filter(t => document.getElementById('eft_' + t.id).checked).map(t => t.id); if (!turnos.length) return toast('Marque ao menos um turno');
    const row = { nome: val('efN').trim(), setor: val('efS').trim(), turnos };
    const gest = me.papel === 'admin' ? g.filter(u => document.getElementById('efg_' + u.id).checked).map(u => u.id) : null; fechar();
    run(async () => {
      let id = esc?.id;
      if (esc) await q(sb.from('escalas').update(row).eq('id', id)); else id = (await q(sb.from('escalas').insert(row).select()))[0].id;
      if (gest) { await q(sb.from('escala_gestores').delete().eq('escala_id', id)); if (gest.length) await q(sb.from('escala_gestores').insert(gest.map(user_id => ({ escala_id: id, user_id })))) }
      ui.esc = id; registrar(`Escala ${esc ? 'editada' : 'criada'}: ${row.nome}`)
    }, 'Escala salva')
  })
}
function critLer() { return S.config.criterios.map((c, i) => { const n = document.getElementById('crn_' + i), p = document.getElementById('crp_' + i); return { ...c, nome: (n && n.value.trim()) || c.nome, peso: p ? Math.max(0, Number(p.value) || 0) : c.peso } }) }
function crNota() { const cr = {}; S.config.criterios.forEach(c => { const el = document.getElementById('cr_' + c.id); if (el) { cr[c.id] = Number(el.value); document.getElementById('crv_' + c.id).textContent = n1(el.value) } }); const el = $('#crN'); if (el) el.textContent = n1(calcNota(cr)) }
function fxTipoUI() { const t = val('fxTipo'); const a = $('#fxSem'), b = $('#fxInt'); if (a) a.hidden = t !== 'semanal'; if (b) b.hidden = t !== 'intervalo' }
async function copiar(txt, msg) { try { await navigator.clipboard.writeText(txt); toast(msg) } catch (x) { modal(`<h3>Copie o conteúdo</h3><textarea rows="10" readonly>${e(txt)}</textarea><div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn" data-a="fechar">Fechar</button></div>`) } }
function atualizarContagens() { document.querySelectorAll('[data-cd]').forEach(el => el.textContent = cdTxt(Number(el.dataset.cd) - Date.now())) }

/* ---------- eventos ---------- */
document.addEventListener('click', ev => { const b = ev.target.closest('[data-a]'); if (!b) return; const f = A[b.dataset.a]; if (f) { ev.preventDefault(); f(b.dataset, b) } });
$('#modal').addEventListener('click', ev => { if (ev.target.id === 'modal') fechar() });
document.addEventListener('click', ev => { if (!ev.target.closest('.mais')) document.querySelectorAll('.mais-menu').forEach(x => { if (!x.hidden) { x.hidden = true; x.previousElementSibling.setAttribute('aria-expanded', 'false') } }) }, true);
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape') document.querySelectorAll('.mais-menu').forEach(x => { x.hidden = true }); if (ev.key === 'Escape' && $('#modal').classList.contains('on')) fechar() });
document.addEventListener('submit', async ev => {
  ev.preventDefault(); const id = ev.target.id;
  if (id === 'flogin') {
    const b = ev.target.querySelector('button'); b.disabled = true; b.innerHTML = '<span class="spin"></span> Entrando…';
    const { error } = await sb.auth.signInWithPassword({ email: val('lem').trim().toLowerCase(), password: val('lpw') });
    if (error) { b.disabled = false; b.textContent = 'Entrar'; toast(msgErro(error)) }
    return
  }
  if (id === 'fperfil') { const rg = regLer(me.papel === 'plantonista'); if (!rg) return; const nm = val('pfN').trim() || me.nome; return run(async () => { await q(sb.from('profiles').update({ nome: nm, ...rg }).eq('id', me.id)); registrar('Perfil atualizado') }, 'Perfil salvo') }
  if (id === 'fsenha') {
    if (val('psN') !== val('psC')) return toast('As senhas não conferem');
    const { error: e1 } = await sb.auth.signInWithPassword({ email: me.email, password: val('psA') }); if (e1) return toast('Senha atual incorreta');
    const { error } = await sb.auth.updateUser({ password: val('psN') }); if (error) return toast(msgErro(error)); render(); return toast('Senha alterada')
  }
  if (id === 'fnova') { if (val('nsN') !== val('nsC')) return toast('As senhas não conferem'); const { error } = await sb.auth.updateUser({ password: val('nsN') }); if (error) return toast(msgErro(error)); fechar(); return toast('Senha definida — você já está conectado') }
  if (id === 'mform' && mSubmit) mSubmit()
});
document.addEventListener('change', ev => {
  const c = ev.target.dataset.c, id = ev.target.id;
  if (c === 'esc') { ui.esc = ev.target.value; render() }
  else if (c === 'filtro') { ui.filtro = ev.target.value; render() }
  else if (c === 'trim') { ui.trim = ev.target.value; render() }
  else if (c === 'papel') { const u = U(ev.target.dataset.id); const pap = ev.target.value; run(async () => { await q(sb.from('profiles').update({ papel: pap }).eq('id', u.id)); registrar(`Perfil de ${u.email}: ${pap}`) }, 'Perfil alterado') }
  else if (c === 'fxTipo') fxTipoUI();
  if (id === 'tc' || id === 'tt') { $('#tbWrap').hidden = val('tt') !== 'troca'; if (id === 'tc' && trocaAtual) $('#tbSel').innerHTML = tbOpts(val('tc'), trocaAtual) }
  if (id === 'cVies') $('#cViesEx').textContent = viesEx(Number(ev.target.value));
});
document.addEventListener('input', ev => {
  const c = ev.target.dataset.c;
  if (c === 'cr') crNota();
  if (c === 'aq') { ui.filtro2 = ev.target.value; const pos = ev.target.selectionStart; render(); const i = $('#aq'); i.focus(); i.setSelectionRange(pos, pos) }
});

// contagem regressiva + encerramento automático de ofertas vencidas
let processando = false;
setInterval(async () => {
  if (!S || !me) return; atualizarContagens();
  if (!processando && S.ofertas.some(o => o.status === 'aberta' && o.fechaEm <= Date.now())) {
    processando = true; try { await sb.rpc('processar_vencidas'); await recarregar(); toast('Uma oferta acabou de encerrar') } finally { processando = false }
  }
}, 1000);
// atualiza a cada minuto e ao voltar para o app
setInterval(() => { if (document.visibilityState === 'visible' && !$('#modal').classList.contains('on')) recarregar() }, 60000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') recarregar() });

/* ---------- início ---------- */
async function entrar(session) {
  if (!session) {
    me = null; S = null; try { appVazio = await rpc('app_vazio') } catch (x) { appVazio = false } render();
    if (convitePend) { A.primeiroAcesso(); $('#paE').value = convitePend; $('#paN').focus() }
    return
  }
  convitePend = null;
  try {
    const prof = await q(sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle());
    if (!prof) { await sb.auth.signOut(); toast('Cadastro não encontrado. Use "Primeiro acesso" com o e-mail convidado.'); return }
    if (!prof.ativo) { await sb.auth.signOut(); toast('Seu acesso está desativado. Fale com o administrador.'); return }
    me = prof; await sb.rpc('processar_vencidas'); await carregar();
    try { ui.modo = localStorage.getItem('modo') || 'gestao' } catch (x) { }
    if (rotaPend) { irPara(rotaPend); ui.mes = null } rotaPend = null;
    render();
  } catch (x) { console.error(x); toast(msgErro(x)) }
}
// link do e-mail de convite: ...#convite=EMAIL abre o "Primeiro acesso" já preenchido
let convitePend = null, rotaPend = null;
const ROTA_HASH = /^#(meus|trocas|ofertas|solic|painel|notifs)$/;
{ const r = location.hash.match(ROTA_HASH); if (r) { rotaPend = r[1]; history.replaceState(null, '', location.pathname + location.search) } }
{ const m = location.hash.match(/(?:^#|&)convite=([^&]+)/); if (m) { try { convitePend = decodeURIComponent(m[1]).trim().toLowerCase() } catch (x) { } history.replaceState(null, '', location.pathname + location.search) } }
window.addEventListener('hashchange', () => {
  const r = location.hash.match(ROTA_HASH);
  if (r) { history.replaceState(null, '', location.pathname + location.search); if (me && S) { irPara(r[1]); ui.mes = null; render() } else rotaPend = r[1]; return }
  const m = location.hash.match(/(?:^#|&)convite=([^&]+)/); if (!m) return;
  history.replaceState(null, '', location.pathname + location.search);
  if (me || !sb) return; let em = ''; try { em = decodeURIComponent(m[1]).trim().toLowerCase() } catch (x) { return }
  convitePend = em; if (!$('#modal').classList.contains('on')) A.primeiroAcesso(); const i = $('#paE'); if (i) { i.value = em; $('#paN')?.focus() }
});
if (CFG.supabaseUrl && CFG.supabaseAnonKey && window.supabase) {
  sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  let atual;
  sb.auth.onAuthStateChange((ev, session) => {
    if (ev === 'PASSWORD_RECOVERY') { setTimeout(() => modal(`<h3>Criar nova senha</h3><form id="fnova"><label for="nsN">Nova senha (mín. 6)</label><input id="nsN" type="password" minlength="6" required autocomplete="new-password"><label for="nsC">Repita</label><input id="nsC" type="password" required autocomplete="new-password"><div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn p">Salvar senha</button></div></form>`), 300) }
    const uid = session?.user?.id || null;
    if (uid === atual && (ev !== 'SIGNED_IN' || me)) return;
    atual = uid; setTimeout(() => entrar(session), 0);
  });
} else render();
}
