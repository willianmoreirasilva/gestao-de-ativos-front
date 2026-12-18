# Plano: inventário automático e monitoramento

Situação: **Fase 1 concluída em 18/12/2026**; fases 2 a 5 planejadas (dezembro de 2026).

## Objetivo

O NetManager continua sendo o **cadastro oficial** (ativos, IPs, localidades) e passa a:

- preencher o cadastro automaticamente;
- descobrir o que está ligado na rede e comparar com o cadastro;
- monitorar o estado dos equipamentos e avisar quando algo falha.

Público: a equipe de suporte de TI.

## Decisões já tomadas

| Equipamento | Forma de coleta | Motivo |
|---|---|---|
| Computadores | **Script de coleta** (PowerShell) rodado pelo técnico | O navegador não lê o hardware; o SNMP do Windows foi descontinuado, só tem v1/v2c (senha aberta na rede) e não traz número de série nem edição do Windows |
| Switches | **SNMP** (v3 de preferência), somente leitura | Tabela de MACs por porta e ARP revelam tudo o que está ligado na rede, sem mexer em cada máquina |
| Impressoras | **SNMP** (Printer-MIB) | Padrão quase universal: toner, papel, erros, contador, série |
| Telefones VoIP | **SNMP** (e/ou central telefônica) | Modelo, firmware, IP, MAC; registro do ramal depende do fabricante |
| Câmeras | **Ping** (e SNMP onde houver) | "Ligada ou desligada" basta para o alerta |

Os dados coletados **nunca substituem o cadastro sozinhos**: o sistema sugere ou aponta
divergências, e uma pessoa confirma.

## Fases

Cada fase entrega valor sozinha. Ordem por retorno e esforço.

### Fase 1 — Script de coleta para computadores

- Na tela de cadastro (e de edição) de computador, botão **"Coletar dados"**, que gera um
  **código de uso único** com validade curta.
- O técnico roda um script PowerShell no computador, informando o código.
- O script coleta: hostname, IP, MAC, sistema operacional (edição e versão), memória,
  discos, processador, número de série, fabricante e modelo, e envia ao back.
- O formulário aparece preenchido para o técnico **conferir e salvar**; nada é gravado sem
  confirmação.
- Valores coletados são mapeados para as tabelas de opções (processador, SO, disco); sem
  correspondência, o técnico escolhe.
- A analisar: vários discos e várias placas de rede; como o técnico obtém o script
  (download pela tela, por exemplo).

### Fase 2 — Descoberta pela rede (SNMP nos switches)

- Consultar os switches cadastrados: tabela de MACs por porta, tabela ARP (MAC → IP) e
  LLDP, quando houver.
- Identificar o fabricante pelo MAC (OUI).
- Relatório de divergências:
  - equipamento na rede sem cadastro;
  - IP diferente do cadastrado;
  - ativo cadastrado que sumiu da rede;
  - porta do switch diferente da cadastrada.

### Fase 3 — Monitoramento de presença e alertas

- Rotina periódica de ping nos IPs cadastrados: **online/offline** e **"visto por último"**
  em cada ativo.
- Alerta por e-mail quando uma **câmera** ficar fora do ar por mais de X minutos, e aviso
  quando voltar.

### Fase 4 — Impressoras via SNMP

- Nível de toner, estado das bandejas, contador de páginas, número de série e erros
  (sem papel, atolamento, tampa aberta).
- Exibir na tela da impressora; alertar toner baixo e erros.

### Fase 5 — Telefones VoIP via SNMP

- Modelo, firmware, IP e MAC; situação de registro do ramal quando o fabricante oferecer.
- Avaliar se a central telefônica informa os ramais registrados melhor que o SNMP.

## Regras para todas as fases

- **Credenciais SNMP** (usuário/senha v3 ou community) guardadas cifradas, como as senhas
  de AP (`CREDENTIALS_ENCRYPTION_KEY`); nunca exibidas nem em log.
- O endpoint que recebe dados do script **exige o código de uso único**.
- **Servidor único:** intervalos e limites de concorrência configuráveis, sem sobrecarregar
  o servidor nem a rede.
- Avaliar se as rotinas periódicas rodam **dentro do back ou num serviço separado**
  (systemd), para uma falha no monitoramento não derrubar o sistema.
- **Histórico com tempo de retenção** definido, para o banco não crescer sem limite.
- Quem vê o monitoramento, quem recebe alertas e quem configura credenciais entra no
  `docs/permissoes.md` (regra e Histórico).
- Cada fase em PRs próprios, um commit por etapa, parando para teste no navegador antes de
  abrir os PRs. Back → `dev` → `main`; front → `main`; deploy com `sudo netmanager-deploy`.

## Pré-requisitos fora do código

- **Switches:** levantar marcas e modelos; ativar SNMP v3 somente leitura, liberando a
  consulta apenas a partir do IP do servidor (192.168.1.192).
- **Impressoras:** conferir se o SNMP está ligado; trocar a community padrão (`public`) ou
  usar v3 onde houver.
- **Telefones VoIP:** marcas e modelos; verificar se a central tem painel ou API de ramais.
- **Computadores:** confirmar se a política da organização permite rodar scripts PowerShell.
- **E-mail de alertas:** definir quem recebe (lista ou grupo da equipe de suporte).

## Fora do escopo por enquanto

- Agente instalado permanentemente nos computadores (inventário contínuo). Se for preciso
  no futuro, avaliar adotar o **GLPI Agent** em vez de criar um do zero.
- Substituir ferramentas de monitoramento completas (como o Zabbix). Se o volume crescer,
  avaliar integrar o NetManager à API do Zabbix em vez de expandir o monitoramento próprio.

## Andamento

| Fase | Situação | PRs | Observações |
|---|---|---|---|
| 1 — Script de coleta | **concluída em 18/12/2026** | back #14; front #12, #13 | Em vez do "código de uso único", o técnico **cola ou importa** o JSON gerado pelo script (sem envio direto ao servidor). Detalhes em `docs/plano-coleta-computadores.md` |
| 2 — Descoberta via switches | não iniciada | | |
| 3 — Presença e alertas | não iniciada | | |
| 4 — Impressoras SNMP | não iniciada | | |
| 5 — VoIP SNMP | não iniciada | | |

## Histórico

- 2026-12-15: plano definido; decidido SNMP para switches, impressoras e VoIP, e script de
  coleta para computadores.
- 2026-12-18: **Fase 1 concluída** (back #14; front #12 e #13; testada em produção). A fase trocou o
  "código de uso único" e o envio direto do script por **colar/importar** a coleta: o script gera
  um JSON no computador e o técnico o cola (ou escolhe o arquivo) em "Importar coleta", no cadastro
  e na edição. Motivo: os computadores não terão o certificado do Caddy e o HTTP estava em avaliação.
  Por isso a regra "o endpoint que recebe dados do script exige o código de uso único" não se aplica
  à Fase 1: a rota `resolve` exige login e permissão. Dados coletados: hostname, processador, disco,
  memória, SO, IP e MAC (sem série, fabricante e modelo).
