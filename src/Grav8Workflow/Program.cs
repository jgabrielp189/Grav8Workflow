using Grav8Workflow.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Grav8Workflow.Modules.Identidade;
using Grav8Workflow.Modules.AreasDeTrabalho;
using Grav8Workflow.Modules.Chamados;
using Microsoft.AspNetCore.Authentication;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddProblemDetails();
builder.Services.AddAuthentication("LocalDevelopment")
    .AddScheme<AuthenticationSchemeOptions, AcessoLocalDesenvolvimento>("LocalDevelopment", _ => { });
builder.Services.AddAuthorization();
builder.Services.AddScoped<AcessoAreas>();
builder.Services.AddDbContext<WorkflowDbContext>(options =>
    options.UseSqlServer(builder.Configuration.GetConnectionString("Workflow"),
        sql => sql.CommandTimeout(5)));

var app = builder.Build();
app.UseExceptionHandler();
// Trata cancelamentos e indisponibilidade também durante autenticação e consultas.
app.Use(async (context, next) =>
{
    try { await next(context); }
    catch (OperationCanceledException) when (context.RequestAborted.IsCancellationRequested)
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
app.Map("/api/{**path}", () => Results.NotFound());
app.MapFallbackToFile("index.html");
app.Run();
