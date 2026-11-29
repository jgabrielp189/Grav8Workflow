# Chamados

Persistência implementada: `Chamado`, `ComentarioChamado` e `HistoricoChamado`, com configurações EF Core neste módulo. Numeração por sequência e índice único, FKs, validações e rowversion no SQL Server. Consulte `docs/BANCO-DE-DADOS.md` na raiz para campos, enums, migration e verificações.

`ChamadosEndpoints` expõe consulta paginada com busca, detalhes por ID, opções e criação. A listagem retorna somente ID, número e título; a tela mostra número e título como seleção. GET /api/chamados/{id} retorna os dados completos, comentários e histórico já registrados. Anexos continuam sendo carregados pelo módulo Anexos. Sem acesso à área, a consulta de detalhes retorna 404, sem revelar a existência do chamado. Todos exigem identidade autorizada; `AcessoAreas` aplica permissões por área. O criador vem da identidade do servidor, número/status são determinados no backend, e chamado mais histórico de criação são gravados na mesma transação. O módulo Anexos implementa upload/download e usa as operações de `AcessoChamados` para verificar o recurso. Edição e exclusão continuam pendentes.

Numeração única no SQL Server, descrição, prioridade, responsável, status, comentários e histórico. Este módulo será a fonte dos dados dos chamados.

Novas operações deverão continuar usando o WorkflowDbContext compartilhado e manter alterações e histórico consistentes. Operações entre módulos devem passar pelo módulo responsável. A autenticação usa ASP.NET Core Identity; consulte o README da raiz para a configuração.
