using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Grav8Workflow.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class QuadrosKanban : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "DescricaoHtml",
                schema: "dbo",
                table: "Chamados",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AlterColumn<Guid>(
                name: "ChamadoId",
                schema: "dbo",
                table: "AnexosChamados",
                type: "uniqueidentifier",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier");

            migrationBuilder.AddColumn<Guid>(
                name: "CardId",
                schema: "dbo",
                table: "AnexosChamados",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "Quadros",
                schema: "dbo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    AreaTrabalhoId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Nome = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    Descricao = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                    AtualizadoEm = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    Versao = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Quadros", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Quadros_AreasTrabalho_AreaTrabalhoId",
                        column: x => x.AreaTrabalhoId,
                        principalSchema: "dbo",
                        principalTable: "AreasTrabalho",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "ListasQuadros",
                schema: "dbo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    QuadroId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Nome = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    Posicao = table.Column<int>(type: "int", nullable: false),
                    Arquivada = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ListasQuadros", x => x.Id);
                    table.UniqueConstraint("AK_ListasQuadros_Id_QuadroId", x => new { x.Id, x.QuadroId });
                    table.CheckConstraint("CK_Listas_Posicao", "Posicao >= 0");
                    table.ForeignKey(
                        name: "FK_ListasQuadros_Quadros_QuadroId",
                        column: x => x.QuadroId,
                        principalSchema: "dbo",
                        principalTable: "Quadros",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "Cards",
                schema: "dbo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    QuadroId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ListaId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ChamadoId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Titulo = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    DescricaoHtml = table.Column<string>(type: "nvarchar(max)", maxLength: 50000, nullable: true),
                    Posicao = table.Column<int>(type: "int", nullable: false),
                    Arquivado = table.Column<bool>(type: "bit", nullable: false),
                    Inicio = table.Column<DateOnly>(type: "date", nullable: true),
                    Prazo = table.Column<DateOnly>(type: "date", nullable: true),
                    MetaConcluida = table.Column<bool>(type: "bit", nullable: false),
                    CapaAnexoId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CriadoEm = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Cards", x => x.Id);
                    table.CheckConstraint("CK_Cards_Datas", "Inicio IS NULL OR Prazo IS NULL OR Inicio <= Prazo");
                    table.CheckConstraint("CK_Cards_Fonte", "(ChamadoId IS NULL AND Titulo IS NOT NULL) OR (ChamadoId IS NOT NULL AND Titulo IS NULL AND DescricaoHtml IS NULL)");
                    table.CheckConstraint("CK_Cards_Posicao", "Posicao >= 0");
                    table.ForeignKey(
                        name: "FK_Cards_AnexosChamados_CapaAnexoId",
                        column: x => x.CapaAnexoId,
                        principalSchema: "dbo",
                        principalTable: "AnexosChamados",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_Cards_Chamados_ChamadoId",
                        column: x => x.ChamadoId,
                        principalSchema: "dbo",
                        principalTable: "Chamados",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_Cards_ListasQuadros_ListaId_QuadroId",
                        columns: x => new { x.ListaId, x.QuadroId },
                        principalSchema: "dbo",
                        principalTable: "ListasQuadros",
                        principalColumns: new[] { "Id", "QuadroId" });
                    table.ForeignKey(
                        name: "FK_Cards_Quadros_QuadroId",
                        column: x => x.QuadroId,
                        principalSchema: "dbo",
                        principalTable: "Quadros",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "ChecklistsCards",
                schema: "dbo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CardId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Titulo = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    Posicao = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ChecklistsCards", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ChecklistsCards_Cards_CardId",
                        column: x => x.CardId,
                        principalSchema: "dbo",
                        principalTable: "Cards",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "ComentariosCards",
                schema: "dbo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CardId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    AutorId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Texto = table.Column<string>(type: "nvarchar(max)", maxLength: 5000, nullable: false),
                    CriadoEm = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ComentariosCards", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ComentariosCards_Cards_CardId",
                        column: x => x.CardId,
                        principalSchema: "dbo",
                        principalTable: "Cards",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_ComentariosCards_Usuarios_AutorId",
                        column: x => x.AutorId,
                        principalSchema: "dbo",
                        principalTable: "Usuarios",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "HistoricoCards",
                schema: "dbo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CardId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UsuarioId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Detalhes = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                    CriadoEm = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_HistoricoCards", x => x.Id);
                    table.ForeignKey(
                        name: "FK_HistoricoCards_Cards_CardId",
                        column: x => x.CardId,
                        principalSchema: "dbo",
                        principalTable: "Cards",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_HistoricoCards_Usuarios_UsuarioId",
                        column: x => x.UsuarioId,
                        principalSchema: "dbo",
                        principalTable: "Usuarios",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "ResponsaveisCards",
                schema: "dbo",
                columns: table => new
                {
                    CardId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UsuarioId = table.Column<Guid>(type: "uniqueidentifier", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ResponsaveisCards", x => new { x.CardId, x.UsuarioId });
                    table.ForeignKey(
                        name: "FK_ResponsaveisCards_Cards_CardId",
                        column: x => x.CardId,
                        principalSchema: "dbo",
                        principalTable: "Cards",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_ResponsaveisCards_Usuarios_UsuarioId",
                        column: x => x.UsuarioId,
                        principalSchema: "dbo",
                        principalTable: "Usuarios",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "ItensChecklist",
                schema: "dbo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ChecklistId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Texto = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                    Concluido = table.Column<bool>(type: "bit", nullable: false),
                    Posicao = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ItensChecklist", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ItensChecklist_ChecklistsCards_ChecklistId",
                        column: x => x.ChecklistId,
                        principalSchema: "dbo",
                        principalTable: "ChecklistsCards",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_AnexosChamados_CardId_EnviadoPorId_EnvioId",
                schema: "dbo",
                table: "AnexosChamados",
                columns: new[] { "CardId", "EnviadoPorId", "EnvioId" },
                unique: true,
                filter: "[CardId] IS NOT NULL AND [EnvioId] IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Anexos_Proprietario",
                schema: "dbo",
                table: "AnexosChamados",
                sql: "(ChamadoId IS NOT NULL AND CardId IS NULL) OR (ChamadoId IS NULL AND CardId IS NOT NULL)");

            migrationBuilder.CreateIndex(
                name: "IX_Cards_CapaAnexoId",
                schema: "dbo",
                table: "Cards",
                column: "CapaAnexoId");

            migrationBuilder.CreateIndex(
                name: "IX_Cards_ChamadoId",
                schema: "dbo",
                table: "Cards",
                column: "ChamadoId");

            migrationBuilder.CreateIndex(
                name: "IX_Cards_ListaId_Arquivado_Posicao",
                schema: "dbo",
                table: "Cards",
                columns: new[] { "ListaId", "Arquivado", "Posicao" });

            migrationBuilder.CreateIndex(
                name: "IX_Cards_ListaId_QuadroId",
                schema: "dbo",
                table: "Cards",
                columns: new[] { "ListaId", "QuadroId" });

            migrationBuilder.CreateIndex(
                name: "IX_Cards_QuadroId_ChamadoId",
                schema: "dbo",
                table: "Cards",
                columns: new[] { "QuadroId", "ChamadoId" },
                unique: true,
                filter: "[ChamadoId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_ChecklistsCards_CardId_Posicao",
                schema: "dbo",
                table: "ChecklistsCards",
                columns: new[] { "CardId", "Posicao" });

            migrationBuilder.CreateIndex(
                name: "IX_ComentariosCards_AutorId",
                schema: "dbo",
                table: "ComentariosCards",
                column: "AutorId");

            migrationBuilder.CreateIndex(
                name: "IX_ComentariosCards_CardId_CriadoEm",
                schema: "dbo",
                table: "ComentariosCards",
                columns: new[] { "CardId", "CriadoEm" });

            migrationBuilder.CreateIndex(
                name: "IX_HistoricoCards_CardId_CriadoEm",
                schema: "dbo",
                table: "HistoricoCards",
                columns: new[] { "CardId", "CriadoEm" });

            migrationBuilder.CreateIndex(
                name: "IX_HistoricoCards_UsuarioId",
                schema: "dbo",
                table: "HistoricoCards",
                column: "UsuarioId");

            migrationBuilder.CreateIndex(
                name: "IX_ItensChecklist_ChecklistId_Posicao",
                schema: "dbo",
                table: "ItensChecklist",
                columns: new[] { "ChecklistId", "Posicao" });

            migrationBuilder.CreateIndex(
                name: "IX_ListasQuadros_QuadroId_Arquivada_Posicao",
                schema: "dbo",
                table: "ListasQuadros",
                columns: new[] { "QuadroId", "Arquivada", "Posicao" });

            migrationBuilder.CreateIndex(
                name: "IX_Quadros_AreaTrabalhoId",
                schema: "dbo",
                table: "Quadros",
                column: "AreaTrabalhoId");

            migrationBuilder.CreateIndex(
                name: "IX_ResponsaveisCards_UsuarioId",
                schema: "dbo",
                table: "ResponsaveisCards",
                column: "UsuarioId");

            migrationBuilder.AddForeignKey(
                name: "FK_AnexosChamados_Cards_CardId",
                schema: "dbo",
                table: "AnexosChamados",
                column: "CardId",
                principalSchema: "dbo",
                principalTable: "Cards",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_AnexosChamados_Cards_CardId",
                schema: "dbo",
                table: "AnexosChamados");

            migrationBuilder.DropTable(
                name: "ComentariosCards",
                schema: "dbo");

            migrationBuilder.DropTable(
                name: "HistoricoCards",
                schema: "dbo");

            migrationBuilder.DropTable(
                name: "ItensChecklist",
                schema: "dbo");

            migrationBuilder.DropTable(
                name: "ResponsaveisCards",
                schema: "dbo");

            migrationBuilder.DropTable(
                name: "ChecklistsCards",
                schema: "dbo");

            migrationBuilder.DropTable(
                name: "Cards",
                schema: "dbo");

            migrationBuilder.DropTable(
                name: "ListasQuadros",
                schema: "dbo");

            migrationBuilder.DropTable(
                name: "Quadros",
                schema: "dbo");

            migrationBuilder.DropIndex(
                name: "IX_AnexosChamados_CardId_EnviadoPorId_EnvioId",
                schema: "dbo",
                table: "AnexosChamados");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Anexos_Proprietario",
                schema: "dbo",
                table: "AnexosChamados");

            migrationBuilder.DropColumn(
                name: "DescricaoHtml",
                schema: "dbo",
                table: "Chamados");

            migrationBuilder.DropColumn(
                name: "CardId",
                schema: "dbo",
                table: "AnexosChamados");

            migrationBuilder.AlterColumn<Guid>(
                name: "ChamadoId",
                schema: "dbo",
                table: "AnexosChamados",
                type: "uniqueidentifier",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier",
                oldNullable: true);
        }
    }
}
