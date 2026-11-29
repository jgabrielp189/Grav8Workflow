using System.Security.Claims;
using Grav8Workflow.Infrastructure.Persistence;
using Grav8Workflow.Modules.AreasDeTrabalho;
using Microsoft.EntityFrameworkCore;

namespace Grav8Workflow.Modules.Chamados;

public static class ChamadosEndpoints
{
    public static void MapChamados(this WebApplication app)
    {
        var group = app.MapGroup("/api/chamados").RequireAuthorization();
        group.AddEndpointFilter(async (context, next) =>
        {
            context.HttpContext.Response.Headers.CacheControl = "no-store";
            return await next(context);
        });
        group.MapGet("", Listar);
        group.MapGet("/opcoes", Opcoes);
        group.MapGet("/{id:guid}", Detalhar);
        group.MapPost("", Criar);
    }

    private static Guid Usuario(ClaimsPrincipal user) => Guid.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier)!);

    private static async Task<IResult> Listar(ClaimsPrincipal user, WorkflowDbContext db, AcessoAreas acesso,
        CancellationToken token, string? busca = null, int pagina = 1)
    {
        try
        {
            if (pagina < 1 || pagina > 1000000 || busca?.Length > 200)
                return Results.BadRequest(new { detail = "Página inválida ou busca acima de 200 caracteres." });
            var areas = acesso.Consultaveis(Usuario(user));
            var query = from c in db.Chamados.AsNoTracking()
                        join area in areas on c.AreaTrabalhoId equals area.Id
                        join responsavel in db.Usuarios on c.ResponsavelId equals (Guid?)responsavel.Id into responsaveis
                        from responsavel in responsaveis.DefaultIfEmpty()
                        select new
                        {
                            c.Id,
                            c.Numero,
                            c.Titulo,
                            c.Descricao,
                            Area = area.Nome,
                            Responsavel = responsavel == null ? null : responsavel.Nome
                        };
            if (!string.IsNullOrWhiteSpace(busca))
            {
                var term = busca.Trim();
                long.TryParse(term.TrimStart('#'), out var numero);
                query = query.Where(c => c.Numero == numero || c.Titulo.Contains(term) || c.Descricao.Contains(term) ||
                    c.Area.Contains(term) || (c.Responsavel != null && c.Responsavel.Contains(term)));
            }
            const int tamanhoPagina = 50;
            var total = await query.CountAsync(token);
            var itens = await query.OrderByDescending(c => c.Numero).Skip((pagina - 1) * tamanhoPagina).Take(tamanhoPagina)
                .Select(c => new { c.Id, c.Numero, c.Titulo }).ToListAsync(token);
            return Results.Ok(new { itens, total, pagina, tamanhoPagina });
        }
        catch (Exception) when (token.IsCancellationRequested)
        {
            return Results.StatusCode(499);
        }
        catch (Exception exception) when (exception is Microsoft.Data.SqlClient.SqlException or DbUpdateException or OperationCanceledException)
        {
            return Results.Problem(statusCode: 503, title: "Banco de dados indisponível",
                detail: "Não foi possível concluir a consulta. Tente novamente. Se estava criando um chamado, consulte a lista antes de reenviar.");
        }
    }

    private static async Task<IResult> Detalhar(Guid id, ClaimsPrincipal user, WorkflowDbContext db, AcessoAreas acesso, CancellationToken token)
    {
        try
        {
            var usuarioId = Usuario(user);
            var areas = acesso.Consultaveis(usuarioId);
            var criaveis = acesso.Criaveis(usuarioId);
            var chamado = await (from c in db.Chamados.AsNoTracking()
                join area in areas on c.AreaTrabalhoId equals area.Id
                join criador in db.Usuarios on c.CriadoPorId equals criador.Id
                join responsavel in db.Usuarios on c.ResponsavelId equals (Guid?)responsavel.Id into responsaveis
                from responsavel in responsaveis.DefaultIfEmpty()
                where c.Id == id
                select new
                {
                    c.Id, c.Numero, c.Titulo, c.Descricao, c.Status, c.Prioridade,
                    c.CriadoEm, c.AtualizadoEm, Area = area.Nome, CriadoPor = criador.Nome,
                    Responsavel = responsavel == null ? null : responsavel.Nome,
                    TotalAnexos = db.AnexosChamados.Count(a => a.ChamadoId == c.Id && a.Estado == Grav8Workflow.Modules.Anexos.EstadoAnexo.Disponivel),
                    PodeAnexar = criaveis.Any(a => a.Id == c.AreaTrabalhoId)
                }).SingleOrDefaultAsync(token);
            // Não revela se existe um chamado em uma área sem acesso.
            if (chamado == null) return Results.NotFound(new { detail = "Chamado não encontrado ou sem acesso." });
            var comentarios = await (from c in db.ComentariosChamados.AsNoTracking()
                join autor in db.Usuarios on c.AutorId equals autor.Id
                where c.ChamadoId == id
                orderby c.CriadoEm, c.Id
                select new { c.Id, c.Texto, Autor = autor.Nome, c.CriadoEm, c.EditadoEm }).ToListAsync(token);
            var historico = await (from h in db.HistoricoChamados.AsNoTracking()
                join autor in db.Usuarios on h.UsuarioId equals autor.Id
                where h.ChamadoId == id
                orderby h.CriadoEm descending, h.Id
                select new { h.Id, h.Tipo, h.Detalhes, Usuario = autor.Nome, h.StatusAnterior, h.StatusNovo, h.CriadoEm }).ToListAsync(token);
            return Results.Ok(new { chamado, comentarios, historico });
        }
        catch (Exception) when (token.IsCancellationRequested) { return Results.StatusCode(499); }
        catch (Exception exception) when (exception is Microsoft.Data.SqlClient.SqlException or DbUpdateException or OperationCanceledException)
        {
            return Results.Problem(statusCode: 503, detail: "Não foi possível carregar os detalhes do chamado. Tente novamente.");
        }
    }

    private static async Task<IResult> Opcoes(ClaimsPrincipal user, WorkflowDbContext db, AcessoAreas acesso, CancellationToken token)
    {
        try
        {
            var areas = await acesso.Criaveis(Usuario(user)).AsNoTracking().OrderBy(a => a.Nome)
                .Select(a => new { a.Id, a.Nome }).ToListAsync(token);
            var ids = areas.Select(a => a.Id).ToArray();
            var responsaveis = await (from m in db.MembrosAreas.AsNoTracking()
                                      join u in db.Usuarios on m.UsuarioId equals u.Id
                                      where ids.Contains(m.AreaTrabalhoId) && m.PodeConsultarChamados && u.Ativo
                                      orderby u.Nome
                                      select new { m.AreaTrabalhoId, u.Id, u.Nome }).ToListAsync(token);
            return Results.Ok(new { areas, responsaveis });
        }
        catch (Exception) when (token.IsCancellationRequested)
        {
            return Results.StatusCode(499);
        }
        catch (Exception exception) when (exception is Microsoft.Data.SqlClient.SqlException or DbUpdateException or OperationCanceledException)
        {
            return Results.Problem(statusCode: 503, title: "Banco de dados indisponível",
                detail: "Não foi possível concluir a consulta. Tente novamente. Se estava criando um chamado, consulte a lista antes de reenviar.");
        }
    }

    private static async Task<IResult> Criar(NovoChamado request, ClaimsPrincipal user, WorkflowDbContext db,
        AcessoAreas acesso, CancellationToken token)
    {
        try
        {
            var errors = new Dictionary<string, string[]>();
            if (string.IsNullOrWhiteSpace(request.Titulo) || request.Titulo.Trim().Length > 200)
                errors["titulo"] = ["Informe um título de até 200 caracteres."];
            if (string.IsNullOrWhiteSpace(request.Descricao) || request.Descricao.Trim().Length > 10000)
                errors["descricao"] = ["Informe uma descrição de até 10.000 caracteres."];
            if (!Enum.IsDefined(request.Prioridade)) errors["prioridade"] = ["Prioridade inválida."];
            if (errors.Count > 0) return Results.ValidationProblem(errors);

            var usuarioId = Usuario(user);
            // A transação mantém a verificação de acesso, chamado e histórico consistentes.
            await using var transaction = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, token);
            if (!await acesso.Criaveis(usuarioId).AnyAsync(a => a.Id == request.AreaTrabalhoId, token))
                return Results.Forbid();
            if (request.ResponsavelId is { } responsavelId && !await acesso.ResponsavelValido(request.AreaTrabalhoId, responsavelId, token))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["responsavelId"] = ["Selecione um responsável ativo desta área."] });
            var chamado = new Chamado
            {
                AreaTrabalhoId = request.AreaTrabalhoId,
                Titulo = request.Titulo!.Trim(),
                Descricao = request.Descricao!.Trim(),
                Prioridade = request.Prioridade,
                ResponsavelId = request.ResponsavelId,
                CriadoPorId = usuarioId
            };
            db.Chamados.Add(chamado);
            await db.SaveChangesAsync(token);
            db.HistoricoChamados.Add(new()
            {
                ChamadoId = chamado.Id,
                UsuarioId = usuarioId,
                Tipo = TipoEventoChamado.Criacao,
                Detalhes = "Chamado criado.",
                StatusNovo = chamado.Status
            });
            await db.SaveChangesAsync(token);
            await transaction.CommitAsync(token);
            return Results.Json(new { chamado.Id, chamado.Numero }, statusCode: 201);
        }
        catch (Exception) when (token.IsCancellationRequested)
        {
            return Results.StatusCode(499);
        }
        catch (Exception exception) when (exception is Microsoft.Data.SqlClient.SqlException or DbUpdateException or OperationCanceledException)
        {
            return Results.Problem(statusCode: 503, title: "Banco de dados indisponível",
                detail: "Não foi possível concluir a consulta. Tente novamente. Se estava criando um chamado, consulte a lista antes de reenviar.");
        }
    }

    public sealed record NovoChamado(Guid AreaTrabalhoId, string? Titulo, string? Descricao,
        PrioridadeChamado Prioridade = PrioridadeChamado.Normal, Guid? ResponsavelId = null);
}
