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
- **Site URL**: `https://srafro.github.io/userender/`
- **Redirect URLs**: adicione `https://srafro.github.io/userender/`

Em **Authentication → Sign In / Providers → Email**:
- **Confirm email**: deixe ligado (mais seguro) ou desligue durante o piloto, para ninguém travar esperando o e-mail.
- O e-mail gratuito do Supabase tem limite baixo (poucos e-mails por hora). Para uso com muita gente, configure um SMTP próprio em **Authentication → Emails → SMTP Settings**.

### 3. Ligar o app ao banco
Em **Project Settings → API**, copie a **Project URL** e a chave **anon public**. Cole as duas em [`config.js`](config.js).

A chave *anon* é pública por natureza. Quem protege os dados são as regras de segurança do banco (RLS), já incluídas no `schema.sql`. **Nunca** coloque a chave *service_role* nem a senha do banco aqui.

### 4. Publicar (GitHub Pages)
No repositório: **Settings → Pages → Source: Deploy from a branch → main / (root) → Save**. Em 1–2 minutos o app fica em `https://srafro.github.io/userender/`.

### 5. Primeiro acesso
1. Abra o link e clique em **Primeiro acesso**. O **primeiro cadastro vira administrador**.
2. Em **Configurações**, confira os turnos, os critérios de avaliação e o viés do sorteio.
3. Em **Usuários → Convidar**, cadastre o e-mail dos gestores.
4. Em **Escalas e grupos**, crie as escalas, escolha o gestor e adicione os e-mails dos plantonistas.
5. Envie o link do app para a equipe. Cada pessoa entra em **Primeiro acesso** com o e-mail convidado e cria a própria senha. Quem não foi convidado não consegue se cadastrar.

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

## Backup
O Supabase faz backup diário automático (plano gratuito: 7 dias). Em **Configurações → Copiar backup**, o administrador também pode copiar os dados em JSON.
