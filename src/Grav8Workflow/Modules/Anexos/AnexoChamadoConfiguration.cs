using Grav8Workflow.Modules.Quadros;
using Grav8Workflow.Modules.Chamados;
using Grav8Workflow.Modules.Identidade;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Grav8Workflow.Modules.Anexos;

public sealed class AnexoChamadoConfiguration : IEntityTypeConfiguration<AnexoChamado>
{
    public void Configure(EntityTypeBuilder<AnexoChamado> entity)
    {
        entity.ToTable("AnexosChamados", table =>
        {
            table.HasCheckConstraint("CK_Anexos_Proprietario", "(ChamadoId IS NOT NULL AND CardId IS NULL AND HelperId IS NULL) OR (ChamadoId IS NULL AND CardId IS NOT NULL AND HelperId IS NULL) OR (ChamadoId IS NULL AND CardId IS NULL AND HelperId IS NOT NULL)");
            table.HasCheckConstraint("CK_AnexosChamados_Tamanho", "[TamanhoBytes] > 0");
            table.HasCheckConstraint("CK_AnexosChamados_Nome", "LEN(LTRIM(RTRIM([NomeOriginal]))) > 0");
            table.HasCheckConstraint("CK_AnexosChamados_Chave", "LEN(LTRIM(RTRIM([ChaveArmazenamento]))) > 0");
            table.HasCheckConstraint("CK_AnexosChamados_Tipo", "([Tipo] = 1 AND [ContentType] LIKE 'image/%') OR ([Tipo] = 2 AND [ContentType] LIKE 'video/%') OR ([Tipo] = 3 AND ([ContentType] LIKE 'application/%' OR [ContentType] LIKE 'text/%'))");
            table.HasCheckConstraint("CK_AnexosChamados_Compressao", "[Compressao] IN (0, 1)");
            table.HasCheckConstraint("CK_AnexosChamados_TamanhoOriginal", "[TamanhoOriginalBytes] IS NULL OR [TamanhoOriginalBytes] >= [TamanhoBytes]");
            table.HasCheckConstraint("CK_AnexosChamados_Estado", "[Estado] IN (1, 2, 3)");
            table.HasCheckConstraint("CK_AnexosChamados_Disponibilidade", "([Estado] = 2 AND [DisponivelEm] IS NOT NULL AND [DisponivelEm] >= [CriadoEm]) OR ([Estado] <> 2 AND [DisponivelEm] IS NULL)");
        });
        entity.HasOne<Grav8Workflow.Modules.Helpers.Helper>().WithMany().HasForeignKey(x => x.HelperId).OnDelete(DeleteBehavior.NoAction);
        entity.HasIndex(x => new { x.HelperId, x.EnviadoPorId, x.EnvioId }).IsUnique().HasFilter("[HelperId] IS NOT NULL AND [EnvioId] IS NOT NULL");
        entity.HasKey(x => x.Id);
        entity.Property(x => x.Id).HasDefaultValueSql("NEWSEQUENTIALID()");
        entity.Property(x => x.NomeOriginal).HasMaxLength(255).IsRequired();
        entity.Property(x => x.ChaveArmazenamento).HasMaxLength(200).IsRequired();
        entity.HasIndex(x => x.ChaveArmazenamento).IsUnique();
        entity.Property(x => x.ContentType).HasMaxLength(100).IsRequired();
        entity.Property(x => x.Sha256).HasMaxLength(64).IsUnicode(false);
        entity.HasIndex(x => new { x.ChamadoId, x.EnviadoPorId, x.EnvioId }).IsUnique().HasFilter("[ChamadoId] IS NOT NULL AND [EnvioId] IS NOT NULL");
        entity.Property(x => x.Estado).HasDefaultValue(EstadoAnexo.Pendente).HasSentinel(EstadoAnexo.Pendente);
        entity.Property(x => x.CriadoEm).HasDefaultValueSql("SYSUTCDATETIME()");
        entity.Property(x => x.Versao).IsRowVersion();
        entity.HasOne<Card>().WithMany().HasForeignKey(x => x.CardId).OnDelete(DeleteBehavior.NoAction);
        entity.HasIndex(x => new { x.CardId, x.EnviadoPorId, x.EnvioId }).IsUnique().HasFilter("[CardId] IS NOT NULL AND [EnvioId] IS NOT NULL");
        entity.HasOne<Chamado>().WithMany().HasForeignKey(x => x.ChamadoId).OnDelete(DeleteBehavior.NoAction);
        entity.HasOne<Usuario>().WithMany().HasForeignKey(x => x.EnviadoPorId).OnDelete(DeleteBehavior.NoAction);
        entity.HasIndex(x => new { x.ChamadoId, x.Estado, x.CriadoEm });
    }
}
