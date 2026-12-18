# Plano: Fase 2 — descoberta pela rede (SNMP nos switches)

Situação: **PAUSADA até 18/01/2027** (decisão do Willian, 18/12/2026): falta o cabo console para zerar o switch de bancada (Dell N3048P). Desenho aprovado; nenhum código escrito; **nenhum switch de produção será configurado**. Ao retomar: etapa 0 (sondagem somente leitura da produção e switch de bancada).
Origem: Fase 2 de `docs/plano-inventario-monitoramento.md`. Este plano segue o formato do `docs/plano-coleta-computadores.md` (etapas pequenas, um commit por etapa, parar para "ok" em cada uma).

Legenda: **[CONFERIDO]** = visto no código dos dois repositórios; **[SUPOSIÇÃO]** = deduzido, depende de um switch real ou de uma biblioteca que ainda não foi testada.

---

## 1. Objetivo

Consultar os switches por SNMP (somente leitura) e **comparar o que a rede mostra com o cadastro**, apontando divergências. O NetManager continua sendo o cadastro oficial: **nada é gravado no cadastro sozinho**; uma pessoa confirma.

O que o plano geral prevê para a Fase 2 (`plano-inventario-monitoramento.md`):

- consultar os switches cadastrados: **tabela de MACs por porta**, **tabela ARP (MAC → IP)** e **LLDP**, quando houver;
- identificar o **fabricante pelo MAC (OUI)**;
- relatório de **divergências**: equipamento na rede sem cadastro; IP diferente do cadastrado; ativo cadastrado que sumiu da rede; porta do switch diferente da cadastrada.

Regras gerais do plano que valem aqui: credenciais SNMP cifradas como as senhas de AP e nunca exibidas nem em log; SNMP v3 somente leitura de preferência; servidor único (intervalos e concorrência limitados); histórico com retenção definida; permissões novas em `docs/permissoes.md`; cada etapa em commit próprio.

## 2. O que já existe e serve de base

### 2.1 Back (`sysip-backend-2.0`) [CONFERIDO]

| Base | Onde | Como ajuda |
|---|---|---|
| **Switch** | `prisma/schema.prisma` (`Switch`: `hostname`, `model`, `vendor`, `totalPorts`, `mac`, `notes`; 1:1 com `Asset`) | Já há fabricante, modelo e nº de portas. O IP de gerência é o `Asset.ipId`, e a rede dele precisa ser `SWITCH_MGMT` (`switch.service.ts:67`). Não há nenhum campo de SNMP |
| **Porta de cada ativo** | `Asset.connectedToSwitchId` + `Asset.switchPort` (inteiro), validado por `validateSwitchPort` (porta ≤ `totalPorts`) em `assets.service.ts` | É o "porta cadastrada" para comparar com a porta vista pela rede |
| **MACs no cadastro** | `Computer.mac`, `Camera.mac`, `AccessPoint.mac`, `Switch.mac` (todos `@unique`) | Dá para ligar um MAC visto na rede a um ativo. **Impressoras e telefones não têm MAC** no cadastro: só se casam por IP |
| **Redes** | `Network.type` inclui `SWITCH_MGMT`, `CAMERA_VLAN`, `WIFI_MGMT`, `GENERAL_DATA`; `IpAddress.status` | Mostra de qual rede é um IP visto e se ele é conhecido |
| **Cifra de credenciais** | `src/lib/secret-crypto.ts` (AES-256-GCM, chave `CREDENTIALS_ENCRYPTION_KEY`, formato `enc:v1:iv:tag:dados`, `encryptOptional`) | Serve igual para a senha SNMP v3 / community. A chave já existe em produção |
| **Revelar segredo, auditado** | `access-point.service.ts` (~linha 541): decifra e grava `AuditAction.VIEW_SECRET` com os **nomes** dos campos, nunca os valores | Modelo para "ver credencial SNMP" |
| **Auditoria** | `lib/audit.ts` (`createAuditLog`, aceita `tx`); tabela `audit_log`; enum `AuditAction` (`CREATE`, `UPDATE`, `DELETE`, `LOGIN`, `LOGOUT`, `VIEW_SECRET`, `PASSWORD_RESET`) | Não há valor para "consulta SNMP" (decisão 9.5) |
| **Permissões** | `lib/permissions.ts` (cópia idêntica no front): `networkDevices` = `view` para todos menos PRINTER_OPERATOR; `viewDetails`, `viewSecrets`, `create`, `update`, `delete` só para SUPERADM e ADMIN | O recurso certo para as credenciais. Não há ação "executar consulta" |
| **Padrões de rota/serviço** | `routes/switch.ts`, `services/switch.service.ts`, `middlewares` (`requireAuth`, `requirePermission`), `.strict()` nos corpos, `rate-limit` | Mesmo desenho da rota `resolve` da Fase 1 (só leitura, sem gravar) |
| **Sem agendador** | Não há `setInterval`, cron nem fila no back; só o servidor Fastify (`netmanager-back`) | Rotina periódica seria a primeira (ver 9.1) |
| **Sem cliente SNMP** | `package.json` não tem biblioteca de SNMP, ping nem socket UDP | Dependência nova (seção 5) |

### 2.2 Front (`gestao-de-ativos-front`) [CONFERIDO]

- Páginas de switch: `src/app/(painel)/assets/switches/{page.tsx,add,[id]}` e `src/components/assets/switches/` (`switch-hardware-card`, `switch-row-item`, `switch-specs-form-block`). O detalhe do switch (`viewDetails`) é só para SUPERADM/ADMIN.
- Padrões a repetir da Fase 1: diálogo com passo "Conferir" (`import-collection-dialog.tsx`), action server-side que chama a rota só de leitura (`computer-collection.action.ts`), `RequirePermission`/`Can`, testes com servidor HTTP de verdade.
- `copyToClipboard` (`src/lib/clipboard.ts`) para copiar MAC, que precisa funcionar em HTTP.

## 3. Limites técnicos que mudam o desenho

1. **A tabela ARP não está nos switches comuns.** Só o equipamento que **roteia a VLAN** (switch L3 como o 6248, roteador, firewall) tem o ARP daquela rede; um switch L2 só tem a tabela de MACs. **MAC → IP exige o gateway de cada VLAN**, que pode também ser o servidor DHCP; alternativas na seção 6B [SUPOSIÇÃO a confirmar com a topologia real; o Willian vai descobrir o gateway por VLAN].
2. **Tabela de MACs por porta:** a MIB padrão é a `BRIDGE-MIB` (`dot1dTpFdbTable`, porta de bridge → `dot1dBasePortIfIndex` → `ifName/ifAlias` da `IF-MIB`). Switches gerenciáveis com VLAN costumam responder melhor na `Q-BRIDGE-MIB` (`dot1qTpFdbTable`, com a VLAN). Cisco exige a community `comunidade@VLAN` (ou contexto por VLAN no v3). O código tem que tentar as duas e contar só entradas "aprendidas" (descartar as do próprio switch).
3. **MAC aprendido envelhece** (em geral ~5 minutos sem tráfego): um computador desligado ou ocioso some da tabela. "Não aparece agora" **não prova** que "sumiu". Por isso a divergência "sumiu da rede" só vale com histórico de "visto por último" (etapa 7), nunca com uma consulta única.
4. **Portas de uplink** (para outro switch/AP) aprendem muitos MACs. Precisam ser marcadas (muitos MACs na mesma porta; LLDP quando houver) para não parecerem "portas de máquina".
5. **Número da porta × nome da interface.** O cadastro guarda `switchPort` como inteiro (1..`totalPorts`); o switch devolve `ifName` como `Gi1/0/5`, `1/1/5`, `port5`… A tradução (e as portas SFP/uplink fora de 1..N, e pilhas) **não é uniforme**: provavelmente exige uma regra por modelo ou um "deslocamento" configurável por switch. É o maior risco da divergência "porta diferente".
6. **Impressoras e telefones não têm MAC no cadastro**, e câmeras/APs têm; a comparação por MAC cobre computadores, câmeras, APs e switches. Impressora e telefone só por IP (depende da etapa 5).
7. **Switches não gerenciáveis** não têm SNMP e ficam de fora (só aparecem como um uplink com muitos MACs).
8. **Alcance de rede:** o servidor (`192.168.1.192`) precisa alcançar o IP de gerência de cada switch (rede `SWITCH_MGMT`) por UDP 161, e a community existente precisa aceitar o IP do servidor. Se a ACL da community não o incluir, o switch não responde; liberar é decisão da equipe de rede, não deste plano.

## 4. Princípios

- **Somente leitura**, no switch e no cadastro: a Fase 2 nunca grava nada nos ativos. O que for gravado (a partir da etapa 2) é configuração (credencial SNMP) ou leitura guardada (etapa 7), sempre separado do cadastro.
- **Nada de segredo em log, resposta ou URL**: a credencial só entra no cadastro (etapa 2, hoje em HTTP, ver 9.6) e nunca sai; a resposta mostra só dados de rede.
- **Limites**: um switch por vez, tempo máximo por consulta, máximo de linhas lidas, sem repetição agressiva. O servidor é único (back, front e banco juntos).
- **Credencial guardada antes da primeira consulta**: nada de senha SNMP digitada e enviada a cada consulta (decisão do Willian, 9.6).
- Cada etapa: testes, plano atualizado, parar para "ok". Só depois da etapa 0 (levantamento) começa código.

## 5. Biblioteca e fontes de dados [SUPOSIÇÃO: conferir antes de adotar]

- **Cliente SNMP em Node:** o candidato é o pacote `net-snmp` (JavaScript puro, UDP, SNMP v1/v2c/v3, `walk`/`subtree`/`tableColumns`). A conferir na etapa 1: licença, manutenção, suporte a v3 com SHA-2/AES e a `GETBULK`. Alternativa: chamar `snmpbulkwalk` (pacote `snmp` do Linux) por processo filho, o que evita a dependência mas piora testes e segurança (senha na linha de comando); **não recomendo**.
- **Fabricante pelo MAC (OUI):** lista pública do IEEE. Como a rede é interna e sem nuvem, a lista fica **dentro do repositório** (arquivo de dados, filtrado ou completo, ~30 mil linhas) com script de atualização manual. Sem consulta externa em tempo de execução.
- **Testes sem switch:** saídas reais de `snmpwalk` guardadas como fixtures + parsers puros; um agente SNMP simulado em teste (a biblioteca costuma trazer um) para o cliente.

## 6. Etapas (um commit por etapa, parar para "ok" em cada uma)

**Decisão do Willian (18/12/2026):** nenhuma senha SNMP é digitada e enviada pelo navegador. As **credenciais guardadas e cifradas vêm antes** do primeiro "Consultar switch". Por isso o primeiro entregável visível fica na etapa 3, depois de uma migration.

**Etapa 0 — Levantamento sem alterar nenhum switch de produção (do Willian e da equipe de rede; bloqueia o resto).**
**Decisão do Willian (18/12/2026): a configuração dos switches da rede não será alterada.** A etapa 0 tem duas frentes, ambas **somente leitura** em produção:

- **0a. Sondar a produção:** testar, **a partir do servidor**, se os switches já respondem SNMP com uma **community existente** (v2c ou v1), e o que cada modelo devolve. Nenhum switch é configurado.
- **0b. Switch de bancada:** um switch de teste, **isolado da produção**, na mesma rede do computador de desenvolvimento, para desenvolver as etapas 1 a 3 e gerar as fixtures. É o **único** equipamento em que o SNMP será configurado.

Entrega: a tabela do levantamento (seção 6A preenchida: modelo, firmware, se responde, versão, tabelas de MAC e de interface) e as primeiras fixtures. Detalhes e comandos na seção 8.

**Etapa 1 — Cliente SNMP e parsers (back, sem rota, sem banco).**
Biblioteca adotada, funções puras que transformam as respostas em tabelas: (porta, MACs), `ifName/ifAlias`, e testes com fixtures (BRIDGE-MIB e Q-BRIDGE-MIB; marcas diferentes assim que existirem). Precisa cobrir **SNMP v1** (sem `GETBULK`, só `GETNEXT`), v2c e v3 com **MD5/SHA e DES/AES** (a série Dell 62xx provavelmente só tem DES, seção 6A). Sem nada exposto na API.

**Etapa 2 — Credenciais SNMP guardadas e cifradas (migration; back + front).**
- Campos de SNMP por switch (no `Switch` ou tabela própria): versão, usuário, protocolos de autenticação e de privacidade, senhas (ou community), todos os segredos cifrados com `secret-crypto` (a chave `CREDENTIALS_ENCRYPTION_KEY` já existe em produção).
- Front: seção "SNMP" no detalhe do switch (só SUPERADM/ADMIN) para cadastrar e editar. **As senhas nunca voltam na resposta**: o campo mostra "configurada" e só é regravado se o usuário digitar outra. É o único momento em que uma senha SNMP é digitada, e isso acontece no cadastro (HTTP: ver 9.6), não a cada consulta.
- "Testar conexão": consulta `sysDescr/sysName` e mostra só o resultado (sem MACs). É o primeiro contato real com um switch, e não mostra dado de rede.
- Revelar a credencial: só com `viewSecrets`, **auditado** (`VIEW_SECRET`, só nomes de campos). Alterar: `UPDATE` auditado sem valores.
- `docs/permissoes.md` (regra + Histórico) e cópia de `permissions.ts` nos dois repositórios, se a matriz mudar.

**Etapa 3 — Primeiro entregável: consultar um switch e mostrar MACs por porta (back + front, sem gravar nada).**
- Back: `POST /api/switches/:id/discovery/query` (nome provisório), só leitura, **sem credencial no corpo**: usa a guardada na etapa 2 e o IP de gerência do cadastro. Responde: portas, nome da interface, quantidade de MACs, os MACs e se a porta parece uplink. Audita `SNMP_QUERY` (decisão 9.5). Permissão: SUPERADM e ADMIN. Limites de tempo e de linhas; rate limit.
- Front: botão **"Consultar switch"** no detalhe do switch e tabela com cópia de MAC (`copyToClipboard`). **Nenhum dado de rede é salvo.**
- Valor: o suporte descobre "em que porta está esse MAC" e fica provado o caminho completo (biblioteca, credencial, rede, permissão) com um switch real.

**Etapa 4 — Fabricante (OUI) e correspondência com o cadastro (back + front, sem gravar).**
Cada MAC mostra o fabricante e, se existir, o ativo cadastrado (computador, câmera, AP ou switch, por `mac`), com link conforme a permissão (mesma regra da Fase 1: só informa o ativo a quem pode ver detalhes). **Sem** a divergência "porta diferente" (decidido): a coluna "porta cadastrada" só aparece como informação quando houver regra de tradução por modelo.

**Etapa 5 — MAC → IP (back + front).**
Fonte e alternativas na seção 6B. Mostra o IP de cada MAC e se bate com o IP cadastrado do ativo. Cobre impressoras e telefones, que não têm MAC no cadastro, por IP.

**Etapa 6 — Relatório de divergências ao vivo (sem histórico).**
Uma tela que consulta os switches escolhidos e lista: equipamento na rede sem cadastro; IP diferente do cadastrado. **Não** mostra "sumiu da rede" (item 3.3) nem "porta diferente" (decidido). Tudo calculado na hora, nada guardado.

**Etapa 7 — Histórico e "sumiu da rede" (migration; só depois da decisão 9.1 na prática).**
Guardar o "visto por último" por (switch, MAC, porta), **sobrescrevendo**, e as divergências por **90 dias**, sem coleta bruta. Primeira rotina periódica: se for periódica, serviço separado (`netmanager-worker`).

**Etapa 8 (opcional) — LLDP e uplinks; e "porta diferente" por modelo.**
Vizinhos LLDP (e CDP) para marcar uplinks com certeza; e, para os modelos já conhecidos, a regra de tradução `ifName` → número da porta que permite a divergência "porta cadastrada × porta real".

Depois de cada etapa de back + front: teste no navegador pelo Willian, PRs em pt-BR com "como testar" e ordem de deploy (back antes do front), CI passando, e o Willian faz o merge.

## 6A. Etapa 0 — o que cada modelo provavelmente suporta

Switches lembrados pelo Willian (18/12/2026), **lista incompleta**: a equipe que administra a rede fará o levantamento completo. **Este plano não configura nenhum switch de produção**: o que cada modelo "provavelmente suporta" será conferido só por **leitura** (frente 0a) e pelo switch de bancada (frente 0b). Tudo abaixo é **provável, não confirmado**: foi deduzido de conhecimento geral dos modelos e de pesquisas na web (posts de comunidade e manuais de modelos vizinhos); **nenhum equipamento foi consultado**. A coluna "Confirmar no equipamento" é o que o `snmpwalk` de teste e o painel precisam responder.

| Modelo | Papel provável | SNMP provável | Tabela de MACs (MIB) | L3 / ARP | Confirmar no equipamento |
|---|---|---|---|---|---|
| **Dell PowerConnect 6248** | Switch L3 de 48 portas, **provável gateway/ARP** de VLANs | v1, v2c e v3 (MD5/SHA; privacidade provavelmente **só DES**, sem AES, como no manual do 6220/6348) | `Q-BRIDGE-MIB::dot1qTpFdbTable` (confirmado por um técnico da Dell em post de 2009, firmware 3.0, não para o firmware atual); `BRIDGE-MIB` a confirmar | Sim, se o roteamento estiver ligado: `ipNetToMediaTable` (ARP) | Firmware; se `dot1d` responde; se o ARP lista as VLANs de usuário; se v3 aceita AES; limite por IP na community |
| **HP 1910** (OfficeConnect/V1910, base Comware) | Switch L2 gerenciável (web) | v1, v2c e v3 | `BRIDGE-MIB` e/ou `Q-BRIDGE-MIB` (a confirmar) | **Provavelmente não** (L2; rota estática no máximo) | Firmware; se o CLI completo existe; se a community/usuário aceita restrição por ACL; ifName e numeração das portas |
| **HP 1920** (base Comware) | Switch L2 gerenciável (web), com algumas funções L3 básicas | v1, v2c e v3 | `BRIDGE-MIB` e/ou `Q-BRIDGE-MIB` (a confirmar) | Provavelmente só roteamento estático; **não** é o gateway (a confirmar) | Idem 1910; versão do Comware; se há ARP útil |
| **Dell PowerConnect 3024** | Switch L2 antigo, 24 portas | **Provável só v1 e/ou v2c** (relatos de comunidade apontam v1 apenas); **sem v3** | `BRIDGE-MIB` (dot1d), possivelmente com MIB própria do fabricante (`POWERCONNECT3024-MIB`) | Não | Se responde a v2c ou só a v1; se lista as portas (`ifTable`) e a tabela de MACs; se há como limitar a community ao IP do servidor |
| **Dell PowerConnect 3048** | Idem 3024, 48 portas | Idem 3024 | Idem 3024 (`POWERCONNECT3048-MIB`) | Não | Idem 3024 |

Consequências para o desenho:

- **3024/3048 em v1:** não há `GETBULK`, só `GETNEXT` (mais lento, mais pacotes); a community trafega aberta; sem v3 nem como proteger. Aceitar só com a community de **leitura** que já existe (nunca de escrita), sem alterar o switch, e com o risco registrado (decisão 9.4). Relatos de ferramentas de monitoramento (Observium) indicam que esses modelos antigos às vezes devolvem a identificação mas **não as portas**: confirmar se a `ifTable` e a tabela de MACs respondem.
- **6248 só com DES:** a biblioteca da etapa 1 precisa suportar SNMP v3 com DES. DES é fraco, mas ainda protege mais que v2c.
- **HP 1910/1920:** a interface web cobre SNMP; **restringir por IP provavelmente exige o CLI (ACL)**, que nesta família vem escondido e precisa ser habilitado; confirmar no manual da versão instalada.
- **Etapa 3 em diante** só nos switches que passarem no teste da etapa 0. Os outros ficam como "sem SNMP" na tela.
- **Prioridade sugerida do levantamento:** (1) 6248, por ser o provável gateway e o que mais entrega (MACs e ARP); (2) um HP; (3) os 3024/3048, que são os mais limitados.

## 6B. MAC → IP: alternativas ao ARP (decisão do Willian: descobrir o gateway de cada VLAN)

O gateway de uma VLAN **pode ser um switch L3 (o 6248), um roteador/firewall ou o próprio servidor DHCP**. O Willian vai descobrir qual é, VLAN a VLAN. Há três fontes para ligar um MAC a um IP; a etapa 5 pode usar uma ou mais, e a tela diz **de onde veio** cada IP:

| Fonte | O que cobre | Limites |
|---|---|---|
| **A. SNMP no gateway** (tabela ARP: `ipNetToMediaTable` ou `ipNetToPhysicalTable`) | Todo equipamento que falou recentemente na VLAN, com IP fixo ou DHCP | Só existe no equipamento que roteia a VLAN; precisa de SNMP liberado nele (firewalls costumam exigir regra própria); a entrada também envelhece |
| **B. Concessões do DHCP** (`leases`) | MAC → IP de quem pega IP por DHCP, com validade e hostname informado | Não cobre IP fixo (servidores, câmeras, impressoras, switches); depende do servidor DHCP (arquivo de leases, API ou tabela do próprio equipamento): **a descobrir qual é**; acesso e formato mudam por produto |
| **C. IP/MAC já coletados na Fase 1** (campos `mac` e IP do cadastro, preenchidos por "Importar coleta") | Computadores já levantados, com o IP **no dia da coleta** | Só computadores; vira "esperado", não "visto agora"; envelhece com a mudança do DHCP; serve para comparar, não para descobrir equipamento novo |

Recomendação: **começar por A** (é a que o plano geral previu e responde "o que existe agora" por MAC), **usar C sem nova coleta** como comparação ("cadastrado diz X, rede diz Y") e **acrescentar B só se** o servidor DHCP for acessível de forma simples. Se o gateway de uma VLAN for firewall sem SNMP, essa VLAN fica sem IP por MAC até a fonte B existir. Decidir depois do levantamento do gateway por VLAN (seção 8, item 6).

## 7. Permissões, auditoria e segurança (proposta)

| Ação | Quem | Recurso/ação (proposta) |
|---|---|---|
| Consultar um switch (etapas 3, 4 e 6) | SUPERADM e ADMIN | `networkDevices.viewSecrets` (a consulta usa credencial; reaproveita a matriz) |
| Cadastrar/editar credencial SNMP e testar conexão (etapa 2) | SUPERADM e ADMIN | `networkDevices.update` |
| Revelar credencial SNMP (etapa 2) | SUPERADM e ADMIN | `networkDevices.viewSecrets`, auditado |
| Ver relatório de divergências (etapas 6 e 7) | SUPERADM e ADMIN | `reports.view` (decidido, 9.3) |
| Demais papéis (USER, CAM_OPERATOR, PRINTER_OPERATOR) | ninguém | Switches já são invisíveis para o PRINTER_OPERATOR e sem detalhes para USER e CAM_OPERATOR |

- **Auditoria:** gravar alteração de credencial (`UPDATE`, só nomes de campos), revelação (`VIEW_SECRET`) e **cada consulta SNMP** (novo valor `SNMP_QUERY` do enum `AuditAction`, migration pequena; decisão 9.5).
- **Nunca** devolver senha SNMP na resposta nem no log; mascarar erros que citem a credencial.
- **Limite de uso:** rate limit por usuário nas rotas de consulta (a consulta é custosa e bate num equipamento de rede).
- **SNMP v3** `authPriv` somente leitura, onde já existir. **v1/v2c** com a community de leitura que já existe (nunca de escrita); ela trafega aberta na rede (decisão 9.4). Nenhum switch de produção é reconfigurado por este plano.
- **HTTP:** o sistema roda em HTTP desde 18/12/2026 (`docs/plano-http.md`). **Decidido pelo Willian: nenhuma senha SNMP é digitada a cada consulta** (9.6). A credencial é digitada uma vez, no cadastro (etapa 2), e a partir daí fica cifrada no servidor; esse único envio em HTTP é o mesmo risco que a senha de login já tem e precisa estar registrado e aceito.

## 8. O que preciso do Willian fora do código (etapa 0)

**Regra:** **nenhum switch de produção é configurado** (decisão de 18/12/2026). Em produção só se lê o que já responde. SNMP só é configurado no **switch de bancada**.

### 8.1 Frente 0a: sondar a produção (somente leitura)

1. **Levantar os switches cadastrados.** O NetManager guarda marca, modelo, nº de portas e o IP de gerência. Rodar no servidor (só leitura; **não executei**):
   ```bash
   sudo -u postgres psql netmanager -c "SELECT a.patrimony, s.hostname, s.vendor, s.model, s.\"totalPorts\", i.address AS ip FROM \"Switch\" s JOIN \"Asset\" a ON a.id = s.id LEFT JOIN \"IpAddress\" i ON i.id = a.\"ipId\" ORDER BY i.\"addressInt\";"
   ```
   (o nome do banco e as aspas dos identificadores estão no `schema.prisma`; ajustar se for outro). A lista pode estar incompleta: a equipe que administra a rede completa. Os IPs de gerência vão para um arquivo `switches.txt` (um por linha).
2. **Pedir à equipe de rede a community de leitura que já existe** (ou o usuário v3, se houver). Cuidados:
   - **Não adivinhar nem testar listas de communities.** Só a que a equipe informar.
   - Confirmar com a equipe que ela é **somente leitura**. Community de **escrita** não é usada nem guardada no NetManager.
   - Muitas communities têm uma ACL de origem. Se o IP do servidor (`192.168.1.192`) não estiver nela, o switch **não responde**, e o resultado é "bloqueado", não "sem SNMP". Incluir o IP do servidor é decisão e ação da equipe de rede; **não é feito por este plano**.
3. **Sondar com um roteiro de leitura** (usa só `snmpget` e `snmpwalk` limitado; a community é pedida sem eco e nunca é gravada; **não executei**):
   ```bash
   sudo apt install snmp
   mkdir -p ~/sondagem-snmp && cd ~/sondagem-snmp
   read -rs -p "Community de leitura: " COMM; echo
   for ip in $(cat switches.txt); do
     ok=0
     for v in 2c 1; do
       out=$(snmpget -v"$v" -c "$COMM" -t 3 -r 1 -On "$ip" 1.3.6.1.2.1.1.1.0 1.3.6.1.2.1.1.5.0 1.3.6.1.2.1.1.2.0 2>/dev/null) || continue
       printf '%s\tv%s\tresponde\n' "$ip" "$v" >> sondagem.tsv
       printf '%s\n' "$out" > "sysinfo-$ip.txt"   # sysDescr, sysName, sysObjectID (sem a community)
       ok=1; break
     done
     [ "$ok" -eq 1 ] || printf '%s\t-\tsem resposta (bloqueado, outra community ou sem SNMP)\n' "$ip" >> sondagem.tsv
   done
   unset COMM; cat sondagem.tsv
   ```
   Para um switch que respondeu, ver o que ele entrega, **um OID por vez e limitado** (troque `v` e `IP`; em v1 use `snmpwalk`, que não tem `GETBULK`):
   ```bash
   snmpbulkwalk -v2c -c "$COMM" -t 3 -r 1 -On IP 1.3.6.1.2.1.31.1.1.1.1  | head -n 60    # ifName (nomes das portas)
   snmpbulkwalk -v2c -c "$COMM" -t 3 -r 1 -On IP 1.3.6.1.2.1.17.4.3.1.2  | head -n 60    # MACs → porta (BRIDGE-MIB)
   snmpbulkwalk -v2c -c "$COMM" -t 3 -r 1 -On IP 1.3.6.1.2.1.17.7.1.2.2.1.2 | head -n 60 # MACs → porta (Q-BRIDGE-MIB)
   snmpbulkwalk -v2c -c "$COMM" -t 3 -r 1 -On IP 1.3.6.1.2.1.4.22.1.2    | head -n 60    # ARP (só no gateway)
   snmpbulkwalk -v2c -c "$COMM" -t 3 -r 1 -On IP 1.0.8802.1.1.2.1.4.1.1  | head -n 60    # LLDP (vizinhos)
   ```
   A community digitada fica só na variável do shell da sessão: nada de ler em arquivo, nada de colar no chat. Se um equipamento antigo (3024/3048) não responder a v2c, o roteiro tenta v1.
4. **Registrar o resultado** na tabela da seção 6A (responde? qual versão? qual tabela de MAC? `ifName` completo? ARP?), **sem** a community.
5. **Cargas:** cada consulta é pequena (um `snmpget` e um `walk` de 60 linhas por OID, `-t 3 -r 1`), em um switch por vez. Mesmo assim, avisar a equipe de rede antes de rodar, porque aparece no log deles.

### 8.2 Frente 0b: switch de bancada (único em que o SNMP é configurado)

- **Requisitos do switch:** gerenciável, com SNMP, **isolado da produção** (sem uplink para a rede real), com IP de gerência na **mesma rede do computador de desenvolvimento** (o back de dev precisa alcançá-lo por UDP 161), idealmente de um modelo que exista na produção (6248, HP 1910/1920, 3024/3048).
- **Switch de bancada escolhido (18/12/2026): Dell Networking N3048P** (linha N, 48 portas PoE+, L3). Ele **não é** um dos modelos da produção lembrados (6248, 3024/3048, HP 1910/1920): as fixtures dele cobrem só a linha N; as da produção vêm da sondagem 0a. **Bloqueio:** o switch tem configuração anterior e falta o **cabo console** para restaurá-la ao padrão de fábrica; **sem isso não será configurado e a Fase 2 fica parada até 18/01/2027**. (A linha N, pelo artigo da Dell, aceita SNMP v3 com AES; confirmar na retomada.)
- **Configuração:** quando o Willian disser o modelo, o plano passa os comandos de **SNMP somente leitura só para esse switch**, com community/usuário **de teste** (que não existe em produção) e, onde o equipamento permitir, restrição ao IP do computador de dev.
- **Uso:** desenvolver e testar as etapas 1 a 3 (cliente SNMP, credencial guardada, "Consultar switch") **no ambiente de desenvolvimento**, com a credencial do switch de teste. A community de produção **não entra** no banco de desenvolvimento.
- **Fixtures:** `snmpwalk` do switch de bancada e das sondagens de produção (0a), guardados em `src/**/fixtures/`. **Anonimizar antes de commitar:** trocar os MACs por valores fictícios (pode-se manter o prefixo/OUI para testar o fabricante), tirar nomes de máquina e qualquer texto que identifique a organização. O repositório não deve conter MAC real.

### 8.3 Fora da etapa 0 (para as etapas seguintes)

- **Credencial de produção no NetManager (etapa 2):** só quando o Willian disser explicitamente, com a community **de leitura** informada pela equipe de rede, cadastrada por um ADMIN no NetManager de produção, nunca em arquivo do repositório.
- **Gateway de cada VLAN:** o **gateway de cada VLAN** (roteador, firewall, switch L3 ou o servidor DHCP; o Willian vai descobrir), qual é o **servidor DHCP** e como ler as concessões (seção 6B).
- **Topologia:** se há stacks ou portas SFP/uplink fora da numeração normal.
- **Janela:** consultas de produção da etapa 3 em horário de baixo uso, avisando a equipe de rede.

## 9. Decisões (Willian, 18/12/2026)

| # | Decisão | Resposta |
|---|---|---|
| 9.1 | Onde roda a rotina | **Dentro do back, só sob demanda**, até a etapa 6. A periódica (etapa 7 e Fase 3) em **serviço separado** (`netmanager-worker`), decidido na etapa 7. Aprovado |
| 9.2 | Retenção | Etapas 1 a 6 não guardam nada. Etapa 7: "visto por último" sobrescrevendo e **90 dias** de divergências, sem coleta bruta. Aprovado |
| 9.3 | Permissões | **Só SUPERADM e ADMIN**, reaproveitando `networkDevices` (consultar = `viewSecrets`, credencial = `update`) e `reports.view` para o relatório. Sem recurso novo. Aprovado |
| 9.4 | SNMP v2c/v1 | **Aceito, com a community de leitura que já existe** (informada pela equipe de rede), **sem alterar nenhum switch de produção**. A restrição por IP, quando existe, é da equipe de rede e fora deste plano. Risco registrado por switch (v1/v2c trafegam em claro; os 3024/3048 provavelmente só têm v1/v2c). Community de **escrita** nunca é usada nem guardada. **Revisado em 18/12/2026** (antes: "community nova, restrita ao IP do servidor") |
| 9.5 | Auditar cada consulta | **Sim**, novo valor `SNMP_QUERY` no enum `AuditAction` (migration pequena). Aprovado |
| 9.6 | Credencial em HTTP | **Nenhuma senha SNMP digitada a cada consulta.** Credenciais cifradas **antes** do primeiro "Consultar switch" (etapa 2 antes da 3) |
| 9.7 | "Porta diferente" | **Começar sem** essa divergência; entra por modelo na etapa 8 |

## 10. Perguntas abertas

- Quantos switches são e de que marcas? (Etapa 0.)
- Quem é o gateway de cada VLAN (o 6248 é o provável)? Qual é o servidor DHCP?
- Existem switches em pilha ou com portas SFP numeradas fora de 1..N?
- Todos têm IP de gerência cadastrado numa rede `SWITCH_MGMT` e acessível a partir de `192.168.1.192`?

## 11. Não conferido

- Nenhuma biblioteca foi instalada nem testada; `net-snmp` é só candidato.
- Nenhum switch foi consultado; nenhuma MIB foi conferida num equipamento real.
- O banco de produção não foi lido (o `SELECT` da seção 8 não foi executado).
- Não há ainda medida de carga: o limite de linhas e o tempo máximo da consulta saem dos primeiros testes.

## Histórico

- 2026-12-18: análise escrita (este documento), a partir do plano geral e do código atual dos dois repositórios. Nada alterado. Aguarda o ok do Willian e a etapa 0.
- 2026-12-18: Willian aprovou o desenho e as decisões 9.1 a 9.5 e 9.7; **9.6 reordenou as etapas** (credenciais cifradas antes do primeiro "Consultar switch"). Registrados os modelos lembrados (HP 1910, HP 1920, Dell PowerConnect 6248, 3024 e 3048) com o que provavelmente suportam e o que confirmar (seção 6A), e as alternativas para MAC → IP (seção 6B).
- 2026-12-18: **Willian não alterará a configuração dos switches de produção.** Etapa 0 reescrita: (a) sondagem somente leitura da produção com a community existente e (b) switch de bancada, único em que o SNMP será configurado, para desenvolver as etapas 1 a 3 e gerar fixtures (anonimizadas). Decisão 9.4 revisada. Os comandos para o switch de bancada saem quando o Willian disser o modelo.
- 2026-12-18: **Fase 2 pausada até 18/01/2027.** Switch de bancada: Dell N3048P, sem cabo console para zerar. Nada configurado, nenhuma sondagem executada. Na retomada, passar os comandos de SNMP somente leitura para o N3048P (só o de bancada).
