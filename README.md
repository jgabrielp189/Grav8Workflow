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
tests/Grav8Workflow.PersistenceChecks/  Verificações contra SQL Server real
```

Os módulos possuem documentação de responsabilidade. A persistência inicial de chamados, comentários, histórico e metadados de anexos já está implementada, com referências mínimas a usuários e áreas. Migration e snapshot estão em `Infrastructure/Persistence/Migrations`. Não usamos `EnsureCreated` nem executamos migrations automaticamente ao iniciar. Consulte [o modelo do banco](docs/BANCO-DE-DADOS.md).

## Pré-requisitos e versões

- .NET / ASP.NET Core 10 LTS (`net10.0`), EF Core SQL Server, Design e ASP.NET Core SpaProxy **10.0.15**.
- SDK mínimo **10.0.100**; `global.json` permite SDKs estáveis posteriores. Verificado com **11.0.100** e runtime **10.0.15**.
- Node.js **24 LTS**, verificado com **24.22.3**; npm verificado com **12.2.3**.
- React e React DOM **19.3.1**; TypeScript **7.0.2**; Vite **8.4.0**; plugin React **6.3.0**.
- Tipos React **19.3.3** e React DOM **19.3.0**.
- Ferramenta local dotnet-ef **10.0.15** (`dotnet tool restore`).

Versões diretas fixadas nos manifests; dependências transitivas registradas em `package-lock.json` e `packages.lock.json`. .NET 10 foi escolhido pela janela LTS: [ciclo oficial](https://github.com/dotnet/core/blob/main/release-notes/10.0/README.md). A integração segue o [Vite](https://vite.dev/guide/) e usa versões estáveis publicadas no registro npm.

## Executar localmente

No Visual Studio, abra `Grav8Workflow.sln`, defina Grav8Workflow como projeto de inicialização, selecione o perfil **http** e pressione **F5** ou **Ctrl+F5**. O navegador abre a API, que inicia o Vite automaticamente e redireciona para a interface quando ela estiver pronta. Não é necessário um segundo terminal. Na primeira compilação Debug, as dependências do frontend são instaladas se ainda não existirem. Node.js 24 LTS e npm devem estar no PATH; reinicie o Visual Studio após instalá-los. Essa integração usa o [SpaProxy oficial do ASP.NET Core](https://learn.microsoft.com/aspnet/core/client-side/spa/intro?view=aspnetcore-10.0).

Na raiz, em um terminal:

```powershell
dotnet restore
dotnet build --no-restore
dotnet run --project src/Grav8Workflow
```

O perfil usado por `dotnet run` também inicia o Vite automaticamente. No terminal, abra [http://localhost:5080](http://localhost:5080) manualmente; a abertura automática do navegador é feita pelo Visual Studio.

Para executar o Vite manualmente, se desejar:

```powershell
cd frontend
npm ci
npm run dev
```

Abra [a interface local](http://127.0.0.1:5173). O Vite encaminha `/api` para `http://localhost:5080`, sem CORS adicional. Sua porta está fixa; se necessário, altere o proxy junto com `launchSettings.json`. Para testar em outro dispositivo, exponha o Vite com `npm run dev -- --host 0.0.0.0` apenas em uma rede de desenvolvimento confiável e use o IP do computador; a API continua acessível pelo proxy.

### Preparar o acesso local aos chamados

Na raiz, execute uma vez (SQL Server Express e `sqlcmd` necessários):

```powershell
./scripts/Initialize-Development.ps1
```

O script aplica migrations, prepara a área **Geral**, um cadastro local vinculado ao nome do usuário do Windows e sua permissão de consulta/criação, e salva o identificador em user secrets. Não cria chamados de exemplo. Nesta máquina já foi executado; basta reiniciar a API no Visual Studio e abrir **Chamados**.

Enquanto o login definitivo não existe, o acesso local usa esse identificador exclusivamente em **Development**, em conexões loopback, sem aceitar usuário informado pelo navegador. Todos os navegadores locais usam essa mesma identidade de desenvolvimento; isso não é login multiusuário. Em Staging/Production esse mecanismo não autentica e os endpoints de chamados retornam 401 até existir um provedor de autenticação real. Não publique essa ponte de desenvolvimento. O proxy Vite padrão deve ficar restrito ao computador local; não use o comando `--host 0.0.0.0` para disponibilizar chamados pela rede com essa identidade. As origens autorizadas para a ponte estão em `DevelopmentAccess:AllowedOrigins`.

### Listar, buscar e criar chamados

- A aba Chamados lista todos os status das áreas em que o usuário possui permissão de consulta, mais recentes primeiro, em páginas de 50 registros.
- Busca por número (também com `#`), título, descrição, área ou responsável, até 200 caracteres. Limpar a busca volta à listagem geral.
- Novo chamado abre formulário com título, descrição, área, prioridade e responsável opcional. Número e status inicial Aberto são determinados no backend. Criação e histórico são confirmados na mesma transação.
- API protegida: `GET /api/chamados?busca=texto&pagina=1`, `GET /api/chamados/opcoes` e `POST /api/chamados`.
- `MembrosAreas` separa permissões de consulta/criação por área. Sem vínculo não há acesso. Responsável deve estar ativo e ter acesso à área. A gestão dessas permissões pela interface ainda não está implementada.
- A interface mostra carregamento, vazio, nenhum resultado, erro e sucesso real. SQL indisponível retorna 503; falta de identidade retorna 401; criação em área sem acesso retorna 403. Fotos e vídeos ainda não são enviados pelo formulário.

O SQL Server é opcional para iniciar a API, mas obrigatório para persistir chamados. O banco `Grav8Workflow_Development` foi criado na instância local `.\SQLEXPRESS`, com autenticação integrada e nenhuma senha no repositório. Para criar ou atualizar o banco em outra máquina:

```powershell
dotnet tool restore
dotnet ef database update --project src/Grav8Workflow --configuration Release
```

O comando usa Development por padrão quando nenhum ambiente estiver definido; em outros ambientes, configure a conexão explicitamente. Para substituir a conexão de desenvolvimento, use user secrets:

```powershell
dotnet user-secrets set "ConnectionStrings:Workflow" "Server=.\SQLEXPRESS;Database=Grav8Workflow_Development;Integrated Security=True;TrustServerCertificate=True;Connect Timeout=3" --project src/Grav8Workflow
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

A interface possui navegação, temas claro/escuro e listagem, busca e criação de chamados com persistência real. A interface inicial e os endpoints de saúde são públicos; dados de chamados exigem identidade e permissão por área. O histórico de criação é registrado automaticamente. Login definitivo, gestão de usuários/permissões, edição/exclusão, comentários pela API/interface, consulta do histórico, uploads e Kanban interativo permanecem pendentes.

Continuam pendentes: matriz de permissões, relação coluna/status, limites e retenção dos anexos, infraestrutura e necessidade de acesso externo. A numeração única concorrente já está garantida por sequência e índice único no SQL Server; ordenação de cards e operações transacionais de negócio serão implementadas com os respectivos módulos. Consulte [as verificações realizadas](docs/VALIDACAO.md).
