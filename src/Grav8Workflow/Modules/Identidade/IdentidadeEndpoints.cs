using System.Security.Claims;
using Grav8Workflow.Infrastructure.Persistence;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Grav8Workflow.Modules.Identidade;

public static class IdentidadeEndpoints
{
    private static Guid Id(HttpContext context) => Guid.Parse(context.User.FindFirstValue(ClaimTypes.NameIdentifier)!);
    public static void MapIdentidade(this WebApplication app)
    {
        var group = app.MapGroup("/api/auth");
        group.AddEndpointFilter(Tratar);
        group.MapGet("/csrf", (HttpContext context, IAntiforgery anti) => Results.Ok(new { token = anti.GetAndStoreTokens(context).RequestToken }));
        group.MapGet("/opcoes", (EnvioEmail email) => Results.Ok(new { emailDisponivel = email.Configurado }));
        group.MapGet("/sessao", async (HttpContext context, UserManager<Usuario> users, UsuariosService service) =>
        {
            var user = await users.GetUserAsync(context.User);
            return user == null ? Results.Unauthorized() : Results.Ok(await service.Dto(user));
        }).RequireAuthorization();
        group.MapPut("/perfil", async (DadosUsuario input, HttpContext context, UsuariosService service, SessoesService sessions) =>
        {
            var user = await service.Editar(Id(context), input, Id(context), context.RequestAborted, proprio: true);
            await sessions.Iniciar(user, context);
            return Results.Ok(await service.Dto(user));
        }).RequireAuthorization().RequireRateLimiting("login");
        group.MapPost("/login", async (LoginInput input, HttpContext context, UserManager<Usuario> users,
            SignInManager<Usuario> signIn, SessoesService sessions) =>
        {
            if (string.IsNullOrEmpty(input.Login) || input.Login.Length > 64 || string.IsNullOrEmpty(input.Senha) || input.Senha.Length > 256) return FalhaLogin();
            var user = await users.FindByNameAsync(input.Login.Trim());
            if (user?.Ativo != true) return FalhaLogin();
            var result = await signIn.CheckPasswordSignInAsync(user, input.Senha, lockoutOnFailure: true);
            if (!result.Succeeded) return FalhaLogin();
            await sessions.Iniciar(user, context);
            return Results.Ok(new { message = "Autenticado." });
        }).RequireRateLimiting("login");
        group.MapPost("/logout", async (HttpContext context, SessoesService sessions, SignInManager<Usuario> signIn) =>
        {
            await sessions.RevogarAtual(context);
            await signIn.SignOutAsync();
            return Results.Ok(new { message = "Sessão encerrada." });
        }).RequireAuthorization();
        group.MapPost("/codigo/solicitar", async (EmailInput input, HttpContext context, CodigosEmailService codes) =>
        {
            var challenge = await codes.Solicitar(input.Email ?? "", FinalidadeCodigo.Login, null, context.RequestAborted);
            return Solicitado(challenge);
        }).RequireRateLimiting("codigos");
        group.MapPost("/codigo/entrar", async (CodigoInput input, HttpContext context, CodigosEmailService codes, SessoesService sessions) =>
        {
            var user = await codes.Consumir(input.DesafioId, input.Codigo ?? "", FinalidadeCodigo.Login, null, context.RequestAborted);
            if (user == null) return Results.Json(new { detail = "Código inválido ou expirado." }, statusCode: 401);
            await sessions.Iniciar(user, context);
            return Results.Ok(new { message = "Autenticado." });
        }).RequireRateLimiting("login");
        group.MapPost("/email/solicitar-verificacao", async (HttpContext context, UserManager<Usuario> users, CodigosEmailService codes) =>
        {
            var user = await users.GetUserAsync(context.User);
            if (string.IsNullOrWhiteSpace(user?.Email)) return Results.BadRequest(new { detail = "Cadastre um e-mail com um administrador antes de verificar." });
            return Solicitado(await codes.Solicitar(user.Email, FinalidadeCodigo.ConfirmacaoEmail, user.Id, context.RequestAborted));
        }).RequireAuthorization().RequireRateLimiting("codigos");
        group.MapPost("/email/confirmar", async (CodigoInput input, HttpContext context, CodigosEmailService codes) =>
        {
            var user = await codes.Consumir(input.DesafioId, input.Codigo ?? "", FinalidadeCodigo.ConfirmacaoEmail, Id(context), context.RequestAborted);
            return user == null ? Results.BadRequest(new { detail = "Código inválido ou expirado." }) : Results.Ok(new { message = "E-mail verificado." });
        }).RequireAuthorization().RequireRateLimiting("login");

        var admin = app.MapGroup("/api/usuarios").RequireAuthorization("Administradores");
        admin.AddEndpointFilter(Tratar);
        admin.MapGet("", async (WorkflowDbContext db, UsuariosService service, CancellationToken token, string? busca = null, int pagina = 1) =>
        {
            if (pagina < 1 || pagina > 100000 || busca?.Length > 150) return Results.BadRequest(new { detail = "Busca ou página inválida." });
            var query = db.Usuarios.AsNoTracking();
            if (!string.IsNullOrWhiteSpace(busca)) query = query.Where(u => u.Nome.Contains(busca) || (u.UserName != null && u.UserName.Contains(busca)) || (u.Email != null && u.Email.Contains(busca)));
            var total = await query.CountAsync(token);
            var users = await query.OrderBy(u => u.Nome).ThenBy(u => u.Id).Skip((pagina - 1) * 50).Take(50).ToListAsync(token);
            var items = new List<object>();
            foreach (var user in users) items.Add(await service.Dto(user));
            return Results.Ok(new { itens = items, total, pagina, tamanhoPagina = 50 });
        });
        admin.MapPost("", async (DadosUsuario input, HttpContext context, UsuariosService service) =>
            Results.Json(await service.Dto(await service.Criar(input, Id(context), context.RequestAborted)), statusCode: 201));
        admin.MapPut("/{id:guid}", async (Guid id, DadosUsuario input, HttpContext context, UsuariosService service) =>
            Results.Ok(await service.Dto(await service.Editar(id, input, Id(context), context.RequestAborted))));
    }

    private static IResult FalhaLogin() => Results.Json(new { detail = "Login ou senha inválidos, ou acesso temporariamente indisponível." }, statusCode: 401);
    private static IResult Solicitado(Guid id) => Results.Json(new { desafioId = id, message = "Se o e-mail estiver apto a receber o código, você receberá uma mensagem. Verifique também o spam.", reenviarEmSegundos = 60 }, statusCode: 202);
    private static async ValueTask<object?> Tratar(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        context.HttpContext.Response.Headers.CacheControl = "no-store";
        try { return await next(context); }
        catch (Exception) when (context.HttpContext.RequestAborted.IsCancellationRequested) { return Results.StatusCode(499); }
        catch (IdentidadeException e) { return Results.Problem(statusCode: e.Status, detail: e.Message); }
        catch (DbUpdateConcurrencyException) { return Results.Problem(statusCode: 409, detail: "Registro alterado por outra operação. Atualize a lista."); }
        catch (DbUpdateException e) when (e.InnerException is Microsoft.Data.SqlClient.SqlException { Number: 2601 or 2627 })
        { return Results.Problem(statusCode: 409, detail: "Login ou e-mail já utilizado."); }
        catch (Exception e) when (e is Microsoft.Data.SqlClient.SqlException or DbUpdateException)
        { return Results.Problem(statusCode: 503, detail: "Não foi possível acessar o banco. Tente novamente."); }
    }

    public sealed class LoginInput { public string? Login { get; set; } public string? Senha { get; set; } }
    public sealed record EmailInput(string? Email);
    public sealed record CodigoInput(Guid DesafioId, string? Codigo);
}
