# Plano A: atendimentos de TI (chamados por telefone, ordens de serviço e empréstimos)

Situação: **análise com as decisões da seção 9 tomadas pelo Willian em 18/12/2026. Nenhum código foi escrito.** Falta o ok final para começar a etapa 1.
Plano B (chamado aberto pelo funcionário em página pública, sem login e sem IA): `docs/plano-chamados.md`, depois deste.

Este plano segue o formato dos outros (`plano-coleta-computadores.md`): base existente, modelo de dados, permissões, etapas pequenas (um commit por etapa, parar para "ok") e decisões abertas.

Legenda: **[CONFERIDO]** = visto no código dos dois repositórios; **[PROPOSTA]** = desenho sugerido, ainda sem decisão.

---

## 1. Cenário e objetivo

Hoje os chamados chegam **só por telefone** e a TI atende computadores que chegam ao suporte. Tudo isso passa a ser registrado **dentro do NetManager** (não é um sistema separado), usando o cadastro de ativos que já existe.

Três tipos de atendimento, **uma só fila e uma só agenda**, distinguidos por um campo de tipo e por um campo **origem** (telefone, balcão, sistema):

1. **Chamado por telefone / visita:** o técnico atende a ligação e registra quem ligou, o departamento, o problema, o patrimônio (se a pessoa souber) e **agenda a visita** (ex.: "dia 22 às 15h, ir ao departamento Y verificar o computador"), com **alerta antes do horário** e status.
2. **Ordem de serviço (OS) de bancada:** o computador chega ao suporte. Abre-se a OS **pelo patrimônio**, trazendo os dados já cadastrados da máquina; registra-se **entrada e saída**; status: **aberta, em andamento, em manutenção, aguardando peça, concluída**. Fica o **histórico de ocorrências por computador**.
3. **Empréstimo/reserva** de equipamento (notebook, webcam, fone), pedido por telefone: **agenda**, alerta antes do horário para o técnico levar ao setor, **registro de saída e de devolução**.

E **relatórios** sobre tudo isso.

## 2. O que já existe e serve de base [CONFERIDO]

### 2.1 Back (`sysip-backend-2.0`)

| Base | Onde | Como ajuda |
|---|---|---|
| **Computador e patrimônio** | `Asset.patrimony` (`@unique`, opcional) + `Computer` (`hostname`, `username`, `anydesk`, `mac`, `memory`, `notes`, processador/SO/disco) + IP (`Asset.ipId`), `departmentId`, `locationId` | Abrir a OS pelo patrimônio e trazer tudo já cadastrado |
| **Busca por patrimônio** | `assets.service.ts` (`listAssets` com `search`, aceita patrimônio, hostname, IP, MAC) e a Consulta Rápida do front (`search-assets.action.ts`) | A caixa "patrimônio" da OS reaproveita a mesma busca |
| **Departamentos e locais** | `Department`, `Location` (prédio, andar, sala), com rotas e telas | O departamento de quem ligou e o local da visita são listas prontas |
| **Usuários e papéis** | `User` (nome, e-mail, role: SUPERADM, ADMIN, USER, CAM_OPERATOR, PRINTER_OPERATOR); exclusão é **anonimização** (a linha continua) | Responsável pelo atendimento e quem registrou; as chaves estrangeiras seguem válidas |
| **Auditoria** | `lib/audit.ts` (`createAuditLog`, aceita `tx`), tabela `audit_log`, enum `AuditAction` (`CREATE`, `UPDATE`, `DELETE`…), só SUPERADM vê | Quem criou/alterou/cancelou um atendimento. **Não** substitui a linha do tempo do atendimento (item 3.2) |
| **Permissões** | `lib/permissions.ts` (cópia idêntica no front) + `docs/permissoes.md` | Recurso novo na matriz (seção 5) |
| **E-mail** | `services/email.service.ts` (nodemailer; `SMTP_HOST/PORT/USER/PASS`, `EMAIL_FROM`; hoje só convite e redefinição de senha) | Pode enviar o lembrete. **Não conferido:** se o SMTP de produção está configurado (o padrão é uma caixa de teste) |
| **Padrões de rota/serviço** | `routes/*`, `services/*`, `validators/*` com Zod `.strict()`, `requireAuth` + `requirePermission`, rate limit | Mesmo desenho das rotas atuais |
| **Sem agendador, sem push** | Não há `setInterval`, cron, fila, WebSocket nem SSE no back | O alerta é uma **novidade** (seção 4) |
| **Fuso** | O servidor está em UTC−04 (`-04`); o banco usa `Timestamptz` | Datas e horas do agendamento em `Timestamptz` |

### 2.2 Front (`gestao-de-ativos-front`)

- **Menu lateral** configurado em `src/config/sidebar-menu.ts` (grupos "Ativos de TI", "Ferramentas", "Relatórios & Auditoria"…): um grupo **"Atendimento"** entra aqui, com `permission` por item.
- **Computadores:** lista, detalhe (`assets/computers/[id]`), cadastro com **"Importar coleta"** e edição com **"Atual × Coletado"** (Fase 1). O detalhe é o lugar do **histórico de ocorrências**.
- **Consulta Rápida** (`quick-search-modal.tsx`) e `search-assets.action.ts`: busca de ativos por patrimônio.
- **Relatórios:** "Construtor de Relatórios" (`/reports-audit/reports`), voltado a ativos. **Não há biblioteca de planilha ou PDF** no `package.json`; exportar CSV é simples, Excel/PDF exigem dependência nova.
- **Padrões prontos:** diálogos com passo de conferência, `RequirePermission`/`Can`, `copyToClipboard` (precisa funcionar em HTTP), testes com servidor HTTP de verdade nas actions.
- **O sistema roda em HTTP** (desde 18/12/2026): **a API de notificações do navegador (`Notification`) e service workers só existem em contexto seguro (HTTPS ou `localhost`)**, então o alerta no navegador, com a aba fechada, **não é possível hoje**. Vale para o item 4.

## 3. Modelo de dados [PROPOSTA]

Uma tabela central, **`ServiceTicket`** ("atendimento"), serve os três tipos, a mesma fila e a mesma agenda. Migração **só aditiva**: nenhuma coluna nova nas tabelas existentes, só relações.

### 3.1 `ServiceTicket`

| Campo | Tipo | Observação |
|---|---|---|
| `id` | uuid | |
| `number` | inteiro sequencial, único | Número humano; a tela mostra com prefixo por tipo (`CH-0123`, `OS-0124`, `EM-0125`) |
| `kind` | enum `CHAMADO`, `BANCADA`, `EMPRESTIMO` | `CHAMADO` = atendimento/visita; `BANCADA` = a OS com a máquina no suporte |
| `origin` | enum `TELEFONE`, `BALCAO`, `SISTEMA` | Plano B usa `SISTEMA`. O enum pode ganhar valores depois |
| `status` | enum (ver 3.4) | |
| `protocol` | texto, único, opcional | **Só nos chamados públicos (Plano B):** código aleatório de 8 caracteres, **não sequencial**, que é a chave da consulta pública. O `number` sequencial nunca aparece fora da TI |
| `departmentOther` | texto, opcional | Setor digitado como "Outro" no formulário público, até a triagem ligá-lo a um `departmentId` |
| `requesterName` | texto | Quem ligou/trouxe (texto livre: o solicitante **não** é usuário do sistema) |
| `requesterPhone` | texto, opcional | Ramal/telefone para retorno |
| `departmentId` | → `Department`, opcional | Departamento de quem pediu |
| `locationId` | → `Location`, opcional | Onde ir (visita) ou onde entregar (empréstimo); texto livre em `place` se não houver |
| `problem` | texto | O que foi relatado |
| `assetId` | → `Asset`, opcional | Computador pelo patrimônio. Sem patrimônio: vazio |
| `assetLabel` | texto, opcional | Identificação livre quando o computador não está cadastrado ("notebook preto, sem etiqueta") |
| `assetSnapshot` | JSON, opcional | **Foto dos dados da máquina na entrada** (hostname, usuário, SO, CPU, memória, disco, IP, MAC, setor, local): o cadastro muda, a OS guarda o que a máquina tinha ao chegar |
| `scheduledAt`, `scheduledEndAt` | `Timestamptz`, opcionais | Visita agendada; retirada e devolução previstas no empréstimo |
| `remindMinutesBefore` | inteiro, opcional | Antecedência do alerta (padrão 60, ajustável por atendimento) |
| `assignedToId` | → `User`, opcional | Técnico responsável; vazio = fila geral |
| `receivedAt`, `deliveredAt` | `Timestamptz`, opcionais | **Entrada** e **saída** (OS de bancada); no empréstimo ficam nos itens |
| `closedAt`, `resolution` | | Conclusão e o que foi feito |
| `createdById`, `createdAt`, `updatedAt` | | |

Índices: `status`, `scheduledAt`, `assetId`, `assignedToId`, `kind`, `origin`, `departmentId`.

### 3.2 `ServiceTicketEvent` (linha do tempo)

Tudo o que aconteceu num atendimento, em ordem: `type` (`CRIADO`, `STATUS`, `NOTA`, `ENTRADA`, `SAIDA`, `AGENDAMENTO`, `ATRIBUICAO`, `ITEM_ENTREGUE`, `ITEM_DEVOLVIDO`, `ANEXO` (fotos, seção 4A), `PECA` (peças, seção 4A.6) e `IA_MENSAGEM`, reservado para uma evolução futura com IA), `fromStatus`/`toStatus`, `text`, `userId`, `createdAt`. **O histórico de ocorrências por computador é uma consulta** (`ServiceTicket` por `assetId`, com os eventos), **sem tabela própria**. A `audit_log` continua registrando criar/alterar/excluir para quem audita; a linha do tempo é a história do atendimento, visível ao técnico.

### 3.3 Empréstimo: `LoanEquipment` e `ServiceTicketItem`

- **`LoanEquipment`** (catálogo): `name`, `category` (`NOTEBOOK`, `WEBCAM`, `FONE`, `OUTRO`), `patrimony` (opcional, único), `assetId` (opcional, único: liga um notebook que já é ativo cadastrado), `notes`, `active`.
- **`ServiceTicketItem`**: linha do atendimento de empréstimo: `ticketId`, `equipmentId`, `deliveredAt`, `returnedAt`, `conditionOut`, `conditionIn` (estado ao sair e ao voltar).
- **Conflito de reserva:** o mesmo equipamento não pode estar em duas reservas que se sobrepõem (`scheduledAt` a `scheduledEndAt`) enquanto o atendimento não estiver concluído ou cancelado. O back recusa com 409.
- **Atrasado** é calculado (devolução prevista passou e o item não voltou), não é um status gravado.
- **Equipamento de empréstimo não precisa ser um ativo cadastrado** (decisão 9.2): webcam e fone não são ativos de TI do cadastro, e cadastrá-los distorceria dashboards e relatórios por tipo. O vínculo opcional com `Asset` cobre o notebook que já está cadastrado.

### 3.4 Status e transições

Um só enum, com os cinco que o Willian pediu e três a mais, e **transições permitidas por tipo**:

| Status | Significado | Valem para |
|---|---|---|
| `NOVO` | Chegou pela página pública (Plano B) e ainda não passou pela triagem do técnico | `CHAMADO` com `origin = SISTEMA` |
| `ABERTA` | Registrado, ainda sem agenda ou sem início | todos |
| `AGENDADA` | Tem dia/hora marcados (visita ou reserva) | `CHAMADO`, `EMPRESTIMO` |
| `EM_ANDAMENTO` | Técnico atendendo (visita feita ou OS em análise) | `CHAMADO`, `BANCADA` |
| `EM_MANUTENCAO` | Máquina em conserto na bancada | `BANCADA` |
| `AGUARDANDO_PECA` | Parado esperando peça | `BANCADA` |
| `EM_EMPRESTIMO` | Equipamento entregue, ainda não devolvido | `EMPRESTIMO` |
| `CONCLUIDA` | Resolvido, máquina devolvida ou equipamento devolvido | todos |
| `CANCELADA` | Desistência ou erro de registro (substitui excluir) | todos |

Exemplo de fluxo de bancada: `ABERTA` (entrada registrada) → `EM_ANDAMENTO` → `EM_MANUTENCAO` ⇄ `AGUARDANDO_PECA` → `CONCLUIDA` (saída registrada). A tela só oferece as transições válidas do tipo; o back também valida.

## 4. Alertas antes do horário [PROPOSTA]

A necessidade: "alerta antes do horário para o técnico levar ao setor". Três caminhos, que se combinam:

| Canal | Como funciona | Limites |
|---|---|---|
| **A. Na tela** (primeiro) | Um sino no topo, em todas as páginas, consulta o back a cada ~60 s (e ao voltar para a aba): `GET .../alerts` devolve o que vence nos próximos minutos e o que está atrasado. Mostra contador, banner e som opcional; o técnico dá "visto" (fica registrado por técnico) ou adia | **Só avisa com o NetManager aberto.** Sem `Notification` do navegador (precisa de HTTPS). Não precisa de rotina periódica no back |
| **B. E-mail** | Uma rotina no back envia o e-mail X minutos antes e marca "enviado" (sem repetir) | **Exige a primeira rotina periódica do back** (o mesmo assunto do serviço separado da Fase 2, decisão 9.1) e **o SMTP de produção configurado** (não conferido) |
| **C. Calendário (`.ics`)** | O técnico baixa/assina a agenda dele num `.ics` e o Outlook/Google/celular dispara o alarme | Sem rotina nem servidor de e-mail; precisa de link autenticado por token por técnico. Depende de o técnico usar agenda |
| **D. Mensagens (Telegram/WhatsApp)** | Bot ou serviço externo | Fora do NetManager, exige conta externa, dados saem da rede interna, e o WhatsApp tem custo e regras. **Não recomendo agora** |

**Recomendação:** começar por **A** (etapa 8); **B** na etapa 10, depois de conferir o SMTP de produção, **se** o técnico não ficar com o sistema aberto o dia todo; **C** como opcional barato. Quem recebe: o responsável; sem responsável, **todos os técnicos** (decisão 9.1).

## 4A. Setor de conserto: fotos, armazenamento e peças da OS de bancada [PROPOSTA]

Valem para a **OS de bancada** (`kind = BANCADA`). As fotos também podem ser usadas nos outros tipos.

### 4A.1 Fotos anexadas à OS

- **Ligadas a um evento da linha do tempo, com anotação.** Cada envio cria um evento `ANEXO` (quem, quando, **texto da anotação**, ex.: "tela trincada no canto direito, na entrada") e **uma ou mais fotos** presas a ele. A anotação é o texto do evento; a foto não existe solta.
- **Como tirar pelo celular:** um campo de arquivo `<input type="file" accept="image/*" capture="environment">`, que abre a câmera do celular (ou a galeria). **Funciona em HTTP.** O acesso direto à câmera por JavaScript (`getUserMedia`, para mostrar a câmera na página) **não** funciona em HTTP (exige HTTPS), por isso não será usado.
- **Reduzir no envio (no navegador):** antes de subir, a foto é redimensionada (lado maior de **1600 px**) e recomprimida (JPEG/WebP, qualidade ~80%) num `canvas`. Uma foto de celular de 4 a 12 MB passa a ~0,2 a 0,8 MB. Se o navegador não conseguir (ex.: formato HEIC de iPhone fora do Safari), o envio mostra o erro e pede outra foto. **Uma foto por requisição**, para dar progresso e repetir só a que falhou.
- **Limites propostos:** até **2 MB por foto depois de reduzida** (o back hoje aceita 5 MB por arquivo), **12 fotos por OS**, formatos JPG, PNG e WebP; rate limit nas rotas de envio.
- **No servidor:** valida o conteúdo real do arquivo (assinatura binária, como já faz o avatar: `file-type`), **reprocessa com `sharp`** (corrige a orientação, limita a 1600 px, grava WebP ~q80, **descarta EXIF/GPS**) e gera uma **miniatura de 320 px**. Mesmo caminho do avatar (`services/avatar.service.ts`).
- **Servir só para quem tem permissão:** **nenhum caminho público**. A foto sai de uma rota autenticada, por exemplo `GET /api/service-tickets/:id/attachments/:attachmentId` (e `?thumb=1`), com `requireAuth` + `services.viewDetails`, que confere que o anexo é daquela OS, e responde com `Cache-Control: private` e `X-Content-Type-Options: nosniff`. Os nomes no disco são uuid, sem relação com o solicitante. (Diferente dos avatares, que hoje têm caminho público.)
- **Apagar:** o técnico remove a própria foto enquanto a OS não estiver concluída; depois disso, só SUPERADM e ADMIN (decisão 9.15). Remover apaga a linha e o arquivo.

### 4A.2 Armazenamento: pasta local atrás de uma interface

- **Hoje:** os avatares ficam em `UPLOADS_DIR` (`uploads/avatars/`), com funções em `lib/avatar-storage.ts` que o próprio comentário diz serem trocáveis ("para trocar por S3/MinIO, basta reimplementar estas funções") [CONFERIDO].
- **Proposta:** uma interface única de armazenamento (`FileStorage`: gravar, abrir como fluxo com tamanho, apagar, existir), com uma **implementação local** (pasta, escrita atômica, nomes uuid, subpastas por categoria: `service-photos/<ticketId>/`) e, no futuro, outra para servidor de arquivos/S3. O banco guarda só a **chave** (`storageKey`) e a miniatura (`thumbKey`), **nunca um caminho do disco**. Trocar o servidor de arquivos é trocar a implementação e copiar a pasta, **sem mexer** em rotas, telas nem modelo. O avatar pode migrar para a mesma interface num commit à parte, sem pressa.
- **Tabela `ServiceTicketAttachment`:** `id`, `ticketId`, `eventId`, `storageKey`, `thumbKey`, `mime`, `size`, `width`, `height`, `createdById`, `createdAt`. (Fotos soltas não existem; sempre com evento.)
- **Backup (`netmanager-backup`):** a pasta de upload **precisa entrar no backup** (as OS referenciam os arquivos; sem eles o histórico fica com foto quebrada). **Conferir antes de código:** o script `netmanager-backup` (não li) e se o `UPLOADS_DIR` de produção já está nele; incluir a pasta e **testar uma restauração** (banco + arquivos). Comandos de leitura na seção 4A.5.
- **Espaço por OS (estimativa minha, a confirmar com o uso real):**

  | Item | Tamanho típico |
  |---|---|
  | Foto reduzida (1600 px, WebP ~q80) | 150 a 400 KB (média ~250 KB) |
  | Miniatura 320 px | 15 a 30 KB |
  | **Por foto** (com miniatura) | **~0,3 MB** |
  | **Por OS** (média de 4 fotos: entrada, etiqueta, dano, saída) | **~1,2 MB** |
  | Teto por OS (12 fotos) | ~4 MB |

  | OS por mês | Por mês | Por ano |
  |---|---|---|
  | 20 | ~25 MB | ~0,3 GB |
  | 100 | ~120 MB | ~1,5 GB |
  | 300 | ~360 MB | ~4,3 GB |

- **Quando valeria o servidor de arquivos:** para fotos reduzidas, **dificilmente por espaço**: mesmo 300 OS por mês dão ~4 GB por ano, e o disco comum do servidor aguenta anos. Passa a valer a pena se: (a) o disco do servidor ficar com **menos de ~30% livre** ou o backup ficar lento por causa dos arquivos; (b) a pasta passar de **~50 a 100 GB**; (c) outros sistemas precisarem acessar os mesmos arquivos; (d) entrarem **vídeos** (as gravações de câmera do item 4A.4 são ordens de grandeza maiores: aí o servidor de arquivos deixa de ser opcional). Conferir hoje o espaço livre (seção 4A.5).

### 4A.3 O que muda no Caddy e nos limites

- **Caddy:** o Caddyfile tem `request_body { max_size 10MB }` para o site todo [CONFERIDO na leitura de 18/12/2026]. Com a **redução no navegador** (foto de ~0,3 a 0,8 MB) e **uma foto por requisição**, **não precisa mudar nada** no Caddy. Se um dia se quiser enviar a foto original do celular (até ~12 MB), o limite global teria de ser **excluído da rota de fotos** (o limite global continuaria valendo por cima e o menor ganha), por exemplo com um matcher que isente `/api/service-tickets/*/attachments` e um `request_body` próprio de 25 MB só nela. **Não recomendo:** perde o benefício da redução e pesa no servidor.
- **Back:** o `@fastify/multipart` aceita **5 MB por arquivo** (`app.ts`), folgado para fotos reduzidas (≤ 2 MB); a validação de 2 MB entra na rota.
- **Front:** o Next limita o corpo de Server Actions a **6 MB** (`next.config.ts`, `serverActions.bodySizeLimit`), como o avatar; também folgado.
- **HTTP:** nada a mudar no esquema de envio (a foto vai no mesmo cookie de sessão); o campo `capture` e o `canvas` funcionam em HTTP.

### 4A.4 Fora do escopo (só registrado): ocorrências de gravações de câmeras

Ideia futura: registrar **ocorrências de gravações de câmeras** (trecho de vídeo ou imagem ligado a um evento), com **acesso só do CAM_OPERATOR e do SUPERADM** (o ADMIN fica **de fora**, como já ocorre nas ações de edição de câmeras na matriz: `CAMERA_EDITORS`), **reaproveitando o mesmo armazenamento** (a interface `FileStorage`, outra subpasta `camera-incidents/`). Pontos a tratar quando chegar a hora: recurso novo na matriz, auditoria de quem abriu cada gravação, **vídeos grandes** (limite do Caddy, do back e do front, envio em partes) e o servidor de arquivos (item 4A.2, caso d). **Nada disso entra neste plano.**

### 4A.5 Conferências antes de começar (só leitura, no servidor; **não executei**)

```bash
grep -E '^(UPLOADS_DIR)=' /etc/netmanager/back.env || echo "UPLOADS_DIR não definido (padrão: pasta uploads/ ao lado do back)"
sudo cat "$(command -v netmanager-backup)"      # o que entra no backup e para onde vai
df -h /                                          # espaço livre (e o ponto de montagem da pasta de uploads)
sudo du -sh <pasta-de-uploads>                   # tamanho atual (avatares)
```

### 4A.6 Lista de peças por OS (aguardando peça)

- **Tabela `ServiceTicketPart`:** `id`, `ticketId`, `name` (peça), `quantity` (inteiro, ≥ 1), `status`, `notes` (opcional, ex.: fornecedor ou nº do pedido), `orderedAt`, `arrivedAt`, `installedAt` (preenchidos quando o status chega a cada passo), `createdById`, `createdAt`, `updatedAt`.
- **Status da peça:** `NECESSARIA` → `PEDIDA` → `CHEGOU` → `INSTALADA` (um passo de cada vez; o back valida). Cada mudança vira um evento `PECA` na linha do tempo ("SSD 240 GB: pedida").
- **Ligação com `AGUARDANDO_PECA`:**
  - A OS só vai para **`AGUARDANDO_PECA`** se houver **pelo menos uma peça `NECESSARIA` ou `PEDIDA`** (senão, o back recusa com a explicação).
  - Quando **todas** as peças estiverem `CHEGOU` ou `INSTALADA`, o sistema **sugere** voltar a `EM_MANUTENCAO` (aviso na tela e evento; **não muda sozinho**).
  - **Concluir** a OS com peça ainda `NECESSARIA` ou `PEDIDA` pede confirmação ("há peças não instaladas").
- **Sem controle de estoque** nesta fase: é só o que a OS precisa. Estoque de peças (quantidades em prateleira, custo) fica como evolução.
- **Relatórios:** peças pendentes (o que está esperando), tempo em `AGUARDANDO_PECA` (calculado pela linha do tempo), peças mais pedidas.

## 5. Permissões [DECIDIDO] (entram em `docs/permissoes.md`, regra + Histórico, e na cópia de `permissions.ts` dos dois repositórios, no mesmo PR de cada etapa)

Recurso novo **`services`** (atendimentos) e **`loanEquipment`** (catálogo de empréstimo):

| Ação | SUPERADM | ADMIN | USER | CAM_OPERATOR | PRINTER_OPERATOR |
|---|---|---|---|---|---|
| Ver fila, agenda e detalhe (`services.view`, `viewDetails`) | ✅ | ✅ | ✅ | ✅ | ❌ |
| Registrar chamado/OS/empréstimo, mudar status, anotar, agendar (`services.create`, `update`) | ✅ | ✅ | ✅ | ✅ | ❌ |
| Excluir (`services.delete`) e apagar foto depois da OS concluída | ✅ | ✅ (só foto) | ❌ | ❌ | ❌ |
| Relatórios (`serviceReports.view`) | ✅ | ✅ | ❌ | ❌ | ❌ |
| Catálogo de empréstimo (`loanEquipment.view`) | ✅ | ✅ | ✅ | ✅ | ❌ |
| Catálogo de empréstimo (`create`, `update`, `delete`) | ✅ | ✅ | ❌ | ❌ | ❌ |

- **Técnicos (decisão 9.3): SUPERADM, ADMIN, USER e CAM_OPERATOR.** O **PRINTER_OPERATOR não é técnico** e fica sem acesso. O USER é hoje "o principal usuário do sistema"; o CAM_OPERATOR passa a atender chamados e OS também. Fotos e peças seguem as mesmas permissões de `services` (as fotos saem só por rota autenticada).
- **Excluir** quase nunca: o normal é `CANCELADA` (a história fica). Só o SUPERADM apaga de vez.
- **Dados da máquina na OS:** quem abre a OS vê o que `assets.viewDetails` já permite (USER, ADMIN, SUPERADM). Um papel sem esse acesso não abre OS por patrimônio.
- **Dados pessoais** (`requesterName`, `requesterPhone`) só aparecem a quem vê atendimentos; nunca em páginas sem permissão. Retenção: decisão 9.7.
- **Auditoria:** `entity: "SERVICE_TICKET"` com `CREATE`/`UPDATE`/`DELETE` via `createAuditLog`, sem valor novo no enum.

## 6. Telas [PROPOSTA]

Grupo **"Atendimento"** no menu: **Fila**, **Agenda**, **Novo atendimento** (escolhe o tipo), **Empréstimos** (catálogo), e em **Relatórios** a seção de atendimentos.

- **Fila:** uma lista só, com filtros por tipo, origem, status, técnico, departamento e período; busca por número, solicitante, patrimônio e hostname. Atrasados e de hoje em destaque.
- **Agenda:** dia/semana, os agendamentos de todos os tipos na mesma grade; reagendar.
- **Novo atendimento:**
  - *Chamado por telefone:* quem ligou, telefone, departamento, problema, patrimônio (opcional, com busca), **data e hora da visita** e onde ir, responsável.
  - *OS de bancada:* digita o patrimônio → card com os dados do computador (hostname, usuário, SO, CPU, memória, disco, IP, MAC, setor, local, AnyDesk) → registra a entrada e o relato. Patrimônio não encontrado: identificação livre e, depois, atalho para cadastrar o computador (com **Importar coleta**, da Fase 1).
  - *Empréstimo:* itens do catálogo, retirada e devolução previstas, onde entregar; o sistema avisa conflito de reserva.
- **Detalhe:** dados, linha do tempo, ações válidas de status, entrada/saída, itens e devolução, histórico da máquina.
- **Histórico do computador:** aba/cartão "Ocorrências" no detalhe do computador (data, tipo, problema, status, técnico, tempo) com contador, e link para a fila filtrada pelo computador.

## 7. Etapas (um commit por etapa; parar para "ok" em cada uma)

Back e front, com testes, `docs/permissoes.md` e este plano atualizados a cada etapa. Migrations só aditivas. Deploy: back antes do front, `sudo netmanager-deploy`.

1. **Modelo e API base (back, sem tela).** Migration (`ServiceTicket`, `ServiceTicketEvent`, enums, sequência do número), recurso `services` na matriz (nos dois repositórios) e em `docs/permissoes.md`, rotas de criar/listar/detalhar/atualizar, validação de transições por tipo, `.strict()`, auditoria, testes de integração.
2. **Fila e OS de bancada por patrimônio (front + back).** Menu "Atendimento", fila com filtros, detalhe, criar a OS pelo patrimônio trazendo os dados e gravando o `assetSnapshot` e a **entrada**.
3. **Status, linha do tempo e saída.** Mudar status só pelas transições válidas, anotar, atribuir técnico, registrar a **saída** e a resolução, ficha impressa de entrada/saída (decisão 9.10).
4. **Peças da OS (seção 4A.6).** Tabela `ServiceTicketPart`, status da peça, ligação com `AGUARDANDO_PECA` (só entra com peça `NECESSARIA`/`PEDIDA`; sugere voltar quando todas chegaram), eventos `PECA`.
5. **Fotos e armazenamento (seções 4A.1 a 4A.3).** Conferir antes o backup e o espaço (4A.5). Interface `FileStorage` com a pasta local, tabela `ServiceTicketAttachment`, envio de uma foto por requisição (redução no navegador, `sharp` no servidor), miniatura, rota autenticada para servir, **pasta incluída no `netmanager-backup` e restauração testada**. Caddy: sem mudança.
6. **Histórico por computador.** Cartão "Ocorrências" no detalhe do computador e filtro da fila por computador.
7. **Chamado por telefone com agendamento.** Formulário rápido do técnico (quem ligou, departamento, problema, patrimônio opcional, data/hora, local, responsável), status `AGENDADA`.
8. **Agenda compartilhada e alertas na tela.** Agenda dia/semana com os três tipos, reagendar, sino com contagem e banner, "visto" e adiar por técnico (tabela de "visto" por técnico, migration pequena).
9. **Empréstimos.** Catálogo (`LoanEquipment`), reserva com conflito, retirada/entrega, devolução, atraso calculado, alerta de devolução.
10. **Alerta por e-mail e rotina periódica.** **Antes de começar, conferir o SMTP de produção** (variáveis `SMTP_*` e `EMAIL_FROM` em `/etc/netmanager/back.env`, envio de teste real). É a primeira rotina agendada do back: alinhar com a decisão do serviço separado da Fase 2. Envio com marca "enviado".
11. **Relatórios.** Seção 8, com exportação CSV (peças pendentes e tempo em `AGUARDANDO_PECA` incluídos).
12. **Opcionais:** `.ics` por técnico; **Importar coleta** direto da OS (atualiza o cadastro da máquina com "Atual × Coletado").

Cada etapa de front termina com **teste no navegador pelo Willian** antes dos PRs, como na Fase 1.

## 8. Relatórios [PROPOSTA]

- Atendimentos por período, tipo, origem, status, técnico e departamento (quantidade).
- **Tempo de atendimento:** abertura → conclusão (média e maior), e tempo na bancada (entrada → saída).
- **Computadores com mais ocorrências** (reincidência) e problemas mais comuns.
- **Chamados por origem** (telefone, balcão, sistema), e carga por técnico.
- **Empréstimos:** por equipamento, por departamento, **atrasados** e quem está com o quê agora.
- Primeiro em tela com filtro; exportar **CSV** (sem dependência nova). Excel e PDF só se for pedido (decisão 9.8).

## 9. Decisões (tomadas pelo Willian em 18/12/2026)

As decisões 9.1 e 9.2 foram aprovadas como recomendadas; a 9.3 foi corrigida por ele (CAM_OPERATOR é técnico); as demais seguem as recomendações e estão marcadas como decididas.

| # | Decisão | Resolvido |
|---|---|---|
| 9.1 | **Como o alerta chega e para quem** | ✅ Decidido: Tela primeiro (sino, banner, som); e-mail na etapa 10 só se o técnico não fica com o sistema aberto; sem WhatsApp. Destinatário: o responsável; sem responsável, todos os técnicos. Antecedência padrão de 60 min, ajustável por atendimento. Lembrar: o aviso do navegador com a aba fechada não existe em HTTP |
| 9.2 | **Equipamento de empréstimo é ativo cadastrado?** | ✅ Decidido: **Não.** Catálogo próprio (`LoanEquipment`), com vínculo opcional ao ativo quando for um notebook já cadastrado. Evita poluir ativos, IPs e relatórios por tipo |
| 9.3 | **Quem são os técnicos** (papéis com acesso) | ✅ Decidido: SUPERADM, ADMIN, USER e CAM_OPERATOR. PRINTER_OPERATOR não é técnico e não tem acesso |
| 9.4 | **Status** | ✅ Decidido: Os cinco pedidos mais `NOVO` (chamado público ainda sem triagem), `AGENDADA`, `EM_EMPRESTIMO` e `CANCELADA` (seção 3.4) |
| 9.5 | **Numeração** | ✅ Decidido: Um número único com prefixo por tipo (`CH-`, `OS-`, `EM-`) |
| 9.6 | **Excluir** | ✅ Decidido: Não excluir: cancelar. Exclusão definitiva só SUPERADM |
| 9.7 | **Dados do solicitante e retenção** | ✅ Decidido: Guardar nome e telefone (são necessários para retornar a ligação); definir por quanto tempo manter, ex.: 2 anos, depois anonimizar o nome e o telefone mantendo os números para o relatório |
| 9.8 | **Relatórios: formato** | ✅ Decidido: Tela + CSV. Excel/PDF só depois, se pedido (dependência nova) |
| 9.9 | **Computador sem patrimônio ou não cadastrado** | ✅ Decidido: Permitir OS com identificação livre e oferecer cadastrar depois (com **Importar coleta**) |
| 9.10 | **Ficha impressa de entrada/saída** (comprovante com assinatura de quem entrega e retira) | ✅ Decidido: Sim, uma página de impressão simples na etapa 3 |
| 9.11 | **Fotos/anexos na OS** | ✅ Decidido: Sim: fotos anexadas à OS, ligadas a um evento com anotação (seção 4A, etapa 5) |
| 9.12 | **Reserva: regras** | ✅ Decidido: Retirada e devolução previstas obrigatórias, vários itens por reserva, conflito por equipamento, atraso destacado; sem antecedência mínima nem duração máxima no começo |
| 9.13 | **Quem edita atendimento de outro técnico** | ✅ Decidido: Qualquer técnico edita (como os ativos hoje); a linha do tempo registra quem fez |
| 9.14 | **Expediente e fuso** | ✅ Decidido: Alertas a qualquer hora enquanto o sistema está aberto; fuso do servidor (UTC−04) |
| 9.15 | **Quem apaga foto de OS** | ✅ Decidido: o técnico apaga a própria foto até a OS ser concluída; depois, só SUPERADM e ADMIN |
| 9.16 | **Fotos: formato e limites** | ✅ Decidido: reduzir no navegador (1600 px), até 2 MB por foto, 12 por OS, armazenamento local atrás de uma interface (migrável para servidor de arquivos) |

## 10. Não conferido

- O SMTP de produção (`SMTP_*`) não foi lido; o padrão do código é uma caixa de teste. **Conferir antes da etapa 10.**
- O script `netmanager-backup`, o `UPLOADS_DIR` de produção e o espaço livre do servidor não foram lidos (comandos na seção 4A.5). As estimativas de espaço da seção 4A.2 são minhas.
- **Conferido:** o CAM_OPERATOR já vê, cria e edita ativos comuns (`assets` usa `NOT_PRINTER_OPERATOR` em `permissions.ts`), então abre OS por patrimônio como os demais técnicos. A permissão de `services` pode reutilizar a mesma lista de papéis.
- Nenhuma tela ou rota foi desenhada em protótipo; as telas da seção 6 são descrição.
- Tamanho esperado de uso (atendimentos por dia, nº de técnicos) não é conhecido; o polling de 60 s e as consultas por `assetId` e `scheduledAt` com índice são suficientes para uso pequeno.
- Não haverá contas de funcionários: o chamado público (Plano B) não usa papel nem login.

## Histórico

- 2026-12-18: análise escrita (este documento) a partir do código atual e do pedido do Willian: chamado por telefone com agendamento, OS de bancada por patrimônio, empréstimo e relatórios, com fila e agenda únicas e o campo "origem". Nada alterado.
- 2026-12-18: decisões da seção 9 tomadas pelo Willian (técnicos incluem o CAM_OPERATOR). Incluídos o setor de conserto (fotos, armazenamento local atrás de interface, lista de peças; seção 4A, etapas 4 e 5) e o registro de ocorrências de gravações de câmeras como fora do escopo. Etapas renumeradas (12 no total); SMTP de produção a conferir antes da etapa 10.
- 2026-12-18: ajuste para o Plano B (chamado público sem login): status `NOVO`, campos `protocol` (aleatório, não sequencial) e `departmentOther`.
