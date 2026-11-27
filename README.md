# Teenman Control Center

Painel administrativo e de Trust & Safety em Next.js App Router, TypeScript, Tailwind CSS e Supabase. Fundo preto puro `#000000`, bordas `border-zinc-800`, layout responsivo e acesso exclusivo ao fundador. A aplicação consulta dados reais; não contém dados demonstrativos ou modo de acesso alternativo.

## Configuração local e Vercel

1. Use Node.js 20.9+ e execute `npm ci`.
2. Copie `.env.example` para `.env.local`. Configure a URL e chave anon do projeto Teenman, a service role e **ambas** as variáveis `ADMIN_EMAIL` e `NEXT_PUBLIC_ADMIN_EMAIL` com exatamente o mesmo e-mail do fundador, inclusive maiúsculas/minúsculas. A service role nunca pode receber prefixo `NEXT_PUBLIC_`.
3. No SQL Editor do Supabase, aplique as migrações na ordem indicada abaixo.
4. Garanta que o fundador exista no Supabase Auth e tenha senha. Não há cadastro público neste painel.
5. Execute `npm run dev` e abra http://localhost:3000. Produção: `npm run build` e `npm start`, com HTTPS.
6. Na Vercel, configure as cinco variáveis de `.env.example` no ambiente de produção **antes do build**. `NEXT_PUBLIC_ADMIN_EMAIL` é incorporado ao JavaScript no build: alterar o e-mail exige novo deploy. A ausência ou divergência dos e-mails bloqueia o acesso.

O push em `main` permite que a integração Git da Vercel dispare o deploy, caso já esteja configurada. Migrações do Supabase não são executadas automaticamente por um deploy da Vercel.

## Migrações do Supabase

A implementação está alinhada aos scripts locais do projeto Teenman: `schema.sql`, `social.sql`, `profile-evolution.sql`, `moderation.sql`, `post-media.sql` e `notifications.sql` (este último também depende das migrações de reposts do aplicativo). Estes scripts precisam já estar aplicados no banco de destino.

Depois, execute no SQL Editor:

1. `supabase/moderation.sql` deste repositório, se o painel ainda não foi instalado. Adiciona/protege `is_verified` e habilita os status/tipos usados na moderação.
2. `supabase/control-center-v2.sql` deste repositório. Execute por último, inclusive em instalações existentes. Cria `admin_logs`, índices, captura histórica da denúncia, métricas e RPCs transacionais. Substitui a RPC antiga sem auditoria, amplia as notificações para avisos oficiais e mantém suas políticas sociais. É transacional e pode ser reaplicado.

Não execute a migração antiga por cima da v2: ela recriaria a função antiga e a política anterior de denúncias. Não altere constraints/políticas no banco remoto sem conferir se correspondem ao esquema descrito abaixo. O banco remoto ainda precisa ser validado com as credenciais reais.

| Tabela          | Colunas utilizadas                                                                                                      |
| --------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `profiles`      | `id`, `display_name`, `username`, `avatar_url`, `created_at`, `is_banned`, `is_verified`                                |
| `posts`         | `id`, `author_id`, `content`, `media_url`, `media_type`, `created_at`                                                   |
| `rooms`         | `id`, `name`, `created_by`, `created_at`                                                                                |
| `reports`       | `id`, `reporter_id`, `target_type`, `target_id`, `reason`, `status`, `created_at`, `subject_user_id`, `target_snapshot` |
| `notifications` | Campos sociais existentes mais `title`, `message`, `announcement_id`; novo tipo `official`                              |
| `admin_logs`    | `id`, `actor_id`, `actor_email`, `action`, `target_type`, `target_id`, `details`, `request_id`, `created_at`            |

As salas são encerradas por exclusão no esquema atual: todas as linhas existentes de `rooms` representam salas ativas. As denúncias não devem ser apagadas por cascata ao excluir o alvo. As migrações preservam `reviewed` legado e a tela o inclui no filtro Resolvidas.

## Módulos

- **Visão Geral:** totais reais de usuários, novos hoje, posts, salas e denúncias pendentes. Gráfico de barras e tabela acessível com os últimos sete dias, incluindo hoje. Contagens agregadas no PostgreSQL, sem truncamento pelo limite da API, usando o fuso `America/Sao_Paulo`. Cadastros usam `profiles.created_at` e posts usam `posts.created_at`; posts removidos deixam de compor as contagens.
- **Denúncias:** filtros Pendentes/Resolvidas/Ignoradas; texto, imagem ou vídeo do post, nome da sala e perfil denunciado com contagem de todas as denúncias acumuladas. Conteúdo e autor são preservados em snapshot desde a migração; alvos que já haviam sido excluídos antes dela podem não ter autoria recuperável. Ações em `/api/admin/moderate` apagam conteúdo, banem o autor ou ignoram a denúncia, com resolução e log na mesma transação.
- **Salas ao Vivo:** monitoramento por consulta protegida a cada dez segundos enquanto a página estiver visível, com atualização ao recuperar foco. Não usa assinatura WebSocket. Encerrar remove a sala e suas mensagens conforme as foreign keys do Teenman, resolve denúncias pendentes da sala e grava auditoria.
- **Usuários:** busca por nome ou `@username` com debounce de 300 ms, avatar, status, selo e data de cadastro. Banir/desbanir e dar/remover selo gravam estado anterior e novo no log.
- **Comunicados & Logs:** título de até 100 caracteres e mensagem de até 1.000, com confirmação antes de enviar. Uma notificação `official` por perfil com `is_banned = false`, incluindo o fundador se ativo. Um UUID de idempotência impede duplicação ao repetir a mesma requisição. Logs com data, hora, administrador, alvo e detalhes. Todas as listas têm paginação de 50 registros, sem omitir os demais.

O aplicativo consumidor Teenman deve reconhecer o tipo `official` para renderizar o selo e o texto completo do aviso (`title`/`message`). `content_preview` também é preenchido para compatibilidade. Este projeto não altera a interface do aplicativo principal.

## Segurança e auditoria

- Toda navegação de módulo passa pela página do servidor, que valida a sessão no Supabase Auth. Todas as rotas `/api/admin/...` repetem essa validação, sem confiar no e-mail ou no ID de ator enviado pelo navegador. Interface e servidor exigem a igualdade exata dos e-mails configurados. Outra conta é bloqueada imediatamente.
- Token em cookie HttpOnly, SameSite Strict e Secure em produção; não fica disponível ao JavaScript. A sessão expira com o Supabase e exige novo login. APIs administrativas retornam `Cache-Control: no-store`.
- Service role limitada a código `server-only`, instanciado após autenticação/autorização. As RPCs administrativas têm execução revogada de `PUBLIC`, `anon` e `authenticated`, e liberada só a `service_role`. Os dados de ator vêm exclusivamente da identidade retornada por `auth.getUser`.
- Mutações validam origem, UUIDs, campos e valores. Ações sobre denúncias bloqueiam a linha e rejeitam processamento repetido. Toda mutação e seu log são atômicos: falha na auditoria desfaz a ação. `admin_logs` tem RLS, não tem políticas públicas e concede apenas leitura/inserção à service role, sem edição/exclusão.
- Avisos oficiais são protegidos por trigger contra falsificação ou alteração por usuários finais, mesmo em instalações com permissões antigas amplas. Marcar como lido continua permitido conforme a política do destinatário.
- `is_banned` marca o perfil conforme o contrato do Teenman; não desativa o Supabase Auth por si só. O aplicativo principal precisa aplicar esse campo nas suas políticas RLS e operações. Preserve as políticas de proteção de banimento do Teenman.
- Não há ações administrativas automáticas: exclusões, banimentos, verificação e comunicados exigem confirmação na interface e são aplicados aos dados reais.

## Verificação

- `npm test`: PostgreSQL local via PGlite aplica as migrações, verifica idempotência, exclusão com preservação do histórico, banimento, descarte, rollback se a auditoria falhar, selo, comunicado só para ativos sem duplicação, limites diários de Brasília e isolamento das RPCs/logs. Também testa igualdade exata de e-mails, busca e paginação.
- `npm run test:security`: inicia Next.js e um servidor Auth de teste isolado, verifica todas as APIs administrativas sem sessão/com outra conta/token inválido, os cinco módulos, login não autorizado e bloqueio de origem externa. Nenhuma chamada privilegiada ao banco pode ocorrer nesses cenários. Não usa credenciais nem dados de produção.
- `npm run build`: compilação de produção e checagem de TypeScript.

Sem credenciais do projeto remoto, os testes locais não confirmam a aplicação das migrações no Supabase nem o resultado do deploy na Vercel.

Referências: [Supabase getUser](https://supabase.com/docs/reference/javascript/auth-getuser), [permissões de funções](https://supabase.com/docs/guides/database/functions), [variáveis de ambiente no Next.js](https://nextjs.org/docs/app/guides/environment-variables).
