using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Grav8Workflow.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AjustarIdempotenciaAnexosCards : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_AnexosChamados_ChamadoId_EnviadoPorId_EnvioId",
                schema: "dbo",
                table: "AnexosChamados");

            migrationBuilder.CreateIndex(
                name: "IX_AnexosChamados_ChamadoId_EnviadoPorId_EnvioId",
                schema: "dbo",
                table: "AnexosChamados",
                columns: new[] { "ChamadoId", "EnviadoPorId", "EnvioId" },
                unique: true,
                filter: "[ChamadoId] IS NOT NULL AND [EnvioId] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_AnexosChamados_ChamadoId_EnviadoPorId_EnvioId",
                schema: "dbo",
                table: "AnexosChamados");

            migrationBuilder.CreateIndex(
                name: "IX_AnexosChamados_ChamadoId_EnviadoPorId_EnvioId",
                schema: "dbo",
                table: "AnexosChamados",
                columns: new[] { "ChamadoId", "EnviadoPorId", "EnvioId" },
                unique: true,
                filter: "[EnvioId] IS NOT NULL");
        }
    }
}
