# Chamados

Persistência implementada: `Chamado`, `ComentarioChamado` e `HistoricoChamado`, com configurações EF Core neste módulo. Numeração por sequência e índice único, FKs, validações e rowversion no SQL Server. Consulte `docs/BANCO-DE-DADOS.md` na raiz para campos, enums, migration e verificações.

`ChamadosEndpoints` expõe consulta paginada com busca, opções e criação. Todos exigem identidade autorizada; `AcessoAreas` aplica permissões por área. O criador vem da identidade do servidor, número/status são determinados no backend, e chamado mais histórico de criação são gravados na mesma transação. Não há edição, exclusão ou upload nesta entrega.

Numeração única no SQL Server, descrição, prioridade, responsável, status, comentários e histórico. Este módulo será a fonte dos dados dos chamados.

Novas operações deverão continuar usando o WorkflowDbContext compartilhado e manter alterações e histórico consistentes. Operações entre módulos devem passar pelo módulo responsável. A identidade local provisória funciona apenas em Development; consulte o README da raiz para os limites e a configuração.
