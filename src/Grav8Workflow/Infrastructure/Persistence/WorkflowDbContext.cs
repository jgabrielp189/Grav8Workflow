using Grav8Workflow.Modules.Quadros;
using Microsoft.EntityFrameworkCore;
using Grav8Workflow.Modules.Anexos;
using Grav8Workflow.Modules.AreasDeTrabalho;
using Grav8Workflow.Modules.Chamados;
using Grav8Workflow.Modules.Identidade;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;

namespace Grav8Workflow.Infrastructure.Persistence;

public sealed class WorkflowDbContext(DbContextOptions<WorkflowDbContext> options) : IdentityDbContext<Usuario, IdentityRole<Guid>, Guid>(options)
{
    public DbSet<Quadro> Quadros => Set<Quadro>();
    public DbSet<ListaQuadro> ListasQuadros => Set<ListaQuadro>();
    public DbSet<Card> Cards => Set<Card>();
    public DbSet<ResponsavelCard> ResponsaveisCards => Set<ResponsavelCard>();
    public DbSet<ChecklistCard> ChecklistsCards => Set<ChecklistCard>();
    public DbSet<ItemChecklist> ItensChecklist => Set<ItemChecklist>();
    public DbSet<ComentarioCard> ComentariosCards => Set<ComentarioCard>();
    public DbSet<HistoricoCard> HistoricoCards => Set<HistoricoCard>();
    public DbSet<FotoUsuario> FotosUsuarios => Set<FotoUsuario>();
    public DbSet<Usuario> Usuarios => Set<Usuario>();
    public DbSet<SessaoUsuario> SessoesUsuarios => Set<SessaoUsuario>();
    public DbSet<DesafioEmail> DesafiosEmail => Set<DesafioEmail>();
    public DbSet<AreaTrabalho> AreasTrabalho => Set<AreaTrabalho>();
    public DbSet<MembroArea> MembrosAreas => Set<MembroArea>();
    public DbSet<Chamado> Chamados => Set<Chamado>();
    public DbSet<ComentarioChamado> ComentariosChamados => Set<ComentarioChamado>();
    public DbSet<HistoricoChamado> HistoricoChamados => Set<HistoricoChamado>();
    public DbSet<AnexoChamado> AnexosChamados => Set<AnexoChamado>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
        modelBuilder.UseOpenIddict();
        Grav8Workflow.Modules.Identidade.Codex.ModeloCodex.Configurar(modelBuilder);
        ModeloQuadros.Configurar(modelBuilder);
        Grav8Workflow.Modules.Helpers.ModeloHelpers.Configurar(modelBuilder);
        modelBuilder.HasDefaultSchema("dbo");
        modelBuilder.Entity<Usuario>().ToTable("Usuarios");
        modelBuilder.Entity<IdentityRole<Guid>>().ToTable("Perfis");
        modelBuilder.Entity<IdentityUserRole<Guid>>().ToTable("UsuariosPerfis");
        modelBuilder.Entity<IdentityUserClaim<Guid>>().ToTable("UsuariosClaims");
        modelBuilder.Entity<IdentityRoleClaim<Guid>>().ToTable("PerfisClaims");
        modelBuilder.Entity<IdentityUserLogin<Guid>>().ToTable("UsuariosLogins");
        modelBuilder.Entity<IdentityUserToken<Guid>>().ToTable("UsuariosTokens");
        modelBuilder.HasSequence<long>("NumerosChamados", "dbo").StartsAt(1).IncrementsBy(1);
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(WorkflowDbContext).Assembly);
    }
}
