# Plano: redefinição de senha pelo SUPERADM

**Status: concluído em 10/12/2026 (opção A).** Testado no navegador: envio, e-mail, troca pelo link, link usado duas vezes recusado, sessões encerradas e registro na auditoria. A opção B (senha temporária) **não** faz parte deste plano de entrega; fica para depois, se for necessária.

## Objetivo

O SUPERADM redefine a senha de um usuário que a esqueceu, pela página `/users`. Não existe "esqueci a senha" na tela de login: só o SUPERADM dispara a redefinição.

## Opção A (escolhida): link de redefinição por e-mail

Botão **Redefinir senha** no menu de ações do usuário. O sistema envia ao e-mail do usuário um link de uso único, válido por 1 hora, que abre a página pública `/reset-password`.

### Regras

- Só SUPERADM (permissão `users.update`, a mesma de alterar função e desativar). A matriz não muda.
- Vale para qualquer role de destino, **inclusive outro SUPERADM** (o link vai para o e-mail dele). Não vale para a própria conta (400).
- Usuário inativo (400) ou excluído (404) não pode ser redefinido.
- Sessões do usuário são encerradas **nos dois momentos**: quando o SUPERADM clica e quando o usuário conclui a troca.
- Auditoria com o novo valor `PASSWORD_RESET` no enum `AuditAction`: um registro ao solicitar (quem pediu, de quem, quando, método `EMAIL_LINK`) e outro ao concluir. Nunca grava token nem senha.
- Link de uso único: usar duas vezes recusa. Link vencido recusa com mensagem clara em `/reset-password`.
- Falha de SMTP vira erro visível para o SUPERADM no diálogo (503); o token criado é removido e nada é auditado.
- Pedir de novo invalida o link anterior do mesmo usuário.
- O e-mail diz quem pediu (nome do SUPERADM), que o link vale 1 hora e que, se o usuário não esperava o e-mail, deve avisar a TI.

### O que o Better Auth oferece e o que é nosso

- Usamos o recurso de reset do Better Auth: tabela `verification` (`reset-password:<token>`, `value` = id do usuário), `POST /api/auth/reset-password` (valida tamanho da senha, faz o hash, consome o token) e `GET /api/auth/reset-password/:token` (valida o token e redireciona para `/reset-password?token=…` ou `?error=INVALID_TOKEN`).
- **Rota pública `/api/auth/request-password-reset`:** `sendResetPassword` não é configurado e o `before` hook recusa o caminho (403). O token é criado pelo nosso serviço, só no endpoint do SUPERADM.
- Validade: `resetPasswordTokenExpiresIn = 3600` s.
- `onPasswordReset`: encerra as sessões e audita a conclusão.

### Back (`sysip-backend-2.0`, PR para `dev`)

- Migration `ADD VALUE 'PASSWORD_RESET'` em `AuditAction` (sem outra mudança de banco).
- `POST /api/users/:id/reset-password` (sem corpo), `requireAuth` + `requirePermission("users", "update")`.
- `sendPasswordResetEmail` em `email.service.ts`.
- `UserService.requestPasswordReset`.
- Testes de integração: rota pública recusada, SMTP com falha, uso único, link vencido, inativo, própria conta, não SUPERADM, auditoria e sessões encerradas.

### Front (`gestao-de-ativos-front`, PR para `main`)

- Item **Redefinir senha** em `user-row-actions.tsx` (só para quem passa em `canResetPassword`) e diálogo de confirmação que mostra o erro do servidor (inclusive SMTP).
- Action `requestPasswordResetAction`.
- Página pública `/reset-password` (modelo do `accept-invite`): nova senha + confirmação, mensagens claras para link inválido, vencido ou já usado.
- `PASSWORD_RESET` no badge, no filtro e no tipo da auditoria.
- `docs/permissoes.md`: regra atual e entrada em "Histórico".

### Fora do escopo

- Opção B (senha temporária de 24 h, troca obrigatória com 403 em todas as rotas). Decisões 2 e 5 dependem dela.
- "Esqueci a senha" na tela de login.

## Etapas

1. **Back:** migration, config do auth, e-mail, serviço, rota e testes. Para ao fim.
2. **Front:** botão, diálogo, action, página `/reset-password`, auditoria, docs. Para ao fim.
3. **Teste no navegador pelo usuário**, antes de abrir qualquer PR.
4. **PRs:** back `feat/reset-senha` → `dev` e front `feat/reset-senha` → `main`.

## Ocorrência durante o teste

O primeiro teste no navegador mostrou "Unsupported Media Type" (415). A action mandava `Content-Type: application/x-www-form-urlencoded`: no axios 1.21.1, `"Content-Type": undefined` só remove o cabeçalho em DELETE; em POST e PATCH ele vira form-urlencoded, que o Fastify recusa. Correção: `NO_BODY` passou a usar `false` (corrige também `reactivateUserAction`, que tinha o mesmo defeito), o 415 ganhou mensagem em português e há testes nos dois repositórios (`src/actions/users.test.ts` no front e dois casos em `password-reset.int.test.ts` no back).
