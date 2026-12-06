# Infraestrutura do Conserta Bairro

Práticas Extensionistas IV · UNOESC

Bernardo Haro Massignani e Marcelo Schuermann

## Ambiente publicado

O projeto `conserta-bairro` está no Cloudflare Pages, ligado à branch `main` do repositório da disciplina. Cada atualização nessa branch dispara um build. O banco e o Auth ficam no projeto Conserta Bairro, no plano gratuito do Supabase, na região São Paulo (`sa-east-1`). A migração inicial foi executada pelo SQL Editor do projeto.

A URL do site e a URL de retorno autorizada no Supabase Auth são iguais ao endereço público da PWA. O login e o registro de um pedido foram conferidos no site publicado com uma conta de avaliação já confirmada. O envio de e-mail para novos usuários externos exige um servidor SMTP próprio. [Aplicação publicada](https://conserta-bairro.pages.dev/) · [Envio de e-mail no Supabase](https://supabase.com/docs/guides/auth/auth-smtp)

## Serviços

A configuração da Entrega 2 usa Cloudflare Pages para servir a PWA e Supabase para identificar usuários e armazenar pedidos. A interface é compilada com Node.js 22 e publicada pelo Pages em HTTPS. O navegador consulta o Supabase diretamente, também por HTTPS.

```mermaid
flowchart LR
  git["GitHub · main"] -->|"build gera dist/"| pages["Cloudflare Pages"]
  pages -->|"HTTPS · interface e service worker"| pwa["PWA no navegador"]
  pwa -->|"HTTPS · cadastro e sessão"| auth["Supabase Auth"]
  pwa -->|"HTTPS · funções REST"| api["Supabase Data API"]
  api -->|"RPC · validação e permissões"| db["PostgreSQL"]
  pwa --- cache["Armazenamento local · interface e última lista pública"]
```

O Supabase mantém pedidos, encontros e denúncias no esquema privado `conserta`. A API retorna uma lista pública com até 100 pedidos, começando pelos mais recentes. O painel filtra essa lista por bairro, categoria e situação. O campo de contato e o local do encontro aparecem somente na área dos participantes. A moderação pode ocultar pedidos denunciados. O cache da PWA guarda os arquivos da interface e, em separado, a última lista pública que o navegador recebeu. Cadastro, aceite e demais mudanças exigem conexão.

## Preparação do Supabase

1. Crie um projeto do grupo e anote a URL da API e a chave **publishable** em Connect ou nas configurações de API. A chave legada **anon** também funciona. Mantenha a Data API habilitada com o esquema `public` exposto. Mantenha `conserta` fora dos esquemas expostos.
2. Aplique [a migração versionada](../supabase/migrations/20261206000000_conserta_bairro.sql) no projeto. O caminho via CLI é `supabase link --project-ref <referência>` seguido de `supabase db push`. Em uma primeira implantação também é possível executar a migração no SQL Editor. Prefira a CLI se for manter o histórico de migrações por ela.
3. Em Authentication, habilite cadastro por e-mail e senha e confirmação por e-mail. Defina **Site URL** com o endereço de produção do Pages e inclua a URL de redirecionamento **com barra final** na lista de URLs permitidas. Inclua `http://127.0.0.1:4173/` somente no ambiente usado pelos desenvolvedores. Configure SMTP de produção para enviar confirmações a usuários externos ao projeto.
4. Para designar um moderador, copie o UUID de uma conta de testes ou de um integrante já cadastrado e execute a instrução no SQL Editor com privilégios administrativos.

```sql
insert into conserta.moderators (user_id)
values ('UUID_DA_CONTA')
on conflict do nothing;
```

O esquema privado usa RLS e bloqueia o acesso direto às tabelas para `anon` e `authenticated`. As funções expostas conferem a sessão e o vínculo com o pedido antes de ler dados privados ou mudar seu estado. O aceite bloqueia o registro enquanto a transação está aberta, para que dois voluntários não o aceitem ao mesmo tempo. A chave administrativa do Supabase e a senha do banco ficam fora do cliente e do Git.

## Configuração do Cloudflare Pages

Conecte o repositório `akaharo/praticas-extensionistas-iv` a um projeto Pages. Use a raiz do repositório e as opções abaixo.

| Opção | Valor |
| --- | --- |
| Branch de produção | `main` |
| Preset | None |
| Comando de build | `npm run build` |
| Diretório publicado | `dist` |
| `NODE_VERSION` | `22` |
| `SUPABASE_URL` | Origem HTTPS do projeto Supabase |
| `SUPABASE_PUBLISHABLE_KEY` | Chave publishable ou anon |
| `REQUIRE_SUPABASE` | `1` |

O build valida as duas variáveis públicas e falha se elas estiverem ausentes com `REQUIRE_SUPABASE=1`. As variáveis de preview podem apontar para um projeto de teste. Use a URL `pages.dev` fornecida pelo Pages para configurar o retorno da confirmação de e-mail no Supabase.

## Publicação e manutenção

O GitHub Actions verifica a sintaxe do JavaScript e gera os arquivos da PWA em cada pull request. Para mudanças no banco, aplique primeiro a migração compatível com a versão em uso. Depois publique a interface que depende dela. Após a publicação, verifique o endereço HTTPS, o cadastro e o aceite com duas contas, e a consulta offline depois de um primeiro acesso.

Em caso de falha na interface, o painel de implantações do Pages permite voltar a uma versão anterior. Confira a compatibilidade dessa versão com o esquema instalado. Para o banco, revise os logs da API e do Auth, mantenha o histórico de migrações e confira as opções de backup do plano adotado antes de guardar dados reais.

## Referências

- [Cloudflare Pages · Integração com Git](https://developers.cloudflare.com/pages/get-started/git-integration/)
- [Supabase · Migrações do banco](https://supabase.com/docs/guides/local-development/database-migrations)
- [Supabase · Funções do PostgreSQL](https://supabase.com/docs/guides/database/functions)
- [Supabase · URLs de retorno do Auth](https://supabase.com/docs/guides/auth/redirect-urls)
- [MDN · Instalação de PWAs](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable)
