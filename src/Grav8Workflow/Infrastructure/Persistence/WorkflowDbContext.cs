using Microsoft.EntityFrameworkCore;
using Grav8Workflow.Modules.Anexos;
using Grav8Workflow.Modules.AreasDeTrabalho;
using Grav8Workflow.Modules.Chamados;
using Grav8Workflow.Modules.Identidade;

namespace Grav8Workflow.Infrastructure.Persistence;

public sealed class WorkflowDbContext(DbContextOptions<WorkflowDbContext> options) : DbContext(options)
{
    public DbSet<Usuario> Usuarios => Set<Usuario>();
    public DbSet<AreaTrabalho> AreasTrabalho => Set<AreaTrabalho>();
    public DbSet<MembroArea> MembrosAreas => Set<MembroArea>();
    public DbSet<Chamado> Chamados => Set<Chamado>();
    public DbSet<ComentarioChamado> ComentariosChamados => Set<ComentarioChamado>();
    public DbSet<HistoricoChamado> HistoricoChamados => Set<HistoricoChamado>();
    public DbSet<AnexoChamado> AnexosChamados => Set<AnexoChamado>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDefaultSchema("dbo");
        modelBuilder.HasSequence<long>("NumerosChamados", "dbo").StartsAt(1).IncrementsBy(1);
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(WorkflowDbContext).Assembly);
    }
}
