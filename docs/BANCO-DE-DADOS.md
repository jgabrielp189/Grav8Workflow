# Banco de dados de chamados

Referências técnicas: [migrations EF Core](https://learn.microsoft.com/en-us/ef/core/managing-schemas/migrations/applying), [sequências](https://learn.microsoft.com/en-us/ef/core/modeling/sequences) e [geração de valores e rowversion no SQL Server](https://learn.microsoft.com/en-us/ef/core/providers/sql-server/value-generation).

Banco local criado: **Grav8Workflow_Development**, na instância **.\SQLEXPRESS**, SQL Server Express 2022. Autenticação integrada do Windows, sem credenciais versionadas. Homologação e produção continuam com configurações próprias, sem reaproveitar automaticamente essa conexão.

## Tabelas

| Tabela | Conteúdo |
| --- | --- |
| Chamados | Id GUID, número bigint, área, título, descrição, status, prioridade, criador, responsável opcional, criação UTC, atualização opcional e rowversion. |
| ComentariosChamados | Chamado, autor, texto, data UTC, edição opcional e rowversion. |
| HistoricoChamados | Chamado, usuário, tipo de evento, detalhes, status anterior/novo e data UTC. |
| AnexosChamados | Chamado, usuário do envio, nome original, chave privada, tipo, MIME, tamanho original/armazenado, compressão, SHA-256, identificador idempotente de envio, estado, datas e rowversion. |
| Usuarios | ASP.NET Core Identity sobre os mesmos IDs GUID: login normalizado único, e-mail opcional com unicidade normalizada, hash de senha, security stamp, lockout, nome, ativo, data e rowversion. |
| AreasTrabalho | Cadastro mínimo da área referenciada pelo chamado: nome, ativa, data e rowversion. Vínculos e permissões de chamados ficam em MembrosAreas. |
| MembrosAreas | Usuário e área como chave composta, permissão de consulta, permissão de criação e rowversion. Criado na migration PermissoesChamadosPorArea. |

O banco inicia sem chamados fictícios. Para executar localmente a listagem e a criação, `scripts/Initialize-Development.ps1` aplica migrations. O provisionamento por secrets cria administradores e seus vínculos à área Geral. Não foram criados quadros nem colunas. Todos os vínculos são chaves estrangeiras reais; exclusões em cascata estão desabilitadas para impedir perda acidental de anexos e histórico.

## Defaults e decisões iniciais

- Status: `1 Aberto`, `2 EmAndamento`, `3 Resolvido`, `4 Cancelado`. Padrão: Aberto. São valores iniciais propostos para esta implementação; transições permitidas serão definidas na camada de negócio antes do CRUD.
- Prioridade: `1 Baixa`, `2 Normal`, `3 Alta`, `4 Urgente`. Padrão: Normal.
- Tipos de evento: criação, edição, alteração de status e atribuição. O banco valida que alteração de status tenha valores anterior e novo diferentes. A gravação automática e a imutabilidade via API dependem da implementação do módulo; a tabela sozinha não executa essas operações.
- Título: até 200 unidades UTF-16; descrição: até 10.000; comentário: até 5.000; detalhes de histórico: até 10.000. Campos obrigatórios não podem conter apenas espaços. Para os campos `nvarchar(max)`, limites também são verificados por CHECK com DATALENGTH.
- Números usam sequência SQL `dbo.NumerosChamados` e índice único global, adequado à única empresa. A sequência não reinicia por área e pode ter lacunas em cancelamentos, rollbacks ou reinícios. Não é uma contagem de registros.
- `rowversion` permite que o EF Core detecte edições desatualizadas. A futura API deverá traduzir `DbUpdateConcurrencyException` em conflito, sem sobrescrever dados silenciosamente.
- Índices apoiam consultas por área/status/data, responsável/status e dependências por chamado/data.
- Nenhuma coluna relaciona status a colunas Kanban.

## Fotos, vídeos e documentos

Cada chamado aceita vários anexos: `1 Foto`, `2 Video`, `3 Arquivo`. Bytes de arquivo não ficam no SQL Server: são armazenados em diretório privado, fora de `wwwroot`. URLs de conteúdo e download exigem autorização no chamado; não são arquivos estáticos públicos.

Estados: `1 Pendente`, `2 Disponivel`, `3 Falhou`. Disponivel exige data, tamanho positivo, chave única e MIME compatível com o tipo. Novos uploads só criam o registro Disponivel depois que o arquivo foi validado e concluído em disco. Registros anteriores à nova migration mantêm campos opcionais de compressão/hash/tamanho original nulos, com compressão Nenhuma; não há conversão de arquivos antigos nesta migration.

Migration `UploadAnexosComCompressao` adiciona os metadados e índice único `(ChamadoId, EnviadoPorId, EnvioId)` para envio idempotente. `TamanhoBytes` representa o espaço físico armazenado; `TamanhoOriginalBytes` registra o original. Compressão `0 Nenhuma` ou `1 Gzip` sem perda, mantida apenas se ocupar menos bytes. O download restaura o conteúdo original e permite Range. O SHA-256 é calculado sobre o original no upload.

Gravação em disco e SQL têm compensação: se não houver commit, o arquivo sem referência é removido; em resultado ambíguo, uma consulta confirma a referência antes de excluir. Resíduos de interrupção abrupta são reconciliados pelo job horário após 24 horas, sem excluir arquivos registrados ou recentes. O job adia a limpeza quando não consegue consultar o banco. Apenas arquivos Disponiveis são listados/baixados.

Limites e formatos iniciais estão no README: fotos 10 MB, documentos 20 MB, vídeos 50 MB; interface seleciona até 5 por vez e envia sequencialmente. Usuário precisa poder consultar o chamado e criar na área para anexar. Há token anti-CSRF no multipart e nova validação de acesso antes do commit. Retenção de anexos válidos e scanner antimalware continuam dependentes da infraestrutura.

Referências: [upload e validação no ASP.NET Core](https://learn.microsoft.com/en-us/aspnet/core/mvc/models/file-uploads?view=aspnetcore-10.0) e [compressão GZip do .NET](https://learn.microsoft.com/en-us/dotnet/api/system.io.compression.gzipstream.-ctor?view=net-10.0).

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

Listagem, opções de cadastro e criação de chamados exigem autorização. `AcessoAreas` filtra todas as consultas pelas permissões persistidas e valida acesso à área e responsável antes de criar. Chamado e histórico de criação são gravados em transação Serializable; se qualquer gravação falhar, a operação é revertida. Em caso de falha de rede após o commit, o cliente deve conferir a lista antes de reenviar. A API não aceita número, status ou criador do cliente. O login usa Identity em todos os ambientes, sem identidade automática de desenvolvimento.

## Verificações de integração

```powershell
dotnet run --project tests/Grav8Workflow.PersistenceChecks -c Release
```

Executável de verificação contra SQL Server real, sem dependências de testes adicionais. Só aceita o banco `Grav8Workflow_Development`. Registros são criados dentro de transações revertidas; os números consumidos pela sequência não são recuperados. Testa vínculos, defaults, anexos pendentes, limites, rejeição de valores inválidos, número duplicado, exclusão com dependências, conflito por rowversion e 16 criações concorrentes.

## Identidade

As migrations IdentityUsuariosESessoes e InicializarIdentidadeLegada preservam Usuarios e suas FKs. Acrescentam Perfis, UsuariosPerfis, UsuariosClaims, PerfisClaims, UsuariosLogins, UsuariosTokens, SessoesUsuarios e DesafiosEmail. O cadastro legado recebe login técnico, sem senha inventada e sem e-mail marcado como verificado.

Sessões são verificadas no SQL a cada requisição junto com o security stamp. Códigos têm hash salgado do Identity, prazo de cinco minutos, cinco tentativas e consumo serializado por bloqueio SQL. A confirmação de e-mail usa adicionalmente token protegido do Identity. Limpeza horária remove sessões e desafios expirados há mais de um dia. A administração usa transação Serializable e sp_getapplock para preservar o último administrador em operações concorrentes. Consulte [Identidade](IDENTIDADE.md).

## Quadros Kanban

Quadros, ListasQuadros, Cards, ResponsaveisCards, ChecklistsCards, ItensChecklist, ComentariosCards e HistoricoCards implementam a organização do trabalho. Cards têm FK composta para lista/quadro, vínculo opcional com chamado da mesma área validado no módulo, rowversion e datas SQL date. Cada quadro possui sua rowversion e lock transacional para ordenar com segurança.

AnexosChamados agora exige exatamente um proprietário ChamadoId/CardId, com índices idempotentes filtrados por proprietário. Dados anteriores permanecem ligados ao chamado; não há cópia ou remoção de arquivos na migração. Chamados ganhou DescricaoHtml opcional sanitizada, mantendo Descricao como texto pesquisável. Todas as FKs preservam dependências sem exclusão em cascata. Nomes das três migrations e decisões de propriedade/concorrência em [KANBAN.md](KANBAN.md).

## Ícones e fotos de usuários

Migration FotosUsuariosEIconesListas acrescenta Icone nvarchar(24) opcional nas listas e FotosUsuarios com PK/FK UsuarioId sem cascata, versão GUID e metadados do arquivo privado (chave única, MIME, tamanhos e compressão). CHECK restringe tamanho original a 2 MB e tamanho armazenado menor/igual ao original. Ausência de foto é ausência do registro; usuários/listas existentes não precisam de preenchimento ou conversão. A foto tem concorrência própria e não altera rowversion/security stamp do usuário.
