# Plano: trocar HTTPS por HTTP

Situação: **troca concluída e testada em 18/12/2026** (seção 0). Falta só o passo H (desligar o 443 em **18/01/2027**) e atualizar a documentação (seção 2.5).

## 0. Resultado (18/12/2026)

A troca de HTTPS por HTTP foi feita **na sexta, 18/12/2026**, numa janela sem ninguém usando o sistema, e testada pelo Willian: **login, botões de copiar, download dos scripts de coleta e a página de aviso no 443** funcionaram.

**Mudança de cronograma (Willian, 18/12):** como o HSTS não vale para endereço IP (confirmado: "Not found" para `192.168.1.192` em `chrome://net-internals/#hsts`), a espera de ~7 dias da etapa 0 foi dispensada. A etapa 0 (HSTS `max-age=0`) e a troca foram feitas **na mesma janela**.

| Passo | Resultado |
|---|---|
| C. Backups | `/etc/caddy/Caddyfile.bak-20261218`, `/etc/netmanager/back.env.bak-20261218`, `/etc/netmanager/front.env.bak-20261218` |
| 0. HSTS | Linha 10 do Caddyfile trocada para `max-age=0`; `caddy validate` e `reload` ok; `curl -skI` mostrou `strict-transport-security: max-age=0`. Cópia **`/etc/caddy/Caddyfile.bak-etapa0`** (Caddyfile com HTTPS e HSTS zerado), **criada pelo Willian antes do E3 e existente no servidor**: é o ponto de volta do desfazer |
| D. Back | `BETTER_AUTH_URL` e `FRONTEND_URL` em `http://192.168.1.192`; `CORS_ORIGINS=http://192.168.1.192,https://192.168.1.192`; `netmanager-back` reiniciado; login em janela anônima por HTTPS funcionou |
| E. Front e Caddy | `NEXT_PUBLIC_API_URL=http://192.168.1.192` e `sudo netmanager-deploy` (build do front e reinício dos serviços); Caddyfile novo com site `http://192.168.1.192` (sem HSTS) e bloco `https://192.168.1.192` com `max-age=0`, `Cache-Control: no-store` e **página de aviso (opção A)**, sem redirecionar |
| F. Testes | Login, copiar (AnyDesk e MAC), download dos scripts e página de aviso no 443: ok |

Combinado e aceito: o 443 fica só com a página de aviso até **18/01/2027** (segunda-feira; passo H).

**Desfazer a troca (ordem inversa)**, voltando para HTTPS **com o HSTS zerado** (nunca para o `max-age=31536000`): ver o passo G.

## 1. Decisão

Willian (18/12/2026): o sistema é interno de TI e passa de HTTPS para HTTP.

**Custo aceito:** a senha do login, o cookie de sessão e todos os dados passam a trafegar sem cifra na rede interna.
Quem estiver na mesma rede (ou fizer ARP spoofing) consegue ler e roubar a sessão. O cookie continua
`HttpOnly` e `SameSite=Lax`, mas perde o `Secure`. Isso é uma decisão de risco, não um erro técnico; fica registrada aqui.

Legenda: **[CONFERIDO]** = visto no código dos dois repositórios; **[NÃO CONFERIDO]** = depende do servidor
de produção, que não está nesta máquina (não há `/etc/caddy`, `caddy` nem `netmanager-deploy` aqui). Os comandos
de leitura para conferir estão na seção 6.

## 2. Tudo o que depende de HTTPS

### 2.1 Back (`sysip-backend-2.0`)

| O quê | Onde | Efeito ao ir para HTTP |
|---|---|---|
| `BETTER_AUTH_URL` | `.env`; `src/lib/auth.ts` (`baseURL`) | **O ponto crítico.** Com `https://`, o Better Auth grava o cookie `__Secure-better-auth.session_token` com o atributo `Secure`; com `http://`, grava `better-auth.session_token` sem `Secure`. Se o site passar a HTTP e o `BETTER_AUTH_URL` continuar `https://`, o navegador **rejeita o cookie**: o login responde 200, nada fica gravado e o painel volta para `/login` (mesma armadilha do M17). [CONFERIDO] |
| `CORS_ORIGINS` | `.env`; `src/config/env.ts`, `plugins/cors.ts`, `lib/auth.ts` (`trustedOrigins`) | Uma lista só alimenta o CORS e a checagem de origem do Better Auth. Origem é esquema + host + porta: `https://x` e `http://x` são diferentes. Sem a origem `http://...`, o login dá 403 "Invalid origin" e o CORS bloqueia as chamadas. [CONFERIDO] |
| `FRONTEND_URL` | `.env`; `services/user.service.ts` (linhas 220 e 438) | Monta o link do e-mail de convite (`/accept-invite?token=`) e o `callbackURL` da redefinição de senha. Precisa ser `http://`. **E-mails já enviados** têm link `https://`: só funcionam se o 443 continuar respondendo (seção 4). [CONFERIDO] |
| `TRUST_PROXY=true`, `HOST=127.0.0.1` | `.env`; `config/env.ts` | Não dependem do esquema. Seguem como estão (o proxy continua na frente). [CONFERIDO] |
| Código | `src/lib/auth.ts` | **Não precisa mudar.** `cookiePrefix: "better-auth"` e nenhuma opção `useSecureCookies`: o esquema vem do `BETTER_AUTH_URL`. [CONFERIDO] |
| Testes | `src/test/test-env.ts` | Já usam `http://localhost:3005`. Nada a mudar. [CONFERIDO] |

### 2.2 Front (`gestao-de-ativos-front`)

| O quê | Onde | Efeito ao ir para HTTP |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `.env`/`.env.production`; `lib/auth-client.ts`, `lib/server-api.ts`, `proxy.ts`, `lib/avatar.ts` | Variável `NEXT_PUBLIC_` é **embutida no build**: mudar o `.env` sem refazer o `next build` não tem efeito. Se for um endereço absoluto `https://...`, o navegador numa página HTTP até aceita, mas o login (feito direto do navegador para `/api/auth/...`) iria para o endereço antigo. Também monta a URL das fotos de perfil. [CONFERIDO no código; valor de produção NÃO CONFERIDO] |
| Nome do cookie | `lib/session-cookie.ts` | Já aceita os dois nomes (`__Secure-better-auth.session_token` e `better-auth.session_token`, item A8). **Não precisa mudar.** Atenção: procura o `__Secure-` primeiro; como o navegador não envia cookie `Secure` por HTTP, só o novo chega. [CONFERIDO] |
| **`navigator.clipboard.writeText`** | 9 arquivos: `computer-hardware-card`, `computer-row-item` (AnyDesk), `camera-row-item`, `camera-hardware-card`, `access-point-hardware-card`, `switch-hardware-card` (MAC), `printer-row-item`, `printer-hardware-card`, `audit-log-details-modal` (JSON) | **Quebra em HTTP.** A API de área de transferência só existe em contexto seguro (HTTPS ou `localhost`); em `http://10.x.x.x`, `navigator.clipboard` é `undefined` e o clique lança erro (nenhum "copiado!" e nada copiado). É o único item que exige **código** nesta troca. [CONFERIDO] |
| Cookie lido no servidor | `proxy.ts`, `server-api.ts` | Só repassam o cookie recebido. Nada a mudar. [CONFERIDO] |
| Server Actions | `next.config.ts` | Sem `allowedOrigins`: o Next compara `Origin` com `Host`/`X-Forwarded-Host`. Funciona se o proxy repassar o `Host` (o `reverse_proxy` do Caddy já repassa). Conferir após a troca. [NÃO CONFERIDO] |
| Links fixos | `camera-row-item.tsx` (`http://${ip}`) | Já é HTTP. Sem mudança. [CONFERIDO] |
| `ALLOWED_DEV_ORIGINS` | `next.config.ts` | Só dev. Sem mudança. [CONFERIDO] |

### 2.3 Scripts de coleta e página de ajuda

- O script (`coleta-netmanager.ps1`, `coletar.cmd`) **não tem URL do servidor**: gera JSON local e copia para a área de transferência
  do Windows (`Set-Clipboard`, do PowerShell, não do navegador). Não depende de HTTPS. [CONFERIDO]
- O diálogo "Importar coleta" usa colar (Ctrl+V) e escolher arquivo, que funcionam em HTTP. [CONFERIDO]
- **Download dos scripts por HTTP:** Chrome e Edge avisam ou bloqueiam download "inseguro" de alguns tipos de arquivo quando a página é HTTP.
  Pode atingir `coletar.cmd`/`.ps1`. [NÃO CONFERIDO: testar o download em Chrome e Edge depois da troca; se bloquear, o técnico usa
  "Manter" no aviso e a página de ajuda ganha uma linha explicando.]

### 2.4 Servidor

| O quê | Efeito ao ir para HTTP | Estado |
|---|---|---|
| **Caddyfile** | O bloco hoje é HTTPS (endereço com TLS, talvez `tls internal`). Para servir HTTP puro, o endereço precisa ser `http://...` (isso desliga o HTTPS automático e o redirecionamento 80→443 do Caddy). O `reverse_proxy` de `/api` para o back e do resto para o Next continua igual. | [NÃO CONFERIDO] |
| **HSTS (`Strict-Transport-Security: max-age=31536000`)** | **[CONFERIDO no Caddyfile, 18/12/2026]** O servidor manda HSTS de 1 ano. Navegador que já abriu o site por HTTPS recusa HTTP até o prazo acabar, e um 443 que redireciona para HTTP viraria laço (`ERR_TOO_MANY_REDIRECTS`). **Ressalva:** a RFC 6797 (8.1.1) manda o navegador **não registrar HSTS quando o host é um endereço IP**; como o site é aberto por `192.168.1.192`, é provável que o HSTS nunca tenha valido nos navegadores da organização. **[CONFIRMADO pelo Willian, 18/12/2026: no Chrome, `chrome://net-internals/#hsts`, consulta de `192.168.1.192` deu "Not found"; isto confirma a leitura da RFC 6797.]** A etapa 0 **fica mantida como precaução**: é barata e cobre quem abriu o site por um nome (DNS ou `hosts`) que aponte para o IP, ou outro navegador. | Etapa 0 |
| **Redirecionamento 80→443 em cache (308)** | O Caddy redireciona 80→443 com **308 (permanente)** e o navegador guarda isso **mesmo sem HSTS e mesmo com IP**: quem abriu `http://192.168.1.192/` antes é mandado direto para `https://` sem consultar o servidor. Com um 443 que redireciona para HTTP, o navegador alterna entre os dois e dá `ERR_TOO_MANY_REDIRECTS`. Só limpar o cache do navegador resolve. É o risco real do passo E. | [NÃO VERIFICADO em navegador] |
| Favoritos e atalhos `https://` | Se o 443 parar de responder, quem tem o endereço antigo vê "não foi possível conectar". | Tratado na seção 4 |
| Firewall | A porta 80 precisa estar liberada para a rede interna (hoje só a 443 pode estar). | [NÃO CONFERIDO] |
| `netmanager-deploy` | Provavelmente faz `git pull`, build e restart. Confirmar se lê o `.env` do front antes do build (por causa do `NEXT_PUBLIC_API_URL`). | [NÃO CONFERIDO] |

### 2.5 Documentação a atualizar (depois do ok)

- `docs/problemas-encontrados.md`: resposta de 28/10/2026 no M6 ("proxy com HTTPS"), a seção "Produção (antes de publicar)" e M17/A8.
- `docs/variaveis-de-ambiente.md`: `NEXT_PUBLIC_API_URL`, `BETTER_AUTH_URL`, `CORS_ORIGINS`, `FRONTEND_URL` (exemplos `http://`).
- `CLAUDE.md` (front e back): linha de "Produção" com `CORS_ORIGINS` HTTPS.
- `.env.example` do back e comentários de `lib/session-cookie.ts` e `config/env.ts` (os exemplos `https://netmanager.local`).
- `docs/plano-coleta-computadores.md` e `docs/plano-inventario-monitoramento.md`: a pendência "HTTP × HTTPS" passa a "decidido".

## 3. O que muda em cada lugar

| Onde | Mudança |
|---|---|
| **Servidor: Caddyfile** | Site em `http://...`; `reverse_proxy` igual. Opcional e transitório: bloco `https://...` que só faz `redir http://... 302`. |
| **Servidor: `.env` do back** | `BETTER_AUTH_URL=http://<endereço>`, `FRONTEND_URL=http://<endereço>`, `CORS_ORIGINS` com `http://<endereço>` (no começo, junto da origem `https://` durante a transição). |
| **Servidor: `.env` do front** | `NEXT_PUBLIC_API_URL=http://<endereço>` (ou o endereço que hoje aponta para o proxy, só com o esquema trocado) + **novo `next build`**. |
| **Repositório do back** | Nenhuma linha de código. Só `.env.example` e comentários (PR de documentação). |
| **Repositório do front** | Um helper `copyToClipboard` (usa `navigator.clipboard` quando existe e cai para `document.execCommand("copy")` com um `textarea` oculto em HTTP), usado nos 9 arquivos acima, com teste. Mais a documentação da seção 2.5. |

## 4. Ordem segura (para não derrubar o login)

Princípio: **cookie sem `Secure` funciona em HTTPS e em HTTP; cookie com `Secure` só em HTTPS.** Por isso o back vai para `http://`
antes do proxy, nunca depois. E a janela é curta, em horário calmo, com a sessão de um SUPERADM aberta e uma janela anônima para testar.

0. **Etapa 0, dias antes da troca: tirar o HSTS** (`max-age=0`, seção 8, etapa 0) e **manter HTTPS por ~7 dias** para os navegadores receberem a ordem de esquecer o HSTS.
   Só depois disso começa a troca. Sem esperar, o 443 redirecionando para HTTP pode virar laço.
   Cronograma **executado**: etapa 0 e troca na mesma janela, sexta 18/12/2026 (a espera de ~7 dias foi dispensada, porque o HSTS não vale para IP); desligar o 443 em 18/01/2027.
1. **Front, código (PR próprio, deploy normal):** `copyToClipboard` nos 9 pontos. Funciona em HTTPS e HTTP; pode ir antes da troca e ser
   verificado em produção ainda com HTTPS. Sem risco para o login.
2. **Back `.env`:** `CORS_ORIGINS=http://<endereço>,https://<endereço>,...`, `FRONTEND_URL=http://<endereço>`, `BETTER_AUTH_URL=http://<endereço>`.
   Reiniciar o back (`.env` só é lido no início). Com o site ainda em HTTPS, o cookie passa a ser o sem `Secure` e sem o prefixo: **funciona**
   em HTTPS. Efeito conhecido: todos os usuários precisam entrar de novo uma vez (o nome do cookie mudou).
   Testar: login em `https://` (deve funcionar).
3. **Front `.env`:** `NEXT_PUBLIC_API_URL=http://...`, depois build e restart (`sudo netmanager-deploy`, se ele reconstruir). Testar em `https://`.
   Se `NEXT_PUBLIC_API_URL` for um endereço diferente do da página, a chamada de login de uma página HTTPS para HTTP é bloqueada
   (conteúdo misto); por isso este passo e o 4 ficam juntos, na mesma janela.
4. **Caddy:** trocar o endereço do site para `http://...`; validar (`caddy validate --config <Caddyfile>`) e recarregar (`systemctl reload caddy`,
   sem derrubar conexões). Liberar a porta 80 no firewall, se estiver fechada.
5. **Testar em janela anônima, por `http://`:** login, painel, uma tela com foto de perfil, um clique em "copiar" (AnyDesk/MAC), "Importar coleta",
   download de `coletar.cmd`, convite e redefinição de senha (link do e-mail), logout.
6. **Transição do 443 (30 dias):** manter um bloco `https://...` com certificado. **Revisto à luz do HSTS e do 308 em cache (ver o passo E):**
   a opção recomendada é o 443 responder uma **página de aviso com o link para `http://`** (200, sem redirecionar), porque o redirecionamento 302 de
   443 para 80 vira laço para quem guardou o 308 de 80 para 443. O redirecionamento 302 que o Willian pediu fica como alternativa (opção B) e só se
   confirmado em um navegador que já usou o site. Passado o prazo, remover o bloco e o certificado.
7. **Depois:** atualizar a documentação (2.5), tirar `https://` do `CORS_ORIGINS` quando o 443 for desligado.

**Não inverter 2 e 4:** com `BETTER_AUTH_URL=https` e site em HTTP, ninguém consegue entrar.

## 5. Como desfazer

Cada passo tem volta, e a ordem é a **inversa**:

- **Falhou no passo 5 (login não fixa, tela volta para `/login`, 403 "Invalid origin", erro no copiar):**
  1. Restaurar o Caddyfile do backup e `systemctl reload caddy` (HTTPS de volta).
  2. Restaurar o `.env` do back (`BETTER_AUTH_URL=https://...`) e reiniciar o back.
  3. Restaurar o `.env` do front e refazer o build (`sudo netmanager-deploy`).
  Fazer nessa ordem; reverter o back antes do Caddy deixaria o site HTTP com cookie `Secure` (login em laço).
- **Só o front com problema (copiar, imagens):** reverter só o PR do front e redeployar; não mexe em login.
- **Navegador preso em HTTPS (308 em cache):** abrir `chrome://net-internals/#hsts` (apagar o domínio) e limpar o cache, ou testar em janela anônima. Se
  o HSTS ainda não foi zerado (etapa 0), o usuário continua forçado a HTTPS até o `max-age` acabar; por isso a etapa 0 vem antes da troca.
- Os backups `*.bak-AAAAMMDD` ficam no servidor até a troca estar estável por uma semana.

## 6. Conferências antes de começar (só leitura, no servidor)

```bash
# Caddy: endereço do site, TLS e cabeçalhos
sudo cat /etc/caddy/Caddyfile
grep -n -i "strict-transport\|tls\|redir" /etc/caddy/Caddyfile

# Variáveis de URL do back e do front (sem mostrar segredos)
grep -nE '^(BETTER_AUTH_URL|CORS_ORIGINS|FRONTEND_URL|TRUST_PROXY|HOST|NODE_ENV)=' <pasta-do-back>/.env
grep -nE '^NEXT_PUBLIC_API_URL=' <pasta-do-front>/.env*

# O que o deploy faz (para saber se refaz o build do front)
sudo cat "$(command -v netmanager-deploy)"

# Resposta atual: cabeçalhos e cookie do login
curl -sI http://<endereço>/ | head -5
curl -sI https://<endereço>/ | grep -i "strict-transport"
sudo ss -ltnp | grep -E ':(80|443|3000|3005)\b'
sudo ufw status 2>/dev/null || sudo iptables -L -n | head -20
```

## 7. Respostas do Willian (18/12/2026)

1. **Endereço:** o IP direto, **`http://192.168.1.192`** (porta 80). É a origem que entra em `CORS_ORIGINS`, `BETTER_AUTH_URL`,
   `FRONTEND_URL` e `NEXT_PUBLIC_API_URL`.
2. **Transição do 443:** manter por **30 dias** redirecionando de HTTPS para HTTP (302). *(Revisto em 18/12 depois da leitura do servidor: ver a revisão no passo E; a opção A, página de aviso sem redirecionar, é a recomendada por causa do HSTS e do 308 em cache. Decisão do Willian: **opção A**.)* **Data para desligar o 443 = data da troca + 30 dias.**
   Troca feita em 18/12/2026 → **desligar o 443 em 18/01/2027**.
3. **Copiar para a área de transferência:** sim, `copyToClipboard` com fallback, num PR do front **antes** da troca (branch `feat/copiar-sem-https`).
4. **Janela:** depois das 18h num dia de semana. Feita na sexta, 18/12/2026, sem ninguém usando o sistema.

Cuidado com o redirecionamento 443 → 80 **com IP**: o certificado do 443 é de uma CA interna do Caddy (ou de outro tipo, a conferir na seção 6).
Quem ainda não confia nele vê o aviso de certificado **antes** do redirecionamento; o redirecionamento só ajuda quem já aceitava o aviso. Os links de
e-mails já enviados passam por isso. Fica registrado como limite aceito.

## 8. Passo a passo no servidor (comandos prontos)

Substitua `<BACK>` e `<FRONT>` pelas pastas reais (a seção 6 mostra
onde estão) e rode **na ordem**. Os blocos A e B só leem; **nada é alterado antes do bloco C**.

### A. Leitura (sem efeito)

```bash
sudo cat /etc/caddy/Caddyfile
sudo grep -n -i "strict-transport\|tls\|redir\|header" /etc/caddy/Caddyfile
sudo systemctl status caddy --no-pager | head -8
curl -sI https://192.168.1.192/ -k | head -12
curl -sI http://192.168.1.192/ | head -8
sudo ss -ltnp | grep -E ':(80|443|3000|3005)\b'
sudo ufw status 2>/dev/null; sudo iptables -L INPUT -n 2>/dev/null | head -15
```

### B. Leitura dos `.env` e do deploy (sem mostrar segredos)

```bash
grep -nE '^(BETTER_AUTH_URL|CORS_ORIGINS|FRONTEND_URL|TRUST_PROXY|HOST|NODE_ENV|ENABLE_API_DOCS)=' <BACK>/.env
grep -nE '^NEXT_PUBLIC_API_URL=' <FRONT>/.env*
sudo cat "$(command -v netmanager-deploy)"
systemctl list-units --type=service --no-pager | grep -i -E 'netmanager|sysip|caddy'
```

Parar aqui e conferir: (a) há `Strict-Transport-Security`? Se houver, ver a nota no bloco E; (b) o `NEXT_PUBLIC_API_URL` é `https://192.168.1.192`
(mesma origem) ou tem porta; (c) o `netmanager-deploy` refaz o `next build`.

### Achados da leitura (18/12/2026)

- Os env ficam em **`/etc/netmanager/back.env`** e **`/etc/netmanager/front.env`**; o `netmanager-deploy` faz o `pnpm build` do front lendo o `front.env`.
- Back: `NODE_ENV=production`, `HOST=127.0.0.1`, `CORS_ORIGINS=https://192.168.1.192`, `BETTER_AUTH_URL=https://192.168.1.192`,
  `FRONTEND_URL=https://192.168.1.192`, `TRUST_PROXY=true`, `ENABLE_API_DOCS=false`.
- Front: `NEXT_PUBLIC_API_URL=https://192.168.1.192` (mesma origem do proxy, sem porta; basta trocar o esquema).
- Caddyfile: `Strict-Transport-Security "max-age=31536000"` (1 ano).
- Serviços (conferido pelo Willian com `systemctl list-units`): **`netmanager-back`** e **`netmanager-front`**.

### Etapa 0. Tirar o HSTS (dias antes da troca; o site continua em HTTPS)

Objetivo: o navegador só obedece `max-age=0` se recebê-lo **por HTTPS**. Então o HSTS é zerado agora, com o site ainda em HTTPS, e fica assim por ~7 dias
(quem usa o sistema todo dia atualiza antes; quem não abre o site nesse período continua com o HSTS antigo e precisa da limpeza manual, abaixo).

```bash
# 0.1 backup do Caddyfile
D=$(date +%Y%m%d)
sudo cp -a /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak-$D

# 0.2 conferir a linha atual e trocar só o valor do max-age
sudo grep -n -i "strict-transport" /etc/caddy/Caddyfile
sudo sed -i 's/Strict-Transport-Security "max-age=31536000"/Strict-Transport-Security "max-age=0"/' /etc/caddy/Caddyfile
sudo grep -n -i "strict-transport" /etc/caddy/Caddyfile     # deve mostrar max-age=0

# 0.3 validar e recarregar (sem derrubar conexões)
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo systemctl reload caddy

# 0.4 conferir o que o servidor manda agora
curl -skI https://192.168.1.192/ | grep -i strict-transport      # esperado: max-age=0
```

Se a linha do Caddyfile tiver outra forma (por exemplo `includeSubDomains` ou `preload`), o `sed` não casa: o `grep` do 0.2 mostra isso; nesse caso editar a mão
com `sudo nano /etc/caddy/Caddyfile`, deixando só `Strict-Transport-Security "max-age=0"`. Ver também se o `header` aparece em mais de um bloco de site.

**Espera de ~7 dias: dispensada em 18/12/2026.** O HSTS não vale para endereço IP (confirmado), então a etapa 0 e a troca foram feitas na mesma janela. A espera só faria falta se o site fosse aberto por um nome (DNS).

**Limpeza à mão num navegador que continue forçando HTTPS** (depois dos 7 dias, ou para testar):

1. Chrome: abrir `chrome://net-internals/#hsts` (Edge: `edge://net-internals/#hsts`).
2. Em **Query HSTS/PKP domain**, digitar `192.168.1.192` e clicar em Query: "Not found" = não há HSTS (esperado para IP); se mostrar dados, seguir.
3. Em **Delete domain security policies**, digitar `192.168.1.192` e clicar em Delete. Conferir de novo no Query.
4. Limpar o cache do site: `Ctrl+Shift+Del` > "Imagens e arquivos armazenados em cache" (isto também apaga o redirecionamento 308 de 80 para 443 guardado). Alternativa: janela anônima.
5. Firefox: não tem essa tela; Histórico > Mostrar todo o histórico > clicar com o botão direito no site > "Esquecer este site".

### C. Backups (antes de alterar os env; já feito o do Caddyfile na etapa 0)

```bash
D=$(date +%Y%m%d)
sudo cp -a /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak-troca-$D
sudo cp -a /etc/netmanager/back.env  /etc/netmanager/back.env.bak-$D
sudo cp -a /etc/netmanager/front.env /etc/netmanager/front.env.bak-$D
ls -l /etc/caddy/Caddyfile.bak-troca-$D /etc/netmanager/*.bak-$D
```

### D. Back (com o site ainda em HTTPS: funciona nos dois)

```bash
sudo sed -i \
  -e 's#^BETTER_AUTH_URL=.*#BETTER_AUTH_URL=http://192.168.1.192#' \
  -e 's#^FRONTEND_URL=.*#FRONTEND_URL=http://192.168.1.192#' \
  -e 's#^CORS_ORIGINS=.*#CORS_ORIGINS=http://192.168.1.192,https://192.168.1.192#' \
  /etc/netmanager/back.env
sudo grep -nE '^(BETTER_AUTH_URL|FRONTEND_URL|CORS_ORIGINS)=' /etc/netmanager/back.env
sudo systemctl restart netmanager-back
curl -sk https://192.168.1.192/api/ping      # esperado: {"pong":true} (rota pública do back, sem login: src/routes/ping.ts)
```

Testar o login em `https://192.168.1.192` numa janela anônima (deve entrar). Todos os usuários terão de entrar de novo uma vez.

### E. Front (build novo) e Caddy, na mesma janela

```bash
sudo sed -i 's#^NEXT_PUBLIC_API_URL=.*#NEXT_PUBLIC_API_URL=http://192.168.1.192#' /etc/netmanager/front.env
sudo grep -n '^NEXT_PUBLIC_API_URL=' /etc/netmanager/front.env
sudo netmanager-deploy        # faz o pnpm build do front lendo o front.env e reinicia
```

**Revisão do redirecionamento do 443 (HSTS e 308 em cache).** O plano original era um bloco `https://` com `redir http://... 302`. Há dois motivos
para não fazer isso sem cuidado:

1. **HSTS:** se o navegador ainda tem HSTS do site, ele recusa HTTP e o redirecionamento 443 → 80 não chega a lugar nenhum (por isso a etapa 0).
2. **308 em cache (vale mesmo com IP e sem HSTS):** quem já abriu `http://192.168.1.192/` guardou o 308 de 80 para 443 do Caddy. Com o 443 respondendo
   `302` para `http://`, esse navegador vai de http para https (do cache) e volta para http, e dá `ERR_TOO_MANY_REDIRECTS`.

Por isso, **opção A (recomendada): o 443 não redireciona; mostra uma página de aviso com o link para `http://`.** Sem laço, e o técnico limpa o cache
seguindo as instruções da etapa 0. **Opção B (a decisão original do Willian): `redir 302`.** Só usar se um navegador que **já usou o site** abrir
`http://192.168.1.192/` sem laço no teste F; se der laço, voltar para a opção A. **Decidido pelo Willian em 18/12/2026: opção A** (página de aviso com link para `http://`, sem redirecionar). A opção B ficou descartada; o texto dela fica só como registro.

Caddyfile novo (modelo; **adapte ao bloco atual**, mantendo os mesmos `reverse_proxy` e o `tls` que já existe; o bloco do site em HTTP **não** leva HSTS):

```caddyfile
http://192.168.1.192 {
    # (mesmos reverse_proxy de hoje: /api* -> 127.0.0.1:3005, resto -> 127.0.0.1:3000)
}

# Transição de 30 dias (desligar na data do passo H)
https://192.168.1.192 {
    tls internal                                   # manter o que já existe
    header Strict-Transport-Security "max-age=0"   # continua mandando a ordem de esquecer o HSTS
    header Cache-Control "no-store"

    # Opção A (recomendada): aviso, sem redirecionar
    header Content-Type "text/html; charset=utf-8"
    respond `<!doctype html><meta charset="utf-8"><title>NetManager mudou de endereço</title><body style="font-family:sans-serif;max-width:40rem;margin:3rem auto"><h1>O NetManager agora é HTTP</h1><p>Acesse <a href="http://192.168.1.192/">http://192.168.1.192/</a> e atualize seus favoritos.</p><p>Se o navegador voltar para esta página, limpe o cache do site (Ctrl+Shift+Del) ou use uma janela anônima.</p></body>` 200

    # Opção B (alternativa): trocar as três linhas acima por
    # redir http://192.168.1.192{uri} 302
}
```

```bash
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo systemctl reload caddy
sudo ufw allow from 192.168.1.0/24 to any port 80 proto tcp    # só se a porta 80 estiver fechada (conferido no bloco A); ajuste a faixa da rede
```

### F. Testes (janela anônima, `http://192.168.1.192`)

```bash
curl -sI http://192.168.1.192/ | head -5                                   # 200/30x do Next, sem Strict-Transport-Security
curl -skI https://192.168.1.192/ | grep -i -E '^(HTTP|location|strict-transport)'   # opção A: 200 e max-age=0; opção B: 302 para http://
curl -si -X POST http://192.168.1.192/api/auth/sign-in/email -H 'Origin: http://192.168.1.192' \
  -H 'Content-Type: application/json' -d '{"email":"x@x","password":"x"}' | grep -i -E '^(HTTP|set-cookie)'   # 401, nunca 403 "Invalid origin"
```

No navegador: login, painel, foto de perfil, copiar AnyDesk/MAC, "Importar coleta", baixar `coletar.cmd`, convite e redefinição de senha, logout.
**Teste do laço:** num navegador que já usou o site (de preferência o de um técnico), abrir `http://192.168.1.192/` **sem** limpar o cache. Se aparecer
`ERR_TOO_MANY_REDIRECTS`, o 308 está em cache: usar a opção A e orientar a limpeza do cache.

### G. Desfazer (ordem inversa)

Volta para **HTTPS com o HSTS zerado** (o ponto de volta é o `Caddyfile.bak-etapa0`). Fazer nesta ordem; reverter o back antes do Caddy deixaria o site em HTTP com cookie `Secure` (login em laço).

```bash
# 1. Caddy: HTTPS de volta (com max-age=0)
sudo cp -a /etc/caddy/Caddyfile.bak-etapa0 /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile && sudo systemctl reload caddy

# 2. Back: URLs em https de novo
sudo cp -a /etc/netmanager/back.env.bak-20261218 /etc/netmanager/back.env
sudo systemctl restart netmanager-back

# 3. Front: NEXT_PUBLIC_API_URL em https e build novo
sudo cp -a /etc/netmanager/front.env.bak-20261218 /etc/netmanager/front.env
sudo netmanager-deploy

# conferir
curl -sk https://192.168.1.192/api/ping; echo
```

Se só o front estiver com problema, desfazer só o item 3. Se só o Caddy, só o item 1 (com o back em `http://`, o login por HTTPS continua funcionando, porque o cookie sem `Secure` vale nos dois).
Nunca voltar para o Caddyfile original (`Caddyfile.bak-20261218`, com `max-age=31536000`).

### H. Desligar o 443 (18/01/2027)

Remove o bloco `https://192.168.1.192` do Caddyfile e tira `https://192.168.1.192` do `CORS_ORIGINS`. Depois disso o servidor só atende HTTP (porta 80).
Quem ainda abrir `https://192.168.1.192` verá "não foi possível conectar"; a página de aviso deixa de existir.

**H1. Conferir antes (só leitura):**

```bash
sudo grep -nE '^(BETTER_AUTH_URL|FRONTEND_URL|CORS_ORIGINS)=' /etc/netmanager/back.env
sudo grep -n -A3 '^# Transição' /etc/caddy/Caddyfile
systemctl is-active netmanager-back netmanager-front caddy
```

**H2. Backups:**

```bash
sudo cp -a /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak-antes-h-20270118
sudo cp -a /etc/netmanager/back.env /etc/netmanager/back.env.bak-antes-h-20270118
sudo ls -l /etc/caddy/Caddyfile.bak-antes-h-20270118 /etc/netmanager/back.env.bak-antes-h-20270118
```

**H3. Caddyfile só com o bloco HTTP** (gravar à parte, validar e só então aplicar):

```bash
sudo tee /etc/caddy/Caddyfile.novo >/dev/null <<'EOF'
{
    default_sni 192.168.1.192
}

http://192.168.1.192 {
    encode zstd gzip

    header {
        X-Content-Type-Options "nosniff"
        X-Frame-Options "DENY"
        Referrer-Policy "strict-origin-when-cross-origin"
        -Server
    }

    request_body {
        max_size 10MB
    }

    handle /api/* {
        reverse_proxy 127.0.0.1:3005
    }

    handle {
        reverse_proxy 127.0.0.1:3000
    }

    log {
        output file /var/log/caddy/netmanager.log
    }
}
EOF
sudo caddy validate --config /etc/caddy/Caddyfile.novo --adapter caddyfile
```

Só se o `validate` terminar em `Valid configuration`:

```bash
sudo cp -a /etc/caddy/Caddyfile.novo /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

**H4. `CORS_ORIGINS` só com HTTP e reinício do back:**

```bash
sudo sed -i 's#^CORS_ORIGINS=.*#CORS_ORIGINS=http://192.168.1.192#' /etc/netmanager/back.env
sudo grep -n '^CORS_ORIGINS=' /etc/netmanager/back.env
sudo systemctl restart netmanager-back
systemctl is-active netmanager-back netmanager-front caddy
```

**H5. Testes:**

```bash
curl -s http://192.168.1.192/api/ping; echo                                   # {"pong":true}
curl -sk --max-time 5 -o /dev/null -w '%{http_code}\n' https://192.168.1.192/ || echo "443 desligado (esperado)"
sudo ss -ltn | grep -E ':(80|443)\b'                                          # só a 80
sudo ufw status 2>/dev/null | grep 443 || true                                # se houver regra para a 443: sudo ufw delete allow 443/tcp
```

No navegador (janela anônima, `http://192.168.1.192`): login, painel, copiar, logout.

**H6. Desfazer o H** (volta ao estado da transição, com o aviso no 443):

```bash
sudo cp -a /etc/caddy/Caddyfile.bak-antes-h-20270118 /etc/caddy/Caddyfile && sudo systemctl reload caddy
sudo cp -a /etc/netmanager/back.env.bak-antes-h-20270118 /etc/netmanager/back.env && sudo systemctl restart netmanager-back
```

**H7. Depois:** atualizar a documentação da seção 2.5 (PR do front) e, passada uma semana estável, apagar os `*.bak-*` do Caddy e dos env. O certificado interno (`tls internal`) e o
`/etc/netmanager/caddy-root.crt` deixam de ser usados pelo site; conferir se algum serviço ainda aponta para ele antes de apagar.

## Histórico

- 2026-12-18: decisão do Willian de trocar HTTPS por HTTP; análise escrita (este documento). Nada alterado.
- 2026-12-18: respostas do Willian (seção 7): IP direto `http://192.168.1.192`, 443 redirecionando por 30 dias, `copyToClipboard` antes da troca, janela depois das 18h em dia de semana. Passo a passo com comandos na seção 8.
- 2026-12-18: leitura do servidor (env em `/etc/netmanager/*.env`; deploy faz `pnpm build` do front com o `front.env`) e achado do HSTS de 1 ano no Caddyfile. Acrescentada a etapa 0 (HSTS `max-age=0`, ~7 dias em HTTPS, limpeza manual no navegador), revista a transição do 443 (aviso em vez de redirecionar, por causa do HSTS e do 308 em cache) e ajustados os comandos C a H aos caminhos reais. Observação: a RFC 6797 não aplica HSTS a endereço IP; confirmado pelo Willian no Chrome ("Not found" para `192.168.1.192`), etapa 0 mantida como precaução.
- 2026-12-18: decisões do Willian: opção A para o 443 (aviso sem redirecionar); etapa 0 na segunda 21/12/2026 depois das 18h; serviços `netmanager-back` e `netmanager-front`; rota pública de teste `GET /api/ping` (`{"pong":true}`); HSTS conferido no Chrome ("Not found" para o IP).
- 2026-12-18: **troca para HTTP concluída e testada** (login, copiar, download dos scripts, página de aviso no 443). Etapa 0 e troca na mesma janela (espera de 7 dias dispensada: HSTS não vale para IP). Ponto de volta: `Caddyfile.bak-etapa0`. Passo H registrado com comandos para 18/01/2027.
- 2026-12-18: data de desligar o 443 fixada em **18/01/2027** (segunda; antes constava 17/01, um domingo). `Caddyfile.bak-etapa0` confirmado no servidor (criado antes do E3).
