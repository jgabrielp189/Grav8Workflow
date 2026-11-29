using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Grav8Workflow.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class PermissoesChamadosPorArea : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "MembrosAreas",
                schema: "dbo",
                columns: table => new
                {
                    AreaTrabalhoId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UsuarioId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PodeConsultarChamados = table.Column<bool>(type: "bit", nullable: false),
                    PodeCriarChamados = table.Column<bool>(type: "bit", nullable: false),
                    Versao = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MembrosAreas", x => new { x.AreaTrabalhoId, x.UsuarioId });
                    table.ForeignKey(
                        name: "FK_MembrosAreas_AreasTrabalho_AreaTrabalhoId",
                        column: x => x.AreaTrabalhoId,
                        principalSchema: "dbo",
                        principalTable: "AreasTrabalho",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_MembrosAreas_Usuarios_UsuarioId",
                        column: x => x.UsuarioId,
                        principalSchema: "dbo",
                        principalTable: "Usuarios",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_MembrosAreas_UsuarioId",
                schema: "dbo",
                table: "MembrosAreas",
                column: "UsuarioId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "MembrosAreas",
                schema: "dbo");
        }
    }
}
