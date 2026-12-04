using Grav8Workflow.Modules.Helpers;
using Grav8Workflow.Modules.Quadros;
using Grav8Workflow.Infrastructure.Text;
using Grav8Workflow.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Grav8Workflow.Modules.Identidade;
using Grav8Workflow.Modules.AreasDeTrabalho;
using Grav8Workflow.Modules.Chamados;
using Microsoft.AspNetCore.Authentication;
using Grav8Workflow.Modules.Anexos;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Antiforgery;
using Grav8Workflow.Modules.Identidade.Codex;
using Grav8Workflow.Infrastructure.Hospedagem;

var comandoHospedagem = args.FirstOrDefault(ComandosHospedagem.Reconhece);
var builder = WebApplication.CreateBuilder(args.Where(a => a != comandoHospedagem).ToArray());
builder.Configuration.AddSegredosDocker();
if (await ComandosHospedagem.Executar(comandoHospedagem, builder.Configuration)) return;
builder.AddProxyConfiavel();
builder.Services.AddProblemDetails();
builder.AddIdentidade();
builder.AddCodex();
builder.Services.AddScoped<CriacaoChamados>();
builder.Services.AddScoped<AcessoAreas>();
builder.Services.AddScoped<AcessoQuadros>();
builder.Services.AddScoped<AcessoAnexos>();
builder.Services.AddScoped<Grav8Workflow.Modules.Helpers.HelpersService>();
builder.Services.AddScoped<EventosAnexos>();
builder.Services.AddScoped<CapasCards>();
builder.Services.AddScoped<QuadrosService>();
builder.Services.AddScoped<ConteudoChamados>();
builder.Services.AddSingleton<TextoFormatado>();
builder.Services.AddScoped<AcessoChamados>();
builder.Services.AddAntiforgery(options =>
{
    options.HeaderName = "X-CSRF-TOKEN";
    options.Cookie.SecurePolicy = builder.Environment.IsDevelopment() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
});
builder.Services.Configure<FormOptions>(options => options.MultipartBodyLengthLimit = FormatosAnexos.LimiteRequisicao);
builder.Services.AddSingleton<ArmazenamentoAnexos>();
builder.Services.AddSingleton<NormalizadorFoto>();
builder.Services.AddHostedService<LimpezaAnexos>();
builder.Services.AddDbContext<WorkflowDbContext>(options =>
    options.UseSqlServer(builder.Configuration.GetConnectionString("Workflow"),
        sql => sql.CommandTimeout(5)));

var app = builder.Build();
app.UseExceptionHandler();
if (builder.Configuration.GetValue<bool>("Proxy:Habilitado")) app.UseForwardedHeaders();
app.UseProtecaoCodex();
// Trata cancelamentos e indisponibilidade também durante autenticação e consultas.
app.Use(async (context, next) =>
{
    try { await next(context); }
    catch (Exception) when (context.RequestAborted.IsCancellationRequested)
    { if (!context.Response.HasStarted) context.Response.StatusCode = 499; }
    catch (Exception exception) when (exception is Microsoft.Data.SqlClient.SqlException or DbUpdateException or
        InvalidOperationException { InnerException: Microsoft.Data.SqlClient.SqlException })
    {
        app.Logger.LogWarning("Operação de persistência indisponível ({ExceptionType}).", exception.GetType().Name);
        if (context.Response.HasStarted) throw;
        context.Response.Clear();
        await Results.Problem(statusCode: 503, title: "Não foi possível acessar o banco de dados.",
            detail: "Tente novamente. Se estava criando um chamado, consulte a lista antes de reenviar.").ExecuteAsync(context);
    }
});
if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
    // Probe interno sem credenciais; demais rotas continuam exigindo HTTPS.
    app.UseWhen(c => c.Request.Path != "/api/health", pipeline => pipeline.UseHttpsRedirection());
}
// Liveness não autentica cookies nem depende do banco; usado pelo orquestrador.
app.Use(async (context, next) =>
{
    if (context.Request.Path == "/api/health" && (HttpMethods.IsGet(context.Request.Method) || HttpMethods.IsHead(context.Request.Method)))
    { await Saude().ExecuteAsync(context); return; }
    await next(context);
});
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();
app.Use(async (context, next) =>
{
    try
    {
        if (context.Request.Path.StartsWithSegments("/api") && !HttpMethods.IsGet(context.Request.Method) && !HttpMethods.IsHead(context.Request.Method) && !HttpMethods.IsOptions(context.Request.Method))
        {
            if (context.Request.Path.Value?.EndsWith("/anexos") == true && context.Features.Get<IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } size)
                size.MaxRequestBodySize = FormatosAnexos.LimiteRequisicao;
            if (context.Request.Path.Value?.EndsWith("/foto") == true && context.Features.Get<IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } fotoSize) fotoSize.MaxRequestBodySize = 3 * 1024 * 1024;
            await context.RequestServices.GetRequiredService<IAntiforgery>().ValidateRequestAsync(context);
        }
        await next(context);
    }
    catch (Exception) when (context.RequestAborted.IsCancellationRequested) { if (!context.Response.HasStarted) context.Response.StatusCode = 499; }
    catch (AntiforgeryValidationException) { await Results.Problem(statusCode: 400, detail: "Não foi possível validar a solicitação. Atualize a página e tente novamente.").ExecuteAsync(context); }
});
app.UseDefaultFiles();
app.UseStaticFiles();

static IResult Saude() => Results.Ok(new { status = "healthy", service = "Grav8Workflow" });
app.MapGet("/api/health", Saude).AllowAnonymous();
app.MapGet("/api/health/database", async (WorkflowDbContext db, CancellationToken cancellationToken) =>
{
    try
    {
        var available = await db.Database.CanConnectAsync(cancellationToken);
        return Results.Json(new
        {
            status = available ? "healthy" : "unavailable",
            message = available ? "SQL Server acessível." : "SQL Server indisponível. Confira a configuração de conexão."
        }, statusCode: available ? 200 : 503);
    }
    catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
    {
        // O cliente encerrou a consulta (por exemplo, ao navegar ou recarregar).
        // Não é uma falha do banco nem deve chegar ao depurador como exceção não tratada.
        return Results.StatusCode(499);
    }
    catch (Exception exception)
    {
        app.Logger.LogWarning("Não foi possível verificar a conexão com o SQL Server ({ExceptionType}).", exception.GetType().Name);
        return Results.Json(new { status = "unavailable", message = "SQL Server indisponível. Confira a configuração de conexão." }, statusCode: 503);
    }
});

// API desconhecida nunca deve receber o HTML da SPA.
app.MapHelpers();
app.MapQuadros();
app.MapChamados();
app.MapAnexos();
app.MapIdentidade();
app.MapFotosUsuarios();
app.MapCodex();
app.Map("/api/{**path}", () => Results.NotFound());
app.MapFallbackToFile("index.html");
try
{
    using var scope = app.Services.CreateScope();
    using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(20));
    await scope.ServiceProvider.GetRequiredService<ProvisionamentoUsuarios>().Executar(timeout.Token);
    await scope.ServiceProvider.ProvisionarCodex(timeout.Token);
}
catch (Exception exception) { app.Logger.LogWarning("Provisionamento de identidade pendente ({ExceptionType}). Confira banco, migrations e secrets.", exception.GetType().Name); }
app.Run();
