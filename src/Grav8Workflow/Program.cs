using Grav8Workflow.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Grav8Workflow.Modules.Identidade;
using Grav8Workflow.Modules.AreasDeTrabalho;
using Grav8Workflow.Modules.Chamados;
using Microsoft.AspNetCore.Authentication;
using Grav8Workflow.Modules.Anexos;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Antiforgery;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddProblemDetails();
builder.AddIdentidade();
builder.Services.AddScoped<AcessoAreas>();
builder.Services.AddScoped<AcessoChamados>();
builder.Services.AddAntiforgery(options =>
{
    options.HeaderName = "X-CSRF-TOKEN";
    options.Cookie.SecurePolicy = builder.Environment.IsDevelopment() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
});
builder.Services.Configure<FormOptions>(options => options.MultipartBodyLengthLimit = FormatosAnexos.LimiteRequisicao);
builder.Services.AddSingleton<ArmazenamentoAnexos>();
builder.Services.AddHostedService<LimpezaAnexos>();
builder.Services.AddDbContext<WorkflowDbContext>(options =>
    options.UseSqlServer(builder.Configuration.GetConnectionString("Workflow"),
        sql => sql.CommandTimeout(5)));

var app = builder.Build();
app.UseExceptionHandler();
// Trata cancelamentos e indisponibilidade também durante autenticação e consultas.
app.Use(async (context, next) =>
{
    try { await next(context); }
    catch (Exception) when (context.RequestAborted.IsCancellationRequested)
    { if (!context.Response.HasStarted) context.Response.StatusCode = 499; }
    catch (Exception exception) when (exception is Microsoft.Data.SqlClient.SqlException or DbUpdateException)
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
    app.UseHttpsRedirection();
}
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
            await context.RequestServices.GetRequiredService<IAntiforgery>().ValidateRequestAsync(context);
        }
        await next(context);
    }
    catch (Exception) when (context.RequestAborted.IsCancellationRequested) { if (!context.Response.HasStarted) context.Response.StatusCode = 499; }
    catch (AntiforgeryValidationException) { await Results.Problem(statusCode: 400, detail: "Não foi possível validar a solicitação. Atualize a página e tente novamente.").ExecuteAsync(context); }
});
app.UseDefaultFiles();
app.UseStaticFiles();

app.MapGet("/api/health", () => Results.Ok(new { status = "healthy", service = "Grav8Workflow" }));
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
app.MapChamados();
app.MapAnexos();
app.MapIdentidade();
app.Map("/api/{**path}", () => Results.NotFound());
app.MapFallbackToFile("index.html");
try
{
    using var scope = app.Services.CreateScope();
    using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(20));
    await scope.ServiceProvider.GetRequiredService<ProvisionamentoUsuarios>().Executar(timeout.Token);
}
catch (Exception exception) { app.Logger.LogWarning("Provisionamento de identidade pendente ({ExceptionType}). Confira banco, migrations e secrets.", exception.GetType().Name); }
app.Run();
