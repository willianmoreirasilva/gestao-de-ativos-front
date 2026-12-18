# Plano: Fase 1 — script de coleta para computadores

Situação: **CONCLUÍDO em 18/12/2026** (etapas 1 a 7, em produção). PRs: back #14; front #12 (etapas 1 a 6b) e #13 (etapa 7).

Etapas 1 a 6b entraram pelo PR #12 do front e pelo #14 do back; a etapa 7, pelo #13 do front.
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
   Inclui o selo "via coleta" na tela de auditoria (`details.source`) e o envio de
   `source: "coleta"` ao salvar.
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

### 9.4 Decisão: modelo do processador nas notes (Willian, 16/12)

- O campo Processador guarda só a família (`Intel Core i5`). O **modelo completo vai para as
  `notes`** na importação, como uma linha `CPU coletada: Intel Core i5-10400`.
- Regras (implementadas na etapa 6, no front):
  - **só acrescenta**: se as notes já têm texto, a linha entra no fim, depois de uma quebra de
    linha; nunca substitui nem apaga o que existe;
  - se as notes já contêm exatamente essa linha (importar duas vezes), não repete;
  - se o modelo for outro (CPU trocada), acrescenta a linha nova e mantém a antiga;
  - o técnico vê o campo preenchido antes de salvar e pode apagar a linha.
- O back já devolve `processor.collected` **limpo** (`Intel Core i5-10400`, sem `(R)`, `(TM)`,
  `CPU` nem `@ 2.90GHz`), então o front só monta `CPU coletada: ${collected}`. Vale também quando
  o processador não casa com o catálogo (`Intel N100`).
- Na edição ("Atual × Coletado", etapa 7), a linha é uma opção à parte do quadro.
- **Discos adicionais (Willian, 17/12):** o disco do sistema vai para o campo Disco; os demais
  discos coletados entram nas notes, **no mesmo esquema da CPU** (só acrescenta, sem repetir linha
  idêntica): `Disco adicional coletado: SSD 120 GB`. Se o script não marcou nenhum disco como do
  sistema, todos entram como `Disco coletado: ...`. Sem campo novo e sem migration. Texto do disco
  igual ao que o back mostra (`SSD 250 GB`, `HDD 1 TB`, `NVMe M.2 512 GB`).

## 10. Etapa 3 — feita em 16/12/2026 (back)

Mesma rota da etapa 2, que agora também confere IP, MAC e hostname. Nada é gravado.

### 10.1 Contrato

- **Query opcional `?assetId=<uuid>`** (edição): id do **ativo** (o da URL `/assets/:id`). Se o
  ativo não existe ou não é um computador: 404 "Computador não encontrado."; `assetId` que não é
  UUID: 400. Com ele, o IP, o MAC e o hostname do próprio computador não contam como conflito.
- **Resposta**, além do que já havia (seção 9.2):
  - `cards[]`: cada placa enviada (MAC já normalizado) com:
    - `ip`: `{ state, message }`. `state` é `available`, `own` (já é o IP deste computador),
      `unavailable`, `in_use`, `not_registered` ou `wrong_network`; `message` é o texto do aviso
      (`null` para `available` e `own`);
    - `duplicate`: outro computador com o mesmo MAC, ou `null`;
  - `hostnameDuplicates[]`: outros computadores com o mesmo hostname (sem diferenciar maiúsculas,
    no máximo 10);
  - `suggestedCard`: índice da placa sugerida, ou `null` se nenhuma tem IP de rede de computadores.
- **Duplicado:** `{ assetId, patrimony, hostname }`. Quem não pode ver o computador
  (`assets.viewDetails`) recebe os três como `null` (só o aviso, sem link). Hoje os 4 papéis que
  usam a rota podem ver, então o caminho `null` só protege contra mudança futura da matriz e
  **não tem teste** (nenhum papel o exercita).

### 10.2 Regras

- **IP:** `verifyIpAddress(ip, "GENERAL_DATA", role)`, com um campo novo `reason`
  (`unavailable`, `not_registered`, `wrong_network`, `in_use`) para o código não depender do texto.
  A rota `/ip-addresses/verify` continua igual (o controller só envia `success` e `error`).
  - ADMIN e SUPERADM: "já está em uso (Status: IN_USE/RESERVED)"; USER e CAM_OPERATOR: só
    "O IP X está indisponível."; a VLAN de câmeras também é só "indisponível" para o USER.
  - **Ninguém** recebe quem usa o IP, nem o patrimônio nem o hostname do dono.
  - "DHCP" não vem do banco: o front lê `cards[].dhcp` (campo do script).
- **MAC:** consulta só em `Computer.mac` (normalizado, maiúsculo com `:`); MAC de câmera, switch
  ou AP não conta (o USER nem vê câmera).
- **Placa sugerida:** entre as placas cujo IP está em rede de computadores cadastrada (`available`,
  `own`, `in_use`, `unavailable`; não `not_registered` nem `wrong_network`): primeiro a com gateway
  padrão, depois a cabeada (nome sem `wi-fi`, `wireless`, `wlan`, `802.11`), depois a primeira.
  - Limite: para o USER, `unavailable` pode ser uma rede de câmeras; a placa ainda entra como
    candidata (o aviso de IP indisponível aparece de qualquer jeito).

### 10.3 Verificação

- Back: `tsc` e `eslint` limpos; `vitest` completo, **834 testes passando**. Novos, em
  `computer-collection.int.test.ts` (20 casos no arquivo): IP em uso por papel, reservado,
  VLAN de câmeras, fora das redes, MAC e hostname duplicados, duplicado por MAC de câmera (não
  conta), edição do próprio computador, `assetId` inexistente/de câmera/inválido, as 3 regras da
  placa sugerida e "não grava nada". Os 2 testes de `verifyIpAddress` seguem passando (um ganhou
  o `reason`).
- **Teste real (pedido do Willian):** back compilado (`pnpm build`, `node dist/index.js`, porta
  3015) contra o banco `assets_test` (nunca o de desenvolvimento), com USER e ADMIN temporários,
  `curl` com o cookie assinado e `Origin: http://localhost:3000`:
  - sem login: **401**;
  - USER, JSON de exemplo de 2 placas (MAC com hífen e minúsculas, 7 casas decimais na data):
    **200**, IP em uso como "indisponível", duplicado por MAC e por hostname com o patrimônio,
    `suggestedCard: 0` (a cabeada, com gateway), sugestões de catálogo certas e processador
    `Intel Core i5-10400`;
  - ADMIN, mesmo JSON: o IP em uso aparece como `in_use` com "(Status: IN_USE)", sem dono;
  - campo extra: **400** "Campo não reconhecido: serial.".
  - Servidor encerrado ao final; as linhas do banco de teste são apagadas na próxima execução
    dos testes.

### 10.4 Não testado

- No navegador (nenhuma tela usa a rota ainda).
- O caminho "papel sem `viewDetails`" (10.1) e o `GET /ip-addresses/verify` com o `reason` por
  curl (só pelos testes de unidade).
- Várias placas com nomes reais do Windows, e o limite de 10 hostnames duplicados.
- Carga: cada placa faz 2 consultas ao banco (até 32 placas por coleta).

## 11. Etapa 4 — feita em 16/12/2026

### 11.1 `details.source = "coleta"` (back)

- **Como o back sabe:** o front manda `source: "coleta"` no corpo ao salvar um formulário preenchido
  por "Importar coleta". Campo opcional (`z.literal("coleta")`), nos três pontos de gravação de um
  computador:
  - `POST /api/assets` (só na variante `COMPUTER`; nos outros tipos o `.strict()` recusa com 400);
  - `PUT /api/assets/:id/specs/computer`;
  - `PATCH /api/assets/:id/connectivity` (troca de IP; para ativo que não é computador, 400
    "A origem "coleta" só vale para computadores.").
- **O que grava:** a chave `source` em `details` do registro CREATE/UPDATE que já existia; sem o
  campo, a chave **não aparece**. Nenhum valor novo no enum `AuditAction`, nenhuma migration. O campo
  sai do corpo antes de chegar ao serviço (não vai para o banco do ativo nem para `after`).
- **Limites:** é um rótulo informado pelo cliente. Quem chama a API pode mandar ou omitir; não
  concede nem tira permissão. A edição de alocação (departamento, local, patrimônio) não recebe o
  campo: a coleta não preenche esses dados.
- **Front:** a tela de auditoria já mostra `details` (diff `before`/`after` ou o JSON), então o
  `source` aparece no JSON sem quebrar. **Decisão do Willian (16/12):** a tela de auditoria deve
  mostrar um destaque "via coleta" nos registros com `details.source = "coleta"` (selo na lista e
  no modal de detalhes). Entra na **etapa 6**, no front.

### 11.2 `docs/permissoes.md`

Nova seção "Regra atual: importar coleta de computador" e entrada "16/12/2026" no Histórico
(regra, rota, escopo de IP, origem na auditoria, branches). A matriz e `permissions.ts` **não**
mudaram, então os dois arquivos idênticos do back e do front seguem iguais.

### 11.3 Verificação

- Back: `tsc` e `eslint` limpos; `vitest` completo, **840 testes passando** (6 novos em
  `computer-collection.int.test.ts`, agora com 26): cadastro com `source` grava
  `details.source`, sem `source` a chave não existe, `source` não vai para a resposta do ativo,
  specs (e `after` sem o `source`), troca de IP, recusa em impressora (cadastro e conectividade) e
  com valor diferente de `coleta`, e PRINTER_OPERATOR (404, como nos outros tipos de ativo).
- **Não testado:** no navegador e com o front real (nenhuma tela manda o `source` ainda); a
  edição de alocação; um teste de contrato do front para o `source`.

## 12. Etapa 5 — script de coleta (escrito em 16/12/2026; testado em 3 Windows em 17/12/2026)

### 12.1 Arquivos

| Arquivo | Detalhes |
|---|---|
| `public/scripts/coleta-netmanager.ps1` | Windows PowerShell 5.1; UTF-8 **com BOM**; CRLF |
| `public/scripts/coletar.cmd` | ASCII puro; CRLF; chama o PowerShell **pelo caminho completo** (`%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe`, ver 12.5) e o `.ps1` da mesma pasta com `-NoProfile -ExecutionPolicy Bypass`, e faz `pause` no fim (a janela não some no duplo clique) |
| `.gitattributes` | `public/scripts/*.ps1` e `*.cmd` com `text eol=crlf`: o índice guarda LF e o checkout (inclusive no servidor) grava CRLF (conferido com `git ls-files --eol`). O Git não impõe o BOM; quem trava é o teste abaixo |
| `src/lib/coleta-scripts.test.ts` | 6 testes: BOM, só CRLF, `.cmd` em ASCII, `.cmd` com o PowerShell pelo caminho completo, sem comando de rede nem elevação, campos do JSON iguais aos do validador do back |

### 12.2 O que o script faz

- Lê com `Get-CimInstance` (sem administrador, sem rede): hostname (`$env:COMPUTERNAME`);
  processador (`Win32_Processor.Name`); memória (soma de `Win32_PhysicalMemory.Capacity`, em GB,
  1 casa; se vazio, `Win32_ComputerSystem`); SO (`Caption` + `DisplayVersion` ou `ReleaseId` do
  registro + `BuildNumber`); discos; placas.
- **Discos:** todos os `Win32_DiskDrive`, menos removíveis, externos e USB. Tipo pela camada de
  armazenamento (`MSFT_PhysicalDisk`: `BusType` 17 = `NVME`; `MediaType` 4 = `SSD`, 3 = `HDD`);
  sem ela, `NVME` se o modelo indicar, senão `DESCONHECIDO`. Tamanho decimal (bytes ÷ 10⁹).
  **Disco do sistema** = o do `%SystemDrive%` (normalmente C:), pela associação unidade →
  partição → disco; só ele recebe `sistema: true`.
- **Placas:** `Win32_NetworkAdapterConfiguration` com `IPEnabled`, só `PhysicalAdapter` e
  `PNPDeviceID` fora de `ROOT\`; descarta nomes com Virtual Ethernet, VMware Virtual, VirtualBox,
  TAP-, VPN, Loopback, Bluetooth, WAN Miniport e Npcap; IPv4 válido que não seja `169.254.*`;
  `dhcp` e `gateway` (há IPv4 em `DefaultIPGateway`).
- Gera o JSON (`formato`, `versao` 1, `coletadoEm` em ISO 8601 com fuso, ...). Cultura
  invariante para ponto decimal, seja qual for o idioma do Windows. `versao` e `build` do SO só
  entram se existirem (o validador não aceita `null`).
- Mostra um resumo na tela e, no modo normal, **copia o JSON** (`Set-Clipboard`) e salva
  `coleta-<hostname>.json` (UTF-8 sem BOM) na pasta atual; se a pasta não for gravável, usa a
  temporária; se nenhuma, só avisa. `-SomenteMostrar` mostra tudo e o texto, sem copiar nem salvar.
- **Sem dados indispensáveis** (hostname, processador, memória, SO): erro vermelho, código de saída 1
  e nada é copiado nem salvo. Discos ou placas ausentes só geram aviso (o JSON aceita listas vazias).
- Um erro em uma parte (ex.: tipo do disco) vira aviso amarelo e não derruba o resto.

### 12.3 Roteiro de teste no Windows (usuário comum)

Ver a resposta desta etapa; o roteiro é: conferir que a sessão não é administrador; rodar com
`-SomenteMostrar`; rodar pelo `coletar.cmd`; conferir a tela, a área de transferência e o arquivo
contra o Gerenciador de Tarefas, `ipconfig /all` e `winver`; repetir em máquina com 2 discos e com
Wi-Fi + cabo; devolver o `coleta-<hostname>.json` para validar no back (`resolve`).

### 12.4 Resultado do teste (17/12/2026)

Testado por Willian em **3 computadores Windows 10 Education 22H2** (usuário comum). O script
rodou nos 3; os 3 JSONs passam no `ComputerCollectionSchema` do back.

| Máquina | Resultado | Observação |
|---|---|---|
| `DESKTOP-DECPTNO` | ok | 2 discos SSD (250,06 e 120,03 GB; só o primeiro com `sistema: true`), 16 GB, 1 placa estática |
| `DI-GUSTAVO` | ok | 1 SSD de 480,1 GB, 32 GB, 1 placa DHCP |
| `PC-ESTARIARIO` | **falhou no `.cmd`**; ok com o `.cmd` corrigido | `'powershell' não é reconhecido` (o PATH da máquina não tinha a pasta do PowerShell). Com o caminho completo, e depois com o duplo clique no `.cmd` corrigido: 1 SSD de 240,05 GB, 16 GB, 1 placa DHCP |

### 12.5 Falha do PATH e correção

- **Causa:** `coletar.cmd` chamava `powershell.exe` pelo PATH, e em uma das máquinas o PATH não
  tem `...\WindowsPowerShell\v1.0\`.
- **Correção:** o `.cmd` chama `"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"`. O
  teste `coleta-scripts.test.ts` exige o caminho completo e uma única linha de comando com
  PowerShell, para a chamada solta não voltar.
- **Confirmado (17/12):** o `coletar.cmd` corrigido foi testado com duplo clique na
  `PC-ESTARIARIO` (a máquina que falhou) e funcionou.

### 12.6 Ainda não verificado

- Confirmado no teste real: as classes `Win32_*` e `MSFT_PhysicalDisk` leem sem administrador, o
  disco do C: é achado (`sistema: true` só em um disco) e o JSON passa no validador. Sem relato
  de problema com `Set-Clipboard` e acentos, mas não conferi o que apareceu na tela.
- Só Windows 10 Education 22H2 foi testado: Windows 11, Home/Pro, notebook com Wi-Fi + cabo e
  discos NVMe não foram vistos.
- Máquinas em VM, com RAID/Storage Spaces ou com disco só USB podem dar `DESCONHECIDO` ou lista
  vazia; o formulário trata isso, mas não foi visto na prática.

## 13. Etapa 6 — feita em 17/12/2026 (front)

### 13.1 O que foi feito

- **Botão "Importar coleta"** no cadastro de computador (`assets/computers/add`), com o diálogo
  `import-collection-dialog.tsx`:
  1. instruções e links para baixar `coletar.cmd` e `coleta-netmanager.ps1` (`/scripts/...`);
  2. campo para colar o JSON ou escolher o arquivo (aceita BOM);
  3. "Conferir coleta" chama a action `resolveComputerCollectionAction` (rota `resolve`; nada é gravado);
  4. resumo (hostname, sistema, processador, memória, disco), escolha da placa (a sugerida vem
     marcada; várias placas = botões de opção) e avisos; "Preencher formulário" aplica.
- **Preenchimento (`buildCollectionFill`, em `src/lib/computer-collection.ts`):** só toca nos campos
  que a coleta trouxe; item sem correspondência no catálogo **não apaga** o que já está no campo e
  vira aviso com o texto coletado. IP: só vai para o modo manual se o back disse `available`; os
  outros estados viram aviso com a mensagem do back. Hostname e MAC duplicados viram aviso (com o
  patrimônio, ou "sem permissão para ver qual" para papéis que não veem o computador). DHCP gera
  aviso informativo.
- **Destaque:** os campos preenchidos ficam com fundo e anel verdes (`ComputerSpecsFormBlock`,
  prop `highlighted`) e há um quadro "Preenchido por coleta" com os avisos acima do formulário.
- **Notes:** `CPU coletada: <modelo>` e `Disco adicional coletado: <tipo tamanho>` (9.4), só
  acrescentando; importar de novo não repete.
- **`source: "coleta"`:** `createComputerAssetAction(payload, { source: "coleta" })` manda o campo
  no topo do corpo (fora de `computer`, por causa do `.strict()`); sem importação, o campo não vai.
- **Selo "via coleta" na auditoria:** `AuditLogSourceBadge` na lista (coluna Ação) e no modal de
  detalhes, quando `details.source = "coleta"`.
- **Fora desta etapa:** a edição ("Atual × Coletado", etapa 7) e o envio de `source` na edição.

### 13.2 Verificação

- Front: `pnpm typecheck`, `pnpm lint` (0 erros, 16 avisos antigos) e `pnpm test`. Testes novos:
  `computer-collection.test.ts` (leitura do JSON, notes, discos adicionais, preenchimento e avisos),
  `computer-collection.action.test.ts` (servidor HTTP real: `source` no corpo, rota e `assetId`),
  `import-collection-dialog.test.tsx` e `audit-log-source-badge.test.tsx`.
- **Teste real com o back compilado** (porta 3015, banco `assets_test`, usuários ADMIN e USER
  temporários, catálogo e rede 10.172.254.0/24 com os IPs das 3 máquinas), pela API e não pelo navegador:
  1. `resolve` da `DESKTOP-DECPTNO` (ADMIN): IP `available`, sem duplicados;
  2. `POST /api/assets` como o front monta (com `source: "coleta"`, notes, IP): 201;
  3. o **mesmo JSON de novo**: ADMIN vê hostname duplicado e MAC duplicado (com o `assetId`) e IP
     `in_use`; USER vê os mesmos avisos **sem identificar o ativo** (`assetId` nulo) e IP `unavailable`;
  4. com `assetId` (edição do mesmo computador): sem duplicados e IP `own`;
  5. auditoria: o registro CREATE tem `details.source = "coleta"`; um cadastro sem `source` não tem a chave.
- **Banco de dev:** o cadastro do teste foi feito no `assets_test`, não no de dev (sem senha de
  usuário de dev e a regra de não criar usuário temporário lá). Os dados de teste ficaram no `assets_test`.

### 13.3 Não testado

- O fluxo no **navegador** (abrir o diálogo, ver o destaque verde, salvar, ver o selo): só testes
  de componente (jsdom) e a API real. O visual do destaque não foi visto.
- Chave `source` na tela de auditoria com o back de verdade: o selo foi testado com dados de exemplo.
- Papéis CAM_OPERATOR e SUPERADM na importação (a rota foi testada com ADMIN e USER).

### 13.4 Antes do deploy: conferir o catálogo de produção (só leitura)

No servidor, com a `DATABASE_URL` da produção (nada é alterado; a coluna `existe` deve ser `t`
nas 5 linhas):

```bash
psql "$DATABASE_URL" -At -c "select v.n as item, exists(select 1 from \"OperatingSystem\" o where o.name = v.n) as existe from (values ('Windows 10 Education')) v(n) union all select v.n, exists(select 1 from \"Disk\" d where d.name = v.n) from (values ('120GB SSD'),('240GB SSD'),('250GB SSD'),('480GB SSD')) v(n);"
```

**Conferido (17/12/2026, banco `netmanager` de produção, pelo Willian):** `Windows 10 Education` e `120GB SSD`, `240GB SSD`, `250GB SSD`, `480GB SSD` existem. No banco de dev o resultado também é `t` nas 5 linhas. Item faltando na produção não quebra a
importação: o campo fica sem sugestão e o técnico escolhe (ou o item é cadastrado em Configurações).

## 14. Etapa 6b — página de ajuda "Coleta de computador" (17/12/2026, front)

### 14.1 O que foi feito

- **Página `/assets/computers/coleta`** (`src/app/(painel)/assets/computers/coleta/`), para técnico
  leigo. Acesso: `assets.create` (`RequirePermission` no `layout.tsx`; o `proxy.ts` já exige
  `assets.view` em `/assets/computers/*`). **Sem permissão nova**: `permissoes.md` não muda.
  A rota estática tem precedência sobre `[id]`.
- **Passos:**
  1. *(opcional, recomendado)* trocar o hostname antes da coleta: Configurações > Sistema > Sobre >
     Renomear este PC, ou `Rename-Computer -NewName "NOVO-NOME" -Restart` no PowerShell como
     administrador. Avisa que é preciso **reiniciar antes de coletar** e de pedir ao TI em
     computador de domínio. Regras: até 15 caracteres, só letras (sem acento), números e hífen,
     sem espaço, sem hífen no começo/fim, não só números. **Não usa `wmic`** (removido no Windows 11 24H2; o teste trava isso).
     Tem um verificador do nome (`hostname-checker.tsx`) que mostra os problemas e monta o comando;
     nada é executado.
  2. baixar `coletar.cmd` e `coleta-netmanager.ps1` (`/scripts/`), na mesma pasta;
  3. duplo clique em `coletar.cmd` e conferir a tela;
  4. Novo Computador > Importar coleta > Conferir coleta > Preencher formulário > departamento e
     local > Salvar.
- **Problemas tratados:** arquivo bloqueado (SmartScreen, Desbloquear, política/antivírus),
  "powershell não é reconhecido" (baixar o `.cmd` atual), janela que fecha/arquivo não achado, JSON
  inválido, IP em uso, MAC/hostname já cadastrado (editar o existente; sem permissão para ver qual),
  sem placa de rede, itens sem correspondência.
- **Padrão de nomes da organização (decisão do Willian, 18/12/2026):** `SETOR-IDENTIFICACAO`, máximo
  de 15 caracteres, maiúsculas, letras, números e hífen. Exemplos: `DI-PCWILL`, `SECEAD-BALCAO01`,
  `SEC-MARIA`, `FINEAD-ANA`. `ORGANIZATION_HOSTNAME_PATTERN` e `ORGANIZATION_HOSTNAME_EXAMPLES`
  (`src/lib/computer-hostname.ts`) alimentam a página de ajuda. O verificador de nome ganhou
  `checkOrganizationPattern`: **só avisa** (maiúsculas, falta do hífen, mais de um hífen), sem bloquear,
  porque o Windows aceita outros nomes e máquinas antigas (`DESKTOP-XXXX`) seguem válidas; o comando
  `Rename-Computer` continua sendo mostrado para nome válido no Windows.
- **Link:** o diálogo "Importar coleta" ganhou "Passo a passo completo e solução de problemas"
  (abre em outra aba, para não perder o formulário).

### 14.1b Correção de layout do diálogo "Importar coleta" (achada no teste do Willian)

- **Problema:** ao colar o JSON (uma linha só, sem espaço) ou escolher o arquivo, o diálogo esticava
  na horizontal, aparecia rolagem horizontal, o topo ficava cortado e o botão "Conferir coleta" saía da tela.
  **Causa:** o `Textarea` do projeto usa `field-sizing: content` (cresce com o texto) e o texto sem
  espaço não quebra; a coluna do grid do diálogo acompanhava o tamanho do texto.
- **Correção:** o diálogo tem `w-[calc(100vw-2rem)] max-w-2xl`, é uma coluna `flex` com
  `overflow-hidden`; só o miolo rola (`overflow-y-auto`, sem rolagem horizontal) e o **rodapé fica
  fixo fora da área que rola** (os botões ficam sempre visíveis, também em ~400px, onde empilham).
  O campo do JSON usa `field-sizing-fixed`, `h-40 max-h-60`, `break-all`, `whitespace-pre-wrap` e
  `min-w-0`; o resumo e os avisos quebram palavras longas (`minmax(0,1fr)`, `break-words`).
- **JSON indentado:** ao colar (evento de colar) ou carregar o arquivo, se o JSON é válido, o campo
  mostra o texto indentado (`formatCollectionText`); texto que não é JSON fica como veio.
- **Verificado:** testes de componente (classes do campo, do diálogo e do rodapé, e a indentação ao
  colar); o CSS gerado pelo `next dev` contém as utilidades usadas. **Não visto no navegador** pelo Claude
  (o Willian confere o visual, inclusive em notebook e ~400px).

### 14.2 Verificação

`pnpm typecheck`, `pnpm lint` e `pnpm test`. Testes novos: `computer-hostname.test.ts` (regras do
nome e do comando), `coleta/page.test.tsx` (passos, problemas, links dos scripts apontando para
arquivos que existem, aviso de reiniciar, sem `wmic`, verificador) e o link no diálogo.

### 14.3 Não testado

- A página no navegador (visual e a barreira de permissão com um CAM_OPERATOR/PRINTER_OPERATOR);
  só jsdom. O texto dos passos não foi conferido por um técnico leigo.
- Os caminhos do Windows 11 (Configurações > Sistema > Sobre) e a mensagem do SmartScreen são de
  conhecimento geral, não vistos nas máquinas de teste.

## Pendências fora deste plano

- **HTTP × HTTPS:** decidido pelo Willian em 18/12/2026: o sistema passa para HTTP (uso interno de TI).
  A análise e a ordem de troca estão em `docs/plano-http.md`; a coleta não depende de HTTPS (o script não
  tem URL do servidor).

## Histórico

- 2026-12-18: **Fase 1 concluída.** Etapa 7 mergeada (front #13), deploy feito e testada em produção. PRs: back #14 (rota `resolve`, `source` na auditoria); front #12 (script, importar coleta, página de ajuda, etapas 1 a 6b); front #13 (quadro "Atual × Coletado", etapa 7).
- 2026-12-18: padrão de nomes `SETOR-IDENTIFICACAO` definido e aplicado na página de ajuda e no verificador (aviso, não bloqueio).
- 2026-12-16: análise escrita (código de uso único + envio direto, com reserva em arquivo).
- 2026-12-16: respostas do Willian: sem certificado nos computadores, scripts liberados só
  no levantamento, sem campos novos, técnico cadastra no próprio computador. Plano trocado
  para "colar/importar" e dados limitados a processador, disco, memória, SO, IP e MAC.
- 2026-12-16: hostname confirmado na coleta. Plano aprovado.
- 2026-12-17: etapa 6b: página de ajuda "Coleta de computador" com verificador de hostname e link no diálogo (seção 14).
- 2026-12-17: etapa 6 (front): importar coleta, discos adicionais nas notes, `source: "coleta"` e selo na auditoria (seção 13).
- 2026-12-17: etapa 5 testada em 3 Windows (2 ok, 1 falhou pelo PATH; o `.cmd` corrigido foi confirmado por duplo clique na máquina que falhou). `coletar.cmd` passa a chamar o PowerShell pelo caminho completo; teste trava isso (12.4 a 12.6).
- 2026-12-16: etapa 5 (escrita, não executada): `coleta-netmanager.ps1`, `coletar.cmd`, `.gitattributes`, teste de formato (seção 12). Willian quer o selo "via coleta" na auditoria (etapa 6).
- 2026-12-16: etapa 4: `source: "coleta"` na auditoria (seção 11), `permissoes.md` com regra e Histórico.
- 2026-12-16: etapa 3 (back): conferência de IP, MAC e hostname na mesma rota (seção 10), testada com o back rodando. Decisão: modelo do processador nas notes, só acrescentando (9.4).
- 2026-12-16: etapa 2: listas de memória com 6/24/48GB (front), `backend.md` corrigido (commit à parte), rota `resolve` no back (seção 9).
- 2026-12-16: etapa 1 concluída (seção 8). Corrigidos: formato da memória (`"16GB"`), nomes
  dos catálogos (só família, edição e `<tamanho> <tipo>`), migrations (existem 5; o
  `backend.md` é que está desatualizado). Confirmados: checagem de IP por papel
  (`verifyIpAddress`) e `public/scripts/` servindo `.ps1` e `.cmd`.

## 15. Etapa 7 — "Atual × Coletado" na edição (18/12/2026, front)

Branch nova `feat/coleta-edicao`, a partir da `main` depois do merge do PR #12 e do deploy
do back. Só front: o back já aceita `source` em `PUT /api/assets/:id/specs/computer` e a rota `resolve`
já recebe `?assetId=`.

- **Onde:** botão "Importar coleta" no modal "Editar Hardware e Sistema" (`system-specs-edit-modal.tsx`).
  O mesmo `ImportCollectionDialog` do cadastro, com a prop `edit` (`assetId` + valores atuais do formulário).
- **Quadro:** cada campo com "Atual" e "Coletado": hostname, sistema, processador, memória, disco e MAC (este só
  se há placa). Vem marcado **só o que mudou**; o que não mudou aparece "sem mudança" e desabilitado; o que
  não tem correspondência no catálogo mostra o texto coletado e não pode ser aplicado. Hostname e MAC
  são comparados sem diferenciar maiúsculas e sem diferenciar `-` e `:`.
- **Notas:** linha à parte ("Notas (modelo da CPU e discos adicionais)"), mesma regra da etapa 6: só
  acrescenta, não repete linha idêntica, nunca apaga. Mostra exatamente as linhas que serão acrescentadas.
- **Aplicar:** "Aplicar selecionados (n)" só preenche o formulário do modal; nada é gravado até clicar
  em "Salvar Especificações". Se algum campo foi aplicado, o salvamento vai com `source: "coleta"` (selo "via coleta"
  na auditoria); se o técnico importar mas não aplicar nada, vai como edição comum.
- **IP fora do quadro:** o IP é alterado em Conectividade (`PATCH connectivity`), não neste modal. O quadro não
  mexe nele nem mostra avisos de IP. **Decisão do Willian (18/12): o IP fica fora do quadro e não há passo à parte para levar a coleta à edição de IP.**
- **Comparação com o formulário, não com o banco:** o "atual" é o que está no formulário naquele momento
  (inclui alteração ainda não salva).
- **Testes:** `buildCollectionDiff` (nada mudou, só o que mudou, notas, sem correspondência, sem placa),
  diálogo em modo edição (assetId enviado, marcações, aplicar selecionados), action (`source` no topo do PUT).
  Suíte: 771 testes, typecheck ok, lint 0 erros/16 avisos antigos.
- **Testado no navegador pelo Willian (18/12):** roteiro de 6 passos (importar, aplicar selecionados, salvar, selo "via coleta" na auditoria, importar de novo sem mudanças, CAM_OPERATOR e PRINTER_OPERATOR), tudo ok. Não testado contra o back de produção.

