# Escalas de Plantão

App web para gerenciar escalas de plantão: ofertas com contagem regressiva, sorteio por nota quando há mais candidatos que vagas, trocas e repasses com aceite dos dois lados, devoluções justificadas, escalas fixas, avaliações trimestrais, calculadora de horas e ganhos, e exportação da escala em PDF (nome completo + registro de classe).

**Perfis:**
- **Administrador master**: o primeiro cadastro. Convida gestores e define os perfis.
- **Gestor de escala**: cria as ofertas, faz os sorteios, avalia a equipe e decide trocas e devoluções.
- **Plantonista**: se candidata, confirma, troca e devolve plantões. **Não vê** notas, avaliações, pesos nem chances do sorteio, apenas "Em sorteio" e o resultado.

---

## Instalação (uma vez só, ~15 minutos)

### 1. Banco de dados (Supabase, gratuito)
1. Entre em https://supabase.com e crie um projeto. Região: *South America (São Paulo)*.
2. No menu lateral, abra **SQL Editor → New query**.
3. Copie todo o conteúdo de [`supabase/schema.sql`](supabase/schema.sql), cole e clique em **Run**. Deve terminar sem erro.
4. (Recomendado) Em **Database → Extensions**, ative **pg_cron** e rode o `schema.sql` mais uma vez. Assim as ofertas encerram e o sorteio roda sozinhos no prazo, mesmo com o app fechado. Sem o pg_cron, isso acontece quando alguém abre o app.

### 2. Login por e-mail
Em **Authentication → URL Configuration**:
- **Site URL**: `https://userende.app/`
- **Redirect URLs**: adicione `https://userende.app/` e `https://userende.app/**`

Em **Authentication → Sign In / Providers → Email**:
- **Confirm email**: deixe ligado (mais seguro) ou desligue durante o piloto, para ninguém travar esperando o e-mail.
- O e-mail gratuito do Supabase tem limite baixo (poucos e-mails por hora). Para uso com muita gente, configure um SMTP próprio em **Authentication → Emails → SMTP Settings**.

### 3. Ligar o app ao banco
Em **Project Settings → API**, copie a **Project URL** e a chave **anon public**. Cole as duas em [`config.js`](config.js).

A chave *anon* é pública por natureza. Quem protege os dados são as regras de segurança do banco (RLS), já incluídas no `schema.sql`. **Nunca** coloque a chave *service_role* nem a senha do banco aqui.

### 4. Publicar (GitHub Pages)
No repositório: **Settings → Pages → Source: Deploy from a branch → main / (root) → Save**. O app fica em `https://userende.app/` (domínio próprio, definido no arquivo `CNAME`; não apague esse arquivo).

### 5. E-mail de convite (Edge Function `enviar-convite`)
Ao convidar alguém (em **Usuários** ou ao adicionar e-mails no grupo de uma escala), o app manda um e-mail com o botão **Criar minha conta**. A pessoa cai direto no **Primeiro acesso**, com o e-mail preenchido, e cria a própria senha. A conta só é criada nesse momento.

1. No Supabase: **Edge Functions → Deploy a new function → Via Editor**. Nome: `enviar-convite`. Cole todo o conteúdo de [`supabase/functions/enviar-convite/index.ts`](supabase/functions/enviar-convite/index.ts) e clique em **Deploy**. Deixe ligada a opção **Verify JWT**.
2. Em **Edge Functions → Secrets**, cadastre:

| Nome | Valor |
|---|---|
| `SMTP_HOST` | servidor SMTP do seu e-mail (ex.: `smtp.hostinger.com`, `smtp.gmail.com`) |
| `SMTP_PORT` | `465` (SSL; as portas 25 e 587 são bloqueadas nas Edge Functions) |
| `SMTP_USER` | e-mail que envia os convites |
| `SMTP_PASS` | senha desse e-mail (no Gmail, uma "senha de app") |
| `APP_URL` | `https://userende.app/` |
| `SMTP_FROM` | opcional: remetente, se diferente de `SMTP_USER` |

A senha fica só nos Secrets do Supabase, nunca no código. Se o e-mail falhar, o convite continua valendo: o app avisa e oferece **Reenviar e-mail** ou **Enviar pelo WhatsApp**. Cada e-mail pode receber no máximo um envio a cada 5 minutos.

### 6. Avisos por e-mail (Edge Function `enviar-avisos`)
Só recebe e-mail quem precisa agir:
- **Resultado das ofertas**: só para quem se candidatou. O contemplado recebe o prazo e o botão para confirmar; os outros recebem "não contemplado".
- **Alocação direta, troca ou repasse proposto e escala fixa proposta**: para o plantonista envolvido.
- **Lembrete 24h antes do prazo de confirmação**: para o plantonista.
- **Confirmação vencida**: para o plantonista e para o gestor, que decide se libera a vaga.

**Ofertas publicadas não geram e-mail**: o grupo recebe o aviso dentro do app. Logo depois de publicar, o gestor tem o botão **Avisar no WhatsApp**, com a mensagem pronta (escala, mês, vagas, prazo e link).

Avisos da mesma pessoa criados com poucos minutos de diferença vão num só e-mail. Por exemplo, se várias ofertas encerram juntas, cada candidato recebe um único e-mail com todos os resultados. Os e-mails nunca trazem notas, pesos ou chances do sorteio.

1. Em **Database → Extensions**, ative **pg_cron** e **pg_net**. Depois rode o `schema.sql` de novo.
2. Em **Edge Functions → Deploy a new function → Via Editor**, use o nome `enviar-avisos`, cole [`supabase/functions/enviar-avisos/index.ts`](supabase/functions/enviar-avisos/index.ts) e publique. **Desligue "Verify JWT"** nesta função: ela é protegida por uma senha interna que o banco envia sozinho.
3. Os secrets são os mesmos da `enviar-convite` (`SMTP_*` e `APP_URL`); não há nada novo para cadastrar.
4. No **SQL Editor**, rode uma vez:
   ```sql
   update public.sistema set funcoes_url = 'https://rmtgyeijtwltvthcdnyo.supabase.co/functions/v1' where id = 1;
   ```
   A partir daí, o banco chama a função a cada 2 minutos.

### 7. Primeiro acesso
1. Abra o link e clique em **Primeiro acesso**. O **primeiro cadastro vira administrador**.
2. Em **Configurações**, confira os turnos, os critérios de avaliação e o viés do sorteio.
3. Em **Usuários → Convidar**, cadastre o e-mail dos gestores.
4. Em **Escalas e grupos**, crie as escalas, escolha o gestor e adicione os e-mails dos plantonistas.
5. Os convidados recebem o e-mail de convite. Se não chegar, use **Enviar pelo WhatsApp**. Quem não foi convidado não consegue se cadastrar.

---

## Como funciona no dia a dia
- **Escala**: criada uma vez (nome, setor, turnos, gestor e grupo) e vale para todos os meses.
- **Ofertas**: o gestor gera e publica a cada mês em **Ofertar plantões**. A tela já vem preenchida com as vagas e os dias usados da última vez.
- **Escala fixa contínua**: o plantonista aceita uma vez e os meses seguintes são reservados sozinhos (sempre 2 meses à frente), até o gestor cancelar. As datas reservadas já saem descontadas das vagas ofertadas. Também existe a opção "Só este mês".
- **Confirmação**: o prazo nunca passa do início do plantão. Em **Meus plantões** aparece no topo tudo o que falta confirmar, de qualquer mês. Se o prazo vencer, o plantonista e o gestor são avisados, e a vaga aparece em destaque em **Solicitações** com o botão **Liberar e reofertar**. Nada é liberado sozinho.
- **Avaliações**: ninguém avalia a si mesmo, nem administrador nem gestor. O banco também bloqueia.
- **Menu**: quem é gestor ou administrador e também está no grupo de uma escala alterna entre **Gestão** e **Meus plantões** no topo. No celular, tudo fica no botão **Menu**.
- **Valor do plantão**: cada plantonista informa quanto recebe por plantão em cada escala (na primeira vez que confirma ou se candidata, ou na **Calculadora**). O valor fica gravado para os próximos meses e **só ele vê**, nem gestor nem administrador.

---

## Como funciona o sorteio
Quando uma oferta encerra com mais candidatos que vagas, cada candidato recebe um peso:

`e^(viés × (nota − 5) / 5)`

O sorteio ponderado escolhe os contemplados usando esses pesos. Antes, são excluídos quem está inativo, quem saiu do grupo e quem tem conflito de horário. A nota é a da avaliação trimestral mais recente; quem nunca foi avaliado recebe a nota padrão. O sorteio roda no servidor e fica registrado. Só gestores e o administrador veem a lista, os pesos e as chances.

## Arquivos
| Arquivo | O que é |
|---|---|
| `index.html`, `app.js`, `style.css` | o aplicativo |
| `config.js` | endereço e chave pública do Supabase |
| `supabase/schema.sql` | tabelas, regras de segurança e funções (sorteio, trocas, devoluções…) |
| `supabase/functions/enviar-convite/index.ts` | Edge Function que envia o e-mail de convite |
| `supabase/functions/enviar-avisos/index.ts` | Edge Function que envia os avisos por e-mail |
| `CNAME` | domínio `userende.app` (criado pelo GitHub — não apagar) |

## Backup
O Supabase faz backup diário automático (plano gratuito: 7 dias). Em **Configurações → Copiar backup**, o administrador também pode copiar os dados em JSON.
