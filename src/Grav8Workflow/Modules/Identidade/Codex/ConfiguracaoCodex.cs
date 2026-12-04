using System.Security.Cryptography.X509Certificates;
using System.Threading.RateLimiting;
using Grav8Workflow.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using ModelContextProtocol.Server;
using ModelContextProtocol.AspNetCore;
using OpenIddict.Abstractions;
using OpenIddict.Validation.AspNetCore;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace Grav8Workflow.Modules.Identidade.Codex;

public sealed class OpcoesCodex
{
    public bool Habilitado { get; set; }
    public string Emissor { get; set; } = "";
    public string[] Retornos { get; set; } = [];
    public string? InterfaceDesenvolvimento { get; set; }
    public int LimiteIpPorMinuto { get; set; } = 120;
    public string? CertificadoCaminho { get; set; }
    public string? CertificadoSenha { get; set; }
    public const string ClientId = "grav8-codex";
    public const string Escopo = "grav8:workflow";
}

public static class ConfiguracaoCodex
{
    public static void AddCodex(this WebApplicationBuilder builder)
    {
        var config = builder.Configuration.GetSection("Codex").Get<OpcoesCodex>() ?? new();
        builder.Services.AddSingleton(config);
        builder.Services.AddScoped<VinculosCodexService>();
        builder.Services.AddScoped<OperacoesCodexService>();
        builder.Services.AddScoped<IAuthorizationHandler, AcessoCodex>();
        builder.Services.AddHttpContextAccessor();
        var oid = builder.Services.AddOpenIddict().AddCore(o => o.UseEntityFrameworkCore().UseDbContext<WorkflowDbContext>());
        if (!config.Habilitado) return;
        if (config.LimiteIpPorMinuto is < 1 or > 1000) throw new InvalidOperationException("Codex:LimiteIpPorMinuto deve estar entre 1 e 1000.");
        if (!Uri.TryCreate(config.Emissor, UriKind.Absolute, out var issuer) || issuer.AbsolutePath != "/" ||
            !string.IsNullOrEmpty(issuer.Query) || !string.IsNullOrEmpty(issuer.Fragment) || !string.IsNullOrEmpty(issuer.UserInfo) ||
            (issuer.Scheme != "https" && !(builder.Environment.IsDevelopment() && issuer.IsLoopback && issuer.Scheme == "http")))
            throw new InvalidOperationException("Configure Codex:Emissor como origem HTTPS pública (HTTP loopback apenas em Development).");
        if (config.Retornos.Length == 0 || config.Retornos.Any(r => !Uri.TryCreate(r, UriKind.Absolute, out var u) ||
            !string.IsNullOrEmpty(u.Fragment) || !string.IsNullOrEmpty(u.UserInfo) ||
            !(u.Scheme == "https" || (u.Scheme == "http" && u.Host == "127.0.0.1"))))
            throw new InvalidOperationException("Configure os callbacks exatos do cliente Codex em Codex:Retornos.");
        if (!string.IsNullOrEmpty(config.InterfaceDesenvolvimento) && (!builder.Environment.IsDevelopment() ||
            !Uri.TryCreate(config.InterfaceDesenvolvimento, UriKind.Absolute, out var ui) || !ui.IsLoopback || ui.AbsolutePath != "/" ||
            !string.IsNullOrEmpty(ui.Query) || !string.IsNullOrEmpty(ui.Fragment) || !string.IsNullOrEmpty(ui.UserInfo) || ui.Scheme is not ("http" or "https")))
            throw new InvalidOperationException("Codex:InterfaceDesenvolvimento aceita somente origem loopback em Development.");
        oid.AddServer(o =>
        {
            o.SetIssuer(issuer);
            o.SetAuthorizationEndpointUris("/connect/authorize").SetTokenEndpointUris("/connect/token");
            o.AllowAuthorizationCodeFlow().AllowRefreshTokenFlow().RequireProofKeyForCodeExchange();
            o.Configure(options => { options.CodeChallengeMethods.Clear(); options.CodeChallengeMethods.Add(CodeChallengeMethods.Sha256); });
            o.RegisterScopes(OpcoesCodex.Escopo, Scopes.OfflineAccess);
            o.RegisterResources(new Uri(issuer, "/mcp").AbsoluteUri);
            o.SetAuthorizationCodeLifetime(TimeSpan.FromMinutes(2));
            o.SetAccessTokenLifetime(TimeSpan.FromMinutes(5));
            o.SetRefreshTokenLifetime(TimeSpan.FromDays(7));
            o.DisableSlidingRefreshTokenExpiration();
            o.SetRefreshTokenReuseLeeway(TimeSpan.Zero);
            o.UseReferenceAccessTokens().UseReferenceRefreshTokens();
            if (builder.Environment.IsDevelopment()) o.AddDevelopmentSigningCertificate().AddDevelopmentEncryptionCertificate();
            else
            {
                if (string.IsNullOrWhiteSpace(config.CertificadoCaminho)) throw new InvalidOperationException("Configure certificado privado do OAuth em Codex:CertificadoCaminho.");
                var certificate = X509CertificateLoader.LoadPkcs12FromFile(config.CertificadoCaminho, config.CertificadoSenha);
                o.AddSigningCertificate(certificate).AddEncryptionCertificate(certificate);
            }
            var asp = o.UseAspNetCore().EnableAuthorizationEndpointPassthrough().EnableTokenEndpointPassthrough();
            if (builder.Environment.IsDevelopment() && issuer.Scheme == "http") asp.DisableTransportSecurityRequirement();
        }).AddValidation(o =>
        {
            o.UseLocalServer();
            o.AddAudiences(new Uri(issuer, "/mcp").AbsoluteUri);
            o.EnableTokenEntryValidation().EnableAuthorizationEntryValidation();
            o.Configure(options => options.TokenValidationParameters.ClockSkew = TimeSpan.FromSeconds(30));
            o.UseAspNetCore();
        });
        builder.Services.AddAuthorization(o => o.AddPolicy("Codex", p => p
            .AddAuthenticationSchemes(OpenIddictValidationAspNetCoreDefaults.AuthenticationScheme)
            .RequireAuthenticatedUser().AddRequirements(new RequisitoCodex())));
        builder.Services.AddRateLimiter(o => o.AddPolicy("codex", c => RateLimitPartition.GetFixedWindowLimiter(
            c.User.GetClaim(Claims.Subject) ?? c.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions { PermitLimit = 60, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 })));
        builder.Services.AddMcpServer().WithHttpTransport(o => o.SessionMode = HttpServerSessionMode.Stateless)
            .WithTools<FerramentasCodex>();
    }

    public static async Task ProvisionarCodex(this IServiceProvider provider, CancellationToken token)
    {
        var config = provider.GetRequiredService<OpcoesCodex>();
        if (!config.Habilitado) return;
        var manager = provider.GetRequiredService<IOpenIddictApplicationManager>();
        var descriptor = new OpenIddictApplicationDescriptor
        {
            ClientId = OpcoesCodex.ClientId, ClientType = ClientTypes.Public, ApplicationType = ApplicationTypes.Native,
            DisplayName = "Codex · Grav8Workflow", ConsentType = ConsentTypes.Explicit,
            Permissions = { Permissions.Endpoints.Authorization, Permissions.Endpoints.Token, Permissions.GrantTypes.AuthorizationCode,
                Permissions.GrantTypes.RefreshToken, Permissions.ResponseTypes.Code, Permissions.Prefixes.Scope + OpcoesCodex.Escopo },
            Requirements = { Requirements.Features.ProofKeyForCodeExchange }
        };
        descriptor.Permissions.Add(Permissions.Prefixes.Resource + new Uri(new Uri(config.Emissor), "/mcp").AbsoluteUri);
        foreach (var callback in config.Retornos) descriptor.RedirectUris.Add(new Uri(callback));
        var app = await manager.FindByClientIdAsync(OpcoesCodex.ClientId, token);
        if (app == null) await manager.CreateAsync(descriptor, token);
        else await manager.UpdateAsync(app, descriptor, token);
    }
}

public sealed class RequisitoCodex : IAuthorizationRequirement;
public sealed class AcessoCodex(VinculosCodexService vinculos) : AuthorizationHandler<RequisitoCodex>
{
    protected override async Task HandleRequirementAsync(AuthorizationHandlerContext context, RequisitoCodex requirement)
    {
        if (await vinculos.Valido(context.User, CancellationToken.None)) context.Succeed(requirement);
    }
}
