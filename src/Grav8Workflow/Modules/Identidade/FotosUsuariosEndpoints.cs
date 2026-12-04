using System.Security.Claims;
using Grav8Workflow.Infrastructure.Persistence;
using Grav8Workflow.Modules.Anexos;
using Grav8Workflow.Modules.AreasDeTrabalho;
using Grav8Workflow.Modules.Quadros;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Http.Features;

namespace Grav8Workflow.Modules.Identidade;

public static class FotosUsuariosEndpoints
{
    public const long Limite = 2 * 1024 * 1024;
    private static Guid Atual(HttpContext c) => Guid.Parse(c.User.FindFirstValue(ClaimTypes.NameIdentifier)!);
    public static void MapFotosUsuarios(this WebApplication app)
    {
        var g = app.MapGroup("/api/usuarios/{id:guid}/foto").RequireAuthorization();
        g.AddEndpointFilter(async (context, next) =>
        {
            context.HttpContext.Response.Headers.CacheControl = "no-store";
            context.HttpContext.Response.Headers.XContentTypeOptions = "nosniff";
            try { return await next(context); }
            catch (Exception) when (context.HttpContext.RequestAborted.IsCancellationRequested) { return Results.StatusCode(499); }
            catch (AnexoInvalidoException e) { return Results.Problem(statusCode: 400, detail: e.Message); }
            catch (InvalidDataException) { return Results.Problem(statusCode: 400, detail: "Imagem inválida ou envio acima do limite."); }
            catch (BadHttpRequestException e) when (e.StatusCode == 413) { return Results.Problem(statusCode: 413, detail: "Foto acima do limite de 2 MB."); }
            catch (FileNotFoundException) { return Results.NotFound(); }
            catch (Exception e) when (e is Microsoft.Data.SqlClient.SqlException or DbUpdateException or IOException or UnauthorizedAccessException)
            { return Results.Problem(statusCode: 503, detail: "Não foi possível acessar a foto. Tente novamente."); }
        });
        g.MapGet("/estado", async (Guid id, HttpContext c, WorkflowDbContext db, AcessoAreas areas, AcessoQuadros quadros, CancellationToken t) =>
            await Consultar(id, c, db, areas, quadros, t) ? Results.Ok(new { FotoVersao = await db.FotosUsuarios.Where(f => f.UsuarioId == id).Select(f => (Guid?)f.Versao).SingleOrDefaultAsync(t) }) : Results.NotFound());
        g.MapGet("", async (Guid id, HttpContext c, WorkflowDbContext db, AcessoAreas areas, AcessoQuadros quadros, ArmazenamentoAnexos storage, CancellationToken t) =>
        {
            if (!await Consultar(id, c, db, areas, quadros, t)) return Results.NotFound();
            var foto = await db.FotosUsuarios.AsNoTracking().SingleOrDefaultAsync(f => f.UsuarioId == id, t);
            if (foto == null) return Results.NotFound();
            return Results.File(await storage.Abrir(foto.Chave, foto.Compressao, foto.TamanhoOriginalBytes, t), foto.ContentType);
        });
        g.MapPost("", Salvar);
        g.MapDelete("", async (Guid id, HttpContext c, WorkflowDbContext db, ArmazenamentoAnexos storage, CancellationToken t) =>
        {
            await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, t);
            await Bloquear(id, db, t);
            if (!await Editar(id, c, db, t)) return Results.NotFound();
            var antiga = await db.FotosUsuarios.SingleOrDefaultAsync(f => f.UsuarioId == id, t);
            if (!VersaoConfere(c, antiga)) return Conflito();
            if (antiga != null) db.FotosUsuarios.Remove(antiga);
            await db.SaveChangesAsync(t); await tx.CommitAsync(t);
            if (antiga != null) storage.Excluir(antiga.Chave);
            return Results.Ok(new { FotoVersao = (Guid?)null });
        });
    }
    private static Task Bloquear(Guid id, WorkflowDbContext db, CancellationToken t) => db.Database.ExecuteSqlInterpolatedAsync($"DECLARE @r int; EXEC @r=sys.sp_getapplock @Resource={"Grav8Workflow.Foto."+id}, @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=5000; IF @r<0 THROW 51000,'Foto ocupada.',1;", t);
    private static Task<bool> Admin(Guid usuario, WorkflowDbContext db, CancellationToken t) => db.UserRoles.AnyAsync(ur => ur.UserId == usuario && db.Roles.Any(r => r.Id == ur.RoleId && r.NormalizedName == "ADMINISTRADOR"), t);
    private static async Task<bool> Editar(Guid id, HttpContext c, WorkflowDbContext db, CancellationToken t) =>
        await db.Usuarios.AnyAsync(u => u.Id == Atual(c) && u.Ativo, t) && await db.Usuarios.AnyAsync(u => u.Id == id, t) && (id == Atual(c) || await Admin(Atual(c), db, t));
    private static async Task<bool> Consultar(Guid id, HttpContext c, WorkflowDbContext db, AcessoAreas areas, AcessoQuadros quadros, CancellationToken t)
    {
        if (!await db.Usuarios.AnyAsync(u => u.Id == id, t)) return false;
        if (id == Atual(c) || await Admin(Atual(c), db, t)) return true;
        var permitidas = areas.Consultaveis(Atual(c));
        if (await permitidas.AnyAsync(a => db.MembrosAreas.Any(m => m.AreaTrabalhoId == a.Id && m.UsuarioId == id && m.PodeConsultarChamados), t)) return true;
        if (await Admin(id, db, t) && await permitidas.AnyAsync(t)) return true;
        var qs = quadros.Consultaveis(Atual(c));
        return await db.ResponsaveisCards.AnyAsync(r => r.UsuarioId == id && db.Cards.Any(card => card.Id == r.CardId && qs.Any(q => q.Id == card.QuadroId)), t);
    }
    private static bool VersaoConfere(HttpContext c, FotoUsuario? foto) => c.Request.Headers.IfMatch.ToString() == (foto?.Versao.ToString() ?? "sem-foto");
    private static IResult Conflito() => Results.Problem(statusCode: 409, detail: "A foto foi alterada. Confira a versão atual antes de tentar novamente.");
    private static async Task<IResult> Salvar(Guid id, HttpContext c, WorkflowDbContext db, ArmazenamentoAnexos storage, NormalizadorFoto normalizador, CancellationToken t)
    {
        ArquivoPreparado? preparado = null; bool confirmado = false;
        try
        {
            if (!await Editar(id, c, db, t)) return Results.NotFound();
            if (!c.Request.HasFormContentType) return Results.BadRequest(new { detail = "Envie uma imagem em multipart/form-data." });
            if (c.Features.Get<IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } max) max.MaxRequestBodySize = 3 * 1024 * 1024;
            var form = await c.Request.ReadFormAsync(t);
            if (form.Files.Count != 1) return Results.BadRequest(new { detail = "Selecione uma foto." });
            var arquivo = form.Files[0];
            if (arquivo.Length <= 0 || arquivo.Length > Limite) return Results.BadRequest(new { detail = "Envie uma foto de até 2 MB." });
            if (!new[] { ".jpg", ".jpeg", ".png", ".webp" }.Contains(Path.GetExtension(arquivo.FileName).ToLowerInvariant())) return Results.BadRequest(new { detail = "Use JPG, PNG ou WebP." });
            var pixels = await normalizador.Normalizar(arquivo, t);
            using var imagemFinal = new MemoryStream(pixels);
            var normalizada = new FormFile(imagemFinal, 0, pixels.Length, "foto", "perfil.jpg") { Headers = new HeaderDictionary(), ContentType = "image/jpeg" };
            preparado = await storage.Preparar(normalizada, t);
            await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, t);
            await Bloquear(id, db, t);
            if (!await Editar(id, c, db, t)) return Results.NotFound();
            var foto = await db.FotosUsuarios.SingleOrDefaultAsync(f => f.UsuarioId == id, t);
            if (!VersaoConfere(c, foto)) return Conflito();
            var chaveAnterior = foto?.Chave;
            if (foto == null) { foto = new() { UsuarioId = id, Chave = preparado.Chave, ContentType = preparado.Mime }; db.FotosUsuarios.Add(foto); }
            foto.Chave = preparado.Chave; foto.ContentType = preparado.Mime; foto.Compressao = preparado.Compressao;
            foto.TamanhoBytes = preparado.Armazenado; foto.TamanhoOriginalBytes = preparado.Original; foto.Versao = Guid.NewGuid();
            await db.SaveChangesAsync(t); await tx.CommitAsync(t); confirmado = true;
            if (chaveAnterior != null) storage.Excluir(chaveAnterior);
            return Results.Ok(new { FotoVersao = foto.Versao });
        }
        finally
        {
            if (!confirmado && preparado != null)
            {
                try { using var limite = new CancellationTokenSource(TimeSpan.FromSeconds(5)); if (!await db.FotosUsuarios.AsNoTracking().AnyAsync(f => f.Chave == preparado.Chave, limite.Token)) storage.Excluir(preparado.Chave); }
                catch { /* A reconciliação preserva arquivos confirmados quando o SQL está inacessível. */ }
            }
        }
    }
}
