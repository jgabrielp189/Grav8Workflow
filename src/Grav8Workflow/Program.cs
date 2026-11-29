using Grav8Workflow.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddProblemDetails();
builder.Services.AddDbContext<WorkflowDbContext>(options =>
    options.UseSqlServer(builder.Configuration.GetConnectionString("Workflow"),
        sql => sql.CommandTimeout(5)));

var app = builder.Build();
app.UseExceptionHandler();
if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
    app.UseHttpsRedirection();
}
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
    catch (Exception exception) when (exception is not OperationCanceledException)
    {
        app.Logger.LogWarning("Não foi possível verificar a conexão com o SQL Server ({ExceptionType}).", exception.GetType().Name);
        return Results.Json(new { status = "unavailable", message = "SQL Server indisponível. Confira a configuração de conexão." }, statusCode: 503);
    }
});

// API desconhecida nunca deve receber o HTML da SPA.
app.Map("/api/{**path}", () => Results.NotFound());
app.MapFallbackToFile("index.html");
app.Run();
