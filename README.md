# Teenman Control Center

Painel Next.js App Router, TypeScript, Tailwind CSS e Supabase. Visual preto puro, acesso exclusivo ao fundador, métricas reais, denúncias e gestão de usuários. Nenhum dado fictício é utilizado.

## Executar

1. Instale Node.js 20.9+ e execute `npm install`.
2. Copie `.env.example` para `.env.local` e preencha URL, chave anon, service role e `ADMIN_EMAIL` com os valores do projeto Teenman. Não compartilhe a service role nem a coloque em variáveis `NEXT_PUBLIC_*`.
3. Confira o esquema abaixo e execute `supabase/moderation.sql` no SQL Editor do Supabase, após as migrações do Teenman. O script adiciona `is_verified` com proteção contra alterações pelo usuário, permite os tipos/status solicitados nas denúncias e cria a RPC transacional de moderação.
4. Crie a conta do fundador no Supabase Auth e configure a senha. `ADMIN_EMAIL` precisa corresponder exatamente ao e-mail retornado pelo Supabase, incluindo maiúsculas/minúsculas. Não há cadastro público neste painel.
5. Execute `npm run dev` e abra http://localhost:3000. Para produção: `npm run build` e `npm start`, com HTTPS e as mesmas variáveis configuradas no host.

## Contrato esperado do banco

As consultas foram alinhadas aos scripts locais de `../teenman/supabase` (`schema.sql`, `social.sql`, `profile-evolution.sql` e `moderation.sql`). O banco remoto ainda não foi verificado. A implementação espera:

| Tabela | Colunas usadas |
| --- | --- |
| profiles | id, display_name (exposto como name na API), username, is_banned (boolean), is_verified (boolean) |
| posts | id, content, author_id (autor) |
| rooms | id, name, created_by (criador) |
| reports | id, reason, target_type (`post`, `room`, `user`), target_id, status (`pending`, `resolved`, `dismissed`), created_at |

Se o banco remoto divergir desses scripts, ajuste as consultas de `src/app/api/admin` e a função SQL antes de usar. As salas existentes são consideradas ativas: o esquema local encerra salas por exclusão e não contém coluna de estado. As denúncias devem ser preservadas ao apagar o alvo: não use uma foreign key que apague a denúncia por cascata. A RPC detecta esse caso e desfaz a operação.

## Segurança e comportamento

- Login e todas as APIs `/api/admin/...` comparam o e-mail autenticado por igualdade exata a `process.env.ADMIN_EMAIL`. A página do dashboard também valida a sessão no servidor antes de renderizar; a interface redireciona se a API negar acesso.
- O token fica em cookie HttpOnly, SameSite Strict e Secure em produção. Cada chamada administrativa valida o token com `auth.getUser`; não confia em dados enviados pelo navegador. A sessão expira conforme o Supabase e exige novo login; não há refresh token persistido.
- O cliente service role importa `server-only` e só é instanciado após a autorização nas APIs. A UI não recebe chaves nem tokens.
- Mutações verificam a origem, validam ações/campos e pedem confirmação visual. A RPC resolve a denúncia e executa a ação em uma transação com bloqueio da denúncia, evitando processamento duplicado. Só `service_role` pode executá-la.
- `is_banned` marca o perfil conforme solicitado. O aplicativo Teenman precisa aplicar esse campo em suas próprias políticas RLS e operações; esta flag sozinha não desativa a conta do Supabase Auth. Banimento não apaga conteúdo automaticamente.
- Listas limitadas a 100 itens por consulta; busca com debounce por display_name/username. Contagens usam `count: exact`; salas ativas contam as linhas existentes em rooms.
- Preserve/ative RLS nas tabelas do aplicativo Teenman. A proteção deste painel não substitui as políticas do aplicativo principal. Use os limites de autenticação do Supabase e proteção contra abuso do seu host.

## Verificação

`npm test` verifica a política de e-mail exato e negação quando a configuração está ausente. `npm run build` verifica tipos e gera a aplicação. Sem credenciais reais e acesso ao esquema, a integração remota e a RPC precisam ser validadas no projeto Supabase antes do uso em produção.

Referências: [Supabase getUser](https://supabase.com/docs/reference/javascript/auth-getuser), [chaves administrativas no servidor](https://supabase.com/docs/reference/javascript/auth-admin-getuserbyid), [cookies do Next.js](https://nextjs.org/docs/app/api-reference/functions/cookies).
