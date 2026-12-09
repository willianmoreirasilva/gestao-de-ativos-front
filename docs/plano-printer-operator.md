# Plano: papel PRINTER_OPERATOR

**Status: concluído em 09/12/2026.** Etapas 1 a 4 feitas e testadas no navegador, com PRs abertos nos dois repositórios. A regra vigente e o histórico estão em `docs/permissoes.md`.

## Regras do PRINTER_OPERATOR

- **Impressoras:** lista, detalhe, cria, edita e exclui.
- **Outros ativos:** não vê nenhum. URL direta responde 404; lista, busca e
  dashboard não os trazem. O dashboard mostra só números de impressoras.
- **Departamentos e locais:** só visualiza (não cria, não edita, não exclui);
  seleciona-os no cadastro da impressora.
- **Redes:** sem acesso (`networks.view` negado), inclusive a VLAN de câmeras.
- **IP:** escolhe um IP livre no cadastro da impressora (o servidor trava o IP,
  como no USER). Sem "Encontrar IPs livres", sem Visão Geral de IPs, sem
  reservas. Não vê quem usa um IP ocupado.
- **Switch e porta:** não vê nem escolhe; o back recusa `switchId` e
  `switchPort` nas mutações dele. Ao editar uma impressora já ligada, os
  valores são mantidos.
- **Relatórios:** só com filtro de tipos exatamente `["PRINTER"]`.
- **Auditoria, usuários e opções de computador:** sem acesso.

## Decisões

- **Rede de impressoras:** não existe rede dedicada. Impressoras ficam na mesma
  rede dos computadores (`GENERAL_DATA`), e o PRINTER_OPERATOR pode escolher
  qualquer IP livre de `GENERAL_DATA`, como o USER. Não há novo tipo de rede nem
  configuração extra; `GET /networks/available-ips` continua exigindo
  `networks.view` (o operador recebe 403) e a escolha do IP é feita pelo
  endereço digitado, validado no servidor. (Decidido em 2026-12-09.)

- **Cadastro de IP do operador:** a equipe de TI informa o IP correto e o
  operador só o digita; o formulário dele tem apenas o campo de IP digitado
  (sem select e sem listas). O back recusa com mensagens específicas, sem
  revelar quem usa o IP nem dados da rede, e o front mostra a mensagem no
  próprio campo de IP:
  - formato inválido: "IP inválido" (400);
  - IP inexistente ou fora das redes permitidas para impressora: "Este IP não
    pertence a uma rede permitida para impressoras. Confirme o IP com a equipe
    de TI" (409);
  - IP já em uso ou reservado: "O IP X já está em uso. Confirme o IP com a
    equipe de TI" (409).
  (Decidido em 2026-12-09; não haverá endpoint de IPs livres para o operador.)

## Etapas

Cada etapa termina com typecheck, test e lint; parar ao fim de cada uma e só
commitar com autorização.

1. **Base de permissões (back e front, cópia idêntica):** enum
   `PRINTER_OPERATOR` com migration `ADD VALUE`; recurso `printers`
   (`assetResource("PRINTER")`); `assets` exclui o novo papel; recurso
   `printerReports`; sem `networks`, `ipUsage`, `ipReservations`, `ipFree`,
   `networkDevices`; departamentos e locais só `view`; teste da matriz com 5
   papéis.
2. **Back, visibilidade e rotas:** `assetVisibilityWhere` vira regra de
   inclusão (tipos visíveis do papel) aplicada em listagem, busca,
   `dashboard.service`, relações de IP e infra-dashboard; `POST /reports/assets`
   restrito a `["PRINTER"]`; rotas de rede, IP e switch com 403;
   `GET /networks/available-ips` só com a rede de impressoras; recusar
   `switchId` e `switchPort`; testes unitários e de integração.
3. **Front:** `user-roles.ts` e schemas de convite ("Operador de
   impressoras"); menu só com Impressoras, Relatórios e Dashboard;
   `RequirePermission` e `proxy.ts` nas páginas de outros ativos, redes e IPs;
   formulário e detalhe da impressora sem switch e porta; departamentos e
   locais sem botões de criar, editar e excluir; Consulta Rápida e Construtor
   de Relatórios só com impressoras.
4. **Teste real e documentação:** build de produção, back compilado, usuário
   temporário no banco de testes, por API e navegador. `docs/permissoes.md`
   com a regra atual no topo e seção "Histórico"; regra no `CLAUDE.md` de que
   toda mudança de permissão atualiza esse arquivo no mesmo PR. Parar para
   testar no navegador antes de abrir os PRs.

## Organização

Um PR no back (para a `dev`) e um no front (para a `main`), um commit por
etapa, abertos só no fim da etapa 4.
