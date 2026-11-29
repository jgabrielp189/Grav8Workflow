using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Grav8Workflow.Infrastructure.Persistence;

// As ferramentas de migration não precisam iniciar API, navegador ou Vite.
public sealed class WorkflowDbContextFactory : IDesignTimeDbContextFactory<WorkflowDbContext>
{
    public WorkflowDbContext CreateDbContext(string[] args)
    {
        var environment = Environment.GetEnvironmentVariable("DOTNET_ENVIRONMENT")
            ?? Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT")
            ?? "Development";
        var configuration = new ConfigurationBuilder()
            .SetBasePath(AppContext.BaseDirectory)
            .AddJsonFile("appsettings.json")
            .AddJsonFile($"appsettings.{environment}.json", optional: true);
        if (environment == "Development")
            configuration.AddUserSecrets<WorkflowDbContextFactory>(optional: true);
        var connection = configuration.AddEnvironmentVariables().Build().GetConnectionString("Workflow");
        if (string.IsNullOrWhiteSpace(connection))
            throw new InvalidOperationException("Configure ConnectionStrings__Workflow para o ambiente selecionado antes de executar migrations.");
        return new WorkflowDbContext(new DbContextOptionsBuilder<WorkflowDbContext>()
            .UseSqlServer(connection).Options);
    }
}
