using System.Security.Claims;
using Grav8Workflow.Infrastructure.Persistence;
using Grav8Workflow.Infrastructure.Text;
using Grav8Workflow.Modules.AreasDeTrabalho;
using Microsoft.EntityFrameworkCore;

namespace Grav8Workflow.Modules.Helpers;

public sealed class HelpersService(WorkflowDbContext db, AcessoAreas areas)
{
    public IQueryable<Projeto> Projetos(Guid usuario, bool editar = false) => db.Set<Projeto>().Where(p =>
        (editar ? areas.Criaveis(usuario) : areas.Consultaveis(usuario)).Any(a => a.Id == p.AreaTrabalhoId));
    public IQueryable<Helper> Acessiveis(Guid usuario, bool editar = false) => db.Set<Helper>().Where(h => Projetos(usuario, editar).Any(p => p.Id == h.ProjetoId));
    public void Historico(Guid helper, Guid usuario, string detalhes) => db.Set<HistoricoHelper>().Add(new() { HelperId = helper, UsuarioId = usuario, Detalhes = detalhes });
}
public static class HelpersEndpoints
{
    public sealed record ProjetoInput(string Nome, Guid AreaTrabalhoId);
    public sealed record HelperInput(Guid Id, Guid ProjetoId, string Titulo, string ConteudoHtml, string? Versao);
    public sealed record ComentarioInput(string Texto, Guid EnvioId);
    private static Guid Usuario(HttpContext c) => Guid.Parse(c.User.FindFirstValue(ClaimTypes.NameIdentifier)!);
    private static string Nome(string? nome, int max) => !string.IsNullOrWhiteSpace(nome) && nome.Trim().Length <= max ? nome.Trim() : throw new ArgumentException($"Informe um título de até {max} caracteres.");
    public static void MapHelpers(this WebApplication app)
    {
        var g = app.MapGroup("/api/helpers").RequireAuthorization();
        g.AddEndpointFilter(async (c, next) =>
        {
            c.HttpContext.Response.Headers.CacheControl = "no-store";
            try { return await next(c); }
            catch (Exception) when (c.HttpContext.RequestAborted.IsCancellationRequested) { return Results.StatusCode(499); }
            catch (KeyNotFoundException) { return Results.NotFound(); }
            catch (ArgumentException e) { return Results.Problem(statusCode: 400, detail: e.Message); }
            catch (DbUpdateConcurrencyException) { return Results.Problem(statusCode: 409, detail: "Helper alterado por outra pessoa. Reabra para carregar a versão atual; seu texto não foi sobrescrito."); }
            catch (DbUpdateException e) when (e.InnerException is Microsoft.Data.SqlClient.SqlException { Number: 2601 or 2627 }) { return Results.Problem(statusCode: 409, detail: "Registro já existente. Consulte a lista antes de repetir."); }
            catch (Exception e) when (e is Microsoft.Data.SqlClient.SqlException or DbUpdateException) { return Results.Problem(statusCode: 503, detail: "Helpers indisponíveis. Tente novamente."); }
        });
        g.MapGet("/projetos", async (HttpContext c, HelpersService s, AcessoAreas a, CancellationToken t) =>
        {
            var u = Usuario(c);
            return new
            {
                Projetos = await s.Projetos(u).OrderBy(p => p.Nome).Select(p => new { p.Id, p.Nome, p.AreaTrabalhoId, PodeEditar = s.Projetos(u, true).Any(x => x.Id == p.Id) }).ToListAsync(t),
                Areas = await a.Criaveis(u).OrderBy(x => x.Nome).Select(x => new { x.Id, x.Nome }).ToListAsync(t)
            };
        });
        g.MapPost("/projetos", async (ProjetoInput i, HttpContext c, HelpersService s, WorkflowDbContext db, AcessoAreas a, CancellationToken t) =>
        {
            if (!await a.Criaveis(Usuario(c)).AnyAsync(x => x.Id == i.AreaTrabalhoId, t)) return Results.NotFound();
            var p = new Projeto { Nome = Nome(i.Nome, 150), AreaTrabalhoId = i.AreaTrabalhoId }; db.Add(p); await db.SaveChangesAsync(t); return Results.Ok(new { p.Id });
        });
        g.MapGet("", async (Guid projetoId, HttpContext c, HelpersService s, CancellationToken t, string? busca = null, int pagina = 1) =>
        {
            if (pagina < 1 || pagina > 100000 || busca?.Length > 200) throw new ArgumentException("Busca inválida.");
            if (!await s.Projetos(Usuario(c)).AnyAsync(p => p.Id == projetoId, t)) throw new KeyNotFoundException();
            var termo = (busca ?? "").Trim(); var q = s.Acessiveis(Usuario(c)).Where(h => h.ProjetoId == projetoId && (termo == "" || h.Titulo.Contains(termo) || h.ConteudoTexto.Contains(termo)));
            return new { Total = await q.CountAsync(t), Itens = await q.OrderByDescending(h => h.AlteradoEm).ThenBy(h => h.Id).Skip((pagina - 1) * 50).Take(50).Select(h => new { h.Id, h.Titulo, h.AlteradoEm }).ToListAsync(t) };
        });
        g.MapGet("/{id:guid}", async (Guid id, HttpContext c, HelpersService s, WorkflowDbContext db, CancellationToken t) =>
        {
            var u = Usuario(c); var h = await s.Acessiveis(u).AsNoTracking().SingleOrDefaultAsync(h => h.Id == id, t) ?? throw new KeyNotFoundException();
            return new
            {
                h.Id,
                h.ProjetoId,
                h.Titulo,
                h.ConteudoHtml,
                h.CriadoEm,
                h.AlteradoEm,
                Autor = await db.Usuarios.Where(x => x.Id == h.AutorId).Select(x => x.Nome).SingleAsync(t),
                Versao = Convert.ToBase64String(h.Versao),
                PodeEditar = await s.Acessiveis(u, true).AnyAsync(x => x.Id == id, t),
                Comentarios = await (from x in db.Set<ComentarioHelper>() join autor in db.Usuarios on x.AutorId equals autor.Id where x.HelperId == id orderby x.CriadoEm, x.Id select new { x.Id, x.Texto, x.CriadoEm, Autor = autor.Nome }).ToListAsync(t),
                Historico = await (from x in db.Set<HistoricoHelper>() join autor in db.Usuarios on x.UsuarioId equals autor.Id where x.HelperId == id orderby x.CriadoEm descending, x.Id select new { x.Id, x.Detalhes, x.CriadoEm, Usuario = autor.Nome }).ToListAsync(t)
            };
        });
        g.MapPost("", async (HelperInput i, HttpContext c, HelpersService s, WorkflowDbContext db, TextoFormatado texto, CancellationToken t) =>
        {
            var u = Usuario(c); if (i.Id == Guid.Empty) throw new ArgumentException("Identificador obrigatório.");
            if (!await s.Projetos(u, true).AnyAsync(p => p.Id == i.ProjetoId, t)) return Results.NotFound();
            var existente = await s.Acessiveis(u).SingleOrDefaultAsync(h => h.Id == i.Id, t);
            if (existente != null) return Results.Ok(new { existente.Id });
            var conteudo = texto.Limpar(i.ConteudoHtml); var h = new Helper { Id = i.Id, ProjetoId = i.ProjetoId, Titulo = Nome(i.Titulo, 200), ConteudoHtml = conteudo.Html, ConteudoTexto = conteudo.Texto, AutorId = u };
            db.Add(h); s.Historico(h.Id, u, "Helper criado."); await db.SaveChangesAsync(t); return Results.Json(new { h.Id }, statusCode: 201);
        });
        g.MapPut("/{id:guid}", async (Guid id, HelperInput i, HttpContext c, HelpersService s, WorkflowDbContext db, TextoFormatado texto, CancellationToken t) =>
        {
            var u = Usuario(c); var h = await s.Acessiveis(u, true).SingleOrDefaultAsync(h => h.Id == id, t) ?? throw new KeyNotFoundException();
            if (!await s.Projetos(u, true).AnyAsync(p => p.Id == i.ProjetoId, t)) return Results.NotFound();
            if (Convert.ToBase64String(h.Versao) != i.Versao) throw new DbUpdateConcurrencyException();
            var conteudo = texto.Limpar(i.ConteudoHtml); h.ProjetoId = i.ProjetoId; h.Titulo = Nome(i.Titulo, 200); h.ConteudoHtml = conteudo.Html; h.ConteudoTexto = conteudo.Texto; h.AlteradoEm = DateTimeOffset.UtcNow;
            s.Historico(id, u, "Título, conteúdo ou projeto atualizados."); await db.SaveChangesAsync(t); return Results.Ok(new { h.Id });
        });
        g.MapPost("/{id:guid}/comentarios", async (Guid id, ComentarioInput i, HttpContext c, HelpersService s, WorkflowDbContext db, CancellationToken t) =>
        {
            var u = Usuario(c); if (!await s.Acessiveis(u, true).AnyAsync(h => h.Id == id, t)) return Results.NotFound();
            if (i.EnvioId == Guid.Empty) throw new ArgumentException("Identificador de envio obrigatório.");
            var existente = await db.Set<ComentarioHelper>().SingleOrDefaultAsync(x => x.HelperId == id && x.AutorId == u && x.EnvioId == i.EnvioId, t);
            if (existente != null) return Results.Ok(new { existente.Id });
            var comentario = new ComentarioHelper { HelperId = id, AutorId = u, Texto = Nome(i.Texto, 5000), EnvioId = i.EnvioId }; db.Add(comentario); s.Historico(id, u, "Comentário adicionado."); await db.SaveChangesAsync(t); return Results.Ok(new { comentario.Id });
        });
    }
}
