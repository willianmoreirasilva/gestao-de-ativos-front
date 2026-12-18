# Plano: Fase 2 — descoberta pela rede (SNMP nos switches)

Situação: **desenho aprovado pelo Willian (18/12/2026); nenhum código foi escrito.** Próximo passo: etapa 0 (levantamento dos switches, a cargo do Willian e da equipe de rede).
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
8. **Alcance de rede:** o servidor (`192.168.1.192`) precisa alcançar o IP de gerência de cada switch (rede `SWITCH_MGMT`) por UDP 161, e o switch precisa liberar esse IP.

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

**Etapa 0 — Levantamento (fora do código, do Willian e da equipe de rede; bloqueia o resto).**
Saber quais switches existem, o que cada um suporta e liberar o SNMP (seções 6A e 8). Entrega: uma tabela no `docs/` com marca, modelo, firmware, IP, L2/L3, versão de SNMP e resultado de um `snmpwalk` de teste feito a partir do servidor.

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

Switches lembrados pelo Willian (18/12/2026), **lista incompleta**: a equipe que administra a rede fará o levantamento completo. Tudo abaixo é **provável, não confirmado**: foi deduzido de conhecimento geral dos modelos e de pesquisas na web (posts de comunidade e manuais de modelos vizinhos); **nenhum equipamento foi consultado**. A coluna "Confirmar no equipamento" é o que o `snmpwalk` de teste e o painel precisam responder.

| Modelo | Papel provável | SNMP provável | Tabela de MACs (MIB) | L3 / ARP | Confirmar no equipamento |
|---|---|---|---|---|---|
| **Dell PowerConnect 6248** | Switch L3 de 48 portas, **provável gateway/ARP** de VLANs | v1, v2c e v3 (MD5/SHA; privacidade provavelmente **só DES**, sem AES, como no manual do 6220/6348) | `Q-BRIDGE-MIB::dot1qTpFdbTable` (confirmado por um técnico da Dell em post de 2009, firmware 3.0, não para o firmware atual); `BRIDGE-MIB` a confirmar | Sim, se o roteamento estiver ligado: `ipNetToMediaTable` (ARP) | Firmware; se `dot1d` responde; se o ARP lista as VLANs de usuário; se v3 aceita AES; limite por IP na community |
| **HP 1910** (OfficeConnect/V1910, base Comware) | Switch L2 gerenciável (web) | v1, v2c e v3 | `BRIDGE-MIB` e/ou `Q-BRIDGE-MIB` (a confirmar) | **Provavelmente não** (L2; rota estática no máximo) | Firmware; se o CLI completo existe; se a community/usuário aceita restrição por ACL; ifName e numeração das portas |
| **HP 1920** (base Comware) | Switch L2 gerenciável (web), com algumas funções L3 básicas | v1, v2c e v3 | `BRIDGE-MIB` e/ou `Q-BRIDGE-MIB` (a confirmar) | Provavelmente só roteamento estático; **não** é o gateway (a confirmar) | Idem 1910; versão do Comware; se há ARP útil |
| **Dell PowerConnect 3024** | Switch L2 antigo, 24 portas | **Provável só v1 e/ou v2c** (relatos de comunidade apontam v1 apenas); **sem v3** | `BRIDGE-MIB` (dot1d), possivelmente com MIB própria do fabricante (`POWERCONNECT3024-MIB`) | Não | Se responde a v2c ou só a v1; se lista as portas (`ifTable`) e a tabela de MACs; se há como limitar a community ao IP do servidor |
| **Dell PowerConnect 3048** | Idem 3024, 48 portas | Idem 3024 | Idem 3024 (`POWERCONNECT3048-MIB`) | Não | Idem 3024 |

Consequências para o desenho:

- **3024/3048 em v1:** não há `GETBULK`, só `GETNEXT` (mais lento, mais pacotes); a community trafega aberta; sem v3 nem como proteger. Aceitar só com community própria (nunca `public`), restrita ao IP do servidor **se o equipamento permitir**, e com o risco registrado (decisão 9.4). Relatos de ferramentas de monitoramento (Observium) indicam que esses modelos antigos às vezes devolvem a identificação mas **não as portas**: confirmar se a `ifTable` e a tabela de MACs respondem.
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
- **SNMP v3** `authPriv` (SHA + AES) somente leitura. **v2c** só como último recurso, com community diferente de `public` e acesso restrito ao IP do servidor; a community trafega aberta na rede (decisão 9.4).
- **HTTP:** o sistema roda em HTTP desde 18/12/2026 (`docs/plano-http.md`). **Decidido pelo Willian: nenhuma senha SNMP é digitada a cada consulta** (9.6). A credencial é digitada uma vez, no cadastro (etapa 2), e a partir daí fica cifrada no servidor; esse único envio em HTTP é o mesmo risco que a senha de login já tem e precisa estar registrado e aceito.

## 8. O que preciso do Willian fora do código

1. **Levantar os switches.** O NetManager guarda marca, modelo, nº de portas e o IP de gerência. Para saber o que já está cadastrado, rodar no servidor (só leitura; **não executei**):
   ```bash
   sudo -u postgres psql netmanager -c "SELECT a.patrimony, s.hostname, s.vendor, s.model, s.\"totalPorts\", i.address AS ip FROM \"Switch\" s JOIN \"Asset\" a ON a.id = s.id LEFT JOIN \"IpAddress\" i ON i.id = a.\"ipId\" ORDER BY i.\"addressInt\";"
   ```
   (o nome do banco e as aspas dos identificadores estão no `schema.prisma`; ajustar se for outro). Se a lista estiver incompleta ou desatualizada, completar na mão.
2. **Para cada switch:** marca, modelo, versão de firmware, se é **gerenciável**, se é **L2 ou L3** (quem roteia as VLANs), se aceita **SNMP v3**, e o IP de gerência.
3. **Ativar SNMP v3 somente leitura** (usuário com autenticação e criptografia, `authPriv`: SHA e AES) e **liberar a consulta só a partir de `192.168.1.192`** (UDP 161). Onde só houver v2c: community de leitura diferente de `public`, com a mesma restrição por IP.
4. **Credenciais:** definir um usuário/community por switch ou um padrão da organização; guardar as senhas **fora do servidor** (cofre/gerenciador), como a chave de cifra. Não colar senha em conversa nem em arquivo do repositório.
5. **Teste manual de conectividade** a partir do servidor, antes de qualquer código (instala o `snmp`, só leitura; **não executei**):
   ```bash
   sudo apt install snmp
   # v3 (exemplo; ajuste usuário, protocolos e IP)
   snmpwalk -v3 -l authPriv -u USUARIO -a SHA -A 'SENHA_AUTH' -x AES -X 'SENHA_PRIV' IP_DO_SWITCH 1.3.6.1.2.1.1          # sysDescr, sysName
   snmpwalk -v3 -l authPriv -u USUARIO -a SHA -A 'SENHA_AUTH' -x AES -X 'SENHA_PRIV' IP_DO_SWITCH 1.3.6.1.2.1.17.4.3.1.2    # MACs → porta (BRIDGE-MIB)
   snmpwalk -v3 -l authPriv -u USUARIO -a SHA -A 'SENHA_AUTH' -x AES -X 'SENHA_PRIV' IP_DO_SWITCH 1.3.6.1.2.1.31.1.1.1.1    # ifName
   # v2c (último recurso)
   snmpwalk -v2c -c COMMUNITY IP_DO_SWITCH 1.3.6.1.2.1.1
   ```
   A saída (sem senha) de um switch real vira a primeira fixture de teste. **Cuidado:** senha na linha de comando fica no histórico do shell; usar `HISTCONTROL=ignorespace` e um espaço antes do comando, ou o arquivo `~/.snmp/snmp.conf`.
6. **Topologia:** o **gateway de cada VLAN** (roteador, firewall, switch L3 ou o servidor DHCP; o Willian vai descobrir), qual é o **servidor DHCP** e como ler as concessões, e se há stacks ou portas SFP/uplink fora da numeração normal.
7. **Uma janela para o primeiro teste num switch de produção** (consulta de leitura; carga baixa, mas é um equipamento de rede).

## 9. Decisões (Willian, 18/12/2026)

| # | Decisão | Resposta |
|---|---|---|
| 9.1 | Onde roda a rotina | **Dentro do back, só sob demanda**, até a etapa 6. A periódica (etapa 7 e Fase 3) em **serviço separado** (`netmanager-worker`), decidido na etapa 7. Aprovado |
| 9.2 | Retenção | Etapas 1 a 6 não guardam nada. Etapa 7: "visto por último" sobrescrevendo e **90 dias** de divergências, sem coleta bruta. Aprovado |
| 9.3 | Permissões | **Só SUPERADM e ADMIN**, reaproveitando `networkDevices` (consultar = `viewSecrets`, credencial = `update`) e `reports.view` para o relatório. Sem recurso novo. Aprovado |
| 9.4 | SNMP v2c/v1 | **Aceito** onde não houver v3, com community diferente de `public`, restrita ao IP do servidor **quando o equipamento permitir**, e risco registrado por switch (os 3024/3048 provavelmente só têm v1/v2c) |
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
