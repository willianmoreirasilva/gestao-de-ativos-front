# Plano: trocar HTTPS por HTTP

Situação: **análise e respostas do Willian registradas (18/12/2026). Nada foi alterado** em `.env` ou servidor; falta o PR do `copyToClipboard` (seção 7) e a janela da troca.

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
| **Redirecionamento 80→443 em cache** | O Caddy redireciona 80→443 com **308 (permanente)**: navegadores que já abriram `http://` guardam o redirecionamento e continuam indo para `https://` mesmo depois da troca, até limparem o cache. Se houver cabeçalho HSTS (`Strict-Transport-Security`) no Caddyfile, é pior: o navegador **recusa HTTP** pelo prazo do `max-age`. | [NÃO CONFERIDO: conferir se há `header Strict-Transport-Security`] |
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

0. **Antes de tudo (sem efeito):** rodar os comandos da seção 6; copiar o Caddyfile e os dois `.env` para `*.bak-AAAAMMDD`.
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
6. **Transição do 443 (opcional, recomendada):** manter por ~30 dias um bloco `https://...` com certificado que só faz `redir http://... 302`
   (302, não 301/308, para não ficar em cache). Cobre favoritos e links de e-mails antigos. Passado o prazo, remover o bloco e o certificado.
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
  o Caddyfile tinha HSTS, o usuário continua forçado a HTTPS até o `max-age` acabar; por isso a conferência na seção 6 vem antes.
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
2. **Transição do 443:** manter por **30 dias** redirecionando de HTTPS para HTTP (302). **Data para desligar o 443 = data da troca + 30 dias.**
   Preencher no passo 8 da seção 8, no dia da troca. Exemplo: troca na segunda 21/12/2026 → desligar em 20/01/2027.
3. **Copiar para a área de transferência:** sim, `copyToClipboard` com fallback, num PR do front **antes** da troca (branch `feat/copiar-sem-https`).
4. **Janela:** depois das 18h num dia de semana. A primeira possível é segunda, 21/12/2026.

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

### C. Backups (único passo "de escrita" antes da troca)

```bash
D=$(date +%Y%m%d)
sudo cp -a /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak-$D
cp -a <BACK>/.env <BACK>/.env.bak-$D
cp -a <FRONT>/.env.production <FRONT>/.env.production.bak-$D   # ajuste o nome do arquivo de env do front
ls -l /etc/caddy/Caddyfile.bak-$D <BACK>/.env.bak-$D <FRONT>/.env*.bak-$D
```

### D. Back (com o site ainda em HTTPS: funciona nos dois)

```bash
# editar <BACK>/.env  (as três linhas; manter o https em CORS_ORIGINS durante a transição)
BETTER_AUTH_URL=http://192.168.1.192
FRONTEND_URL=http://192.168.1.192
CORS_ORIGINS=http://192.168.1.192,https://192.168.1.192
sudo systemctl restart <serviço-do-back>
curl -s -o /dev/null -w '%{http_code}\n' -k https://192.168.1.192/api/health   # ajuste a rota de saúde
```

Testar o login em `https://192.168.1.192` numa janela anônima (deve entrar). Todos os usuários terão de entrar de novo uma vez.

### E. Front (build novo) e Caddy, na mesma janela

```bash
# <FRONT>/.env.production
NEXT_PUBLIC_API_URL=http://192.168.1.192      # sem porta, se o Caddy encaminha /api
sudo netmanager-deploy                         # só se o script refizer o build; senão: pnpm build + restart do serviço do front
```

Caddyfile novo (modelo; **adapte ao bloco atual** que a leitura do bloco A mostrou; mantenha os mesmos `reverse_proxy`):

```caddyfile
http://192.168.1.192 {
    # (mesmos reverse_proxy de hoje: /api* -> 127.0.0.1:3005, resto -> 127.0.0.1:3000)
    # sem header Strict-Transport-Security
}

# Transição de 30 dias: HTTPS só redireciona (302, nunca 301/308, para não ficar em cache)
https://192.168.1.192 {
    tls internal            # só se hoje já é assim; manter o que já existe
    redir http://192.168.1.192{uri} 302
}
```

```bash
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
sudo ufw allow from 192.168.1.0/24 to any port 80 proto tcp    # só se a porta 80 estiver fechada; ajuste a faixa da rede
```

Se havia HSTS: o navegador de quem já abriu o site continua forçado a HTTPS até o `max-age`. Para esses, apagar em `chrome://net-internals/#hsts` ou usar
janela anônima/outro navegador. Não dá para "desligar" HSTS pelo servidor.

### F. Testes (janela anônima, `http://192.168.1.192`)

```bash
curl -sI http://192.168.1.192/ | head -5
curl -sI -k https://192.168.1.192/ | grep -i -E '^(HTTP|location)'     # deve ser 302 para http://
curl -si -X POST http://192.168.1.192/api/auth/sign-in/email -H 'Origin: http://192.168.1.192' \
  -H 'Content-Type: application/json' -d '{"email":"x@x","password":"x"}' | grep -i -E '^(HTTP|set-cookie)'   # 401, sem 403 "Invalid origin"
```

No navegador: login, painel, foto de perfil, copiar AnyDesk/MAC, "Importar coleta", baixar `coletar.cmd`, convite e redefinição de senha, logout.

### G. Desfazer (ordem inversa)

```bash
sudo cp -a /etc/caddy/Caddyfile.bak-$D /etc/caddy/Caddyfile && sudo systemctl reload caddy
cp -a <BACK>/.env.bak-$D <BACK>/.env && sudo systemctl restart <serviço-do-back>
cp -a <FRONT>/.env.production.bak-$D <FRONT>/.env.production && sudo netmanager-deploy
```

### H. Desligar o 443 (data = troca + 30 dias)

Registrar aqui no dia da troca: **troca em ____/____/______; desligar o 443 em ____/____/______.** Nesse dia: remover o bloco `https://192.168.1.192`,
tirar `https://192.168.1.192` do `CORS_ORIGINS`, reiniciar o back, `caddy validate` e `reload`.

## Histórico

- 2026-12-18: decisão do Willian de trocar HTTPS por HTTP; análise escrita (este documento). Nada alterado.
- 2026-12-18: respostas do Willian (seção 7): IP direto `http://192.168.1.192`, 443 redirecionando por 30 dias, `copyToClipboard` antes da troca, janela depois das 18h em dia de semana. Passo a passo com comandos na seção 8.
