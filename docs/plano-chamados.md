# Plano B: chamado aberto pelo funcionário, em página pública (esboço)

Situação: **esboço; decisões 3.1 a 3.9 tomadas pelo Willian em 18/12/2026 (seção 8).** Sem IA por enquanto. **Não haverá contas para funcionários:** o chamado é aberto numa **rota pública, sem login**. Não há código. Vem **depois** do Plano A (`docs/plano-ordens-servico.md`) e depende dele.

## 1. Fluxo

```
Funcionário abre a página pública → preenche o formulário → recebe o nº de PROTOCOLO
   ├─ consulta depois em outra página pública, só com o protocolo (só leitura)
   └─ chamado entra na fila da TI: origin = SISTEMA, status = NOVO
        └─ técnico faz a TRIAGEM: confere os dados, vincula o setor ao cadastro,
           agenda a visita (AGENDADA) ou atende; se a máquina vem ao suporte, vira OS de bancada
```

## 2. Formulário público

| Campo | Regra |
|---|---|
| Nome | obrigatório, texto curto |
| Ramal/telefone | obrigatório (a TI precisa retornar) |
| Setor | `select` com os **departamentos cadastrados** + opção **"Outro"**, que abre um texto livre |
| Patrimônio | opcional; é só texto digitado: **o sistema não consulta nem mostra dados da máquina** a quem é público |
| Descrição do problema | obrigatória, com limite de tamanho |
| (oculto) | campo isca anti-robô (honeypot) |

- **Sem anexos** e sem conta.
- A lista de setores vem de uma **rota pública que devolve só nome** (sem ids internos além do necessário, sem contagens). Mostrar os nomes dos departamentos a quem está na rede interna é aceitável; confirmar (decisão 3.4, decidida).
- Depois de enviar: página com o **protocolo**, a instrução de guardá-lo e um aviso de que a TI retornará pelo ramal informado.

## 3. Protocolo e consulta pública

- **O protocolo NÃO deve ser sequencial.** Um número em sequência (CH-0123) deixaria qualquer pessoa consultar o chamado dos outros só trocando o número. **Recomendação:** protocolo aleatório, **8 caracteres de um alfabeto sem ambiguidade** (sem 0/O, 1/I/L), mostrado em grupos (ex.: `7K3M-9QX2`, ~40 bits), gerado no servidor com fonte criptográfica e **único** no banco. O número sequencial do Plano A continua existindo **só para a TI** e nunca aparece na página pública.
- **Consulta (`GET`, só leitura):** a pessoa digita o protocolo e vê **apenas**: o status em linguagem simples ("Recebido", "Em atendimento", "Visita agendada", "Concluído", "Cancelado"), a **data/hora agendada** (se houver) e a data de abertura. **Nada de nome do técnico, notas internas, dados da máquina, nem a linha do tempo.**
- **Sem listagem** pública de nenhum tipo, e protocolo inexistente e inválido respondem igual (mesma mensagem e mesmo tempo), para não dar para "testar" protocolos.
- **Limite na consulta** por IP (e um teto global), para impedir tentativa de adivinhação. Com 40 bits e 5 consultas por minuto por IP, adivinhar um protocolo é inviável na prática.
- O protocolo é o único segredo: quem o tem, vê o status. Por isso a página não mostra mais nada.

## 4. Fila: status NOVO e triagem

- O chamado público entra com `origin = SISTEMA`, `kind = CHAMADO`, **`status = NOVO`** (status que só existe para esse caso: "chegou e ninguém olhou"). O Plano A passa a ter `NOVO` (seção 3.4 dele).
- Campos usados da tabela `ServiceTicket` do Plano A: `requesterName`, `requesterPhone`, `problem`, `assetLabel` (o patrimônio digitado, **texto não verificado**), e dois campos novos **aditivos**: `departmentOther` (texto do "Outro") e `protocol` (único, aleatório). Se o funcionário escolheu um setor cadastrado, vai direto em `departmentId`.
- **Triagem pelo técnico** (tela da fila filtrada em `NOVO`): conferir o relato, **ligar o setor livre a um departamento cadastrado** (ou cadastrar um novo, pelo atalho de departamentos), **ligar o patrimônio ao computador** (`assetId`, com a busca do Plano A) ou corrigi-lo, definir responsável e agendar. Ao tirar do `NOVO`, o status vira `ABERTA` ou `AGENDADA`.
- **Aviso na tela** da TI: chamados `NOVO` entram no sino do Plano A (etapa 8) para todos os técnicos.
- A conversão em OS de bancada continua sendo o mesmo registro mudando de `kind` (Plano A).

## 5. Segurança (rota pública)

| Risco | Medida |
|---|---|
| Enchente de chamados/robôs | **Rate limit por IP** na abertura (ex.: 3 por 10 min) e um teto global (ex.: 60 por hora); **honeypot**; tempo mínimo de preenchimento (ex.: 3 s); limite do corpo da requisição (poucos KB); tamanho máximo em cada campo; corpo `.strict()` com campo desconhecido recusado; **sem anexos** |
| Texto malicioso (HTML/script) | O front React escapa por padrão; o back guarda só texto, **tira controles e limita tamanho**. Nunca usar `dangerouslySetInnerHTML`; e-mail (se houver) escapa o texto |
| Adivinhar protocolo | Aleatório (seção 3), limite de consulta, resposta igual para inexistente e inválido |
| Vazamento de dados internos | Rotas públicas devolvem o mínimo; nada de ids sequenciais nem dados de ativos; lista de setores só com nomes |
| Auditoria | `audit_log` exige `userId` (a abertura pública não tem usuário), então a abertura é registrada **no evento `CRIADO` do próprio chamado**, com **IP**, data/hora e protocolo; e as ações do técnico (triagem, vínculo, agendamento) seguem pela auditoria normal. Alternativa: tornar `userId` opcional na auditoria (migration maior): decisão 3.5, decidida |
| IP do cliente | Hoje o front fala com a API **direto do navegador** só no login; as outras chamadas passam pelo servidor do Next, com sempre o mesmo IP. **Para o limite por IP funcionar**, o formulário deve ser enviado **direto do navegador à API** (como o login, CORS já configurado) ou o front deve repassar o IP real (`X-Forwarded-For`) por um segredo compartilhado, com `TRUST_PROXY` do back. A escolha muda o desenho (decisão 3.6, decidida: direto à API) |
| Spam interno | Alguém da rede pode abrir muitos chamados falsos; o limite, o registro de IP e o cancelamento pela TI cobrem o básico |
| Limitações (HTTP) | Nada de dado sensível trafega (sem senha). O texto vai sem cifra, como todo o sistema hoje |

**Fora do escopo:** CAPTCHA externo (envia dados a terceiros; só se o honeypot e o limite não bastarem).

## 6. Permissões e menu

- Rotas públicas: abrir, consultar e listar nomes dos setores. Entram na lista de rotas públicas do `proxy.ts` e **não** têm role; o back as marca explicitamente como públicas (como `GET /api/ping`).
- Nenhuma permissão nova na matriz: a **triagem** usa o recurso `services` do Plano A (SUPERADM, ADMIN, USER e CAM_OPERATOR). `docs/permissoes.md` ganha a nota de que a abertura e a consulta por protocolo são públicas.

## 7. Dependências do Plano A

Antes do Plano B: o modelo e a API (etapa 1), a fila (2), a linha do tempo (3), o chamado com agendamento (7) e o sino com alertas (8). Mudanças pequenas no Plano A para receber o B: status `NOVO`, campos `protocol` e `departmentOther`, e a regra de que o protocolo é aleatório.

## 8. Decisões (aprovadas pelo Willian em 18/12/2026)

Todas aprovadas como recomendadas; 3.5 (abertura registrada no evento `CRIADO`, com IP) e 3.6 (formulário enviado direto do navegador à API) confirmadas.

| # | Decisão | Resolvido |
|---|---|---|
| 3.1 | **Quem pode abrir** | ✅ Decidido: Qualquer um que alcance a página na rede interna. Confirmar se a página fica acessível só na rede interna (sim, hoje o sistema só é alcançável nela) |
| 3.2 | **Protocolo** | ✅ Decidido: Aleatório de 8 caracteres, não sequencial (seção 3) |
| 3.3 | **Limites** | ✅ Decidido: 3 aberturas por 10 min por IP, 5 consultas por minuto por IP, tempo mínimo de 3 s, descrição até ~1.000 caracteres |
| 3.4 | **Lista de setores pública** | ✅ Decidido: Só os nomes, sem ids internos nem contagens; confirmar que não há setor que não deva aparecer |
| 3.5 | **Auditoria da abertura** | ✅ Decidido: Evento `CRIADO` com IP no próprio chamado; não mexer na `audit_log` agora |
| 3.6 | **IP real para o limite** | ✅ Decidido: Enviar do navegador direto à API (como o login) é mais simples e já tem CORS; a alternativa é o front repassar o IP |
| 3.7 | **Aviso ao funcionário** | ✅ Decidido: Só pela página de protocolo (sem e-mail, porque não há conta e o e-mail não é pedido). Se quiserem e-mail, vira campo opcional e depende do SMTP |
| 3.8 | **Prioridade/urgência e horário** | ✅ Decidido: Sem prioridade escolhida pelo funcionário; a TI define na triagem. Mensagem fixa fora do expediente |
| 3.9 | **Duplicados** | ✅ Decidido: A TI trata na triagem; sem trava automática |

## 9. Evoluções futuras (só registrado)

- **Login integrado ao Active Directory.** Hoje **não existe** AD, mas **pode existir no futuro**. Se vier, o funcionário entraria com a conta da organização, os chamados passariam a ter dono (`requesterUserId`), apareceria "meus chamados" e o formulário preencheria nome, setor e ramal sozinho. O desenho atual **não impede** isso: o chamado público continua válido, e a ligação com a conta seria um campo opcional a acrescentar. Nada disso é desenhado agora.
- **IA que tenta resolver antes** de o chamado chegar à TI (conversa, base de conhecimento, privacidade, custo). O Plano A reserva o evento `IA_MENSAGEM`. Nada desenhado.

## Histórico

- 2026-12-18: esboço escrito a pedido do Willian; sem IA por enquanto.
- 2026-12-18: **ajuste:** o chamado é aberto em rota **pública, sem login** (não haverá contas de funcionários); protocolo **aleatório** com consulta pública só de leitura; entra na fila com `origin = SISTEMA` e status `NOVO`; "meus chamados" com login removido; segurança da rota pública detalhada; login com Active Directory registrado como evolução futura.
- 2026-12-18: decisões 3.1 a 3.9 aprovadas como recomendadas (abertura no evento `CRIADO` com IP; formulário direto à API).
