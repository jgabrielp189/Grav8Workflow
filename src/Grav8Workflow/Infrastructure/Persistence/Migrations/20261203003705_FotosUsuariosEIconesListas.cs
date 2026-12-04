using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Grav8Workflow.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class FotosUsuariosEIconesListas : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Icone",
                schema: "dbo",
                table: "ListasQuadros",
                type: "nvarchar(24)",
                maxLength: 24,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "FotosUsuarios",
                schema: "dbo",
                columns: table => new
                {
                    UsuarioId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Versao = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Chave = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    ContentType = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    TamanhoBytes = table.Column<long>(type: "bigint", nullable: false),
                    TamanhoOriginalBytes = table.Column<long>(type: "bigint", nullable: false),
                    Compressao = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FotosUsuarios", x => x.UsuarioId);
                    table.CheckConstraint("CK_FotosUsuarios_Tamanho", "[TamanhoOriginalBytes] > 0 AND [TamanhoOriginalBytes] <= 2097152 AND [TamanhoBytes] > 0 AND [TamanhoBytes] <= [TamanhoOriginalBytes]");
                    table.ForeignKey(
                        name: "FK_FotosUsuarios_Usuarios_UsuarioId",
                        column: x => x.UsuarioId,
                        principalSchema: "dbo",
                        principalTable: "Usuarios",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_FotosUsuarios_Chave",
                schema: "dbo",
                table: "FotosUsuarios",
                column: "Chave",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "FotosUsuarios",
                schema: "dbo");

            migrationBuilder.DropColumn(
                name: "Icone",
                schema: "dbo",
                table: "ListasQuadros");
        }
    }
}
