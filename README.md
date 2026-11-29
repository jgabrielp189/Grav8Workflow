# Grav8Workflow

Base executável do sistema interno de chamados e organização Kanban. Nesta fase, o desenvolvimento permanece na `main`, conforme autorizado. O AGENTS.md existente foi preservado.

## Estrutura

```text
Grav8Workflow.sln
frontend/                         React + TypeScript + Vite
src/Grav8Workflow/
  Program.cs                      Pipeline HTTP e saúde
  Infrastructure/Persistence/     WorkflowDbContext compartilhado
  Modules/
    Identidade/
    AreasDeTrabalho/
    Chamados/
    Quadros/
    Anexos/
  appsettings*.json                Configuração por ambiente
docs/                             Decisões e validação
```

Os módulos possuem documentação de responsabilidade, sem classes vazias. Endpoints, entidades e serviços serão adicionados quando houver comportamento real. Não há entidades nem migration inicial artificial: a primeira alteração de esquema deverá incluir migration e snapshot versionados. Não usamos `EnsureCreated` nem executamos migrations automaticamente ao iniciar.

## Pré-requisitos e versões

- .NET / ASP.NET Core 10 LTS (`net10.0`), EF Core SQL Server e Design **10.0.15**.
- SDK mínimo **10.0.100**; `global.json` permite SDKs estáveis posteriores. Verificado com **11.0.100** e runtime **10.0.15**.
- Node.js **24 LTS**, verificado com **24.22.3**; npm verificado com **12.2.3**.
- React e React DOM **19.3.1**; TypeScript **7.0.2**; Vite **8.4.0**; plugin React **6.3.0**.
- Tipos React **19.3.3** e React DOM **19.3.0**.

Versões diretas fixadas nos manifests; dependências transitivas registradas em `package-lock.json` e `packages.lock.json`. .NET 10 foi escolhido pela janela LTS: [ciclo oficial](https://github.com/dotnet/core/blob/main/release-notes/10.0/README.md). A integração segue o [Vite](https://vite.dev/guide/) e usa versões estáveis publicadas no registro npm.

## Executar localmente

Na raiz, em um terminal:

```powershell
dotnet restore
dotnet build --no-restore
dotnet run --project src/Grav8Workflow
```

Em outro terminal:

```powershell
cd frontend
npm ci
npm run dev
```

Abra [a interface local](http://127.0.0.1:5173). O Vite encaminha `/api` para `http://localhost:5080`, sem CORS adicional. Sua porta está fixa; se necessário, altere o proxy junto com `launchSettings.json`. Para testar em outro dispositivo, exponha o Vite com `npm run dev -- --host 0.0.0.0` apenas em uma rede de desenvolvimento confiável e use o IP do computador; a API continua acessível pelo proxy.

O SQL Server é opcional para iniciar esta estrutura. A configuração de desenvolvimento usa autenticação integrada, banco `Grav8Workflow_Development` e nenhuma senha. Para substituir a conexão, use user secrets:

```powershell
dotnet user-secrets set "ConnectionStrings:Workflow" "Server=localhost;Database=Grav8Workflow_Development;Integrated Security=True;TrustServerCertificate=True;Connect Timeout=3" --project src/Grav8Workflow
```

Não copie credenciais para arquivos versionados. Em homologação (`Staging`) e produção (`Production`), configure `ConnectionStrings__Workflow`, `AllowedHosts` e os endereços HTTPS via ambiente/infraestrutura. A conexão base é vazia, para impedir uso acidental do banco de desenvolvimento. `TrustServerCertificate=True` é somente para desenvolvimento; use certificado válido na publicação. Cada ambiente deverá ter banco e armazenamento privados próprios. Caminhos de armazenamento serão configurados quando o módulo de anexos for implementado; arquivos privados nunca devem ficar em `wwwroot`.

Saúde:

- `GET /api/health`: vida da API, HTTP 200, independente do banco.
- `GET /api/health/database`: conectividade SQL, HTTP 200 ou 503, sem expor credenciais ou exceções. Não garante que o esquema esteja atualizado.
- Endpoints `/api` desconhecidos retornam 404, sem entregar HTML da interface.

## Publicação no mesmo endereço

Encerre o Vite antes da publicação no Windows, para liberar arquivos nativos de `node_modules`.

```powershell
dotnet publish src/Grav8Workflow -c Release -o artifacts/publish
cd artifacts/publish
$env:ASPNETCORE_ENVIRONMENT = "Production"
$env:AllowedHosts = "workflow.sua-empresa.example"
# Configure conexão e binding/certificado HTTPS fora do repositório.
dotnet Grav8Workflow.dll
```

`dotnet publish` executa `npm ci` e `npm run build`, incluindo o `dist` em `wwwroot`. Node/npm são necessários para compilar e publicar, mas não para executar o resultado. O ASP.NET Core entrega arquivos estáticos e fallback da SPA. HTTPS e HSTS são habilitados fora de Development; certificados, endereço público e eventual proxy reverso devem ser configurados na infraestrutura escolhida. Não habilitamos confiança indiscriminada em cabeçalhos encaminhados.

## Escopo e pendências

A interface possui navegação, estados vazios, serviços em carregamento, sucesso, erro e botão de nova verificação. Não há dados simulados nem operações de negócio. A interface inicial e os endpoints de saúde são públicos; autenticação, autorização, CRUDs, comentários, histórico, uploads e Kanban interativo ainda não foram implementados.

Continuam pendentes: matriz de permissões, relação coluna/status, limites e retenção dos anexos, infraestrutura e necessidade de acesso externo. A numeração única concorrente, a ordenação persistente e o tratamento transacional serão implementados com os respectivos módulos. Consulte [as verificações realizadas](docs/VALIDACAO.md).
