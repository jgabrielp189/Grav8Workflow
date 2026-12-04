using System.Security.Claims;
using Grav8Workflow.Infrastructure.Persistence;
using Grav8Workflow.Infrastructure.Text;
using Grav8Workflow.Modules.AreasDeTrabalho;
using Microsoft.EntityFrameworkCore;

namespace Grav8Workflow.Modules.Quadros;

public static class QuadrosEndpoints
{
    public sealed record VinculoInput(Guid ChamadoId, Guid AreaTrabalhoId, Guid QuadroId, Guid ListaId);
    private static Guid Usuario(HttpContext c) => Guid.Parse(c.User.FindFirstValue(ClaimTypes.NameIdentifier)!);
    public static void MapQuadros(this WebApplication app)
    {
        var g = app.MapGroup("/api/quadros").RequireAuthorization();
        g.AddEndpointFilter(async (context, next) =>
        {
            context.HttpContext.Response.Headers.CacheControl = "no-store";
            try { return await next(context); }
            catch (Exception) when (context.HttpContext.RequestAborted.IsCancellationRequested) { return Results.StatusCode(499); }
            catch (KeyNotFoundException) { return Results.Problem(statusCode: 404, detail: "Recurso não encontrado ou sem acesso."); }
            catch (UnauthorizedAccessException) { return Results.Problem(statusCode: 403, detail: "Você não tem permissão para alterar esta área/recurso."); }
            catch (ArgumentException e) { return Results.Problem(statusCode: 400, detail: e.Message); }
            catch (DbUpdateConcurrencyException) { return Results.Problem(statusCode: 409, detail: "O quadro ou chamado foi alterado por outra pessoa. Atualize para continuar; suas alterações não foram sobrescritas."); }
            catch (DbUpdateException e) when (e.InnerException is Microsoft.Data.SqlClient.SqlException { Number: 2601 or 2627 }) { return Results.Problem(statusCode: 409, detail: "Este chamado já tem um card neste quadro. Atualize a lista."); }
            catch (Exception e) when (e is Microsoft.Data.SqlClient.SqlException or DbUpdateException) { return Results.Problem(statusCode: 503, detail: "Não foi possível salvar/consultar o quadro. Tente novamente; atualize antes de repetir uma criação."); }
        });
        g.MapGet("", async (HttpContext ctx, WorkflowDbContext db, AcessoQuadros acesso, AcessoAreas areas, CancellationToken t) =>
        {
            var usuario = Usuario(ctx); var criaveis = areas.Criaveis(usuario);
            return new
            {
                Areas = await areas.Consultaveis(usuario).OrderBy(a => a.Nome).Select(a => new { a.Id, a.Nome, PodeEditar = criaveis.Any(x => x.Id == a.Id) }).ToListAsync(t),
                Quadros = await acesso.Consultaveis(usuario).OrderBy(q => q.Nome).Select(q => new { q.Id, q.Nome, q.AreaTrabalhoId, q.Descricao }).ToListAsync(t)
            };
        });
        g.MapGet("/destinos", async (HttpContext ctx, WorkflowDbContext db, AcessoQuadros acesso, AcessoAreas areas, CancellationToken t) =>
        {
            var u = Usuario(ctx); var editaveis = acesso.Editaveis(u);
            return new
            {
                Areas = await areas.Criaveis(u).OrderBy(x => x.Nome).Select(x => new { x.Id, x.Nome }).ToListAsync(t),
                Quadros = await editaveis.OrderBy(x => x.Nome).Select(x => new { x.Id, x.Nome, x.AreaTrabalhoId }).ToListAsync(t),
                Listas = await db.ListasQuadros.Where(l => !l.Arquivada && editaveis.Any(q => q.Id == l.QuadroId)).OrderBy(l => l.Posicao).Select(l => new { l.Id, l.Nome, l.QuadroId }).ToListAsync(t)
            };
        });
        g.MapPost("/vincular-chamado", (VinculoInput input, HttpContext ctx, QuadrosService s, CancellationToken t) => s.VincularChamado(input.QuadroId, input.AreaTrabalhoId, input.ListaId, input.ChamadoId, Usuario(ctx), t));
        g.MapPost("/areas", async (ListaInput input, HttpContext ctx, WorkflowDbContext db, CancellationToken t) =>
        {
            var area = new AreaTrabalho { Nome = QuadrosService.Nome(input.Nome) }; db.AreasTrabalho.Add(area); await db.SaveChangesAsync(t); return Results.Json(new { area.Id }, statusCode: 201);
        }).RequireAuthorization("Administradores");
        g.MapPost("", (QuadroInput input, HttpContext ctx, QuadrosService s, CancellationToken t) => s.Criar(input, Usuario(ctx), t));
        g.MapGet("/{quadroId:guid}/chamados", async (Guid quadroId, HttpContext ctx, WorkflowDbContext db, AcessoQuadros acesso, CancellationToken t, string? busca = null) =>
        {
            var q = await acesso.Consultaveis(Usuario(ctx)).SingleOrDefaultAsync(q => q.Id == quadroId, t) ?? throw new KeyNotFoundException();
            var term = (busca ?? "").Trim(); if (term.Length > 200) throw new ArgumentException("Busca muito longa."); long.TryParse(term.TrimStart('#'), out var numero);
            return await db.Chamados.Where(c => c.AreaTrabalhoId == q.AreaTrabalhoId && (term == "" || c.Titulo.Contains(term) || c.Numero == numero)).OrderByDescending(c => c.Numero).Take(50).Select(c => new { c.Id, c.Numero, c.Titulo }).ToListAsync(t);
        });
        g.MapGet("/{quadroId:guid}", (Guid quadroId, HttpContext ctx, QuadrosService s, CancellationToken t) => s.Consultar(quadroId, Usuario(ctx), t));
        g.MapPut("/{quadroId:guid}", (Guid quadroId, QuadroInput input, HttpContext ctx, QuadrosService s, CancellationToken t) =>
            s.Mutar(quadroId, Usuario(ctx), input.Versao ?? "", q => { q.Nome = QuadrosService.Nome(input.Nome); q.Descricao = input.Descricao?.Trim() ?? ""; if (q.Descricao.Length > 2000) throw new ArgumentException("Descrição muito longa."); return Task.FromResult<Guid?>(q.Id); }, t));
        g.MapPost("/{quadroId:guid}/listas", (Guid quadroId, ListaInput input, HttpContext ctx, QuadrosService s, CancellationToken t) => s.Mutar(quadroId, Usuario(ctx), input.Versao, q => s.CriarLista(q, input, t), t));
        g.MapPut("/{quadroId:guid}/listas/{id:guid}", (Guid quadroId, Guid id, ListaInput input, HttpContext ctx, QuadrosService s, CancellationToken t) => s.Mutar(quadroId, Usuario(ctx), input.Versao, async q => { var l = await s.Lista(q, id, t); l.Nome = QuadrosService.Nome(input.Nome); l.Icone = IconesListas.Validar(input.Icone); return id; }, t));
        g.MapPost("/{quadroId:guid}/listas/{id:guid}/arquivo", (Guid quadroId, Guid id, ArquivarInput input, HttpContext ctx, QuadrosService s, CancellationToken t) => s.Mutar(quadroId, Usuario(ctx), input.Versao, q => s.ArquivarLista(q, id, input, Usuario(ctx), t), t));
        g.MapPost("/{quadroId:guid}/listas/ordem", (Guid quadroId, OrdemInput input, HttpContext ctx, QuadrosService s, CancellationToken t) => s.Mutar(quadroId, Usuario(ctx), input.Versao, q => s.OrdenarListas(q, input, t), t));
        g.MapPost("/{quadroId:guid}/cards", (Guid quadroId, NovoCardInput input, HttpContext ctx, QuadrosService s, CancellationToken t) => s.Mutar(quadroId, Usuario(ctx), input.Versao, q => s.CriarCard(q, input, Usuario(ctx), t), t));
        g.MapGet("/{quadroId:guid}/cards/{id:guid}", (Guid quadroId, Guid id, HttpContext ctx, QuadrosService s, CancellationToken t) => s.Detalhes(quadroId, id, Usuario(ctx), t));
        g.MapPut("/{quadroId:guid}/cards/{id:guid}", (Guid quadroId, Guid id, CardInput input, HttpContext ctx, QuadrosService s, CancellationToken t) => s.Mutar(quadroId, Usuario(ctx), input.Versao, q => s.SalvarCard(q, id, input, Usuario(ctx), t), t));
        g.MapPost("/{quadroId:guid}/cards/{id:guid}/mover", (Guid quadroId, Guid id, MoverInput input, HttpContext ctx, QuadrosService s, CancellationToken t) => s.Mutar(quadroId, Usuario(ctx), input.Versao, q => s.Mover(q, id, input, Usuario(ctx), t), t));
        g.MapPost("/{quadroId:guid}/cards/{id:guid}/arquivo", (Guid quadroId, Guid id, ArquivarInput input, HttpContext ctx, QuadrosService s, CancellationToken t) => s.Mutar(quadroId, Usuario(ctx), input.Versao, q => s.ArquivarCard(q, id, input, Usuario(ctx), t), t));
        g.MapPost("/{quadroId:guid}/cards/{cardId:guid}/checklists", (Guid quadroId, Guid cardId, TextoInput input, HttpContext ctx, QuadrosService s, CancellationToken t) => s.Mutar(quadroId, Usuario(ctx), input.Versao, q => s.Checklist(q, cardId, null, input.Texto, false, Usuario(ctx), t), t));
        g.MapPut("/{quadroId:guid}/cards/{cardId:guid}/checklists/{id:guid}", (Guid quadroId, Guid cardId, Guid id, TextoInput input, HttpContext ctx, QuadrosService s, CancellationToken t) => s.Mutar(quadroId, Usuario(ctx), input.Versao, q => s.Checklist(q, cardId, id, input.Texto, false, Usuario(ctx), t), t));
        g.MapDelete("/{quadroId:guid}/cards/{cardId:guid}/checklists/{id:guid}", (Guid quadroId, Guid cardId, Guid id, [Microsoft.AspNetCore.Mvc.FromBody] VersaoInput input, HttpContext ctx, QuadrosService s, CancellationToken t) => s.Mutar(quadroId, Usuario(ctx), input.Versao, q => s.Checklist(q, cardId, id, "", true, Usuario(ctx), t), t));
        g.MapPost("/{quadroId:guid}/cards/{cardId:guid}/checklists/{checkId:guid}/itens", (Guid quadroId, Guid cardId, Guid checkId, ItemInput input, HttpContext ctx, QuadrosService s, CancellationToken t) => s.Mutar(quadroId, Usuario(ctx), input.Versao, q => s.Item(q, cardId, checkId, null, input, Usuario(ctx), t), t));
        g.MapPut("/{quadroId:guid}/cards/{cardId:guid}/checklists/{checkId:guid}/itens/{id:guid}", (Guid quadroId, Guid cardId, Guid checkId, Guid id, ItemInput input, HttpContext ctx, QuadrosService s, CancellationToken t) => s.Mutar(quadroId, Usuario(ctx), input.Versao, q => s.Item(q, cardId, checkId, id, input, Usuario(ctx), t), t));
        g.MapDelete("/{quadroId:guid}/cards/{cardId:guid}/checklists/{checkId:guid}/itens/{id:guid}", (Guid quadroId, Guid cardId, Guid checkId, Guid id, [Microsoft.AspNetCore.Mvc.FromBody] VersaoInput input, HttpContext ctx, QuadrosService s, CancellationToken t) => s.Mutar(quadroId, Usuario(ctx), input.Versao, q => s.Item(q, cardId, checkId, id, null, Usuario(ctx), t), t));
        g.MapPost("/{quadroId:guid}/cards/{cardId:guid}/checklists/{checkId:guid}/ordem", (Guid quadroId, Guid cardId, Guid checkId, OrdemInput input, HttpContext ctx, QuadrosService s, CancellationToken t) => s.Mutar(quadroId, Usuario(ctx), input.Versao, q => s.OrdenarItens(q, cardId, checkId, input, Usuario(ctx), t), t));
        g.MapPost("/{quadroId:guid}/cards/{id:guid}/comentarios", (Guid quadroId, Guid id, TextoInput input, HttpContext ctx, QuadrosService s, CancellationToken t) => s.Mutar(quadroId, Usuario(ctx), input.Versao, q => s.Comentar(q, id, input, Usuario(ctx), t), t));
    }
}
