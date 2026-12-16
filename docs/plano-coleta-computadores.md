# Plano: Fase 1 — script de coleta para computadores

Situação: **etapas 1 e 2 concluídas em 16/12/2026** (seções 8 e 9); aguardando o ok do
Willian para a etapa 3. Branches `feat/coleta-computadores` nos dois repositórios, sem commit
da etapa 2 ainda (a decidir).
Origem: Fase 1 de `docs/plano-inventario-monitoramento.md`.

Legenda: **[SUPOSIÇÃO]** = deduzido dos documentos, ainda não conferido. **[CONFIRMADO]** e
**[CORRIGIDO]** = conferido na etapa 1 (detalhes na seção 8).

---

## 1. Objetivo e cenário de uso

A TI vai fazer o **levantamento de todos os computadores**. O técnico senta no computador,
roda o script, abre o NetManager **nesse mesmo computador** e o formulário de cadastro
aparece preenchido. Ele completa o que só ele sabe (departamento, local, patrimônio,
usuário) e salva. Nada é gravado sem confirmação.

Também pode cadastrar de outro computador, com os dados anotados (digitando, como hoje,
ou importando o arquivo gerado pelo script).

A execução de scripts PowerShell fica liberada durante o levantamento e é bloqueada
depois. Ou seja, a coleta é uma **ferramenta de levantamento**, não um recurso permanente.

## 2. Decisões do Willian (16/12/2026)

| Pergunta | Resposta | Efeito no plano |
|---|---|---|
| Certificado do Caddy nos computadores | Não será instalado; HTTP está em avaliação | Sem envio direto do script para o servidor (seção 3) |
| Política de scripts | Liberada durante o cadastro, bloqueada depois | Script não precisa de assinatura; comando com `-ExecutionPolicy Bypass` basta |
| Campos novos (série, fabricante, modelo) | **Não** | Sem migration no `Computer` |
| Onde o técnico cadastra | No próprio computador (ou em outro, com os dados anotados) | Colar/importar na mesma máquina resolve |

**Dados coletados (só estes):** hostname, processador, disco, memória, sistema operacional,
IP e MAC.

Fora da coleta: número de série, fabricante, modelo, ID do AnyDesk e usuário logado.

---

## 3. Como os dados chegam ao formulário

### Escolhida: o script gera um texto/arquivo e o técnico cola ou importa na tela

1. O técnico baixa o script pela tela (ou de um pendrive/pasta da TI) e roda.
2. O script mostra os dados na tela, **copia para a área de transferência** e salva
   `coleta-<hostname>.json` na pasta atual.
3. No formulário de computador, botão **"Importar coleta"**: colar o texto (Ctrl+V) ou
   escolher o arquivo.
4. O formulário é preenchido; o técnico confere e salva.

Por que esta e não a do plano geral (código de uso único + envio direto):
- Sem certificado, o PowerShell **recusa** o HTTPS do servidor, e desligar a verificação
  deixaria qualquer um na rede se passar pelo servidor.
- Se o sistema passar para HTTP, o envio direto funcionaria, mas os dados iriam abertos na
  rede e o endpoint sem login continuaria sendo um ponto de ataque.
- Como o técnico está no próprio computador, colar é tão rápido quanto o envio direto.
- **Some do escopo:** código de uso único, tabela nova, rota sem login, limite de
  tentativas, polling e limpeza de coletas vencidas.

### Descartadas

- **Código de uso único + envio direto:** pelos motivos acima. Pode voltar a ser avaliada se
  um dia o certificado for distribuído.
- **Coleta remota a partir do servidor (WinRM):** exige credencial de administrador do
  domínio e WinRM liberado nas máquinas.

### Formato do texto

JSON com cabeçalho de versão, por exemplo:

```json
{ "formato": "netmanager-coleta", "versao": 1, "coletadoEm": "2026-12-16T10:00:00-03:00",
  "processador": "...", "memoriaGB": 16, "sistema": { "nome": "...", "versao": "23H2", "build": "22631" },
  "discos": [ { "tipo": "SSD", "tamanhoGB": 256, "sistema": true } ],
  "placas": [ { "nome": "...", "ipv4": "...", "mac": "...", "dhcp": true, "gateway": true } ] }
```

A tela recusa texto que não seja desse formato ("Isto não parece uma coleta do
NetManager"). O back valida de novo com zod `.strict()` e tamanhos máximos.

---

## 4. O script

- **Windows PowerShell 5.1** (vem no Windows 10/11), com `Get-CimInstance`.
  `Set-Clipboard` existe no 5.1.
- **Sem administrador.** **[SUPOSIÇÃO]** As classes usadas leem sem administrador; conferir
  no teste com usuário comum.
- **Obtenção:** botão "Baixar script" no diálogo de importação, servindo um arquivo
  estático do front (**[CONFIRMADO]** `public/scripts/`, ver 8.5; o link precisa do atributo
  `download`). Junto, um `coletar.cmd` que chama
  `powershell -NoProfile -ExecutionPolicy Bypass -File coleta-netmanager.ps1`, para rodar
  com duplo clique.
  - Atenção: se o computador ainda não tiver o NetManager aberto com o aviso de "Não seguro"
    aceito, o download pelo navegador funciona igual (é o navegador, não o PowerShell, que
    baixa). Para muitas máquinas, um pendrive ou pasta da TI com o script é mais prático.
- **Sem acesso à rede:** o script não conecta em nada.

### Como cada dado é obtido

| Dado | Origem | Observação |
|---|---|---|
| Processador | `Win32_Processor.Name` | O catálogo só tem a **família** ("Intel Core i5"), não o modelo; o back extrai a família (seção 5, 8.2) |
| Memória | soma de `Win32_PhysicalMemory.Capacity`, em GB | **[CORRIGIDO]** o campo é texto sem espaço (`"16GB"`), escolhido numa lista fixa (8.1) |
| Sistema operacional | `Win32_OperatingSystem.Caption` (+ `DisplayVersion` e build só para exibir) | **[CORRIGIDO]** o catálogo tem só a edição ("Windows 11 Pro"); versão e build não entram no campo (8.2) |
| Disco | `Win32_DiskDrive` / `MSFT_PhysicalDisk` (tipo SSD/HDD e tamanho) | Ver "vários discos" |
| IP e MAC | `Win32_NetworkAdapterConfiguration` com IPv4 ativo | Ver "várias placas" |
| Hostname | `$env:COMPUTERNAME` | |

### Vários discos

O campo Disco recebe **o disco onde está o C:**. Os demais aparecem na tela, só para
consulta (não vão para o banco). **[CORRIGIDO]** O nome é montado como "tamanho + tipo",
no estilo do catálogo: `256GB SSD`, `512GB NVMe M.2`, `1TB HDD` (e não `SSD 256 GB`).
O tamanho do Windows não é redondo (um SSD de 256 GB reporta ~256,06 GB; um de 240 GB, ~240,06
GB), então o back aproxima para o tamanho comercial do catálogo (8.2).
Guardar vários discos exigiria mudar o banco; fica no backlog, se fizer falta.

### Várias placas de rede

O script envia **todas** as placas físicas com IPv4 ativo (ignora Hyper-V, VirtualBox, VPN
e loopback). Sugerida: a placa cujo IP pertence a uma rede `GENERAL_DATA` cadastrada
(empate: a com gateway padrão; depois a cabeada). O técnico pode trocar num select; o MAC
acompanha a placa escolhida.

### Modo de teste

`-SomenteMostrar`: mostra os dados sem copiar nem salvar arquivo.

---

## 5. Sugestões e conferências (no back)

Uma rota **com login**, por exemplo `POST /api/computers/collection/resolve`, recebe o JSON
e devolve as sugestões. Fica no back para ser testada e para respeitar as permissões de IP.

**Catálogos (processador, SO, disco):** normaliza o texto e compara com os nomes do catálogo
(regras por catálogo em 8.2: processador por família, SO por prefixo de palavras, disco por
tamanho aproximado + tipo).
- Achou → pré-seleciona.
- Não achou → select vazio, com "Coletado: ..." ao lado para o técnico escolher.
- **Não cria** item novo no catálogo (a tela de opções de computador é outro item do
  backlog). Durante o levantamento, vale cadastrar antes as opções mais comuns pelo seed.

**IP** (reaproveita `verifyIpAddress(endereço, "GENERAL_DATA", role)`, a lógica por papel de
`GET /ip-addresses/verify`; detalhes em 8.4):
- Não pertence a nenhuma rede cadastrada → aviso, campo IP vazio.
- Já em uso ou reservado → aviso, campo IP vazio. **Nunca** diz quem usa o IP. USER e
  CAM_OPERATOR recebem só "indisponível"; ADMIN e SUPERADM recebem também o status
  (em uso ou reservado).
- Se o IP já é o do **próprio computador** (edição, ou importar de novo), não é conflito:
  comparar com o IP atual do ativo antes de avisar.
- Obtido por DHCP → aviso "este IP pode mudar".

**Duplicado:** se o MAC ou o hostname já está em **outro computador**, aviso
"Possível duplicado" com link para o ativo. A busca é só na tabela de computadores, nunca em
outros tipos. O link vale para os 4 papéis que importam (todos veem computadores); mesmo
assim, o back confere `can(role, "assets", "viewDetails")` antes de devolver o id. MAC: igual
(sem diferenciar maiúsculas, `-` e `:` normalizados); hostname: sem diferenciar maiúsculas,
só aviso (o banco não exige hostname único). No levantamento de todas as máquinas, isso evita
cadastro em dobro.

**Na edição de um computador já cadastrado:** quadro **"Atual × Coletado"** por campo, com
caixas de seleção marcadas só onde mudou. O técnico escolhe o que aplicar.

**Auditoria:** o salvamento já é auditado (CREATE/UPDATE). Acrescentar
`details.source = "coleta"`, sem valor novo no enum.

---

## 6. Permissões (entra no `docs/permissoes.md`, regra + Histórico, no mesmo PR)

- "Importar coleta" e a rota de sugestões: quem pode **criar** (cadastro) ou **editar**
  (edição) computadores: SUPERADM, ADMIN, USER e CAM_OPERATOR. PRINTER_OPERATOR não.
- Mensagens de IP seguem o escopo de IP de cada papel (não revelam o ativo que usa o IP).
- Nenhuma rota sem login.

---

## 7. Etapas (um commit por etapa, parar para "ok" em cada uma)

Back (branch → `dev` → `main`):
1. ✅ Conferir as suposições no código (formato de `memory`, nomes nos catálogos de
   processador/SO/disco, como checar IP e MAC sem vazar dados por papel) e ajustar este plano.
   Feito em 16/12/2026; resultado na seção 8.
2. Schema zod do JSON da coleta + rota `resolve` com correspondência de catálogos.
3. Conferência de IP (rede, uso, DHCP) e de duplicado por MAC, respeitando o papel.
4. `details.source = "coleta"` na auditoria; `permissoes.md` (regra + Histórico); testes
   de integração.

Script:
5. `coleta-netmanager.ps1` + `coletar.cmd`; testar em 2 ou 3 máquinas reais (uma com
   usuário comum, uma com mais de um disco ou placa de rede).

Front (branch → `main`):
6. Botão "Importar coleta" + diálogo (colar ou arquivo, baixar script) no cadastro novo;
   preenchimento com destaque nos campos preenchidos e avisos.
7. "Atual × Coletado" na edição.

Depois: teste no navegador, PRs, merge commit, back antes do front, `sudo netmanager-deploy`.
Atualizar a tabela "Andamento" do `plano-inventario-monitoramento.md` e registrar lá que a
Fase 1 trocou o "código de uso único" por "colar/importar".

## 8. Resultado da etapa 1 (16/12/2026)

Só leitura: nenhum código foi alterado. O banco de dev foi consultado só com `SELECT`.

### 8.1 Formato de `Computer.memory` — [CORRIGIDO]

- No Prisma é `String?`; o zod do back aceita qualquer texto (`z.string().optional().nullable()`).
- Na prática é o texto **sem espaço**, vindo de uma lista fixa nos dois formulários
  (cadastro e modal de edição) e no filtro de relatórios: `1GB, 2GB, 4GB, 8GB, 12GB, 16GB,
  32GB, 64GB, 128GB`. O seed grava `4GB/8GB/16GB/32GB`. No banco de dev (78 computadores):
  `32GB` 19, `4GB` 18, `8GB` 18, `16GB` 18, `12GB` 2, vazio 3.
- A tela mostra o texto como está (`computer.memory || "N/A"` no detalhe, `"Sem RAM"` na lista).
  O relatório filtra por **igualdade exata** (`computerWhere.memory = valor`).
- **O que muda no plano:**
  - o back devolve `"16GB"` (inteiro + `GB`, sem espaço), nunca `"16 GB"` nem número;
  - a soma do Windows (ex.: 15,9 GB) é arredondada para o inteiro mais próximo, e só vira
    sugestão se estiver na lista acima;
  - fora da lista (3, 20, 256 GB...): campo vazio + "Coletado: 20 GB", porque um `<Select>`
    com valor que não está nas opções fica em branco;
  - **Decisão do Willian (16/12):** acrescentar 6GB, 24GB e 48GB às listas, em ordem numérica.
    Feito (seção 9.1).

### 8.2 Catálogos — [CORRIGIDO] (nomes bem diferentes do que o plano supunha)

Banco de dev idêntico ao seed (`prisma/computer-options.seed.ts`; sem nomes extras).

| Catálogo | Qtde | Estilo dos nomes | Exemplos |
|---|---|---|---|
| Processador | 26 | **só família**, sem modelo | `Intel Core i5`, `Intel Core Ultra 7`, `AMD Ryzen 5`, `Intel Core 2 Duo`, `Intel Pentium Dual-Core`, `Intel Xeon` |
| Sistema operacional | 34 | edição, **sem versão/build** | `Windows 10 Pro`, `Windows 11 Home`, `Windows 8.1 Pro`, `Windows Server 2019`, `Ubuntu Desktop 24.04 LTS` |
| Disco | 27 | `<tamanho> <tipo>` | `256GB SSD`, `512GB NVMe M.2`, `1TB HDD`, `500GB HDD` |

Regras de correspondência para a etapa 2 (a testar com textos reais de `Win32_Processor.Name`
e `Win32_OperatingSystem.Caption`):
- **Processador:** extrair a família do nome completo (`Intel(R) Core(TM) i5-10400 CPU @
  2.90GHz` → `Intel Core i5`; `AMD Ryzen 5 PRO 3400G` → `AMD Ryzen 5`; `Core(TM) Ultra 7 155H`
  → `Intel Core Ultra 7`; `Core(TM)2 Duo` → `Intel Core 2 Duo`). Preferir sempre o nome mais
  longo do catálogo que case (`Pentium Dual-Core` antes de `Pentium`; `Threadripper` antes de
  `Ryzen 7`). O modelo completo (`i5-10400`) aparece em "Coletado: ..." na tela, mas o campo
  guarda só a família. Sem família no catálogo (ex.: `Intel N100`, `Core i3` novo com outro
  formato): vazio + "Coletado".
- **SO:** tirar `Microsoft `; casar pelo **maior nome do catálogo que seja prefixo, por
  palavra inteira**, do texto restante. Assim `Windows 11 Home Single Language` →
  `Windows 11 Home`, `Windows 10 Enterprise LTSC` → `Windows 10 Enterprise`, `Windows Server
  2019 Standard` → `Windows Server 2019`, e `Windows 8.1 Pro` não vira `Windows 8`. Versão
  (`23H2`) e build só aparecem no texto "Coletado", não casam com nada.
- **Disco:** tipo do script (`NVMe` se `BusType` NVMe, senão `SSD`/`HDD` por `MediaType`) +
  tamanho decimal (bytes ÷ 10⁹) aproximado ao tamanho comercial do catálogo (tolerância
  de ~1,5%: 240/250/256 e 480/500/512 são distinguíveis). Combinações que não existem no
  catálogo (ex.: `120GB NVMe M.2`, `1,5TB`) ficam vazias + "Coletado". Disco "tipo
  desconhecido" (`MediaType` Unspecified, comum em virtualização ou RAID) → vazio.
- Sem criar item novo no catálogo (como já decidido). Antes do levantamento, vale revisar com o
  Willian quais famílias/discos comuns da organização faltam e acrescentá-los **pelo seed**
  (upsert idempotente), por exemplo `1TB NVMe M.2` já existe, mas `120GB NVMe M.2` não.

### 8.3 Migrations — [CORRIGIDO] (é a documentação que está errada)

- **Existem 5**: `0_init`, `20261028000000_audit_log_restrict`,
  `20261130000000_computer_username_optional`, `20261203000000_printer_operator_role`,
  `20261209000000_audit_password_reset`. As 5 estão em `_prisma_migrations` do banco de dev.
  `prisma.config.ts` aponta para `prisma/migrations`, e o `CLAUDE.md` do back está correto
  (`migrate dev`, `migrate deploy` em produção).
- **`docs/backend.md` está desatualizado** em dois trechos: a árvore de pastas (linha ~48:
  "pasta inexistente, M10") e a seção "Migrations" (~102: "Não existem... `db push`"). O M10 já
  foi resolvido em 28/10/2026. **Proposta:** corrigir esses dois trechos num commit de
  documentação à parte (não mexi neles agora, a pedido de só alterar este plano).
- **Efeito no plano:** nenhum. A Fase 1 não cria coluna nem tabela (decisão de 16/12), então
  não há migration nova; se isso mudar, usar `migrate dev` e `migrate deploy` no deploy.

### 8.4 Checar IP, MAC e hostname sem vazar dados — [CONFIRMADO] com ajustes

Como o PRINTER_OPERATOR foi tratado: `resolveFreeIpByAddress` (`assets.service.ts`) recusa com
mensagem mínima e nunca diz quem usa o IP. Mas ela é **do PRINTER_OPERATOR**: o texto fixo diz
"para impressoras" e só aceita `GENERAL_DATA`. Para a coleta, a melhor base é
`verifyIpAddress(endereço, tipo, role)` (`ipaddress.service.ts`, usada por
`GET /api/ip-addresses/verify`), que já decide por papel:

| Situação | Quem vê o quê |
|---|---|
| IP em rede fora do alcance do papel (VLAN de câmeras para o USER) | "indisponível", sem revelar que existe |
| IP inexistente | "não está cadastrado na infraestrutura" |
| Rede de tipo diferente do esperado | mensagem de conflito de escopo (rede, não ativo) |
| IP em uso/reservado | ADMIN e SUPERADM: "em uso (Status: X)"; USER e CAM_OPERATOR (em `GENERAL_DATA`): só "indisponível" |
| Quem usa o IP | **ninguém** (a função não consulta o ativo) |

- A rota `resolve` chama a função como ADMIN/SUPERADM/USER/CAM_OPERATOR; computador só aceita
  rede `GENERAL_DATA`. A permissão `ipFree.view` já cobre os 4 papéis.
- **Ajuste novo:** na edição, o IP atual do próprio computador está `IN_USE`; comparar com o
  `ipId` do ativo para não acusar conflito (seção 5).
- **MAC e hostname:** hoje só o cadastro recusa duplicado (`errorHandler.ts`: "O endereço MAC
  "X" já está cadastrado em outro ativo", que não diz qual). `Computer.mac` é `@unique`
  **por tabela** (câmera, switch e AP têm o seu), então o mesmo MAC pode existir em outro
  tipo sem erro; `hostname` tem só índice. Para o aviso de duplicado: consulta só em
  `Computer`, MAC normalizado (`macSchema` aceita `-` ou `:` e grava maiúsculo com `:`),
  hostname sem diferenciar maiúsculas. Todos os 4 papéis que importam veem computadores
  (`assets.view` e `viewDetails` = todos menos PRINTER_OPERATOR), então devolver o link não vaza
  nada; a checagem de `viewDetails` fica como proteção caso a matriz mude. Não consultar
  câmera, switch nem AP: USER não vê câmera.
- O formato do MAC do script (`AA-BB-...` do Windows) já passa no `macSchema` do computador.

### 8.5 `public/` serve `.ps1` e `.cmd`? — [CONFIRMADO] (testado de verdade)

Criei `teste.ps1` e `teste.cmd` em `public/scripts/`, subi `next dev` na porta 3999 e os
removi depois:
- Os dois respondem **200**, `Content-Type: application/octet-stream`, conteúdo intacto,
  **sem login**: o `matcher` do `proxy.ts` não cobre `/scripts`, enquanto `/assets/...` sem
  cookie dá 307 para `/login`. Ou seja, o script é público dentro da rede. É aceitável: não
  tem segredo, não acessa nada da API.
- Sem `Content-Disposition`; como o tipo é `octet-stream`, o navegador baixa mesmo assim, mas
  o botão deve usar `<a href="/scripts/..." download>` para garantir o nome do arquivo.
- **Pontos para a etapa 5:**
  - `coleta-netmanager.ps1` em **UTF-8 com BOM** e **CRLF** (o PowerShell 5.1 lê arquivo sem
    BOM como ANSI e estraga acentos). O `coletar.cmd` em ASCII puro, CRLF. Não há
    `.gitattributes`: acrescentar `public/scripts/* text eol=crlf` para o Git não normalizar.
  - Baixado pelo navegador, o arquivo ganha a marca "da Internet" (Mark of the Web) em alguns
    casos; com `-ExecutionPolicy Bypass` no `.cmd` isso não bloqueia, mas vale testar. Rodar o
    `.ps1` direto (sem o `.cmd`) pode ser bloqueado pela política; o aviso na tela do diálogo
    deve mandar usar o `.cmd`.
  - Em produção o Caddy/Nginx pode mudar o `Content-Type`; testar no deploy.

### 8.6 O que **não** foi conferido

- Nenhuma classe do Windows (`Win32_*`, `MSFT_PhysicalDisk`) foi executada: continua
  **[SUPOSIÇÃO]** que leem sem administrador (etapa 5, com usuário comum).
- O download em produção (atrás do proxy) e com Mark of the Web.
- As regras de correspondência de 8.2 são projeto; ainda não há teste com nomes reais.

### 8.7 O que muda nas etapas

- Etapa 2: formato `"16GB"`; regras de 8.2; normalizar MAC. ✅ (seção 9)
- Etapa 3: usar `verifyIpAddress`; ignorar o IP atual do próprio ativo; duplicado só em
  `Computer`.
- Etapa 5: BOM/CRLF e `.gitattributes`; `download` no link.
- Fora do plano: corrigir `docs/backend.md` (8.3).

## 9. Etapa 2 — feita em 16/12/2026

### 9.1 Listas de memória (front)

Novo `src/lib/memory-options.ts` (`MEMORY_OPTIONS`: 1, 2, 4, **6**, 8, 12, 16, **24**, 32, **48**,
64, 128GB). O cadastro, o modal de edição e o filtro de relatórios passaram a usar essa
constante. Efeito colateral aceito: o modal de edição tinha uma lista menor (4, 8, 12, 16, 32,
64GB) e agora oferece as mesmas opções dos outros dois. O back não tem lista (campo livre);
`computer-collection.ts` guarda uma cópia, com comentário apontando para o arquivo do front.

### 9.2 Back

| Arquivo | O que faz |
|---|---|
| `validators/computer-collection.validator.ts` | zod `.strict()` do JSON da coleta e do envelope de resposta |
| `lib/computer-collection.ts` | correspondência (funções puras): memória, processador, SO, disco |
| `services/computer-collection.service.ts` | lê os 3 catálogos e monta as sugestões; não grava nada |
| `controllers/computer-collection.controller.ts`, `routes/computer-collection.ts` | `POST /api/computers/collection/resolve` |

- **Permissão:** login + `assets.create` **ou** `assets.update` (`requireAnyPermission`): SUPERADM,
  ADMIN, USER e CAM_OPERATOR; PRINTER_OPERATOR recebe 403; sem login, 401. Nenhuma rota nova sem
  login. Como a rota só sugere e não grava, não entra na auditoria; o `details.source = "coleta"`
  fica para a etapa 4.
- **Formato aceito (versão 1):**
  - raiz: `formato` (`"netmanager-coleta"`), `versao` (`1`), `coletadoEm` (ISO com fuso; aceita as
    7 casas decimais do PowerShell), `hostname`, `processador`, `memoriaGB` (número),
    `sistema {nome, versao?, build?}`, `discos[]` (até 32), `placas[]` (até 32);
  - disco: `tipo` (`SSD` | `HDD` | `NVME` | `DESCONHECIDO`), `tamanhoGB` (decimal, bytes ÷ 10⁹),
    `sistema` (disco do C:);
  - placa: `nome`, `ipv4`, `mac` (aceita `-` ou `:`, grava `AA:BB:...`), `dhcp`, `gateway`;
  - tamanhos máximos de texto; qualquer campo a mais ou a menos dá 400, e a mensagem do
    `.strict()` diz o campo (M26). O exemplo da seção 3 ganhou `hostname` e o tipo `NVME`.
- **Resposta:** `{ data: { hostname, memory, processor, operatingSystem, disk } }`; cada um é
  `{ suggested, collected }`. `suggested` é `{id, name}` do catálogo (memória: o texto `"16GB"`) ou
  `null`. `collected` é o texto para o "Coletado: ..." (ex.: `"15,9 GB"`, `"SSD 256 GB"`,
  `"Microsoft Windows 11 Pro 23H2 (build 22631)"`). Disco: só o do `sistema`; sem ele,
  `suggested` e `collected` são `null`. Não cria item de catálogo. **IP, MAC e duplicados não
  estão nesta resposta: são a etapa 3** (as placas já são validadas, mas não analisadas).
- **Regras de correspondência** (as de 8.2, implementadas): processador por família com
  expressões (Core i3–i9, Core Ultra, Core 2 Duo/Quad, Pentium Dual-Core antes de Pentium,
  Ryzen, Threadripper, A-Series, ...), sempre confirmando que a família existe no catálogo; SO
  pelo maior nome-prefixo por palavra inteira, sem "Microsoft"; disco por tipo + tamanho com
  tolerância de 2% (240/250/256 e 480/500/512 não se confundem); memória arredondada, só se
  estiver na lista.

### 9.3 Verificação

- Back: `tsc --noEmit` e `eslint src` limpos; `vitest` completo: **824 testes passando**
  (34 arquivos), incluindo:
  - `lib/computer-collection.test.ts` (42 casos: 15 nomes reais de processador, 8 captions de SO,
    11 tamanhos de disco, memória e rótulos);
  - `routes/computer-collection.int.test.ts` (4 papéis com sugestão, sem correspondência, sem disco
    do sistema, catálogo intocado, 403/401, formato e versão errados, campo extra, IP e MAC
    inválidos e lista grande);
  - linha nova em `strict-body.int.test.ts`.
- Front: `pnpm typecheck` e `pnpm test` (693) ok; `pnpm lint` com 0 erros (16 avisos antigos).
- **Não testado:** a rota no navegador/curl com o back real (só `app.inject`); as telas das listas
  de memória no navegador (nenhum teste cobre a ordem das opções); nomes reais de máquinas da
  organização (os 15 processadores e 8 captions dos testes são exemplos conhecidos do formato do
  Windows, não coletados); `docs/permissoes.md` **não** foi alterado ainda, porque a rota não muda
  a matriz (usa `assets.create`/`update`); a linha sobre a rota entra na etapa 4, com a regra e
  o Histórico.

### 9.4 Decisão pendente

- O processador guarda só a família; o modelo (`i5-10400`) aparece em "Coletado" e se perde ao
  salvar. Se a TI quiser guardá-lo, a opção sem migration é acrescentá-lo às `notes` na
  importação (o técnico vê e pode apagar). Padrão adotado: **não** gravar.

## Pendências fora deste plano

- **HTTP × HTTPS:** o Willian cogita passar para HTTP. Hoje o contexto registra "manter
  HTTPS". Decidir antes de mudar: em HTTP, senhas de login e o cookie de sessão trafegam
  abertos na rede interna.

## Histórico

- 2026-12-16: análise escrita (código de uso único + envio direto, com reserva em arquivo).
- 2026-12-16: respostas do Willian: sem certificado nos computadores, scripts liberados só
  no levantamento, sem campos novos, técnico cadastra no próprio computador. Plano trocado
  para "colar/importar" e dados limitados a processador, disco, memória, SO, IP e MAC.
- 2026-12-16: hostname confirmado na coleta. Plano aprovado.
- 2026-12-16: etapa 2: listas de memória com 6/24/48GB (front), `backend.md` corrigido (commit à parte), rota `resolve` no back (seção 9).
- 2026-12-16: etapa 1 concluída (seção 8). Corrigidos: formato da memória (`"16GB"`), nomes
  dos catálogos (só família, edição e `<tamanho> <tipo>`), migrations (existem 5; o
  `backend.md` é que está desatualizado). Confirmados: checagem de IP por papel
  (`verifyIpAddress`) e `public/scripts/` servindo `.ps1` e `.cmd`.
