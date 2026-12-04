# Quadros

QuadrosKanban implementa quadros, listas ordenadas/arquiváveis e cards independentes ou vinculados a chamados. ModeloQuadros contém entidades e configuração EF; QuadrosService aplica regras, transações e versões; AcessoQuadros aplica permissões; QuadrosEndpoints expõe a API. CapasCards trata referências às fotos compartilhadas.

Chamados permanecem a fonte do conteúdo vinculado via ConteudoChamados. Anexos usam o mecanismo compartilhado com propriedade exclusiva, sem cópias. Mover cards não altera status do chamado.

[Decisões, API, dependências e execução](../../../../docs/KANBAN.md).
