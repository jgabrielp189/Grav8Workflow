using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Grav8Workflow.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class UploadAnexosComCompressao : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_AnexosChamados_Tipo",
                schema: "dbo",
                table: "AnexosChamados");

            migrationBuilder.AddColumn<int>(
                name: "Compressao",
                schema: "dbo",
                table: "AnexosChamados",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<Guid>(
                name: "EnvioId",
                schema: "dbo",
                table: "AnexosChamados",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Sha256",
                schema: "dbo",
                table: "AnexosChamados",
                type: "varchar(64)",
                unicode: false,
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "TamanhoOriginalBytes",
                schema: "dbo",
                table: "AnexosChamados",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_AnexosChamados_ChamadoId_EnviadoPorId_EnvioId",
                schema: "dbo",
                table: "AnexosChamados",
                columns: new[] { "ChamadoId", "EnviadoPorId", "EnvioId" },
                unique: true,
                filter: "[EnvioId] IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "CK_AnexosChamados_Compressao",
                schema: "dbo",
                table: "AnexosChamados",
                sql: "[Compressao] IN (0, 1)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_AnexosChamados_TamanhoOriginal",
                schema: "dbo",
                table: "AnexosChamados",
                sql: "[TamanhoOriginalBytes] IS NULL OR [TamanhoOriginalBytes] >= [TamanhoBytes]");

            migrationBuilder.AddCheckConstraint(
                name: "CK_AnexosChamados_Tipo",
                schema: "dbo",
                table: "AnexosChamados",
                sql: "([Tipo] = 1 AND [ContentType] LIKE 'image/%') OR ([Tipo] = 2 AND [ContentType] LIKE 'video/%') OR ([Tipo] = 3 AND ([ContentType] LIKE 'application/%' OR [ContentType] LIKE 'text/%'))");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_AnexosChamados_ChamadoId_EnviadoPorId_EnvioId",
                schema: "dbo",
                table: "AnexosChamados");

            migrationBuilder.DropCheckConstraint(
                name: "CK_AnexosChamados_Compressao",
                schema: "dbo",
                table: "AnexosChamados");

            migrationBuilder.DropCheckConstraint(
                name: "CK_AnexosChamados_TamanhoOriginal",
                schema: "dbo",
                table: "AnexosChamados");

            migrationBuilder.DropCheckConstraint(
                name: "CK_AnexosChamados_Tipo",
                schema: "dbo",
                table: "AnexosChamados");

            migrationBuilder.DropColumn(
                name: "Compressao",
                schema: "dbo",
                table: "AnexosChamados");

            migrationBuilder.DropColumn(
                name: "EnvioId",
                schema: "dbo",
                table: "AnexosChamados");

            migrationBuilder.DropColumn(
                name: "Sha256",
                schema: "dbo",
                table: "AnexosChamados");

            migrationBuilder.DropColumn(
                name: "TamanhoOriginalBytes",
                schema: "dbo",
                table: "AnexosChamados");

            migrationBuilder.AddCheckConstraint(
                name: "CK_AnexosChamados_Tipo",
                schema: "dbo",
                table: "AnexosChamados",
                sql: "([Tipo] = 1 AND [ContentType] LIKE 'image/%') OR ([Tipo] = 2 AND [ContentType] LIKE 'video/%')");
        }
    }
}
