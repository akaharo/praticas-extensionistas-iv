# Conserta Bairro

Práticas Extensionistas IV · Análise e Desenvolvimento de Sistemas · UNOESC

Professor Jean Carlos Hennrichs

Bernardo Haro Massignani e Marcelo Schuermann

O Conserta Bairro organiza pedidos de reparo na vizinhança. Quem precisa de ajuda publica o objeto, o bairro e uma descrição. Um voluntário aceita o pedido e combina um local público para o encontro. Os participantes acompanham o andamento em **Meus pedidos**.

## Apresentação da socialização

- [Slides em PowerPoint](doc/Conserta_Bairro_Apresentacao.pptx)
- [Slides em PDF](output/pdf/Conserta_Bairro_Slides.pdf)
- [Vídeo da apresentação (MP4)](https://github.com/akaharo/praticas-extensionistas-iv/releases/download/apresentacao-conserta-bairro/Conserta_Bairro_Video_Apresentacao.mp4)

## Entrega 2

- [Aplicação publicada](https://conserta-bairro.pages.dev/)
- [Configuração da infraestrutura](docs/infraestrutura-entrega-2.md)
- [Contrato da API](docs/api.md)
- [Migração do Supabase](supabase/migrations/20261206000000_conserta_bairro.sql)
- [Código da PWA](public/)

O painel se adapta às telas de computador e celular. A PWA pode ser instalada pelo menu do navegador. Depois de uma consulta on-line, o painel abre a última lista pública sem conexão. As alterações são gravadas na API quando há internet. O contato informado no formulário só aparece aos participantes.

A interface usa HTML, CSS e JavaScript. As funções da API são escritas em SQL e PL/pgSQL para o PostgreSQL do Supabase. O script Python em `tools/` gera o PDF da Entrega 1.

A foto da oficina é de [s w, via Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Woodworking_workshop_%28Unsplash%29.jpg), sob licença CC0.

### Executar localmente

Com Node.js 22 ou posterior:

```sh
npm run build
npm start
```

Abra [http://127.0.0.1:4173](http://127.0.0.1:4173). Sem variáveis de ambiente, a interface mostra pedidos de exemplo. Para experimentar o fluxo com dados, use um projeto Supabase com a migração aplicada. Copie `.env.example` para `.env`, preencha a URL e a chave publishable e rode o build de novo.

O teste em [supabase/tests/pedidos.sql](supabase/tests/pedidos.sql) usa contas de teste e reverte as alterações no final. Com Supabase CLI, Docker e `psql`, execute em um banco local recém-criado:

```sh
supabase start
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -v ON_ERROR_STOP=1 -f supabase/tests/pedidos.sql
```

## Entrega 1

- [PDF da modelagem](output/pdf/Conserta_Bairro_Entrega_1.pdf)
- [Diagrama UML de pacotes](docs/diagrama-pacotes.pdf) ([PlantUML](docs/diagrama-pacotes.puml))
- [Diagrama UML de implantação](docs/diagrama-implantacao.pdf) ([PlantUML](docs/diagrama-implantacao.puml))
- [Arquitetura DevOps](docs/diagrama-devops.pdf) ([Mermaid](docs/diagrama-devops.mmd))
- [Estudo de infraestrutura](docs/infraestrutura.md)
