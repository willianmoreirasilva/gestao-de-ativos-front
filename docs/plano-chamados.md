# Plano B: chamados abertos pelo usuário no sistema (esboço)

Situação: **esboço (18/12/2026), decisão do Willian: chamado sem IA por enquanto.** Só registra a ideia e as decisões em aberto; não há desenho detalhado, etapas nem código. Vem **depois** do Plano A (`docs/plano-ordens-servico.md`) e depende dele.

## 1. Ideia

Hoje o usuário só liga. No Plano B ele **abre um chamado pelo próprio sistema** e o chamado **cai direto na fila da TI**, a mesma do Plano A, com `origin = SISTEMA`. O técnico atende como qualquer chamado: agenda a visita, atende e, se o computador vem ao suporte, o atendimento vira OS de bancada.

```
Usuário abre chamado no sistema → fila da TI (origin = SISTEMA)
   └─ técnico atende; agenda visita (AGENDADA) e, se a máquina vem ao suporte, vira OS de bancada
```

**IA fica como evolução futura** (seção 5): nada neste plano depende dela.

## 2. O que muda no Plano A: nada de modelo de dados novo

O chamado do usuário usa a mesma tabela `ServiceTicket`, a mesma fila e a mesma agenda do Plano A:

- `origin = SISTEMA` (o enum já existe no Plano A) e `kind = CHAMADO`, com `status = ABERTA` e, quando a TI marcar a visita, `AGENDADA`;
- o texto do usuário vai em `problem`, o departamento e o contato em `departmentId`, `requesterName` e `requesterPhone`; o patrimônio, se ele souber, em `assetId`;
- "virar OS": é **o mesmo registro**, que muda de `kind` (`CHAMADO` → `BANCADA`) quando a máquina chega ao suporte, ganhando a entrada. O histórico por computador continua o mesmo;
- o técnico responde ao usuário e anota na linha do tempo (`ServiceTicketEvent`), como em qualquer atendimento.

O que o Plano B **acrescenta** (ainda não desenhado) é só o **acesso de quem abre o chamado**: login, papel e a tela "meus chamados".

## 3. Decisões em aberto

### 3.1 Quem abre chamado

- Todos os servidores/funcionários, ou só alguns departamentos?
- O usuário pode abrir chamado **por outra pessoa** (secretária pelo chefe)?
- Com ou sem patrimônio? O usuário sabe o patrimônio da máquina? (Pode aparecer na etiqueta, ou ser descoberto pelo hostname/IP da máquina em que ele está.)
- Como ele acompanha: só vê status e respostas dos próprios chamados, ou recebe aviso (e-mail)?

### 3.2 Login dos usuários comuns (hoje não existe)

O NetManager hoje só tem usuários da **equipe de TI**, criados por convite (SUPERADM, ADMIN, USER, CAM_OPERATOR, PRINTER_OPERATOR), e todos eles enxergam ativos. Um usuário comum precisa de:

- **Um papel novo sem acesso a ativos, redes e auditoria**, que só veja **os próprios chamados** (isolamento rigoroso, como foi feito para o PRINTER_OPERATOR, com a matriz de `docs/permissoes.md`);
- **Uma forma de entrar:** contas por convite em massa, integração com o diretório da organização (AD/LDAP), ou abrir chamado **sem conta**, identificando-se por matrícula/e-mail institucional e um código;
- O sistema roda em **HTTP** na rede interna: a senha dessas contas passaria sem cifra. É o mesmo risco do login da TI, multiplicado pelo número de usuários; reavaliar HTTPS antes de abrir o login ao público interno;
- Quem cria, redefine a senha e desativa essas contas, e o volume esperado (quantas pessoas);
- Anti-abuso: limite de chamados por usuário e por hora, e proteção do formulário.

### 3.3 Fila e prioridade

- Chamado novo do sistema entra como `ABERTA` e **notifica os técnicos** (o sino do Plano A, etapa 8);
- Prioridade/urgência e horário de atendimento (o que dizer ao usuário fora do expediente);
- Chamados duplicados do mesmo problema (vários usuários do mesmo setor) e como agrupar.

### 3.4 Telefone continua

Os chamados por telefone **continuam** e são registrados pelo técnico no Plano A. O Plano B é um canal a mais.

## 4. Dependências do Plano A

Antes do Plano B: o modelo e a API (etapa 1), a fila (2), a linha do tempo (3), o chamado com agendamento (7) e a agenda com alertas (8). O campo `origin` já nasce com o valor `SISTEMA`, então o B não exige mudança de tabela.

## 5. Evolução futura: IA que tenta resolver antes (não faz parte deste plano)

Ideia guardada para depois: uma IA conversa com o usuário e tenta resolver **antes** de o chamado chegar à TI; se não resolver, o chamado entra na mesma fila com o resumo. O Plano A já reserva o tipo de evento `IA_MENSAGEM`. Quando for retomada, as decisões em aberto são: qual IA (nuvem ou servidor próprio), custo e teto, **privacidade** (o que a IA recebe, LGPD, retenção da conversa), base de conhecimento e o que fazer quando a IA não sabe ou está fora do ar. **Nada disso é desenhado agora.**

## 6. Próximos passos (quando o Plano A estiver pronto)

1. Decidir 3.1 a 3.3 (o login dos usuários comuns é o item mais pesado).
2. Escrever o plano detalhado em etapas, com permissões novas em `docs/permissoes.md`.

## Histórico

- 2026-12-18: esboço escrito a pedido do Willian; atualizado no mesmo dia: sem IA por enquanto, o chamado do usuário cai direto na fila do Plano A (`origin = SISTEMA`), sem modelo de dados novo; IA fica como evolução futura.
