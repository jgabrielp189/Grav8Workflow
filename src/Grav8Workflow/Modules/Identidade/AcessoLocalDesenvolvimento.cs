using System.Net;
using System.Security.Claims;
using System.Text.Encodings.Web;
using Grav8Workflow.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authentication;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Grav8Workflow.Modules.Identidade;

// Ponte temporária para testar a aplicação localmente até a entrega do login.
// Nunca aceita identidade enviada pelo cliente e nunca autentica fora de Development.
public sealed class AcessoLocalDesenvolvimento(
    IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger,
    UrlEncoder encoder, IWebHostEnvironment environment, IConfiguration configuration,
    WorkflowDbContext db) : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (!Request.Path.StartsWithSegments("/api/chamados"))
            return AuthenticateResult.NoResult();
        if (!environment.IsDevelopment() || Context.Connection.RemoteIpAddress is not { } address ||
            !IPAddress.IsLoopback(address) || !Guid.TryParse(configuration["DevelopmentAccess:UsuarioId"], out var id))
            return AuthenticateResult.NoResult();

        // Não permite que páginas de outras origens usem a identidade local automaticamente.
        var origin = Request.Headers.Origin.ToString();
        var allowedOrigins = configuration.GetSection("DevelopmentAccess:AllowedOrigins").Get<string[]>() ?? [];
        if (origin.Length > 0 && origin != $"{Request.Scheme}://{Request.Host}" && !allowedOrigins.Contains(origin))
            return AuthenticateResult.Fail("Origem não permitida.");
        if (Request.Headers["Sec-Fetch-Site"] == "cross-site")
            return AuthenticateResult.Fail("Requisição entre sites não permitida.");

        if (!await db.Usuarios.AnyAsync(u => u.Id == id && u.Ativo, Context.RequestAborted))
            return AuthenticateResult.NoResult();
        var identity = new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, id.ToString())], Scheme.Name);
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name));
    }

    protected override Task HandleChallengeAsync(AuthenticationProperties properties)
    {
        Response.StatusCode = StatusCodes.Status401Unauthorized;
        return Response.WriteAsJsonAsync(new { title = "Acesso não configurado", detail =
            "Entre com uma identidade autorizada. Para testes locais, configure o acesso de desenvolvimento conforme o README." });
    }
}
