param([string]$Server = '.\SQLEXPRESS')
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
$project = Join-Path $repo 'src/Grav8Workflow'
$previousEnvironment = $env:DOTNET_ENVIRONMENT
$env:DOTNET_ENVIRONMENT = 'Development'
Push-Location $repo
try {
 dotnet tool restore
 if ($LASTEXITCODE -ne 0) { throw 'Falha ao restaurar dotnet-ef.' }
 $connection = "Server=$Server;Database=Grav8Workflow_Development;Integrated Security=True;TrustServerCertificate=True;Connect Timeout=3"
 dotnet user-secrets set 'ConnectionStrings:Workflow' $connection --project $project
 if ($LASTEXITCODE -ne 0) { throw 'Falha ao configurar conexão.' }
 dotnet ef database update --project $project --configuration Release
 if ($LASTEXITCODE -ne 0) { throw 'Falha ao aplicar migrations.' }
 Write-Output 'Banco preparado. Configure os administradores por User Secrets e inicie a aplicação. Não existe mais acesso automático de desenvolvimento.'
} finally { $env:DOTNET_ENVIRONMENT=$previousEnvironment; Pop-Location }
