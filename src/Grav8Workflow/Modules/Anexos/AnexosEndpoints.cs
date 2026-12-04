using Grav8Workflow.Modules.Quadros;
using System.Security.Claims;
using Grav8Workflow.Infrastructure.Persistence;
using Grav8Workflow.Modules.Chamados;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.EntityFrameworkCore;

namespace Grav8Workflow.Modules.Anexos;

public static class AnexosEndpoints
{
    public static void MapAnexos(this WebApplication app)
    {
        app.MapGet("/api/chamados/anexos/token", (HttpContext context, IAntiforgery antiforgery) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            return Results.Ok(new { token = antiforgery.GetAndStoreTokens(context).RequestToken });
        }).RequireAuthorization();
        MapGrupo(app.MapGroup("/api/chamados/{chamadoId:guid}/anexos").RequireAuthorization());
        MapGrupo(app.MapGroup("/api/helpers/{chamadoId:guid}/anexos").RequireAuthorization());
        MapGrupo(app.MapGroup("/api/cards/{chamadoId:guid}/anexos").RequireAuthorization());
    }
    private static void MapGrupo(RouteGroupBuilder group)
    {
        group.AddEndpointFilter(async (context, next) =>
        {
            context.HttpContext.Response.Headers.CacheControl = "no-store";
            context.HttpContext.Response.Headers.XContentTypeOptions = "nosniff";
            return await next(context);
        });
        group.MapDelete("/{anexoId:guid}", Excluir);
        group.MapGet("", Listar);
        // Leitura explícita do multipart após autorização e validação anti-CSRF.
        group.MapPost("", Enviar);
        group.MapGet("/{anexoId:guid}/download", (Guid chamadoId, Guid anexoId, HttpContext context,
            WorkflowDbContext db, AcessoAnexos acesso, ArmazenamentoAnexos storage) =>
            Baixar(chamadoId, anexoId, false, context, db, acesso, storage));
        group.MapGet("/{anexoId:guid}/conteudo", (Guid chamadoId, Guid anexoId, HttpContext context,
            WorkflowDbContext db, AcessoAnexos acesso, ArmazenamentoAnexos storage) =>
            Baixar(chamadoId, anexoId, true, context, db, acesso, storage));
    }

    private static bool Helper(HttpContext c) => c.Request.Path.StartsWithSegments("/api/helpers");
    private static bool Card(HttpContext c) => c.Request.Path.StartsWithSegments("/api/cards");
    private static Guid Usuario(HttpContext context) => Guid.Parse(context.User.FindFirstValue(ClaimTypes.NameIdentifier)!);
    private static object Dto(AnexoChamado a) => new
    {
        a.Id, a.NomeOriginal, a.ContentType, a.Tipo, a.TamanhoBytes,
        TamanhoOriginalBytes = a.TamanhoOriginalBytes ?? a.TamanhoBytes,
        Comprimido = a.Compressao == CompressaoAnexo.Gzip, a.CriadoEm
    };

    private static async Task<IResult> Listar(Guid chamadoId, HttpContext context, WorkflowDbContext db, AcessoAnexos acesso)
    {
        try
        {
            var destino = await acesso.Obter(chamadoId, Card(context), Usuario(context), false, context.RequestAborted, Helper(context));
            if (destino == null) return Results.NotFound();
            var items = await AcessoAnexos.Arquivos(db, destino).AsNoTracking().Where(a => a.Estado == EstadoAnexo.Disponivel)
                .OrderBy(a => a.CriadoEm).ToListAsync(context.RequestAborted);
            return Results.Ok(items.Select(Dto));
        }
        catch (Exception) when (context.RequestAborted.IsCancellationRequested) { return Results.StatusCode(499); }
        catch (Exception exception) when (exception is Microsoft.Data.SqlClient.SqlException or DbUpdateException) { return Indisponivel(); }
    }

    private static async Task<IResult> Enviar(Guid chamadoId, HttpContext context, WorkflowDbContext db,
        AcessoAnexos acesso, ArmazenamentoAnexos storage, IAntiforgery antiforgery, EventosAnexos eventos)
    {
        ArquivoPreparado? prepared = null;
        var committed = false;
        Guid envioId = default;
        var userId = Usuario(context);
        var token = context.RequestAborted;
        try
        {
            if (await acesso.Obter(chamadoId, Card(context), userId, false, token, Helper(context)) == null) return Results.NotFound();
            var destino = await acesso.Obter(chamadoId, Card(context), userId, true, token, Helper(context));
            if (destino == null) return Results.Forbid();
            if (!context.Request.HasFormContentType) return Results.BadRequest(new { detail = "Envie o anexo em multipart/form-data." });
            var limit = context.Features.Get<IHttpMaxRequestBodySizeFeature>();
            if (limit is { IsReadOnly: false }) limit.MaxRequestBodySize = FormatosAnexos.LimiteRequisicao;
            await antiforgery.ValidateRequestAsync(context);
            var form = await context.Request.ReadFormAsync(token);
            if (form.Files.Count != 1 || !Guid.TryParse(form["envioId"], out envioId) || envioId == Guid.Empty)
                return Results.BadRequest(new { detail = "Envie um arquivo e um identificador de envio válido." });
            var existing = await AcessoAnexos.Arquivos(db, destino).AsNoTracking().SingleOrDefaultAsync(a =>
                a.EnviadoPorId == userId && a.EnvioId == envioId, token);
            if (existing != null) return existing.Estado == EstadoAnexo.Disponivel ? Results.Ok(Dto(existing)) : Results.Conflict(new { detail = "Este envio ainda não está disponível." });

            prepared = await storage.Preparar(form.Files[0], token);
            await using var transaction = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, token);
            // Revalidar após compressão: permissões podem ter mudado durante o upload.
            if (await acesso.Obter(chamadoId, Card(context), userId, true, token, Helper(context)) != destino) return Results.Forbid();
            var now = DateTimeOffset.UtcNow;
            var anexo = new AnexoChamado
            {
                ChamadoId = destino.ChamadoId, CardId = destino.CardId, HelperId = destino.HelperId, EnviadoPorId = userId, EnvioId = envioId,
                NomeOriginal = prepared.Nome, ChaveArmazenamento = prepared.Chave,
                ContentType = prepared.Mime, Tipo = prepared.Tipo, TamanhoBytes = prepared.Armazenado,
                TamanhoOriginalBytes = prepared.Original, Compressao = prepared.Compressao, Sha256 = prepared.Sha256,
                Estado = EstadoAnexo.Disponivel, CriadoEm = now, DisponivelEm = now
            };
            db.AnexosChamados.Add(anexo);
            eventos.Registrar(destino, userId, "Anexo enviado: " + anexo.NomeOriginal);
            await db.SaveChangesAsync(token);
            await transaction.CommitAsync(token);
            committed = true;
            return Results.Json(Dto(anexo), statusCode: 201);
        }
        catch (Exception) when (token.IsCancellationRequested) { return Results.StatusCode(499); }
        catch (AnexoInvalidoException exception) { return Results.BadRequest(new { detail = exception.Message }); }
        catch (AntiforgeryValidationException) { return Results.BadRequest(new { detail = "Não foi possível validar o envio. Atualize a página e tente novamente." }); }
        catch (BadHttpRequestException exception) when (exception.StatusCode == 413) { return Results.Problem(statusCode: 413, detail: "O envio excede o tamanho permitido."); }
        catch (InvalidDataException) { return Results.BadRequest(new { detail = "Arquivo ou formulário inválido, ou acima do limite de envio." }); }
        catch (DbUpdateException exception) when (exception.InnerException is Microsoft.Data.SqlClient.SqlException { Number: 2601 or 2627 })
        {
            db.ChangeTracker.Clear();
            // Outra requisição com a mesma chave pode ter confirmado o mesmo envio.
            try
            {
                var destino = await acesso.Obter(chamadoId, Card(context), userId, false, token, Helper(context));
                if (destino == null) return Results.NotFound();
                var existing = await AcessoAnexos.Arquivos(db, destino).AsNoTracking().SingleOrDefaultAsync(a => a.EnviadoPorId == userId && a.EnvioId == envioId, token);
                return existing?.Estado == EstadoAnexo.Disponivel ? Results.Ok(Dto(existing)) : Results.Conflict(new { detail = "Envio concorrente. Consulte os anexos antes de tentar novamente." });
            }
            catch (Exception) when (token.IsCancellationRequested) { return Results.StatusCode(499); }
            catch (Exception retryException) when (retryException is Microsoft.Data.SqlClient.SqlException) { return Indisponivel(); }
        }
        catch (Exception exception) when (exception is Microsoft.Data.SqlClient.SqlException or DbUpdateException or IOException or UnauthorizedAccessException) { return Indisponivel(); }
        finally
        {
            if (!committed && prepared != null)
            {
                // Em falha ambígua do commit, não apagar um arquivo que já tenha referência confirmada.
                try
                {
                    using var checkToken = new CancellationTokenSource(TimeSpan.FromSeconds(5));
                    var referenced = await db.AnexosChamados.AsNoTracking().AnyAsync(a => a.ChaveArmazenamento == prepared.Chave, checkToken.Token);
                    if (!referenced) storage.Excluir(prepared.Chave);
                }
                catch { /* Banco inacessível: a limpeza posterior reconcilia sem arriscar arquivo confirmado. */ }
            }
        }
    }

    private static async Task<IResult> Baixar(Guid chamadoId, Guid anexoId, bool inline, HttpContext context,
        WorkflowDbContext db, AcessoAnexos acesso, ArmazenamentoAnexos storage)
    {
        try
        {
            var destino = await acesso.Obter(chamadoId, Card(context), Usuario(context), false, context.RequestAborted, Helper(context));
            if (destino == null) return Results.NotFound();
            var anexo = await AcessoAnexos.Arquivos(db, destino).AsNoTracking().SingleOrDefaultAsync(a => a.Id == anexoId && a.Estado == EstadoAnexo.Disponivel, context.RequestAborted);
            if (anexo == null || (inline && anexo.Tipo == TipoAnexo.Arquivo)) return Results.NotFound();
            var stream = await storage.Abrir(anexo, context.RequestAborted);
            return Results.File(stream, anexo.ContentType, fileDownloadName: inline ? null : anexo.NomeOriginal, enableRangeProcessing: true);
        }
        catch (Exception) when (context.RequestAborted.IsCancellationRequested) { return Results.StatusCode(499); }
        catch (FileNotFoundException) { return Results.NotFound(new { detail = "O arquivo deste anexo não está disponível." }); }
        catch (Exception exception) when (exception is Microsoft.Data.SqlClient.SqlException or IOException or InvalidDataException or UnauthorizedAccessException) { return Indisponivel(); }
    }

    private static async Task<IResult> Excluir(Guid chamadoId, Guid anexoId, HttpContext context, WorkflowDbContext db, AcessoAnexos acesso, ArmazenamentoAnexos storage, CapasCards capas, EventosAnexos eventos)
    {
        try
        {
            var destino = await acesso.Obter(chamadoId, Card(context), Usuario(context), true, context.RequestAborted, Helper(context));
            if (destino == null) return Results.NotFound();
            await using var tx = await db.Database.BeginTransactionAsync(context.RequestAborted);
            await capas.Remover(anexoId, context.RequestAborted);
            var arquivo = await AcessoAnexos.Arquivos(db, destino).SingleOrDefaultAsync(a => a.Id == anexoId, context.RequestAborted);
            if (arquivo == null) return Results.NotFound();
            eventos.Registrar(destino, Usuario(context), "Anexo removido: " + arquivo.NomeOriginal);
            db.AnexosChamados.Remove(arquivo); await db.SaveChangesAsync(context.RequestAborted); await tx.CommitAsync(context.RequestAborted);
            // A referência é removida primeiro; falha física deixa um residual para reconciliação.
            try { storage.Excluir(arquivo.ChaveArmazenamento); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
            return Results.Ok(new { message = "Anexo removido." });
        }
        catch (Exception) when (context.RequestAborted.IsCancellationRequested) { return Results.StatusCode(499); }
        catch (Exception e) when (e is Microsoft.Data.SqlClient.SqlException or DbUpdateException) { return Indisponivel(); }
    }

    private static IResult Indisponivel() => Results.Problem(statusCode: 503, title: "Anexos temporariamente indisponíveis",
        detail: "Não foi possível acessar o banco ou o armazenamento. Tente novamente; envios repetidos mantêm o mesmo anexo.");
}
