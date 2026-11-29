param([string]$Server = '.\SQLEXPRESS')
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
$project = Join-Path $repo 'src/Grav8Workflow'
$previousEnvironment = $env:DOTNET_ENVIRONMENT
$env:DOTNET_ENVIRONMENT = 'Development'
Push-Location $repo
try {
    Get-Command sqlcmd -ErrorAction Stop | Out-Null
    dotnet tool restore
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao restaurar dotnet-ef.' }
    # Passa a mesma conexão para migrations e configuração local da API.
    $connection = "Server=$Server;Database=Grav8Workflow_Development;Integrated Security=True;TrustServerCertificate=True;Connect Timeout=3"
    dotnet user-secrets set 'ConnectionStrings:Workflow' $connection --project $project
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao configurar a conexão local.' }
    dotnet ef database update --project $project --configuration Release
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao aplicar migrations.' }
    $localName = [Environment]::UserName.Replace("'", "''")
    $localEmail = ([Environment]::UserName + '@development.invalid').Replace("'", "''")
    $sql = @"
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
BEGIN TRANSACTION;
DECLARE @usuario uniqueidentifier, @area uniqueidentifier = 'c4616a49-f18a-40b2-ac18-3f648ebd7283';
SELECT @usuario = Id FROM dbo.Usuarios WITH (UPDLOCK, HOLDLOCK) WHERE Email = N'$localEmail';
IF @usuario IS NULL
BEGIN
  SET @usuario = NEWID();
  INSERT dbo.Usuarios (Id, Nome, Email) VALUES (@usuario, N'$localName', N'$localEmail');
END;
IF NOT EXISTS (SELECT 1 FROM dbo.AreasTrabalho WITH (UPDLOCK, HOLDLOCK) WHERE Id = @area)
  INSERT dbo.AreasTrabalho (Id, Nome) VALUES (@area, N'Geral');
IF NOT EXISTS (SELECT 1 FROM dbo.MembrosAreas WITH (UPDLOCK, HOLDLOCK) WHERE AreaTrabalhoId = @area AND UsuarioId = @usuario)
  INSERT dbo.MembrosAreas (AreaTrabalhoId, UsuarioId, PodeConsultarChamados, PodeCriarChamados) VALUES (@area, @usuario, 1, 1);
COMMIT;
SELECT CONVERT(varchar(36), @usuario);
"@
    $result = & sqlcmd -S $Server -d Grav8Workflow_Development -E -C -b -h -1 -W -Q $sql
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar usuário e área locais.' }
    $userId = ($result | Where-Object { $_ -match '^[0-9a-fA-F-]{36}$' } | Select-Object -First 1).Trim()
    if (!$userId) { throw 'Identificador local não encontrado.' }
    dotnet user-secrets set 'DevelopmentAccess:UsuarioId' $userId --project $project
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao configurar identidade local.' }
    Write-Output 'Acesso local de desenvolvimento configurado para a área Geral. Reinicie a API.'
} finally { $env:DOTNET_ENVIRONMENT = $previousEnvironment; Pop-Location }
