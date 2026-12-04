using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.RegularExpressions;
using System.Diagnostics;
using Grav8Workflow.Infrastructure.Persistence;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Grav8Workflow.Infrastructure.Hospedagem;

// Comandos explícitos de administração, sem iniciar HTTP e sem migrations no startup normal.
public static class ComandosHospedagem
{
    public static bool Reconhece(string argumento) => argumento is "--init-secrets" or "--init-database" or "--migrate";

    public static async Task<bool> Executar(string? comando, IConfiguration config)
    {
        if (comando == null) return false;
        try
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromMinutes(5));
            switch (comando)
            {
                case "--init-secrets": PrepararSegredos(config); break;
                case "--init-database": await InicializarBanco(config, timeout.Token); break;
                case "--migrate":
                    var connection = config.GetConnectionString("Workflow") ?? throw new InvalidOperationException("Conexão de migrations não configurada.");
                    await using (var db = new WorkflowDbContext(new DbContextOptionsBuilder<WorkflowDbContext>()
                        .UseSqlServer(connection, o => o.CommandTimeout(120)).Options))
                        await db.Database.MigrateAsync(timeout.Token);
                    Console.WriteLine("Migrations aplicadas.");
                    break;
            }
        }
        catch (Exception e)
        {
            // Não imprimir configuração, SQL de criação de logins, senhas ou connection strings.
            var detalhe = comando == "--init-secrets" && e is InvalidOperationException
                ? e.Message : "Confira configuração, permissões e logs privados do servidor.";
            Console.Error.WriteLine($"Comando de hospedagem falhou ({e.GetType().Name}{(e is SqlException sql ? $", SQL {sql.Number}" : "")}). {detalhe}");
            Environment.ExitCode = 1;
        }
        return true;
    }

    private static string Senha() => "Aa1_" + Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();

    private static void PrepararSegredos(IConfiguration config)
    {
        var diretorio = Path.GetFullPath(config["Bootstrap:Diretorio"] ?? "/bootstrap");
        Directory.CreateDirectory(diretorio);
        if (Directory.EnumerateFileSystemEntries(diretorio).Any())
            throw new InvalidOperationException("Diretório não vazio. Segredos existentes nunca são sobrescritos.");
        if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(diretorio, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        var login = config["Bootstrap:Login"] ?? "admin";
        if (!Regex.IsMatch(login, "^[A-Za-z0-9._-]{3,64}$")) throw new InvalidOperationException("Login de administrador inválido.");
        var sa = Senha(); var app = Senha(); var migrations = Senha(); var certificadoSenha = Senha();
        string Conexao(string usuario, string senha, string banco) => new SqlConnectionStringBuilder
        {
            DataSource = "sql", InitialCatalog = banco, UserID = usuario, Password = senha,
            Encrypt = true, TrustServerCertificate = true, ConnectTimeout = 15, MaxPoolSize = 50
        }.ConnectionString;
        var arquivos = new Dictionary<string, string>
        {
            ["sql_sa_password"] = sa, ["sql_app_password"] = app, ["sql_migration_password"] = migrations,
            ["master_connection"] = Conexao("sa", sa, "master"),
            ["app_connection"] = Conexao("grav8_app", app, "Grav8Workflow"),
            ["migration_connection"] = Conexao("grav8_migrations", migrations, "Grav8Workflow"),
            ["identity_password"] = certificadoSenha, ["admin_login"] = login, ["admin_password"] = Senha()
        };
        using var rsa = RSA.Create(3072);
        var request = new CertificateRequest("CN=Grav8Workflow Identity", rsa, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        request.CertificateExtensions.Add(new X509KeyUsageExtension(X509KeyUsageFlags.DigitalSignature | X509KeyUsageFlags.KeyEncipherment, critical: true));
        using var certificado = request.CreateSelfSigned(DateTimeOffset.UtcNow.AddMinutes(-5), DateTimeOffset.UtcNow.AddYears(1));
        foreach (var (nome, valor) in arquivos) Gravar(Path.Combine(diretorio, nome), Encoding.UTF8.GetBytes(valor));
        Gravar(Path.Combine(diretorio, "identity.pfx"), certificado.ExportPkcs12(
            new PbeParameters(PbeEncryptionAlgorithm.Aes256Cbc, HashAlgorithmName.SHA256, 100000), certificadoSenha));
        Console.WriteLine("Segredos e certificado privado gerados. Consulte admin_login/admin_password em terminal privado e altere a senha inicial após entrar. Faça backup seguro; o certificado vence em um ano.");
    }

    private static void Gravar(string caminho, byte[] conteudo)
    {
        var options = new FileStreamOptions { Mode = FileMode.CreateNew, Access = FileAccess.Write, Share = FileShare.None };
        if (!OperatingSystem.IsWindows()) options.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;
        using var file = new FileStream(caminho, options);
        file.Write(conteudo);
        file.Flush();
        if (!OperatingSystem.IsWindows())
        {
            // Compose local monta arquivos preservando o dono; uid/mode de secrets não o substituem.
            var start = new ProcessStartInfo("/usr/bin/chown") { UseShellExecute = false };
            start.ArgumentList.Add(Path.GetFileName(caminho) == "sql_sa_password" ? "10001:0" : "1654:1654");
            start.ArgumentList.Add(caminho);
            using var process = Process.Start(start) ?? throw new IOException("Não foi possível proteger o segredo.");
            process.WaitForExit();
            if (process.ExitCode != 0) throw new IOException("Não foi possível definir o proprietário do segredo.");
        }
    }

    private static async Task InicializarBanco(IConfiguration config, CancellationToken token)
    {
        var app = config["Sql:SenhaAplicacao"] ?? "";
        var migrations = config["Sql:SenhaMigracoes"] ?? "";
        // Apenas formato gerado pelo bootstrap: não aceita aspas, espaços ou metacaracteres SQL.
        foreach (var senha in new[] { app, migrations })
            if (!Regex.IsMatch(senha, "^[A-Za-z0-9_-]{32,128}$")) throw new InvalidOperationException("Senha SQL fora do formato de bootstrap.");
        await using var connection = new SqlConnection(config.GetConnectionString("Master") ?? throw new InvalidOperationException("Conexão master não configurada."));
        await connection.OpenAsync(token);
        async Task ExecutarSql(string sql)
        {
            using var cmd = new SqlCommand(sql, connection) { CommandTimeout = 120 };
            await cmd.ExecuteNonQueryAsync(token);
        }
        await ExecutarSql("IF DB_ID(N'Grav8Workflow') IS NULL CREATE DATABASE [Grav8Workflow];");
        await ExecutarSql($"IF SUSER_ID(N'grav8_app') IS NULL CREATE LOGIN [grav8_app] WITH PASSWORD=N'{app}', CHECK_POLICY=ON, CHECK_EXPIRATION=OFF;");
        await ExecutarSql($"IF SUSER_ID(N'grav8_migrations') IS NULL CREATE LOGIN [grav8_migrations] WITH PASSWORD=N'{migrations}', CHECK_POLICY=ON, CHECK_EXPIRATION=OFF;");
        await connection.ChangeDatabaseAsync("Grav8Workflow", token);
        await ExecutarSql("""
            IF USER_ID(N'grav8_app') IS NULL CREATE USER [grav8_app] FOR LOGIN [grav8_app];
            IF USER_ID(N'grav8_migrations') IS NULL CREATE USER [grav8_migrations] FOR LOGIN [grav8_migrations];
            IF IS_ROLEMEMBER(N'db_datareader', N'grav8_app') = 0 ALTER ROLE [db_datareader] ADD MEMBER [grav8_app];
            IF IS_ROLEMEMBER(N'db_datawriter', N'grav8_app') = 0 ALTER ROLE [db_datawriter] ADD MEMBER [grav8_app];
            IF IS_ROLEMEMBER(N'db_owner', N'grav8_migrations') = 0 ALTER ROLE [db_owner] ADD MEMBER [grav8_migrations];
            """);
        Console.WriteLine("Banco e usuários SQL preparados. Aplicação sem db_owner; migrations com usuário separado. Senhas existentes não foram alteradas.");
    }
}
