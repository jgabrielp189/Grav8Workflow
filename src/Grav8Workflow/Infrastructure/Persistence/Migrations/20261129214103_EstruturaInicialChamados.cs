using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Grav8Workflow.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class EstruturaInicialChamados : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.EnsureSchema(
                name: "dbo");

            migrationBuilder.CreateSequence(
                name: "NumerosChamados",
                schema: "dbo");

            migrationBuilder.CreateTable(
                name: "AreasTrabalho",
                schema: "dbo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false, defaultValueSql: "NEWSEQUENTIALID()"),
                    Nome = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    Ativa = table.Column<bool>(type: "bit", nullable: false, defaultValue: true),
                    CriadaEm = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false, defaultValueSql: "SYSUTCDATETIME()"),
                    Versao = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AreasTrabalho", x => x.Id);
                    table.CheckConstraint("CK_AreasTrabalho_Nome", "LEN(LTRIM(RTRIM([Nome]))) > 0");
                });

            migrationBuilder.CreateTable(
                name: "Usuarios",
                schema: "dbo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false, defaultValueSql: "NEWSEQUENTIALID()"),
                    Nome = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    Email = table.Column<string>(type: "nvarchar(254)", maxLength: 254, nullable: false),
                    Ativo = table.Column<bool>(type: "bit", nullable: false, defaultValue: true),
                    CriadoEm = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false, defaultValueSql: "SYSUTCDATETIME()"),
                    Versao = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Usuarios", x => x.Id);
                    table.CheckConstraint("CK_Usuarios_Email", "LEN(LTRIM(RTRIM([Email]))) > 0");
                    table.CheckConstraint("CK_Usuarios_Nome", "LEN(LTRIM(RTRIM([Nome]))) > 0");
                });

            migrationBuilder.CreateTable(
                name: "Chamados",
                schema: "dbo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false, defaultValueSql: "NEWSEQUENTIALID()"),
                    Numero = table.Column<long>(type: "bigint", nullable: false, defaultValueSql: "NEXT VALUE FOR [dbo].[NumerosChamados]"),
                    AreaTrabalhoId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Titulo = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Descricao = table.Column<string>(type: "nvarchar(max)", maxLength: 10000, nullable: false),
                    Status = table.Column<int>(type: "int", nullable: false, defaultValue: 1),
                    Prioridade = table.Column<int>(type: "int", nullable: false, defaultValue: 2),
                    CriadoPorId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ResponsavelId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CriadoEm = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false, defaultValueSql: "SYSUTCDATETIME()"),
                    AtualizadoEm = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    Versao = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Chamados", x => x.Id);
                    table.CheckConstraint("CK_Chamados_Datas", "[AtualizadoEm] IS NULL OR [AtualizadoEm] >= [CriadoEm]");
                    table.CheckConstraint("CK_Chamados_Descricao", "LEN(LTRIM(RTRIM([Descricao]))) > 0 AND DATALENGTH([Descricao]) <= 20000");
                    table.CheckConstraint("CK_Chamados_Numero", "[Numero] > 0");
                    table.CheckConstraint("CK_Chamados_Prioridade", "[Prioridade] IN (1, 2, 3, 4)");
                    table.CheckConstraint("CK_Chamados_Status", "[Status] IN (1, 2, 3, 4)");
                    table.CheckConstraint("CK_Chamados_Titulo", "LEN(LTRIM(RTRIM([Titulo]))) > 0");
                    table.ForeignKey(
                        name: "FK_Chamados_AreasTrabalho_AreaTrabalhoId",
                        column: x => x.AreaTrabalhoId,
                        principalSchema: "dbo",
                        principalTable: "AreasTrabalho",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_Chamados_Usuarios_CriadoPorId",
                        column: x => x.CriadoPorId,
                        principalSchema: "dbo",
                        principalTable: "Usuarios",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_Chamados_Usuarios_ResponsavelId",
                        column: x => x.ResponsavelId,
                        principalSchema: "dbo",
                        principalTable: "Usuarios",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "AnexosChamados",
                schema: "dbo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false, defaultValueSql: "NEWSEQUENTIALID()"),
                    ChamadoId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EnviadoPorId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    NomeOriginal = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: false),
                    ChaveArmazenamento = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    ContentType = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Tipo = table.Column<int>(type: "int", nullable: false),
                    TamanhoBytes = table.Column<long>(type: "bigint", nullable: false),
                    Estado = table.Column<int>(type: "int", nullable: false, defaultValue: 1),
                    CriadoEm = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false, defaultValueSql: "SYSUTCDATETIME()"),
                    DisponivelEm = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    Versao = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AnexosChamados", x => x.Id);
                    table.CheckConstraint("CK_AnexosChamados_Chave", "LEN(LTRIM(RTRIM([ChaveArmazenamento]))) > 0");
                    table.CheckConstraint("CK_AnexosChamados_Disponibilidade", "([Estado] = 2 AND [DisponivelEm] IS NOT NULL AND [DisponivelEm] >= [CriadoEm]) OR ([Estado] <> 2 AND [DisponivelEm] IS NULL)");
                    table.CheckConstraint("CK_AnexosChamados_Estado", "[Estado] IN (1, 2, 3)");
                    table.CheckConstraint("CK_AnexosChamados_Nome", "LEN(LTRIM(RTRIM([NomeOriginal]))) > 0");
                    table.CheckConstraint("CK_AnexosChamados_Tamanho", "[TamanhoBytes] > 0");
                    table.CheckConstraint("CK_AnexosChamados_Tipo", "([Tipo] = 1 AND [ContentType] LIKE 'image/%') OR ([Tipo] = 2 AND [ContentType] LIKE 'video/%')");
                    table.ForeignKey(
                        name: "FK_AnexosChamados_Chamados_ChamadoId",
                        column: x => x.ChamadoId,
                        principalSchema: "dbo",
                        principalTable: "Chamados",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_AnexosChamados_Usuarios_EnviadoPorId",
                        column: x => x.EnviadoPorId,
                        principalSchema: "dbo",
                        principalTable: "Usuarios",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "ComentariosChamados",
                schema: "dbo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false, defaultValueSql: "NEWSEQUENTIALID()"),
                    ChamadoId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    AutorId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Texto = table.Column<string>(type: "nvarchar(max)", maxLength: 5000, nullable: false),
                    CriadoEm = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false, defaultValueSql: "SYSUTCDATETIME()"),
                    EditadoEm = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    Versao = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ComentariosChamados", x => x.Id);
                    table.CheckConstraint("CK_ComentariosChamados_Datas", "[EditadoEm] IS NULL OR [EditadoEm] >= [CriadoEm]");
                    table.CheckConstraint("CK_ComentariosChamados_Texto", "LEN(LTRIM(RTRIM([Texto]))) > 0 AND DATALENGTH([Texto]) <= 10000");
                    table.ForeignKey(
                        name: "FK_ComentariosChamados_Chamados_ChamadoId",
                        column: x => x.ChamadoId,
                        principalSchema: "dbo",
                        principalTable: "Chamados",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_ComentariosChamados_Usuarios_AutorId",
                        column: x => x.AutorId,
                        principalSchema: "dbo",
                        principalTable: "Usuarios",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "HistoricoChamados",
                schema: "dbo",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false, defaultValueSql: "NEWSEQUENTIALID()"),
                    ChamadoId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UsuarioId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Tipo = table.Column<int>(type: "int", nullable: false),
                    Detalhes = table.Column<string>(type: "nvarchar(max)", maxLength: 10000, nullable: false),
                    StatusAnterior = table.Column<int>(type: "int", nullable: true),
                    StatusNovo = table.Column<int>(type: "int", nullable: true),
                    CriadoEm = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false, defaultValueSql: "SYSUTCDATETIME()")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_HistoricoChamados", x => x.Id);
                    table.CheckConstraint("CK_HistoricoChamados_AlteracaoStatus", "[Tipo] <> 3 OR ([StatusAnterior] IS NOT NULL AND [StatusNovo] IS NOT NULL AND [StatusAnterior] <> [StatusNovo])");
                    table.CheckConstraint("CK_HistoricoChamados_Detalhes", "LEN(LTRIM(RTRIM([Detalhes]))) > 0 AND DATALENGTH([Detalhes]) <= 20000");
                    table.CheckConstraint("CK_HistoricoChamados_StatusAnterior", "[StatusAnterior] IS NULL OR [StatusAnterior] IN (1, 2, 3, 4)");
                    table.CheckConstraint("CK_HistoricoChamados_StatusNovo", "[StatusNovo] IS NULL OR [StatusNovo] IN (1, 2, 3, 4)");
                    table.CheckConstraint("CK_HistoricoChamados_Tipo", "[Tipo] IN (1, 2, 3, 4)");
                    table.ForeignKey(
                        name: "FK_HistoricoChamados_Chamados_ChamadoId",
                        column: x => x.ChamadoId,
                        principalSchema: "dbo",
                        principalTable: "Chamados",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_HistoricoChamados_Usuarios_UsuarioId",
                        column: x => x.UsuarioId,
                        principalSchema: "dbo",
                        principalTable: "Usuarios",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_AnexosChamados_ChamadoId_Estado_CriadoEm",
                schema: "dbo",
                table: "AnexosChamados",
                columns: new[] { "ChamadoId", "Estado", "CriadoEm" });

            migrationBuilder.CreateIndex(
                name: "IX_AnexosChamados_ChaveArmazenamento",
                schema: "dbo",
                table: "AnexosChamados",
                column: "ChaveArmazenamento",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_AnexosChamados_EnviadoPorId",
                schema: "dbo",
                table: "AnexosChamados",
                column: "EnviadoPorId");

            migrationBuilder.CreateIndex(
                name: "IX_Chamados_AreaTrabalhoId_Status_CriadoEm",
                schema: "dbo",
                table: "Chamados",
                columns: new[] { "AreaTrabalhoId", "Status", "CriadoEm" });

            migrationBuilder.CreateIndex(
                name: "IX_Chamados_CriadoPorId",
                schema: "dbo",
                table: "Chamados",
                column: "CriadoPorId");

            migrationBuilder.CreateIndex(
                name: "IX_Chamados_Numero",
                schema: "dbo",
                table: "Chamados",
                column: "Numero",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Chamados_ResponsavelId_Status",
                schema: "dbo",
                table: "Chamados",
                columns: new[] { "ResponsavelId", "Status" });

            migrationBuilder.CreateIndex(
                name: "IX_ComentariosChamados_AutorId",
                schema: "dbo",
                table: "ComentariosChamados",
                column: "AutorId");

            migrationBuilder.CreateIndex(
                name: "IX_ComentariosChamados_ChamadoId_CriadoEm",
                schema: "dbo",
                table: "ComentariosChamados",
                columns: new[] { "ChamadoId", "CriadoEm" });

            migrationBuilder.CreateIndex(
                name: "IX_HistoricoChamados_ChamadoId_CriadoEm",
                schema: "dbo",
                table: "HistoricoChamados",
                columns: new[] { "ChamadoId", "CriadoEm" });

            migrationBuilder.CreateIndex(
                name: "IX_HistoricoChamados_UsuarioId",
                schema: "dbo",
                table: "HistoricoChamados",
                column: "UsuarioId");

            migrationBuilder.CreateIndex(
                name: "IX_Usuarios_Email",
                schema: "dbo",
                table: "Usuarios",
                column: "Email",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "AnexosChamados",
                schema: "dbo");

            migrationBuilder.DropTable(
                name: "ComentariosChamados",
                schema: "dbo");

            migrationBuilder.DropTable(
                name: "HistoricoChamados",
                schema: "dbo");

            migrationBuilder.DropTable(
                name: "Chamados",
                schema: "dbo");

            migrationBuilder.DropTable(
                name: "AreasTrabalho",
                schema: "dbo");

            migrationBuilder.DropTable(
                name: "Usuarios",
                schema: "dbo");

            migrationBuilder.DropSequence(
                name: "NumerosChamados",
                schema: "dbo");
        }
    }
}
