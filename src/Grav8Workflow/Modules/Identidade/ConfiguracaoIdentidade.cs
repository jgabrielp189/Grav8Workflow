using System.Net;
using System.Security.Claims;
using System.Security.Cryptography.X509Certificates;
using System.Threading.RateLimiting;
using Grav8Workflow.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Grav8Workflow.Modules.Identidade;

public static class ConfiguracaoIdentidade
{
    public static void AddIdentidade(this WebApplicationBuilder builder)
    {
        var services = builder.Services;
        services.AddIdentity<Usuario, IdentityRole<Guid>>(options =>
        {
            options.Password.RequiredLength = 8;
            options.Password.RequireDigit = true;
            options.Password.RequireLowercase = true;
            options.Password.RequireUppercase = false;
            options.Password.RequireNonAlphanumeric = false;
            options.User.RequireUniqueEmail = false; // E-mail é opcional; índice normalizado garante unicidade quando informado.
            options.Lockout.MaxFailedAccessAttempts = 5;
            options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(10);
        }).AddEntityFrameworkStores<WorkflowDbContext>().AddDefaultTokenProviders();
        services.AddAuthorization(options => options.AddPolicy("Administradores", policy => policy.RequireRole(Perfis.Administrador)));
        services.ConfigureApplicationCookie(options =>
        {
            options.Cookie.Name = "Grav8Workflow.Session";
            options.Cookie.HttpOnly = true;
            options.Cookie.SameSite = SameSiteMode.Lax;
            options.Cookie.SecurePolicy = builder.Environment.IsDevelopment() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
            options.ExpireTimeSpan = TimeSpan.FromHours(8);
            options.SlidingExpiration = false;
            options.Events.OnRedirectToLogin = context =>
            {
                context.Response.StatusCode = context.HttpContext.Items.ContainsKey("IdentityDatabaseUnavailable") ? 503 : 401;
                return context.Response.WriteAsJsonAsync(new { detail = context.Response.StatusCode == 503 ? "Não foi possível verificar a sessão. Tente novamente." : "Sua sessão terminou. Entre novamente." });
            };
            options.Events.OnRedirectToAccessDenied = context =>
            {
                context.Response.StatusCode = 403;
                return context.Response.WriteAsJsonAsync(new { detail = "Você não tem permissão para esta operação." });
            };
            options.Events.OnValidatePrincipal = async context =>
            {
                try
                {
                    var signIn = context.HttpContext.RequestServices.GetRequiredService<SignInManager<Usuario>>();
                    var db = context.HttpContext.RequestServices.GetRequiredService<WorkflowDbContext>();
                    var user = await signIn.ValidateSecurityStampAsync(context.Principal);
                    var valid = user?.Ativo == true && Guid.TryParse(context.Principal?.FindFirstValue("sessao"), out var sessionId) &&
                        await db.SessoesUsuarios.AnyAsync(s => s.Id == sessionId && s.UsuarioId == user.Id && s.RevogadaEm == null && s.ExpiraEm > DateTimeOffset.UtcNow, context.HttpContext.RequestAborted);
                    if (!valid)
                    {
                        context.RejectPrincipal();
                        await context.HttpContext.SignOutAsync(IdentityConstants.ApplicationScheme);
                    }
                }
                catch (Exception) when (context.HttpContext.RequestAborted.IsCancellationRequested) { context.RejectPrincipal(); }
                catch (Exception exception) when (exception is Microsoft.Data.SqlClient.SqlException or DbUpdateException or
                    InvalidOperationException { InnerException: Microsoft.Data.SqlClient.SqlException })
                { context.HttpContext.Items["IdentityDatabaseUnavailable"] = true; context.RejectPrincipal(); }
            };
        });
        services.AddHostedService<LimpezaIdentidade>();
        services.AddScoped<SessoesService>();
        services.AddScoped<UsuariosService>();
        services.AddScoped<CodigosEmailService>();
        services.AddScoped<ProvisionamentoUsuarios>();
        services.AddSingleton<EnvioEmail>();
        services.AddSingleton<IPasswordHasher<DesafioEmail>, PasswordHasher<DesafioEmail>>();
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = 429;
            options.OnRejected = async (context, token) => await context.HttpContext.Response.WriteAsJsonAsync(new { detail = "Muitas tentativas. Aguarde antes de tentar novamente." }, token);
            void Policy(string name, int limit, int seconds) => options.AddPolicy(name, context =>
                RateLimitPartition.GetFixedWindowLimiter(context.Connection.RemoteIpAddress?.MapToIPv6().ToString() ?? "unknown",
                    _ => new FixedWindowRateLimiterOptions { PermitLimit = limit, Window = TimeSpan.FromSeconds(seconds), QueueLimit = 0 }));
            Policy("login", builder.Configuration.GetValue("Identidade:RateLimit:Login", 20), 60);
            Policy("codigos", builder.Configuration.GetValue("Identidade:RateLimit:Codigos", 5), 300);
        });

        var path = Path.GetFullPath(builder.Configuration["Identidade:KeyRingDiretorio"] ?? $"private-storage/{builder.Environment.EnvironmentName}/identity-keys", builder.Environment.ContentRootPath);
        var webroot = Path.GetFullPath(builder.Environment.WebRootPath ?? Path.Combine(builder.Environment.ContentRootPath, "wwwroot"));
        var relative = Path.GetRelativePath(webroot, path);
        if (relative == "." || (!relative.StartsWith(".." + Path.DirectorySeparatorChar) && relative != ".." && !Path.IsPathRooted(relative)))
            throw new InvalidOperationException("O key ring deve ficar fora de wwwroot.");
        Directory.CreateDirectory(path);
        var protection = services.AddDataProtection().SetApplicationName("Grav8Workflow").PersistKeysToFileSystem(new DirectoryInfo(path));
        if (builder.Configuration["Identidade:CertificadoCaminho"] is { Length: > 0 } certificate)
            protection.ProtectKeysWithCertificate(X509CertificateLoader.LoadPkcs12FromFile(certificate, builder.Configuration["Identidade:CertificadoSenha"]));
        else if (OperatingSystem.IsWindows()) protection.ProtectKeysWithDpapi();
        else if (!builder.Environment.IsDevelopment()) throw new InvalidOperationException("Configure certificado de Data Protection para este ambiente.");
        else File.SetUnixFileMode(path, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
    }
}

