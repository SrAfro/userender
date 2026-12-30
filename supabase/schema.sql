-- =====================================================================
--  Rendê · Escalas de plantão — banco de dados (Supabase / PostgreSQL)
--  Rode este arquivo inteiro no Supabase: SQL Editor → New query → Run.
--  Pode ser rodado de novo sem perder dados (é idempotente).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------
create table if not exists public.config (
  id int primary key default 1 check (id = 1),
  dados jsonb not null
);
insert into public.config (id, dados) values (1, '{
  "appNome": "Rendê",
  "diasOferta": 5, "horasConfirmacao": 48, "vies": 1, "notaPadrao": 7,
  "trocaExigeGestor": false, "diasReoferta": 2,
  "criterios": [
    {"id":"pont","nome":"Pontualidade","peso":1},
    {"id":"prot","nome":"Adesão a protocolos","peso":1},
    {"id":"rel","nome":"Relacionamento com colegas","peso":1},
    {"id":"eq","nome":"Trabalho em equipe","peso":1},
    {"id":"ass","nome":"Assiduidade","peso":1},
    {"id":"com","nome":"Comunicação e passagem de plantão","peso":1}],
  "turnos": [
    {"id":"D12","nome":"12h diurno","inicio":"07:00","horas":12,"periodo":"D"},
    {"id":"N12","nome":"12h noturno","inicio":"19:00","horas":12,"periodo":"N"},
    {"id":"M6","nome":"6h manhã","inicio":"07:00","horas":6,"periodo":"D"},
    {"id":"T6","nome":"6h tarde","inicio":"13:00","horas":6,"periodo":"D"},
    {"id":"N6","nome":"6h noite","inicio":"19:00","horas":6,"periodo":"N"},
    {"id":"MD6","nome":"6h madrugada","inicio":"01:00","horas":6,"periodo":"N"}]
}') on conflict (id) do nothing;
-- Marca Rendê: atualiza o nome antigo já gravado (não mexe se o administrador escolheu outro nome)
update public.config set dados = jsonb_set(dados, '{appNome}', '"Rendê"')
  where id = 1 and coalesce(dados->>'appNome', 'Escalas de Plantão') = 'Escalas de Plantão';

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null default '',
  email text not null unique,
  papel text not null default 'plantonista' check (papel in ('admin','gestor','plantonista')),
  conselho text not null default '',
  registro text not null default '',
  uf text not null default '',
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table if not exists public.user_prefs (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  valores jsonb not null default '{}'
);

create table if not exists public.convites (
  email text primary key,
  papel text not null default 'plantonista' check (papel in ('admin','gestor','plantonista')),
  criado_por uuid references public.profiles(id) on delete set null,
  em timestamptz not null default now()
);

create table if not exists public.escalas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  setor text not null default '',
  turnos text[] not null default '{}',
  valores jsonb not null default '{"hD":0,"hN":0,"fds":0}',
  criada_em timestamptz not null default now()
);

create table if not exists public.escala_gestores (
  escala_id uuid references public.escalas(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  primary key (escala_id, user_id)
);

create table if not exists public.escala_grupo (
  escala_id uuid references public.escalas(id) on delete cascade,
  email text not null,
  primary key (escala_id, email)
);

create table if not exists public.ofertas (
  id uuid primary key default gen_random_uuid(),
  escala_id uuid not null references public.escalas(id) on delete cascade,
  data date not null,
  turno_id text not null,
  inicio time not null,
  horas int not null,
  periodo text not null check (periodo in ('D','N')),
  vagas int not null default 1 check (vagas >= 0),
  status text not null default 'rascunho' check (status in ('rascunho','aberta','encerrada')),
  abre_em timestamptz,
  fecha_em timestamptz,
  encerrada_em timestamptz,
  n_candidatos int not null default 0,
  sorteio boolean not null default false,
  criada_em timestamptz not null default now()
);
create index if not exists ofertas_escala_data on public.ofertas (escala_id, data);
create index if not exists ofertas_abertas on public.ofertas (status, fecha_em);

create table if not exists public.candidaturas (
  oferta_id uuid references public.ofertas(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  em timestamptz not null default now(),
  resultado text check (resultado in ('contemplado','nao_contemplado')),
  primary key (oferta_id, user_id)
);

-- detalhes do sorteio: só gestor/admin enxergam
create table if not exists public.sorteios (
  oferta_id uuid primary key references public.ofertas(id) on delete cascade,
  lista jsonb not null,
  escolhidos uuid[] not null,
  vies numeric not null,
  em timestamptz not null default now()
);

create table if not exists public.fixas (
  id uuid primary key default gen_random_uuid(),
  escala_id uuid not null references public.escalas(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  tipo text not null check (tipo in ('semanal','intervalo')),
  dias int[] not null default '{}',
  intervalo int not null default 15,
  inicio date,
  mes text not null,
  turno_id text not null,
  status text not null default 'pendente' check (status in ('pendente','aceita','recusada','cancelada')),
  motivo text,
  por uuid references public.profiles(id) on delete set null,
  criada_em timestamptz not null default now(),
  resp_em timestamptz
);

create table if not exists public.plantoes (
  id uuid primary key default gen_random_uuid(),
  escala_id uuid not null references public.escalas(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  data date not null,
  turno_id text not null,
  inicio time not null,
  horas int not null,
  periodo text not null check (periodo in ('D','N')),
  origem text not null default 'direta' check (origem in ('oferta','fixa','direta','troca')),
  oferta_id uuid references public.ofertas(id) on delete set null,
  fixa_id uuid references public.fixas(id) on delete set null,
  status text not null check (status in ('pendente_aceite','a_confirmar','confirmado','devolucao','devolvido','recusado')),
  prazo timestamptz,
  devolucao jsonb,
  hist jsonb not null default '[]',
  criado_em timestamptz not null default now()
);
create index if not exists plantoes_escala_data on public.plantoes (escala_id, data);
create index if not exists plantoes_user on public.plantoes (user_id, data);

create table if not exists public.trocas (
  id uuid primary key default gen_random_uuid(),
  escala_id uuid not null references public.escalas(id) on delete cascade,
  de uuid not null references public.profiles(id) on delete cascade,
  para uuid not null references public.profiles(id) on delete cascade,
  pa uuid not null references public.plantoes(id) on delete cascade,
  pb uuid references public.plantoes(id) on delete cascade,
  msg text not null default '',
  status text not null default 'pendente' check (status in ('pendente','aguardando_gestor','efetivada','recusada','cancelada','negada')),
  em timestamptz not null default now(),
  hist jsonb not null default '[]'
);

create table if not exists public.avaliacoes (
  id uuid primary key default gen_random_uuid(),
  escala_id uuid not null references public.escalas(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  periodo text not null,
  criterios jsonb not null,
  nota numeric not null,
  obs text not null default '',
  por uuid references public.profiles(id) on delete set null,
  em timestamptz not null default now(),
  unique (escala_id, user_id, periodo)
);

create table if not exists public.notifs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  texto text not null,
  lida boolean not null default false,
  em timestamptz not null default now()
);
create index if not exists notifs_user on public.notifs (user_id, em desc);

create table if not exists public.logs (
  id bigserial primary key,
  por uuid references public.profiles(id) on delete set null,
  texto text not null,
  em timestamptz not null default now()
);

-- Atualizações de versão (podem rodar de novo sem perder dados)
alter table public.fixas add column if not exists continua boolean not null default false; -- true = repete todo mês até ser cancelada
alter table public.fixas add column if not exists gerado_ate text;                          -- último mês (AAAA-MM) já reservado
alter table public.escalas add column if not exists padrao_oferta jsonb;                    -- vagas/dias usados na última geração de ofertas

alter table public.plantoes add column if not exists lembrete_em timestamptz; -- lembrete de confirmação (24h antes do prazo) já enviado
alter table public.plantoes add column if not exists vencido_em timestamptz;  -- aviso de prazo de confirmação vencido já enviado

-- Fila de avisos por e-mail (enviada pela Edge Function enviar-avisos, agrupando avisos próximos)
create table if not exists public.email_fila (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  assunto text not null,
  texto text not null,
  rota text not null default 'painel',
  criado_em timestamptz not null default now(),
  lock_em timestamptz,
  enviado_em timestamptz,
  tentativas int not null default 0,
  erro text
);
create index if not exists email_fila_pendentes on public.email_fila (user_id, criado_em) where enviado_em is null;

-- Configuração interna (o app não lê): endereço das Edge Functions e senha usada pelo agendamento
create table if not exists public.sistema (
  id int primary key default 1 check (id = 1),
  avisos_token text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  funcoes_url text
);
insert into public.sistema (id) values (1) on conflict (id) do nothing;

-- Controle dos e-mails de convite (escrito só pela Edge Function enviar-convite)
create table if not exists public.convite_envios (
  email text primary key,
  enviado_em timestamptz,          -- último envio com sucesso
  tentativa_em timestamptz,        -- última tentativa (limite de 1 a cada 5 minutos)
  enviado_por uuid references public.profiles(id) on delete set null,
  envios int not null default 0,
  erro text
);

-- ---------------------------------------------------------------------
-- Funções auxiliares (permissões)
-- ---------------------------------------------------------------------
create or replace function public.meu_email() returns text
language sql stable security definer set search_path = public as $$
  select email from profiles where id = auth.uid() and ativo
$$;

create or replace function public.e_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and papel = 'admin' and ativo)
$$;

create or replace function public.gestor_de(e uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.e_admin() or exists (
    select 1 from escala_gestores g join profiles p on p.id = g.user_id
    where g.escala_id = e and g.user_id = auth.uid() and p.ativo)
$$;

create or replace function public.membro_de(e uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from escala_grupo g where g.escala_id = e and g.email = public.meu_email())
$$;

create or replace function public.e_membro(u uuid, e uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from escala_grupo g join profiles p on p.email = g.email
                 where g.escala_id = e and p.id = u and p.ativo)
$$;

create or replace function public.cfg() returns jsonb
language sql stable security definer set search_path = public as $$
  select dados from config where id = 1
$$;

create or replace function public.ts_ini(d date, i time) returns timestamp
language sql immutable as $$ select d + i $$;

create or replace function public.tem_conflito(u uuid, d date, i time, h int, ignora uuid default null, ignora2 uuid default null)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from plantoes p
    where p.user_id = u and p.status in ('pendente_aceite','a_confirmar','confirmado','devolucao')
      and p.id is distinct from ignora and p.id is distinct from ignora2
      and (p.data + p.inicio) < (d + i) + make_interval(hours => h)
      and (d + i) < (p.data + p.inicio) + make_interval(hours => p.horas))
$$;

create or replace function public.nota_de(u uuid, e uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select nota from avaliacoes where user_id = u and escala_id = e order by periodo desc, em desc limit 1),
    (public.cfg()->>'notaPadrao')::numeric, 7)
$$;

create or replace function public.notificar(u uuid, t text) returns void
language sql security definer set search_path = public as $$
  insert into notifs (user_id, texto) values (u, t)
$$;

create or replace function public.notificar_gestores(e uuid, t text) returns void
language sql security definer set search_path = public as $$
  insert into notifs (user_id, texto)
  select distinct x.id, '[' || (select nome from escalas where id = e) || '] ' || t from (
    select user_id as id from escala_gestores where escala_id = e
    union select id from profiles where papel = 'admin' and ativo) x
$$;

create or replace function public.registrar(t text) returns void
language sql security definer set search_path = public as $$
  insert into logs (por, texto) values (auth.uid(), t)
$$;

create or replace function public.hist_item(t text) returns jsonb
language sql stable as $$ select jsonb_build_object('em', (extract(epoch from now())*1000)::bigint, 't', t) $$;

create or replace function public.fdata(d date) returns text
language sql immutable as $$
  select (array['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'])[extract(dow from d)::int + 1] || ' ' || to_char(d, 'DD/MM')
$$;

create or replace function public.turno_txt(h int, per text, i time) returns text
language sql immutable as $$
  select h || 'h ' || case when per = 'D' then 'diurno' else 'noturno' end || ' · ' || to_char(i, 'HH24:MI')
$$;

create or replace function public.nome_de(u uuid) returns text
language sql stable security definer set search_path = public as $$ select nome from profiles where id = u $$;

-- ---------------------------------------------------------------------
-- Cadastro: só entra quem foi convidado. O primeiro cadastro vira admin.
-- ---------------------------------------------------------------------
create or replace function public.novo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(new.email);
  pap text;
  md jsonb := coalesce(new.raw_user_meta_data, '{}');
begin
  if not exists (select 1 from profiles) then
    pap := 'admin';
  elsif exists (select 1 from convites where email = v_email) then
    select papel into pap from convites where email = v_email;
  elsif exists (select 1 from escala_grupo where email = v_email) then
    pap := 'plantonista';
  else
    raise exception 'EMAIL_NAO_CONVIDADO: este e-mail não foi convidado para o aplicativo';
  end if;
  insert into profiles (id, nome, email, papel, conselho, registro, uf)
  values (new.id, coalesce(md->>'nome',''), v_email, pap,
          coalesce(md->>'conselho',''), coalesce(md->>'registro',''), coalesce(md->>'uf',''));
  insert into user_prefs (user_id) values (new.id) on conflict do nothing;
  delete from convites where email = v_email;
  delete from convite_envios where email = v_email;
  insert into logs (por, texto) values (new.id, 'Conta criada: ' || v_email || ' (' || pap || ')');
  insert into notifs (user_id, texto)
    select distinct gg.user_id, '[' || e.nome || '] ' || coalesce(md->>'nome', v_email) || ' criou a conta e entrou no grupo.'
    from escala_grupo g join escalas e on e.id = g.escala_id join escala_gestores gg on gg.escala_id = g.escala_id
    where g.email = v_email;
  return new;
end $$;

drop trigger if exists ao_criar_usuario on auth.users;
create trigger ao_criar_usuario after insert on auth.users
  for each row execute function public.novo_usuario();

-- Antes do cadastro, a tela verifica se o e-mail foi convidado
create or replace function public.email_convidado(endereco text) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from profiles)
      or exists (select 1 from convites c where c.email = lower(trim(endereco)))
      or exists (select 1 from escala_grupo g where g.email = lower(trim(endereco)))
$$;
grant execute on function public.email_convidado(text) to anon, authenticated;

-- A tela de login usa isto para saber se ainda não há nenhum usuário (o primeiro vira admin)
create or replace function public.app_vazio() returns boolean
language sql stable security definer set search_path = public as $$ select not exists (select 1 from profiles) $$;
grant execute on function public.app_vazio() to anon, authenticated;

-- Só o admin muda perfil (papel) e situação (ativo)
create or replace function public.proteger_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.papel is distinct from old.papel or new.ativo is distinct from old.ativo or new.email is distinct from old.email)
     and not public.e_admin() then
    raise exception 'Somente o administrador pode alterar perfil, e-mail ou situação';
  end if;
  if new.id = auth.uid() and (new.papel <> 'admin' or not new.ativo) and old.papel = 'admin' then
    raise exception 'Você não pode remover o seu próprio acesso de administrador';
  end if;
  return new;
end $$;
drop trigger if exists proteger_perfil on public.profiles;
create trigger proteger_perfil before update on public.profiles
  for each row execute function public.proteger_perfil();

-- Mantém a contagem de candidatos (o plantonista vê só o número, não os nomes)
create or replace function public.contar_candidatos() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update ofertas set n_candidatos = (select count(*) from candidaturas where oferta_id = coalesce(new.oferta_id, old.oferta_id))
  where id = coalesce(new.oferta_id, old.oferta_id);
  return null;
end $$;
drop trigger if exists contar_candidatos on public.candidaturas;
create trigger contar_candidatos after insert or delete on public.candidaturas
  for each row execute function public.contar_candidatos();

-- ---------------------------------------------------------------------
-- Ações do plantonista
-- ---------------------------------------------------------------------
create or replace function public.candidatar(o uuid) returns text
language plpgsql security definer set search_path = public as $$
declare x ofertas;
begin
  select * into x from ofertas where id = o for update;
  if x.id is null or x.status <> 'aberta' or x.fecha_em <= now() then raise exception 'Oferta encerrada'; end if;
  if not public.membro_de(x.escala_id) then raise exception 'Você não faz parte do grupo desta escala'; end if;
  if public.tem_conflito(auth.uid(), x.data, x.inicio, x.horas) then raise exception 'Conflito com outro plantão seu'; end if;
  insert into candidaturas (oferta_id, user_id) values (o, auth.uid()) on conflict do nothing;
  perform public.registrar('Candidatura: ' || public.nome_de(auth.uid()) || ' → ' || x.data || ' ' || x.turno_id);
  return case when (select n_candidatos from ofertas where id = o) > x.vagas then 'sorteio' else 'ok' end;
end $$;

create or replace function public.retirar(o uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from ofertas where id = o and status = 'aberta') then raise exception 'Oferta encerrada'; end if;
  delete from candidaturas where oferta_id = o and user_id = auth.uid();
  perform public.registrar('Candidatura retirada: ' || public.nome_de(auth.uid()));
end $$;

create or replace function public.confirmar_plantao(p uuid) returns void
language plpgsql security definer set search_path = public as $$
declare x plantoes;
begin
  select * into x from plantoes where id = p and user_id = auth.uid();
  if x.id is null or x.status <> 'a_confirmar' then raise exception 'Plantão não está aguardando confirmação'; end if;
  update plantoes set status = 'confirmado', hist = hist || public.hist_item('Confirmado pelo plantonista') where id = p;
  perform public.notificar_gestores(x.escala_id, public.nome_de(auth.uid()) || ' confirmou ' || public.fdata(x.data) || ' ' || public.turno_txt(x.horas, x.periodo, x.inicio) || '.');
  perform public.registrar('Confirmação: ' || x.data || ' ' || x.turno_id);
end $$;

create or replace function public.devolver_plantao(p uuid, just text) returns void
language plpgsql security definer set search_path = public as $$
declare x plantoes;
begin
  select * into x from plantoes where id = p and user_id = auth.uid();
  if x.id is null or x.status not in ('a_confirmar','confirmado') then raise exception 'Este plantão não pode ser devolvido'; end if;
  if length(trim(coalesce(just,''))) < 10 then raise exception 'Escreva uma justificativa (mínimo 10 caracteres)'; end if;
  update plantoes set status = 'devolucao',
    devolucao = jsonb_build_object('just', just, 'em', (extract(epoch from now())*1000)::bigint, 'prev', x.status),
    hist = hist || public.hist_item('Devolução solicitada: ' || just) where id = p;
  perform public.notificar_gestores(x.escala_id, public.nome_de(auth.uid()) || ' pediu devolução de ' || public.fdata(x.data) || ' ' || public.turno_txt(x.horas, x.periodo, x.inicio) || '.');
  perform public.registrar('Devolução solicitada: ' || x.data);
end $$;

create or replace function public.responder_fixa(f uuid, aceitar boolean, mot text default null) returns void
language plpgsql security definer set search_path = public as $$
declare x fixas;
begin
  select * into x from fixas where id = f and user_id = auth.uid();
  if x.id is null or x.status <> 'pendente' then raise exception 'Escala fixa não está pendente'; end if;
  if aceitar then
    update fixas set status = 'aceita', resp_em = now(), gerado_ate = mes where id = f;
    update plantoes set status = 'confirmado', hist = hist || public.hist_item('Escala fixa aceita') where fixa_id = f and status = 'pendente_aceite';
    perform public.notificar_gestores(x.escala_id, public.nome_de(auth.uid()) || ' ACEITOU a escala fixa ' ||
      case when x.continua then 'contínua (a partir de ' || public.mes_txt(x.mes) || ')' else 'de ' || public.mes_txt(x.mes) end || '.');
    if x.continua then perform public.estender_fixas(); end if;
  else
    update fixas set status = 'recusada', motivo = mot, resp_em = now() where id = f;
    update plantoes set status = 'recusado', hist = hist || public.hist_item('Escala fixa recusada') where fixa_id = f and status = 'pendente_aceite';
    perform public.notificar_gestores(x.escala_id, public.nome_de(auth.uid()) || ' RECUSOU a escala fixa de ' || public.mes_txt(x.mes) || '. Motivo: ' || coalesce(mot,''));
  end if;
  perform public.registrar('Escala fixa ' || case when aceitar then 'aceita' else 'recusada' end);
end $$;

create or replace function public.propor_troca(pa uuid, para uuid, pb uuid, msg text) returns void
language plpgsql security definer set search_path = public as $$
declare a plantoes; b plantoes;
begin
  select * into a from plantoes where id = pa and user_id = auth.uid() and status in ('a_confirmar','confirmado');
  if a.id is null then raise exception 'Plantão indisponível para troca'; end if;
  if (a.data + a.inicio) <= (now() at time zone 'America/Fortaleza') then raise exception 'Plantão já começou'; end if;
  if not public.e_membro(para, a.escala_id) or para = auth.uid() then raise exception 'Colega inválido'; end if;
  if pb is not null then
    select * into b from plantoes where id = pb and user_id = para and escala_id = a.escala_id and status in ('a_confirmar','confirmado');
    if b.id is null then raise exception 'Plantão do colega indisponível'; end if;
  end if;
  if exists (select 1 from trocas where trocas.pa = propor_troca.pa and status in ('pendente','aguardando_gestor')) then
    raise exception 'Já existe uma proposta para este plantão'; end if;
  insert into trocas (escala_id, de, para, pa, pb, msg, hist)
  values (a.escala_id, auth.uid(), para, pa, pb, coalesce(msg,''), jsonb_build_array(public.hist_item('Proposta enviada por ' || public.nome_de(auth.uid()))));
  perform public.notificar(para, public.nome_de(auth.uid()) || ' propôs ' || case when pb is null then 'repassar um plantão' else 'uma troca de plantão' end || ' com você.');
  perform public.registrar('Troca proposta: ' || public.nome_de(auth.uid()) || ' → ' || public.nome_de(para));
end $$;

create or replace function public.efetivar_troca(t uuid) returns void
language plpgsql security definer set search_path = public as $$
declare x trocas; a plantoes; b plantoes; txt text;
begin
  select * into x from trocas where id = t;
  select * into a from plantoes where id = x.pa;
  update plantoes set user_id = x.para,
    status = case when status = 'a_confirmar' then 'confirmado' else status end,
    hist = hist || public.hist_item('Troca: passou de ' || public.nome_de(x.de) || ' para ' || public.nome_de(x.para)) where id = x.pa;
  txt := public.nome_de(x.de) || ' passou ' || public.fdata(a.data) || ' ' || public.turno_txt(a.horas, a.periodo, a.inicio) || ' para ' || public.nome_de(x.para);
  if x.pb is not null then
    select * into b from plantoes where id = x.pb;
    update plantoes set user_id = x.de,
      status = case when status = 'a_confirmar' then 'confirmado' else status end,
      hist = hist || public.hist_item('Troca: passou de ' || public.nome_de(x.para) || ' para ' || public.nome_de(x.de)) where id = x.pb;
    txt := txt || ' e recebeu ' || public.fdata(b.data) || ' ' || public.turno_txt(b.horas, b.periodo, b.inicio);
  end if;
  update trocas set status = 'efetivada', hist = hist || public.hist_item('Troca efetivada') where id = t;
  perform public.notificar(x.de, 'Troca efetivada: ' || txt);
  perform public.notificar(x.para, 'Troca efetivada: ' || txt);
  perform public.notificar_gestores(x.escala_id, 'Registro de troca efetivada: ' || txt);
  perform public.registrar('Troca efetivada: ' || txt);
end $$;

create or replace function public.validar_troca(t uuid) returns trocas
language plpgsql security definer set search_path = public as $$
declare x trocas; a plantoes; b plantoes;
begin
  select * into x from trocas where id = t;
  select * into a from plantoes where id = x.pa;
  if a.user_id <> x.de or a.status not in ('a_confirmar','confirmado') then raise exception 'Os plantões mudaram — a proposta não é mais válida'; end if;
  if x.pb is not null then
    select * into b from plantoes where id = x.pb;
    if b.user_id <> x.para or b.status not in ('a_confirmar','confirmado') then raise exception 'Os plantões mudaram — a proposta não é mais válida'; end if;
    if public.tem_conflito(x.de, b.data, b.inicio, b.horas, a.id, b.id) then raise exception 'Quem propôs tem conflito de horário'; end if;
  end if;
  if public.tem_conflito(x.para, a.data, a.inicio, a.horas, a.id, x.pb) then raise exception 'Conflito de horário para quem recebe o plantão'; end if;
  return x;
end $$;

create or replace function public.responder_troca(t uuid, aceitar boolean) returns text
language plpgsql security definer set search_path = public as $$
declare x trocas;
begin
  select * into x from trocas where id = t and para = auth.uid() and status = 'pendente';
  if x.id is null then raise exception 'Proposta não encontrada'; end if;
  if not aceitar then
    update trocas set status = 'recusada', hist = hist || public.hist_item('Recusada por ' || public.nome_de(auth.uid())) where id = t;
    perform public.notificar(x.de, public.nome_de(auth.uid()) || ' recusou sua proposta de troca.');
    perform public.registrar('Troca recusada');
    return 'recusada';
  end if;
  perform public.validar_troca(t);
  update trocas set hist = hist || public.hist_item('Aceita por ' || public.nome_de(auth.uid())) where id = t;
  if coalesce((public.cfg()->>'trocaExigeGestor')::boolean, false) then
    update trocas set status = 'aguardando_gestor' where id = t;
    perform public.notificar(x.de, public.nome_de(auth.uid()) || ' aceitou sua proposta — aguardando aprovação do gestor.');
    perform public.notificar_gestores(x.escala_id, 'Troca entre ' || public.nome_de(x.de) || ' e ' || public.nome_de(x.para) || ' aguarda sua aprovação.');
    return 'aguardando_gestor';
  end if;
  perform public.efetivar_troca(t);
  return 'efetivada';
end $$;

create or replace function public.cancelar_troca(t uuid) returns void
language plpgsql security definer set search_path = public as $$
declare x trocas;
begin
  select * into x from trocas where id = t and de = auth.uid() and status = 'pendente';
  if x.id is null then raise exception 'Proposta não encontrada'; end if;
  update trocas set status = 'cancelada', hist = hist || public.hist_item('Cancelada por ' || public.nome_de(auth.uid())) where id = t;
  perform public.notificar(x.para, public.nome_de(auth.uid()) || ' cancelou a proposta de troca.');
end $$;

-- ---------------------------------------------------------------------
-- Ações do gestor
-- ---------------------------------------------------------------------
create or replace function public.decidir_troca(t uuid, aprovar boolean) returns void
language plpgsql security definer set search_path = public as $$
declare x trocas;
begin
  select * into x from trocas where id = t and status = 'aguardando_gestor';
  if x.id is null or not public.gestor_de(x.escala_id) then raise exception 'Sem permissão'; end if;
  if aprovar then
    perform public.validar_troca(t);
    update trocas set hist = hist || public.hist_item('Aprovada pelo gestor ' || public.nome_de(auth.uid())) where id = t;
    perform public.efetivar_troca(t);
  else
    update trocas set status = 'negada', hist = hist || public.hist_item('Negada pelo gestor ' || public.nome_de(auth.uid())) where id = t;
    perform public.notificar(x.de, 'O gestor negou a troca com ' || public.nome_de(x.para) || '.');
    perform public.notificar(x.para, 'O gestor negou a troca com ' || public.nome_de(x.de) || '.');
    perform public.registrar('Troca negada');
  end if;
end $$;

create or replace function public.decidir_devolucao(p uuid, aceitar boolean, reofertar boolean, mot text default null) returns void
language plpgsql security definer set search_path = public as $$
declare x plantoes; fecha timestamptz; o uuid;
begin
  select * into x from plantoes where id = p and status = 'devolucao';
  if x.id is null or not public.gestor_de(x.escala_id) then raise exception 'Sem permissão'; end if;
  if aceitar then
    update plantoes set status = 'devolvido', hist = hist || public.hist_item('Devolução aceita por ' || public.nome_de(auth.uid())) where id = p;
    perform public.notificar(x.user_id, 'Sua devolução de ' || public.fdata(x.data) || ' ' || public.turno_txt(x.horas, x.periodo, x.inicio) || ' foi ACEITA.');
    if reofertar and (x.data + x.inicio) > (now() at time zone 'America/Fortaleza') then
      fecha := least(now() + make_interval(days => coalesce((public.cfg()->>'diasReoferta')::int, 2)),
                     ((x.data + x.inicio) at time zone 'America/Fortaleza') - interval '1 hour');
      insert into ofertas (escala_id, data, turno_id, inicio, horas, periodo, vagas, status, abre_em, fecha_em)
      values (x.escala_id, x.data, x.turno_id, x.inicio, x.horas, x.periodo, 1, 'aberta', now(), fecha) returning id into o;
      insert into notifs (user_id, texto)
        select p2.id, '[' || (select nome from escalas where id = x.escala_id) || '] Vaga reaberta: ' || public.fdata(x.data) || ' · ' || public.turno_txt(x.horas, x.periodo, x.inicio) || '.'
        from escala_grupo g join profiles p2 on p2.email = g.email where g.escala_id = x.escala_id and p2.id <> x.user_id and p2.ativo;
    end if;
    perform public.registrar('Devolução aceita: ' || public.nome_de(x.user_id) || ' ' || x.data);
  else
    update plantoes set status = coalesce(x.devolucao->>'prev', 'confirmado'),
      hist = hist || public.hist_item('Devolução recusada: ' || coalesce(mot,'')) where id = p;
    perform public.notificar(x.user_id, 'Sua devolução de ' || public.fdata(x.data) || ' foi RECUSADA. Motivo: ' || coalesce(mot,''));
    perform public.registrar('Devolução recusada: ' || public.nome_de(x.user_id) || ' ' || x.data);
  end if;
end $$;

-- Encerra uma oferta: preenche vagas e faz sorteio ponderado pela nota quando há mais candidatos que vagas
create or replace function public.encerrar_oferta(o uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  x ofertas; vies numeric := coalesce((public.cfg()->>'vies')::numeric, 1);
  nesc text; lst jsonb; esc uuid[]; nvalid int; horas_conf int := coalesce((public.cfg()->>'horasConfirmacao')::int, 48);
  u uuid;
begin
  select * into x from ofertas where id = o for update;
  if x.id is null or x.status <> 'aberta' then return; end if;
  if x.fecha_em > now() and not public.gestor_de(x.escala_id) then raise exception 'Sem permissão'; end if;
  select nome into nesc from escalas where id = x.escala_id;

  -- candidatos válidos (ativos e sem conflito de horário)
  create temp table if not exists _cand (uid uuid, nota numeric, peso numeric, chave double precision) on commit drop;
  delete from _cand where true;
  insert into _cand
    select c.user_id, public.nota_de(c.user_id, x.escala_id), 0, 0
    from candidaturas c join profiles p on p.id = c.user_id
    where c.oferta_id = o and p.ativo and public.e_membro(c.user_id, x.escala_id)
      and not public.tem_conflito(c.user_id, x.data, x.inicio, x.horas);
  update _cand set peso = exp(vies * (nota - 5) / 5) where true;
  -- Efraimidis–Spirakis: chave = U^(1/peso); os maiores ganham
  update _cand set chave = power(greatest(random(), 1e-12), 1.0 / peso) where true;
  select count(*) into nvalid from _cand;
  select coalesce(array_agg(uid order by chave desc), '{}') into esc from (select uid, chave from _cand order by chave desc limit x.vagas) s;
  select coalesce(jsonb_agg(jsonb_build_object('uid', uid, 'nota', nota, 'peso', peso)), '[]') into lst from _cand;

  update ofertas set status = 'encerrada', encerrada_em = now(), sorteio = (nvalid > x.vagas) where id = o;
  if nvalid > x.vagas then
    insert into sorteios (oferta_id, lista, escolhidos, vies) values (o, lst, esc, vies)
    on conflict (oferta_id) do update set lista = excluded.lista, escolhidos = excluded.escolhidos, vies = excluded.vies, em = now();
  end if;
  update candidaturas set resultado = case when user_id = any(esc) then 'contemplado' else 'nao_contemplado' end where oferta_id = o;

  foreach u in array esc loop
    insert into plantoes (escala_id, user_id, data, turno_id, inicio, horas, periodo, origem, oferta_id, status, prazo, hist)
    values (x.escala_id, u, x.data, x.turno_id, x.inicio, x.horas, x.periodo, 'oferta', o, 'a_confirmar',
            now() + make_interval(hours => horas_conf), jsonb_build_array(public.hist_item('Alocado pela oferta')));
    perform public.notificar(u, 'Você ficou com o plantão ' || public.fdata(x.data) || ' · ' || public.turno_txt(x.horas, x.periodo, x.inicio) || ' (' || nesc || '). Confirme em "Meus plantões".');
  end loop;
  insert into notifs (user_id, texto)
    select c.user_id, 'Não foi desta vez: ' || public.fdata(x.data) || ' · ' || public.turno_txt(x.horas, x.periodo, x.inicio) || ' (' || nesc || ')' ||
           case when nvalid > x.vagas then ' — vaga definida por sorteio.' else '.' end
    from candidaturas c where c.oferta_id = o and not (c.user_id = any(esc));
  -- e-mail só para quem se candidatou (o contemplado recebe pelo aviso do plantão, com prazo para confirmar)
  insert into email_fila (user_id, assunto, texto, rota)
    select c.user_id, 'Resultado: não contemplado em ' || public.fdata(x.data),
           'Não foi desta vez: o plantão ' || public.fdata(x.data) || ' · ' || public.turno_txt(x.horas, x.periodo, x.inicio) || ' (' || nesc || ') ficou com outro colega.', 'ofertas'
    from candidaturas c join profiles p on p.id = c.user_id
    where c.oferta_id = o and p.ativo and not (c.user_id = any(esc));
  perform public.notificar_gestores(x.escala_id, 'Oferta ' || public.fdata(x.data) || ' ' || public.turno_txt(x.horas, x.periodo, x.inicio) || ' encerrada: ' ||
    coalesce(array_length(esc,1),0) || '/' || x.vagas || ' vaga(s) preenchida(s)' || case when nvalid > x.vagas then ' por sorteio' else '' end || '.');
  insert into logs (por, texto) values (auth.uid(), 'Oferta encerrada ' || nesc || ' ' || x.data || ' ' || x.turno_id ||
    case when nvalid > x.vagas then ' (sorteio)' else '' end);
end $$;

-- Escala fixa contínua: reserva os plantões de um mês (AAAA-MM) para uma fixa aceita
create or replace function public.mes_txt(m text) returns text
language sql immutable as $$ select substr(m, 6, 2) || '/' || substr(m, 1, 4) $$;

create or replace function public.gerar_fixa_mes(f public.fixas, m text) returns int
language plpgsql security definer set search_path = public as $$
declare d date; t jsonb; n int := 0; ini date := to_date(m || '-01', 'YYYY-MM-DD');
begin
  select x into t from jsonb_array_elements(public.cfg()->'turnos') x where x->>'id' = f.turno_id;
  if t is null or not public.e_membro(f.user_id, f.escala_id) then return 0; end if;
  for d in select g::date from generate_series(ini, (ini + interval '1 month' - interval '1 day'), interval '1 day') g loop
    if f.tipo = 'semanal' and not (extract(dow from d)::int = any(f.dias)) then continue; end if;
    if f.tipo = 'intervalo' and (f.inicio is null or d < f.inicio or (d - f.inicio) % greatest(f.intervalo, 1) <> 0) then continue; end if;
    if exists (select 1 from plantoes where fixa_id = f.id and data = d) then continue; end if;
    if public.tem_conflito(f.user_id, d, (t->>'inicio')::time, (t->>'horas')::int) then continue; end if;
    insert into plantoes (escala_id, user_id, data, turno_id, inicio, horas, periodo, origem, fixa_id, status, hist)
    values (f.escala_id, f.user_id, d, f.turno_id, (t->>'inicio')::time, (t->>'horas')::int, t->>'periodo', 'fixa', f.id,
            'confirmado', jsonb_build_array(public.hist_item('Reservado pela escala fixa contínua')));
    n := n + 1;
  end loop;
  return n;
end $$;

-- Estende todas as fixas contínuas aceitas até 2 meses à frente (ou até ate_mes, no máximo 14 meses)
create or replace function public.estender_fixas(ate_mes text default null) returns int
language plpgsql security definer set search_path = public as $$
declare r public.fixas; alvo text; m text; n int; tot int := 0;
begin
  alvo := to_char((now() at time zone 'America/Fortaleza') + interval '2 months', 'YYYY-MM');
  if ate_mes ~ '^\d{4}-\d{2}$' and ate_mes > alvo
     and ate_mes <= to_char((now() at time zone 'America/Fortaleza') + interval '14 months', 'YYYY-MM') then
    alvo := ate_mes;
  end if;
  for r in select * from fixas where status = 'aceita' and continua and coalesce(gerado_ate, mes) < alvo for update skip locked loop
    m := coalesce(r.gerado_ate, r.mes); n := 0;
    while m < alvo loop
      m := to_char(to_date(m || '-01', 'YYYY-MM-DD') + interval '1 month', 'YYYY-MM');
      n := n + public.gerar_fixa_mes(r, m);
    end loop;
    update fixas set gerado_ate = alvo where id = r.id;
    if n > 0 then
      perform public.notificar(r.user_id, '[' || (select nome from escalas where id = r.escala_id) || '] Sua escala fixa contínua reservou '
        || n || ' plantão(ões) até ' || public.mes_txt(alvo) || '.');
    end if;
    tot := tot + n;
  end loop;
  return tot;
end $$;
grant execute on function public.estender_fixas(text) to authenticated;

-- Convites por e-mail: reserva o envio (no máximo 1 a cada 5 minutos por e-mail). Só a Edge Function usa.
create or replace function public.reservar_envio_convite(endereco text) returns boolean
language sql security definer set search_path = public as $$
  with x as (
    insert into convite_envios (email, tentativa_em) values (lower(trim(endereco)), now())
    on conflict (email) do update set tentativa_em = now()
      where convite_envios.tentativa_em is null or convite_envios.tentativa_em < now() - interval '5 minutes'
    returning 1)
  select exists (select 1 from x)
$$;

-- ---------------------------------------------------------------------
-- Avisos por e-mail e prazos de confirmação
-- ---------------------------------------------------------------------
create or replace function public.inicio_tz(d date, i time) returns timestamptz
language sql stable as $$ select (d + i) at time zone 'America/Fortaleza' $$;

create or replace function public.prazo_txt(t timestamptz) returns text
language sql stable as $$ select to_char(t at time zone 'America/Fortaleza', 'DD/MM "às" HH24:MI') $$;

create or replace function public.plantao_desc(p public.plantoes) returns text
language sql stable security definer set search_path = public as $$
  select public.fdata(p.data) || ' · ' || public.turno_txt(p.horas, p.periodo, p.inicio) || ' (' || (select nome from escalas where id = p.escala_id) || ')'
$$;

-- Põe um aviso na fila de e-mail (nunca inclua notas, pesos ou chances do sorteio)
create or replace function public.enfileirar_email(u uuid, a_assunto text, a_texto text, a_rota text default 'painel') returns void
language sql security definer set search_path = public as $$
  insert into email_fila (user_id, assunto, texto, rota)
  select p.id, a_assunto, a_texto, a_rota from profiles p where p.id = u and p.ativo
$$;

create or replace function public.email_gestores(e uuid, a_assunto text, a_texto text, a_rota text default 'solic') returns void
language sql security definer set search_path = public as $$
  insert into email_fila (user_id, assunto, texto, rota)
  select x.id, a_assunto, '[' || (select nome from escalas where id = e) || '] ' || a_texto, a_rota from (
    select g.user_id as id from escala_gestores g join profiles p on p.id = g.user_id where g.escala_id = e and p.ativo
    union
    select id from profiles where papel = 'admin' and ativo and not exists (
      select 1 from escala_gestores g join profiles p on p.id = g.user_id where g.escala_id = e and p.ativo)) x
$$;

-- Prazo de confirmação: nunca depois do início do plantão; reinicia lembrete/vencimento quando muda
create or replace function public.plantao_prazo() returns trigger
language plpgsql security definer set search_path = public as $$
declare ini timestamptz := public.inicio_tz(new.data, new.inicio);
begin
  if new.prazo is not null and new.prazo > ini then new.prazo := ini; end if;
  if tg_op = 'INSERT' or new.prazo is distinct from old.prazo or (new.status = 'a_confirmar' and old.status is distinct from 'a_confirmar') then
    new.vencido_em := null;
    -- prazo curto (até 24h): o aviso inicial já serve, não manda lembrete
    new.lembrete_em := case when new.prazo is not null and new.prazo - now() <= interval '24 hours' then now() end;
  end if;
  return new;
end $$;
drop trigger if exists plantao_prazo on public.plantoes;
create trigger plantao_prazo before insert or update on public.plantoes
  for each row execute function public.plantao_prazo();

-- E-mail: plantão contemplado na oferta ou alocação direta
create or replace function public.plantao_aviso() returns trigger
language plpgsql security definer set search_path = public as $$
declare d text := public.plantao_desc(new);
begin
  if new.status <> 'a_confirmar' or new.origem not in ('oferta', 'direta') then return null; end if;
  perform public.enfileirar_email(new.user_id,
    case when new.origem = 'oferta' then 'Resultado: você ficou com o plantão de ' else 'Novo plantão na sua escala: ' end || public.fdata(new.data),
    case when new.origem = 'oferta' then 'Você ficou com o plantão ' else 'O gestor colocou você diretamente no plantão ' end || d || '. ' ||
    case when new.prazo is not null then 'Confirme até ' || public.prazo_txt(new.prazo) || '.' else 'Confirme no app.' end,
    'meus');
  return null;
end $$;
drop trigger if exists plantao_aviso on public.plantoes;
create trigger plantao_aviso after insert on public.plantoes
  for each row execute function public.plantao_aviso();

-- E-mail: escala fixa proposta
create or replace function public.fixa_aviso() returns trigger
language plpgsql security definer set search_path = public as $$
declare nesc text := (select nome from escalas where id = new.escala_id);
begin
  if new.status <> 'pendente' then return null; end if;
  perform public.enfileirar_email(new.user_id, 'Escala fixa proposta: ' || nesc,
    coalesce(public.nome_de(new.por), 'O gestor') || ' propôs uma escala fixa para você em ' || nesc || ' (' ||
    case when new.continua then 'todo mês a partir de ' || public.mes_txt(new.mes) || ', até ser cancelada' else 'só ' || public.mes_txt(new.mes) end ||
    '). Aceite ou recuse em "Meus plantões".', 'meus');
  return null;
end $$;
drop trigger if exists fixa_aviso on public.fixas;
create trigger fixa_aviso after insert on public.fixas
  for each row execute function public.fixa_aviso();

-- E-mail: troca ou repasse proposto
create or replace function public.troca_aviso() returns trigger
language plpgsql security definer set search_path = public as $$
declare a plantoes; b plantoes;
begin
  if new.status <> 'pendente' then return null; end if;
  select * into a from plantoes where id = new.pa;
  select * into b from plantoes where id = new.pb;
  perform public.enfileirar_email(new.para,
    public.nome_de(new.de) || ' propôs ' || case when new.pb is null then 'um repasse' else 'uma troca' end || ' de plantão',
    public.nome_de(new.de) || case when new.pb is null then ' quer repassar para você o plantão ' || public.plantao_desc(a) || '.'
      else ' quer trocar o plantão ' || public.plantao_desc(a) || ' pelo seu ' || public.plantao_desc(b) || '.' end ||
    case when coalesce(new.msg, '') <> '' then ' Mensagem: "' || new.msg || '".' else '' end || ' Aceite ou recuse no app.', 'trocas');
  return null;
end $$;
drop trigger if exists troca_aviso on public.trocas;
create trigger troca_aviso after insert on public.trocas
  for each row execute function public.troca_aviso();

-- Ofertas publicadas: só aviso dentro do app (sem e-mail). Remove a versão anterior que mandava e-mail.
drop trigger if exists ofertas_aviso_ins on public.ofertas;
drop trigger if exists ofertas_aviso_upd on public.ofertas;
drop function if exists public.ofertas_aviso_ins();
drop function if exists public.ofertas_aviso_upd();
drop function if exists public.avisar_ofertas(uuid, int, int, date, date, timestamptz);
delete from public.email_fila where enviado_em is null and rota = 'ofertas' and assunto like 'Novos plantões ofertados%';

-- Lembrete 24h antes do prazo e aviso de prazo vencido (não libera a vaga sozinho)
create or replace function public.verificar_confirmacoes() returns int
language plpgsql security definer set search_path = public as $$
declare r plantoes; n int := 0; d text;
begin
  for r in select * from plantoes where status = 'a_confirmar' and lembrete_em is null and prazo > now()
             and prazo <= now() + interval '24 hours' for update skip locked loop
    update plantoes set lembrete_em = now() where id = r.id;
    d := public.plantao_desc(r);
    perform public.notificar(r.user_id, 'Lembrete: confirme o plantão ' || d || ' até ' || public.prazo_txt(r.prazo) || '.');
    perform public.enfileirar_email(r.user_id, 'Lembrete: confirme seu plantão de ' || public.fdata(r.data),
      'Falta confirmar o plantão ' || d || '. O prazo termina em ' || public.prazo_txt(r.prazo) || '.', 'meus');
    n := n + 1;
  end loop;
  for r in select * from plantoes where status = 'a_confirmar' and vencido_em is null and prazo <= now() for update skip locked loop
    update plantoes set vencido_em = now(), hist = hist || public.hist_item('Prazo de confirmação vencido') where id = r.id;
    d := public.plantao_desc(r);
    perform public.notificar(r.user_id, 'O prazo para confirmar ' || d || ' venceu. Confirme assim que puder ou fale com o gestor.');
    perform public.enfileirar_email(r.user_id, 'Prazo de confirmação vencido: ' || public.fdata(r.data),
      'O prazo para confirmar o plantão ' || d || ' venceu. Confirme assim que puder ou fale com o gestor; a vaga pode ser liberada.', 'meus');
    perform public.notificar_gestores(r.escala_id, public.nome_de(r.user_id) || ' não confirmou ' || public.fdata(r.data) || ' ' ||
      public.turno_txt(r.horas, r.periodo, r.inicio) || ' no prazo. Veja em Solicitações.');
    perform public.email_gestores(r.escala_id, 'Confirmação vencida: ' || public.nome_de(r.user_id) || ', ' || public.fdata(r.data),
      public.nome_de(r.user_id) || ' não confirmou o plantão ' || d || ' no prazo. Em Solicitações você pode liberar e reofertar a vaga.');
    n := n + 1;
  end loop;
  return n;
end $$;

-- Gestor libera um plantão com confirmação vencida e reoferta a vaga
create or replace function public.liberar_vencido(p uuid, reofertar boolean default true) returns void
language plpgsql security definer set search_path = public as $$
declare x plantoes; fecha timestamptz; ini timestamptz;
begin
  select * into x from plantoes where id = p for update;
  if x.id is null or not public.gestor_de(x.escala_id) then raise exception 'Sem permissão'; end if;
  if x.status <> 'a_confirmar' or x.prazo is null or x.prazo > now() then raise exception 'Este plantão não está com a confirmação vencida'; end if;
  ini := public.inicio_tz(x.data, x.inicio);
  update plantoes set status = 'devolvido', hist = hist || public.hist_item('Liberado por ' || public.nome_de(auth.uid()) || ': confirmação não feita no prazo') where id = p;
  perform public.notificar(x.user_id, 'O gestor liberou o plantão ' || public.plantao_desc(x) || ' porque a confirmação não foi feita no prazo.');
  if reofertar and ini > now() + interval '1 hour' then
    fecha := least(now() + make_interval(days => coalesce((public.cfg()->>'diasReoferta')::int, 2)), ini - interval '1 hour');
    insert into ofertas (escala_id, data, turno_id, inicio, horas, periodo, vagas, status, abre_em, fecha_em)
    values (x.escala_id, x.data, x.turno_id, x.inicio, x.horas, x.periodo, 1, 'aberta', now(), fecha);
    insert into notifs (user_id, texto)
      select p2.id, '[' || (select nome from escalas where id = x.escala_id) || '] Vaga reaberta: ' || public.fdata(x.data) || ' · ' || public.turno_txt(x.horas, x.periodo, x.inicio) || '.'
      from escala_grupo g join profiles p2 on p2.email = g.email where g.escala_id = x.escala_id and p2.id <> x.user_id and p2.ativo;
  end if;
  perform public.registrar('Plantão liberado por confirmação vencida: ' || public.nome_de(x.user_id) || ' ' || x.data);
end $$;

-- Ninguém avalia a si mesmo (nem administrador, nem gestor)
create or replace function public.avaliacao_guarda() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    if new.user_id = auth.uid() then raise exception 'AUTOAVALIACAO: ninguém pode avaliar a si mesmo'; end if;
    new.por := auth.uid();
  end if;
  if new.por is not null and new.por = new.user_id then raise exception 'AUTOAVALIACAO: ninguém pode avaliar a si mesmo'; end if;
  return new;
end $$;
drop trigger if exists avaliacao_guarda on public.avaliacoes;
create trigger avaliacao_guarda before insert or update on public.avaliacoes
  for each row execute function public.avaliacao_guarda();

-- Usadas só pela Edge Function enviar-avisos (com a chave de serviço)
create or replace function public.pegar_avisos(espera_s int default 120, limite int default 50)
returns table (id bigint, user_id uuid, email text, nome text, assunto text, texto text, rota text, criado_em timestamptz)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  return query
  with prontos as (
    select f.user_id from email_fila f
    where f.enviado_em is null and f.tentativas < 5 and (f.lock_em is null or f.lock_em < now() - interval '10 minutes')
    group by f.user_id having min(f.criado_em) <= now() - make_interval(secs => espera_s) limit limite),
  pegos as (
    update email_fila f set lock_em = now() from prontos pr
    where f.user_id = pr.user_id and f.enviado_em is null and f.tentativas < 5
      and (f.lock_em is null or f.lock_em < now() - interval '10 minutes')
    returning f.id, f.user_id, f.assunto, f.texto, f.rota, f.criado_em)
  select g.id, g.user_id, p.email, p.nome, g.assunto, g.texto, g.rota, g.criado_em
  from pegos g join profiles p on p.id = g.user_id order by g.user_id, g.criado_em;
end $$;

create or replace function public.marcar_avisos(ids bigint[], ok boolean, msg text default null) returns void
language sql security definer set search_path = public as $$
  update email_fila set enviado_em = case when ok then now() end, lock_em = null,
    tentativas = tentativas + case when ok then 0 else 1 end, erro = case when ok then null else left(msg, 300) end
  where id = any(ids)
$$;

-- Chamada pelo agendamento (pg_cron + pg_net) a cada 2 minutos
create or replace function public.disparar_avisos() returns void
language plpgsql security definer set search_path = public as $$
declare s sistema;
begin
  select * into s from sistema where id = 1;
  if coalesce(s.funcoes_url, '') = '' then return; end if;
  if not exists (select 1 from email_fila where enviado_em is null and tentativas < 5 and criado_em <= now() - interval '2 minutes') then return; end if;
  perform net.http_post(url := rtrim(s.funcoes_url, '/') || '/enviar-avisos',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-avisos-token', s.avisos_token),
    body := '{}'::jsonb, timeout_milliseconds := 60000);
end $$;

-- Encerra todas as ofertas com prazo vencido (rodado a cada minuto e sempre que alguém abre o app)
create or replace function public.processar_vencidas() returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select id from ofertas where status = 'aberta' and fecha_em <= now() order by fecha_em loop
    perform public.encerrar_oferta(r.id); n := n + 1;
  end loop;
  perform public.estender_fixas();
  perform public.verificar_confirmacoes();
  delete from email_fila where enviado_em < now() - interval '30 days';
  return n;
end $$;

-- ---------------------------------------------------------------------
-- Segurança por linha (RLS): cada perfil só vê o que pode
-- ---------------------------------------------------------------------
alter table public.config enable row level security;
alter table public.profiles enable row level security;
alter table public.user_prefs enable row level security;
alter table public.convites enable row level security;
alter table public.escalas enable row level security;
alter table public.escala_gestores enable row level security;
alter table public.escala_grupo enable row level security;
alter table public.ofertas enable row level security;
alter table public.candidaturas enable row level security;
alter table public.sorteios enable row level security;
alter table public.fixas enable row level security;
alter table public.plantoes enable row level security;
alter table public.trocas enable row level security;
alter table public.avaliacoes enable row level security;
alter table public.notifs enable row level security;
alter table public.logs enable row level security;
alter table public.convite_envios enable row level security;
alter table public.email_fila enable row level security;
alter table public.sistema enable row level security;

do $$ declare r record; begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public' loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

create policy ler on public.config for select to authenticated using (true);
create policy admin on public.config for update to authenticated using (public.e_admin()) with check (public.e_admin());

create policy ler on public.profiles for select to authenticated using (true);
create policy editar on public.profiles for update to authenticated using (id = auth.uid() or public.e_admin()) with check (id = auth.uid() or public.e_admin());

create policy proprio on public.user_prefs for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy admin on public.convites for all to authenticated using (public.e_admin()) with check (public.e_admin());

create policy ler on public.escalas for select to authenticated using (public.gestor_de(id) or public.membro_de(id));
create policy criar on public.escalas for insert to authenticated with check (public.e_admin());
create policy editar on public.escalas for update to authenticated using (public.gestor_de(id)) with check (public.gestor_de(id));
create policy apagar on public.escalas for delete to authenticated using (public.e_admin());

create policy ler on public.escala_gestores for select to authenticated using (true);
create policy admin on public.escala_gestores for all to authenticated using (public.e_admin()) with check (public.e_admin());

create policy ler on public.escala_grupo for select to authenticated using (public.gestor_de(escala_id) or public.membro_de(escala_id));
create policy gerir on public.escala_grupo for insert to authenticated with check (public.gestor_de(escala_id));
create policy remover on public.escala_grupo for delete to authenticated using (public.gestor_de(escala_id));

create policy ler on public.ofertas for select to authenticated using (public.gestor_de(escala_id) or (public.membro_de(escala_id) and status <> 'rascunho'));
create policy gerir on public.ofertas for all to authenticated using (public.gestor_de(escala_id)) with check (public.gestor_de(escala_id));

create policy ler on public.candidaturas for select to authenticated using (
  user_id = auth.uid() or public.gestor_de((select escala_id from public.ofertas where id = oferta_id)));

create policy ler on public.sorteios for select to authenticated using (
  public.gestor_de((select escala_id from public.ofertas where id = oferta_id)));

create policy ler on public.fixas for select to authenticated using (user_id = auth.uid() or public.gestor_de(escala_id));
create policy gerir on public.fixas for all to authenticated using (public.gestor_de(escala_id)) with check (public.gestor_de(escala_id));

create policy ler on public.plantoes for select to authenticated using (user_id = auth.uid() or public.gestor_de(escala_id) or public.membro_de(escala_id));
create policy gerir on public.plantoes for all to authenticated using (public.gestor_de(escala_id)) with check (public.gestor_de(escala_id));

create policy ler on public.trocas for select to authenticated using (de = auth.uid() or para = auth.uid() or public.gestor_de(escala_id));

create policy gestor on public.avaliacoes for all to authenticated using (public.gestor_de(escala_id)) with check (public.gestor_de(escala_id) and user_id <> auth.uid());

create policy proprio on public.notifs for select to authenticated using (user_id = auth.uid());
create policy marcar on public.notifs for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy enviar on public.notifs for insert to authenticated with check (public.meu_email() is not null);

create policy admin on public.logs for select to authenticated using (public.e_admin());
create policy registrar on public.logs for insert to authenticated with check (por = auth.uid());

create policy ler on public.convite_envios for select to authenticated using (
  public.e_admin() or exists (select 1 from public.escala_grupo g where g.email = convite_envios.email and public.gestor_de(g.escala_id)));

-- Funções internas não podem ser chamadas diretamente pelo app
revoke execute on function public.efetivar_troca(uuid) from public, anon, authenticated;
revoke execute on function public.validar_troca(uuid) from public, anon, authenticated;
revoke execute on function public.notificar(uuid, text) from public, anon, authenticated;
revoke execute on function public.notificar_gestores(uuid, text) from public, anon, authenticated;
revoke execute on function public.novo_usuario() from public, anon, authenticated;
revoke execute on function public.nota_de(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.gerar_fixa_mes(public.fixas, text) from public, anon, authenticated;
revoke execute on function public.reservar_envio_convite(text) from public, anon, authenticated;
revoke all on public.email_fila, public.sistema from anon, authenticated;
revoke execute on function public.enfileirar_email(uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.email_gestores(uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.verificar_confirmacoes() from public, anon, authenticated;
revoke execute on function public.pegar_avisos(int, int) from public, anon, authenticated;
revoke execute on function public.marcar_avisos(bigint[], boolean, text) from public, anon, authenticated;
revoke execute on function public.disparar_avisos() from public, anon, authenticated;
do $$ begin
  grant execute on function public.reservar_envio_convite(text) to service_role;
  grant all on public.convite_envios to service_role;
  grant all on public.email_fila, public.sistema to service_role;
  grant usage on sequence public.email_fila_id_seq to service_role;
  grant execute on function public.pegar_avisos(int, int) to service_role;
  grant execute on function public.marcar_avisos(bigint[], boolean, text) to service_role;
exception when undefined_object then raise notice 'papel service_role não existe (fora do Supabase)';
end $$;

-- ---------------------------------------------------------------------
-- Encerramento automático a cada minuto (pg_cron)
-- Se der erro aqui, ative "pg_cron" em Database → Extensions e rode só este trecho de novo.
-- Mesmo sem isso, as ofertas vencidas são encerradas quando alguém abre o app.
-- ---------------------------------------------------------------------
do $$ begin
  create extension if not exists pg_cron;
  perform cron.unschedule(jobid) from cron.job where jobname = 'processar-ofertas';
  perform cron.schedule('processar-ofertas', '* * * * *', 'select public.processar_vencidas()');
  perform cron.unschedule(jobid) from cron.job where jobname = 'enviar-avisos';
  perform cron.schedule('enviar-avisos', '*/2 * * * *', 'select public.disparar_avisos()');
exception when others then
  raise notice 'pg_cron indisponível (%). O app encerra as ofertas vencidas quando alguém o abre.', sqlerrm;
end $$;
