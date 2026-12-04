using System.Security.Claims;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore;
using Grav8Workflow.Infrastructure.Persistence;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using ModelContextProtocol;
using OpenIddict.Abstractions;
using OpenIddict.Server.AspNetCore;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace Grav8Workflow.Modules.Identidade.Codex;

public static class CodexEndpoints
{
    public static void MapCodex(this WebApplication app)
    {
        var config = app.Services.GetRequiredService<OpcoesCodex>();
        var group = app.MapGroup("/api/usuarios/{id:guid}/codex").RequireAuthorization();
        group.AddEndpointFilter(async (c, next) =>
        {
            c.HttpContext.Response.Headers.CacheControl = "no-store";
            try { return await next(c); }
            catch (IdentidadeException e) { return Results.Problem(statusCode: e.Status, detail: e.Message); }
            catch (DbUpdateConcurrencyException) { return Results.Problem(statusCode: 409, detail: "Conexão alterada. Atualize os dados."); }
        });
        group.MapGet("", async (Guid id, HttpContext c, VinculosCodexService service, CancellationToken t) =>
            Results.Ok(await service.Estado(id, Atual(c), t)));
        group.MapPost("", async (Guid id, AlterarVinculo input, HttpContext c, VinculosCodexService service, CancellationToken t) =>
        {
            await service.Alterar(id, Atual(c), input.Versao, input.Habilitar, input.Senha, t);
            return Results.Ok(await service.Estado(id, Atual(c), t));
        }).RequireRateLimiting("login");
        if (!config.Habilitado)
        {
            app.Map("/mcp/{**rest}", () => Results.NotFound());
            app.Map("/connect/{**rest}", () => Results.NotFound());
            app.MapGet("/.well-known/oauth-authorization-server", () => Results.NotFound());
            app.MapGet("/.well-known/openid-configuration", () => Results.NotFound());
            app.MapGet("/.well-known/oauth-protected-resource/mcp", () => Results.NotFound());
            return;
        }
        // O OAuth é processado pelo OpenIddict. A tela apenas apresenta o consentimento.
        app.MapMethods("/connect/authorize", ["GET", "POST"], Autorizar).RequireRateLimiting("login");
        app.MapPost("/connect/token", Trocar).RequireRateLimiting("login");
        app.MapGet("/.well-known/oauth-protected-resource/mcp", () => Results.Json(new
        {
            resource = new Uri(new Uri(config.Emissor), "/mcp").AbsoluteUri,
            authorization_servers = new[] { config.Emissor.TrimEnd('/') }, scopes_supported = new[] { OpcoesCodex.Escopo },
            bearer_methods_supported = new[] { "header" }
        }));
        app.MapMcp("/mcp").RequireAuthorization("Codex").RequireRateLimiting("codex");
        app.MapMethods("/mcp", ["GET", "DELETE", "PUT", "PATCH", "HEAD", "OPTIONS"], () => Results.StatusCode(405))
            .RequireAuthorization("Codex").RequireRateLimiting("codex");
    }

    public static void UseProtecaoCodex(this WebApplication app)
    {
        var config = app.Services.GetRequiredService<OpcoesCodex>();
        var limiter = PartitionedRateLimiter.Create<HttpContext, string>(c => RateLimitPartition.GetFixedWindowLimiter(
            c.Connection.RemoteIpAddress?.MapToIPv6().ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions { PermitLimit = config.LimiteIpPorMinuto, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
        app.Lifetime.ApplicationStopped.Register(limiter.Dispose);
        app.Use(async (c, next) =>
        {
            if (c.Request.Path.StartsWithSegments("/mcp") || c.Request.Path.StartsWithSegments("/connect") || c.Request.Path.StartsWithSegments("/codex"))
            {
                c.Response.Headers.CacheControl = "no-store";
                c.Response.Headers["Referrer-Policy"] = "no-referrer";
                c.Response.Headers.XContentTypeOptions = "nosniff";
                c.Response.Headers["X-Frame-Options"] = "DENY";
                c.Response.Headers.ContentSecurityPolicy = "frame-ancestors 'none'; base-uri 'self'";
                // Antes da autenticação: erros do protocolo também consomem a cota.
                if (c.Request.Path.StartsWithSegments("/mcp") || c.Request.Path.StartsWithSegments("/connect"))
                {
                    using var lease = limiter.AttemptAcquire(c);
                    if (!lease.IsAcquired)
                    {
                        c.Response.Headers.RetryAfter = "60";
                        await Results.Problem(statusCode: 429, detail: "Muitas solicitações de integração. Aguarde um minuto.").ExecuteAsync(c);
                        return;
                    }
                }
                if (c.Request.ContentLength > 64 * 1024) { c.Response.StatusCode = 413; return; }
                if (c.Features.Get<Microsoft.AspNetCore.Http.Features.IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } size) size.MaxRequestBodySize = 64 * 1024;
                if (c.Request.Path.StartsWithSegments("/mcp"))
                {
                    // Cookies e origens arbitrárias nunca autorizam ferramentas MCP.
                    if (c.Request.Headers.Origin is { Count: > 0 } origin && origin.ToString() != config.Emissor.TrimEnd('/')) { c.Response.StatusCode = 403; return; }
                    c.Response.OnStarting(() =>
                    {
                        if (c.Response.StatusCode == 401 && config.Habilitado)
                            c.Response.Headers.WWWAuthenticate = $"Bearer resource_metadata=\"{config.Emissor.TrimEnd('/')}/.well-known/oauth-protected-resource/mcp\"";
                        return Task.CompletedTask;
                    });
                }
            }
            await next(c);
        });
    }

    private static Guid Atual(HttpContext c) => Guid.Parse(c.User.FindFirstValue(ClaimTypes.NameIdentifier)!);
    public sealed record AlterarVinculo(bool Habilitar, Guid? Versao, string? Senha);

    private static async Task<IResult> Autorizar(HttpContext c, WorkflowDbContext db, VinculosCodexService service,
        IAntiforgery antiforgery, IOpenIddictApplicationManager applications, IOpenIddictAuthorizationManager authorizations)
    {
        var request = c.GetOpenIddictServerRequest()!;
        if (!request.HasScope(OpcoesCodex.Escopo)) return Negar("Solicite o escopo grav8:workflow.");
        if (HttpMethods.IsGet(c.Request.Method)) return Results.Redirect(PaginaConsentimento(c) + c.Request.QueryString);
        try { await antiforgery.ValidateRequestAsync(c); }
        catch (AntiforgeryValidationException) { return Results.BadRequest(new { detail = "Autorização inválida. Reabra a conexão no Codex." }); }
        var cookie = await c.AuthenticateAsync(IdentityConstants.ApplicationScheme);
        if (!cookie.Succeeded) return Results.Unauthorized();
        var id = Guid.Parse(cookie.Principal!.FindFirstValue(ClaimTypes.NameIdentifier)!);
        var form = await c.Request.ReadFormAsync(c.RequestAborted);
        if (form["decisao"] != "autorizar") return Negar("Autorização cancelada.");
        try
        {
            var user = await service.ConfirmarSenha(id, form["senha"], c.RequestAborted);
            await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, c.RequestAborted);
            await VinculosCodexService.Bloquear(db, id, c.RequestAborted);
            var v = await db.Set<VinculoCodex>().SingleOrDefaultAsync(v => v.UsuarioId == id, c.RequestAborted);
            if (v?.Habilitado != true || v.SecurityStamp != user.SecurityStamp || !Guid.TryParse(form["versao"], out var versao) || v.Versao != versao)
                return Results.BadRequest(new { detail = "Habilite a conexão no seu cadastro e reabra a autorização." });
            if (v.AutorizacaoId is { } old && await authorizations.FindByIdAsync(old, c.RequestAborted) is { } anterior)
                await authorizations.TryRevokeAsync(anterior, c.RequestAborted);
            var identity = new ClaimsIdentity("Codex");
            identity.SetClaim(Claims.Subject, id.ToString());
            var principal = new ClaimsPrincipal(identity);
            principal.SetScopes(request.GetScopes());
            principal.SetResources(new Uri(new Uri(c.RequestServices.GetRequiredService<OpcoesCodex>().Emissor), "/mcp").AbsoluteUri);
            var client = await applications.FindByClientIdAsync(request.ClientId!, c.RequestAborted) ?? throw new InvalidOperationException();
            var auth = await authorizations.CreateAsync(principal, id.ToString(), (await applications.GetIdAsync(client, c.RequestAborted))!,
                AuthorizationTypes.Permanent, principal.GetScopes(), c.RequestAborted);
            v.AutorizacaoId = await authorizations.GetIdAsync(auth, c.RequestAborted); v.AutorizadoEm = DateTimeOffset.UtcNow; v.Versao = Guid.NewGuid();
            principal.SetAuthorizationId(v.AutorizacaoId);
            db.Add(new EventoCodex { UsuarioId = id, AtorId = id, Acao = "Consentimento concedido" });
            await db.SaveChangesAsync(c.RequestAborted); await tx.CommitAsync(c.RequestAborted);
            return Results.SignIn(principal, authenticationScheme: OpenIddictServerAspNetCoreDefaults.AuthenticationScheme);
        }
        catch (IdentidadeException)
        {
            var campos = new[] { "client_id", "redirect_uri", "response_type", "scope", "state", "code_challenge", "code_challenge_method", "resource" };
            var query = QueryString.Create(campos.Where(k => form.ContainsKey(k)).Select(k => new KeyValuePair<string, Microsoft.Extensions.Primitives.StringValues>(k, form[k])));
            return Results.Redirect(PaginaConsentimento(c) + query.Add("erro", "autorizacao"));
        }
    }

    private static string PaginaConsentimento(HttpContext c)
    {
        var ui = c.RequestServices.GetRequiredService<OpcoesCodex>().InterfaceDesenvolvimento;
        return string.IsNullOrEmpty(ui) ? "/codex/autorizar" : ui.TrimEnd('/') + "/codex/autorizar";
    }

    private static async Task<IResult> Trocar(HttpContext c, VinculosCodexService service)
    {
        var result = await c.AuthenticateAsync(OpenIddictServerAspNetCoreDefaults.AuthenticationScheme);
        if (!result.Succeeded || result.Principal == null || !await service.Valido(result.Principal, c.RequestAborted))
            return Results.Forbid(new AuthenticationProperties(new Dictionary<string, string?>
            { [OpenIddictServerAspNetCoreConstants.Properties.Error] = Errors.InvalidGrant,
              [OpenIddictServerAspNetCoreConstants.Properties.ErrorDescription] = "Conexão revogada ou usuário sem acesso." }),
                [OpenIddictServerAspNetCoreDefaults.AuthenticationScheme]);
        return Results.SignIn(result.Principal, authenticationScheme: OpenIddictServerAspNetCoreDefaults.AuthenticationScheme);
    }

    private static IResult Negar(string message) => Results.Forbid(new AuthenticationProperties(new Dictionary<string, string?>
    { [OpenIddictServerAspNetCoreConstants.Properties.Error] = Errors.AccessDenied,
      [OpenIddictServerAspNetCoreConstants.Properties.ErrorDescription] = message }), [OpenIddictServerAspNetCoreDefaults.AuthenticationScheme]);
}
