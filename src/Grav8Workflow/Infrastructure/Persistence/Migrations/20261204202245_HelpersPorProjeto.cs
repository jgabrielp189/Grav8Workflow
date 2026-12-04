using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Grav8Workflow.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class HelpersPorProjeto : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_Anexos_Proprietario",
                schema: "dbo",
                table: "AnexosChamados");

            migrationBuilder.AddColumn<Guid>(
                name: "HelperId",
                schema: "dbo",
                table: "AnexosChamados",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "Projetos",
                schema: "dbo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    AreaTrabalhoId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Nome = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Projetos", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Projetos_AreasTrabalho_AreaTrabalhoId",
                        column: x => x.AreaTrabalhoId,
                        principalSchema: "dbo",
                        principalTable: "AreasTrabalho",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "Helpers",
                schema: "dbo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ProjetoId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    AutorId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Titulo = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    ConteudoHtml = table.Column<string>(type: "nvarchar(max)", maxLength: 50000, nullable: false),
                    ConteudoTexto = table.Column<string>(type: "nvarchar(max)", maxLength: 10000, nullable: false),
                    CriadoEm = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    AlteradoEm = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    Versao = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Helpers", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Helpers_Projetos_ProjetoId",
                        column: x => x.ProjetoId,
                        principalSchema: "dbo",
                        principalTable: "Projetos",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_Helpers_Usuarios_AutorId",
                        column: x => x.AutorId,
                        principalSchema: "dbo",
                        principalTable: "Usuarios",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "ComentariosHelpers",
                schema: "dbo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    HelperId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    AutorId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EnvioId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Texto = table.Column<string>(type: "nvarchar(max)", maxLength: 5000, nullable: false),
                    CriadoEm = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ComentariosHelpers", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ComentariosHelpers_Helpers_HelperId",
                        column: x => x.HelperId,
                        principalSchema: "dbo",
                        principalTable: "Helpers",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_ComentariosHelpers_Usuarios_AutorId",
                        column: x => x.AutorId,
                        principalSchema: "dbo",
                        principalTable: "Usuarios",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "HistoricoHelpers",
                schema: "dbo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    HelperId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UsuarioId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Detalhes = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                    CriadoEm = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_HistoricoHelpers", x => x.Id);
                    table.ForeignKey(
                        name: "FK_HistoricoHelpers_Helpers_HelperId",
                        column: x => x.HelperId,
                        principalSchema: "dbo",
                        principalTable: "Helpers",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_HistoricoHelpers_Usuarios_UsuarioId",
                        column: x => x.UsuarioId,
                        principalSchema: "dbo",
                        principalTable: "Usuarios",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_AnexosChamados_HelperId_EnviadoPorId_EnvioId",
                schema: "dbo",
                table: "AnexosChamados",
                columns: new[] { "HelperId", "EnviadoPorId", "EnvioId" },
                unique: true,
                filter: "[HelperId] IS NOT NULL AND [EnvioId] IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Anexos_Proprietario",
                schema: "dbo",
                table: "AnexosChamados",
                sql: "(ChamadoId IS NOT NULL AND CardId IS NULL AND HelperId IS NULL) OR (ChamadoId IS NULL AND CardId IS NOT NULL AND HelperId IS NULL) OR (ChamadoId IS NULL AND CardId IS NULL AND HelperId IS NOT NULL)");

            migrationBuilder.CreateIndex(
                name: "IX_ComentariosHelpers_AutorId",
                schema: "dbo",
                table: "ComentariosHelpers",
                column: "AutorId");

            migrationBuilder.CreateIndex(
                name: "IX_ComentariosHelpers_HelperId_AutorId_EnvioId",
                schema: "dbo",
                table: "ComentariosHelpers",
                columns: new[] { "HelperId", "AutorId", "EnvioId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Helpers_AutorId",
                schema: "dbo",
                table: "Helpers",
                column: "AutorId");

            migrationBuilder.CreateIndex(
                name: "IX_Helpers_ProjetoId_AlteradoEm",
                schema: "dbo",
                table: "Helpers",
                columns: new[] { "ProjetoId", "AlteradoEm" });

            migrationBuilder.CreateIndex(
                name: "IX_HistoricoHelpers_HelperId_CriadoEm",
                schema: "dbo",
                table: "HistoricoHelpers",
                columns: new[] { "HelperId", "CriadoEm" });

            migrationBuilder.CreateIndex(
                name: "IX_HistoricoHelpers_UsuarioId",
                schema: "dbo",
                table: "HistoricoHelpers",
                column: "UsuarioId");

            migrationBuilder.CreateIndex(
                name: "IX_Projetos_AreaTrabalhoId_Nome",
                schema: "dbo",
                table: "Projetos",
                columns: new[] { "AreaTrabalhoId", "Nome" },
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_AnexosChamados_Helpers_HelperId",
                schema: "dbo",
                table: "AnexosChamados",
                column: "HelperId",
                principalSchema: "dbo",
                principalTable: "Helpers",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_AnexosChamados_Helpers_HelperId",
                schema: "dbo",
                table: "AnexosChamados");

            migrationBuilder.DropTable(
                name: "ComentariosHelpers",
                schema: "dbo");

            migrationBuilder.DropTable(
                name: "HistoricoHelpers",
                schema: "dbo");

            migrationBuilder.DropTable(
                name: "Helpers",
                schema: "dbo");

            migrationBuilder.DropTable(
                name: "Projetos",
                schema: "dbo");

            migrationBuilder.DropIndex(
                name: "IX_AnexosChamados_HelperId_EnviadoPorId_EnvioId",
                schema: "dbo",
                table: "AnexosChamados");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Anexos_Proprietario",
                schema: "dbo",
                table: "AnexosChamados");

            migrationBuilder.DropColumn(
                name: "HelperId",
                schema: "dbo",
                table: "AnexosChamados");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Anexos_Proprietario",
                schema: "dbo",
                table: "AnexosChamados",
                sql: "(ChamadoId IS NOT NULL AND CardId IS NULL) OR (ChamadoId IS NULL AND CardId IS NOT NULL)");
        }
    }
}
