using Grav8Workflow.Infrastructure.Persistence;
using Grav8Workflow.Modules.Anexos;
using Grav8Workflow.Modules.AreasDeTrabalho;
using Grav8Workflow.Modules.Chamados;
using Grav8Workflow.Modules.Identidade;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

// Verificações de integração contra o SQL Server real, sem frameworks adicionais.
// Todos os registros são revertidos; sequências, por definição, podem ter lacunas.
await VerificacoesAnexos.Executar();
await using var db = CreateContext();
if (db.Database.GetDbConnection().Database != "Grav8Workflow_Development")
    throw new InvalidOperationException("Estas verificações só podem usar Grav8Workflow_Development.");
if ((await db.Database.GetPendingMigrationsAsync()).Any())
    throw new InvalidOperationException("Aplique as migrations antes de executar as verificações.");

await using (var transaction = await db.Database.BeginTransactionAsync())
{
    var chamado = await CreateTicket(db);
    var acesso = new AcessoAreas(db);
    Require(!await acesso.Consultaveis(chamado.CriadoPorId).AnyAsync(a => a.Id == chamado.AreaTrabalhoId), "Área sem vínculo não concede acesso");
    var membro = new MembroArea { AreaTrabalhoId = chamado.AreaTrabalhoId, UsuarioId = chamado.CriadoPorId,
        PodeConsultarChamados = true, PodeCriarChamados = true };
    db.MembrosAreas.Add(membro);
    await db.SaveChangesAsync();
    Require(await acesso.Criaveis(chamado.CriadoPorId).AnyAsync(a => a.Id == chamado.AreaTrabalhoId), "Permissão explícita concede criação");
    membro.PodeCriarChamados = false;
    await db.SaveChangesAsync();
    Require(await acesso.Consultaveis(chamado.CriadoPorId).AnyAsync(a => a.Id == chamado.AreaTrabalhoId) &&
        !await acesso.Criaveis(chamado.CriadoPorId).AnyAsync(a => a.Id == chamado.AreaTrabalhoId), "Leitura não concede criação");
    membro.PodeConsultarChamados = false;
    await db.SaveChangesAsync();
    Require(!await acesso.Consultaveis(chamado.CriadoPorId).AnyAsync(a => a.Id == chamado.AreaTrabalhoId), "Revogação remove acesso à área");
    Require(chamado.Numero > 0 && chamado.Id != Guid.Empty, "ID e número gerados");
    Require(chamado.Status == StatusChamado.Aberto && chamado.Prioridade == PrioridadeChamado.Normal,
        "Status e prioridade iniciais");
    Require(chamado.CriadoEm != default && chamado.Versao.Length == 8, "Data UTC e rowversion");

    db.ComentariosChamados.Add(new() { ChamadoId = chamado.Id, AutorId = chamado.CriadoPorId, Texto = "Comentário de teste" });
    db.HistoricoChamados.Add(new()
    {
        ChamadoId = chamado.Id, UsuarioId = chamado.CriadoPorId,
        Tipo = TipoEventoChamado.Criacao, Detalhes = "Criação de teste", StatusNovo = StatusChamado.Aberto
    });
    var foto = new AnexoChamado
    {
        ChamadoId = chamado.Id, EnviadoPorId = chamado.CriadoPorId, NomeOriginal = "foto.jpg",
        ChaveArmazenamento = $"tests/{Guid.NewGuid():N}", ContentType = "image/jpeg", Tipo = TipoAnexo.Foto, TamanhoBytes = 1200
    };
    db.AnexosChamados.Add(foto);
    db.AnexosChamados.Add(new()
    {
        ChamadoId = chamado.Id, EnviadoPorId = chamado.CriadoPorId, NomeOriginal = "video.mp4",
        ChaveArmazenamento = $"tests/{Guid.NewGuid():N}", ContentType = "video/mp4", Tipo = TipoAnexo.Video, TamanhoBytes = 2400
    });
    await db.SaveChangesAsync();
    Require(await db.AnexosChamados.CountAsync(x => x.ChamadoId == chamado.Id) == 2, "Metadados de foto e vídeo vinculados");
    Require(foto.Estado == EstadoAnexo.Pendente && foto.DisponivelEm is null, "Anexo não simula arquivo disponível");

    var options = new DbContextOptionsBuilder<WorkflowDbContext>().UseSqlServer(db.Database.GetDbConnection()).Options;
    await using (var staleContext = new WorkflowDbContext(options))
    {
        await staleContext.Database.UseTransactionAsync(transaction.GetDbTransaction());
        var stale = await staleContext.Chamados.SingleAsync(x => x.Id == chamado.Id);
        chamado.Titulo = "Primeira alteração";
        await db.SaveChangesAsync();
        stale.Titulo = "Alteração desatualizada";
        try
        {
            await staleContext.SaveChangesAsync();
            throw new InvalidOperationException("Uma alteração desatualizada foi aceita.");
        }
        catch (DbUpdateConcurrencyException) { Console.WriteLine("OK: concorrência otimista rejeita edição desatualizada"); }
    }

    await ExpectSql(547, () => db.Database.ExecuteSqlInterpolatedAsync($"UPDATE dbo.Chamados SET Status = 99 WHERE Id = {chamado.Id}"), "Status inválido");
    await ExpectSql(547, () => db.Database.ExecuteSqlInterpolatedAsync($"UPDATE dbo.Chamados SET Prioridade = 99 WHERE Id = {chamado.Id}"), "Prioridade inválida");
    await ExpectSql(547, () => db.Database.ExecuteSqlInterpolatedAsync($"UPDATE dbo.Chamados SET Titulo = N'  ' WHERE Id = {chamado.Id}"), "Título vazio");
    await ExpectSql(547, () => db.Database.ExecuteSqlInterpolatedAsync($"UPDATE dbo.Chamados SET Descricao = {new string('x', 10001)} WHERE Id = {chamado.Id}"), "Descrição acima do limite");
    await ExpectSql(547, () => db.Database.ExecuteSqlInterpolatedAsync($"UPDATE dbo.Chamados SET AreaTrabalhoId = {Guid.NewGuid()} WHERE Id = {chamado.Id}"), "Área inexistente");
    await ExpectSql(547, () => db.Database.ExecuteSqlInterpolatedAsync($"UPDATE dbo.AnexosChamados SET TamanhoBytes = 0 WHERE Id = {foto.Id}"), "Arquivo com tamanho inválido");
    await ExpectSql(547, () => db.Database.ExecuteSqlInterpolatedAsync($"UPDATE dbo.AnexosChamados SET ContentType = N'video/mp4' WHERE Id = {foto.Id}"), "Mídia incompatível com o tipo");
    await ExpectSql(547, () => db.Database.ExecuteSqlInterpolatedAsync($"UPDATE dbo.AnexosChamados SET Estado = 2 WHERE Id = {foto.Id}"), "Disponibilidade sem data");
    await ExpectSql(547, () => db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM dbo.Chamados WHERE Id = {chamado.Id}"), "Exclusão com dependências");
    await ExpectSql(2601, () => db.Database.ExecuteSqlInterpolatedAsync($"INSERT dbo.Chamados (Numero, AreaTrabalhoId, Titulo, Descricao, CriadoPorId) VALUES ({chamado.Numero}, {chamado.AreaTrabalhoId}, N'Duplicado', N'Teste', {chamado.CriadoPorId})"), "Número duplicado");
    await transaction.RollbackAsync();

    async Task ExpectSql(int number, Func<Task<int>> action, string label)
    {
        await transaction.CreateSavepointAsync("BeforeInvalidData");
        try
        {
            await action();
            throw new InvalidOperationException($"Dados inválidos aceitos: {label}");
        }
        catch (SqlException exception) when (exception.Number == number)
        {
            await transaction.RollbackToSavepointAsync("BeforeInvalidData");
            Console.WriteLine($"OK: SQL Server rejeita {label}");
        }
    }
}

var numbers = await Task.WhenAll(Enumerable.Range(0, 16).Select(async _ =>
{
    await using var context = CreateContext();
    await using var transaction = await context.Database.BeginTransactionAsync();
    var chamado = await CreateTicket(context);
    await transaction.RollbackAsync();
    return chamado.Numero;
}));
Require(numbers.Distinct().Count() == 16, "16 criações simultâneas com números únicos");
Console.WriteLine("Todas as verificações passaram. Registros de teste revertidos.");

static WorkflowDbContext CreateContext() => new WorkflowDbContextFactory().CreateDbContext([]);

static async Task<Chamado> CreateTicket(WorkflowDbContext db)
{
    var usuario = new Usuario { Nome = "Teste de persistência", Email = $"{Guid.NewGuid():N}@example.invalid" };
    var area = new AreaTrabalho { Nome = "Área de teste" };
    db.Usuarios.Add(usuario);
    db.AreasTrabalho.Add(area);
    await db.SaveChangesAsync();
    var chamado = new Chamado
    {
        AreaTrabalhoId = area.Id, CriadoPorId = usuario.Id,
        Titulo = "Teste de persistência", Descricao = "Registro temporário revertido pela verificação."
    };
    db.Chamados.Add(chamado);
    await db.SaveChangesAsync();
    return chamado;
}

static void Require(bool condition, string label)
{
    if (!condition) throw new InvalidOperationException(label);
    Console.WriteLine($"OK: {label}");
}
