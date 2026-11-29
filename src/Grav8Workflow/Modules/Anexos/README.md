# Anexos

Metadados implementados em `AnexoChamado`, vinculados ao chamado e ao usuário, com tipo Foto/Vídeo e estados Pendente/Disponivel/Falhou. Arquivos não ficam na tabela. Configuração EF Core valida estrutura, tamanho positivo e chave única. Upload, download e armazenamento privado continuam pendentes. Consulte `docs/BANCO-DE-DADOS.md` na raiz.

Upload e download autorizados por chamado, metadados no SQL Server e arquivos privados fora do wwwroot. Limites, formatos e retenção ainda dependem de definição.

Adicionar endpoints, regras de negócio e persistência conforme a implementação de funcionalidades reais. Usar o WorkflowDbContext compartilhado; operações entre módulos devem passar pelo módulo responsável. Nenhuma operação de negócio está exposta nesta etapa.
