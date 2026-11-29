# Banco de dados de chamados

Referências técnicas: [migrations EF Core](https://learn.microsoft.com/en-us/ef/core/managing-schemas/migrations/applying), [sequências](https://learn.microsoft.com/en-us/ef/core/modeling/sequences) e [geração de valores e rowversion no SQL Server](https://learn.microsoft.com/en-us/ef/core/providers/sql-server/value-generation).

Banco local criado: **Grav8Workflow_Development**, na instância **.\SQLEXPRESS**, SQL Server Express 2022. Autenticação integrada do Windows, sem credenciais versionadas. Homologação e produção continuam com configurações próprias, sem reaproveitar automaticamente essa conexão.

## Tabelas

| Tabela | Conteúdo |
| --- | --- |
| Chamados | Id GUID, número bigint, área, título, descrição, status, prioridade, criador, responsável opcional, criação UTC, atualização opcional e rowversion. |
| ComentariosChamados | Chamado, autor, texto, data UTC, edição opcional e rowversion. |
| HistoricoChamados | Chamado, usuário, tipo de evento, detalhes, status anterior/novo e data UTC. |
| AnexosChamados | Chamado, usuário do envio, nome original, chave privada de armazenamento, tipo de mídia, MIME, tamanho em bytes, estado, datas e rowversion. |
| Usuarios | Cadastro mínimo referenciado pela auditoria: nome, e-mail único, ativo, data e rowversion. Ainda não implementa credenciais ou autenticação. |
| AreasTrabalho | Cadastro mínimo da área referenciada pelo chamado: nome, ativa, data e rowversion. Vínculos e permissões de chamados ficam em MembrosAreas. |
| MembrosAreas | Usuário e área como chave composta, permissão de consulta, permissão de criação e rowversion. Criado na migration PermissoesChamadosPorArea. |

O banco inicia sem chamados fictícios. Para executar localmente a listagem e a criação, `scripts/Initialize-Development.ps1` prepara uma identidade local de desenvolvimento e a área Geral, com vínculo e permissões. Não foram criados quadros nem colunas. Todos os vínculos são chaves estrangeiras reais; exclusões em cascata estão desabilitadas para impedir perda acidental de anexos e histórico.

## Defaults e decisões iniciais

- Status: `1 Aberto`, `2 EmAndamento`, `3 Resolvido`, `4 Cancelado`. Padrão: Aberto. São valores iniciais propostos para esta implementação; transições permitidas serão definidas na camada de negócio antes do CRUD.
- Prioridade: `1 Baixa`, `2 Normal`, `3 Alta`, `4 Urgente`. Padrão: Normal.
- Tipos de evento: criação, edição, alteração de status e atribuição. O banco valida que alteração de status tenha valores anterior e novo diferentes. A gravação automática e a imutabilidade via API dependem da implementação do módulo; a tabela sozinha não executa essas operações.
- Título: até 200 unidades UTF-16; descrição: até 10.000; comentário: até 5.000; detalhes de histórico: até 10.000. Campos obrigatórios não podem conter apenas espaços. Para os campos `nvarchar(max)`, limites também são verificados por CHECK com DATALENGTH.
- Números usam sequência SQL `dbo.NumerosChamados` e índice único global, adequado à única empresa. A sequência não reinicia por área e pode ter lacunas em cancelamentos, rollbacks ou reinícios. Não é uma contagem de registros.
- `rowversion` permite que o EF Core detecte edições desatualizadas. A futura API deverá traduzir `DbUpdateConcurrencyException` em conflito, sem sobrescrever dados silenciosamente.
- Índices apoiam consultas por área/status/data, responsável/status e dependências por chamado/data.
- Nenhuma coluna relaciona status a colunas Kanban.

## Fotos e vídeos

Cada chamado aceita vários registros de anexo, classificados como Foto ou Vídeo. Bytes de arquivo não ficam no SQL Server; a chave deve apontar para armazenamento privado, fora de `wwwroot`. Não há URLs públicas no modelo.

Estados: `1 Pendente`, `2 Disponivel`, `3 Falhou`. Um registro só pode estar Disponivel com data de disponibilidade; tamanho deve ser positivo, chave única e MIME compatível com `image/` ou `video/`. Essa checagem estrutural não substitui inspeção de conteúdo, lista de formatos permitidos, limites de envio ou autorização.

Upload/download, escolha do armazenamento, formatos, tamanhos máximos e retenção continuam pendentes. O serviço futuro deverá gravar como Pendente, validar e armazenar o arquivo privado, confirmar Disponivel e compensar falhas para impedir arquivos órfãos. Apenas anexos Disponiveis poderão ser oferecidos para download após autorização no chamado. Não há endpoints de upload nem arquivos fictícios nesta entrega.

## Migrations e execução

```powershell
dotnet tool restore
dotnet ef database update --project src/Grav8Workflow --configuration Release
dotnet ef migrations has-pending-model-changes --project src/Grav8Workflow --configuration Release
```

`dotnet-ef` 10.0.15 está registrado no manifesto local. A factory de design carrega configuração por ambiente sem iniciar navegador/Vite. Assume Development apenas quando DOTNET_ENVIRONMENT e ASPNETCORE_ENVIRONMENT não estão definidos; carrega user secrets somente em Development. Variáveis de ambiente prevalecem. A aplicação não aplica migrations ao iniciar.

Para gerar um script de atualização revisável:

```powershell
dotnet ef migrations script --idempotent --project src/Grav8Workflow --configuration Release --output artifacts/migrations.sql
```

Listagem, opções de cadastro e criação de chamados exigem autorização. `AcessoAreas` filtra todas as consultas pelas permissões persistidas e valida acesso à área e responsável antes de criar. Chamado e histórico de criação são gravados em transação Serializable; se qualquer gravação falhar, a operação é revertida. Em caso de falha de rede após o commit, o cliente deve conferir a lista antes de reenviar. A API não aceita número, status ou criador do cliente. Não há identidade automática fora de Development; o login definitivo ainda precisa ser implementado para uso multiusuário.

## Verificações de integração

```powershell
dotnet run --project tests/Grav8Workflow.PersistenceChecks -c Release
```

Executável de verificação contra SQL Server real, sem dependências de testes adicionais. Só aceita o banco `Grav8Workflow_Development`. Registros são criados dentro de transações revertidas; os números consumidos pela sequência não são recuperados. Testa vínculos, defaults, anexos pendentes, limites, rejeição de valores inválidos, número duplicado, exclusão com dependências, conflito por rowversion e 16 criações concorrentes.
