using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Grav8Workflow.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class InicializarIdentidadeLegada : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("UPDATE dbo.Usuarios SET UserName = CONCAT('legacy_', REPLACE(CONVERT(varchar(36),Id),'-','')), NormalizedUserName = UPPER(CONCAT('legacy_', REPLACE(CONVERT(varchar(36),Id),'-',''))), NormalizedEmail=UPPER(NULLIF(LTRIM(RTRIM(Email)),'')), SecurityStamp=CONVERT(varchar(36),NEWID()), ConcurrencyStamp=CONVERT(varchar(36),NEWID()), LockoutEnabled=1 WHERE UserName IS NULL;");

        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {

        }
    }
}

