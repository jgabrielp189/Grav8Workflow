# Grav8Workflow

Hospedagem com Docker: aplicação + React compilado, SQL Server Express privado e Caddy HTTPS. Consulte [DOCKER.md](docs/DOCKER.md) para preparação, segredos, migrations, backup externo e validação local. A execução pelo Visual Studio continua disponível.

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

- .NET / ASP.NET Core 10 LTS (`net10.0`), EF Core SQL Server, Design, Identity EF e ASP.NET Core SpaProxy **10.0.15**. MailKit **5.0.0** para SMTP com TLS.
- SDK mínimo **10.0.100**; `global.json` permite SDKs estáveis posteriores. Verificado com **11.0.100** e runtime **10.0.15**.
- Node.js **24 LTS**, verificado com **24.22.3**; npm verificado com **12.2.3**.
- React e React DOM **19.3.1**; TypeScript **7.0.2**; Vite **8.4.0**; plugin React **6.3.0**.
- Tipos React **19.3.3** e React DOM **19.3.0**.
- Integração Codex: OpenIddict ASP.NET Core/EF **7.10.1** e ModelContextProtocol.AspNetCore **2.4.0**.
- Recorte: **react-easy-crop 6.2.5**. Normalização no backend: **SkiaSharp 4.159.0** e **SkiaSharp.NativeAssets.Linux.NoDependencies 4.159.0** (assets Windows/macOS transitivos).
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

### Preparar banco e autenticação

Execute `./scripts/Initialize-Development.ps1` para configurar a conexão integrada e aplicar migrations. O acesso automático de desenvolvimento foi removido. Agora é necessário autenticar com login e senha.

Os administradores iniciais **Joao** e **Ramon** foram provisionados nesta máquina por User Secrets, sem senhas no repositório. O provisionamento cria somente contas inexistentes e não redefine dados ou senhas em reinicializações. Para configurar outra máquina ou hospedagem, consulte [Identidade e e-mail](docs/IDENTIDADE.md).

Administradores acessam **Usuários** para cadastrar, editar, ativar/inativar e definir o perfil administrativo. Usuários comuns têm as três opções gerais. As regras são verificadas pela API. O cadastro anterior foi preservado com um login técnico; um administrador pode definir seu login e senha, mantendo o ID e o histórico.

### Listar, buscar e criar chamados

- A aba Chamados lista todos os status das áreas em que o usuário possui permissão de consulta, mais recentes primeiro, em páginas de 50 registros.
- Busca por número (também com `#`), título, descrição, área ou responsável, até 200 caracteres. Limpar a busca volta à listagem geral.
- A busca consulta conforme você digita, sem Enter. Ao abrir Chamados a consulta é automática. Consultas têm limite de espera de 8 segundos, com mensagem e nova tentativa caso a API não responda.
- Novo chamado abre formulário com título, descrição, área, prioridade e responsável opcional. Número e status inicial Aberto são determinados no backend. Criação e histórico são confirmados na mesma transação.
- A lista exibe somente número e título. Selecione um chamado para carregar descrição completa, área, status, prioridade, responsável, criador, datas, anexos, comentários e histórico. Voltar preserva busca e página. Anexos são carregados automaticamente nos detalhes.
- API protegida: `GET /api/chamados/{id}` (detalhes), `GET /api/chamados?busca=texto&pagina=1` (resumos), `GET /api/chamados/opcoes` e `POST /api/chamados`.
- `MembrosAreas` separa permissões de consulta/criação por área. Administradores ativos acessam as áreas ativas. Usuários comuns precisam de vínculo. Novos cadastros recebem acesso à área Geral. Responsável deve estar ativo e ter acesso à área. A gestão dessas permissões pela interface ainda não está implementada.
- A interface mostra carregamento, vazio, nenhum resultado, erro e sucesso real. SQL indisponível retorna 503; falta de identidade retorna 401; criação em área sem acesso retorna 403.

### Anexos e compressão

Novo chamado aceita fotos, vídeos e documentos. Os anexos também podem ser enviados pelo bloco Anexos de um chamado existente, com permissão de criação na área. Há progresso por arquivo, confirmação real e reenvio de falhas sem duplicar o chamado ou anexo.

- Até 5 arquivos selecionados por vez na interface; a API processa um arquivo por requisição.
- Fotos JPG/JPEG, PNG, WebP e GIF: até 10 MB. Vídeos MP4 e WebM: até 50 MB. Documentos PDF, TXT/CSV UTF-8, DOCX, XLSX, PPTX e ZIP: até 20 MB.
- Compressão GZip sem perda, usando .NET, mantendo a versão comprimida somente se for menor. Sem alterar dimensões, qualidade, formato ou conteúdo do original. Vídeos/fotos/ZIP já comprimidos podem economizar pouco ou nada.
- O SQL Server guarda metadados, tamanho original/armazenado, compressão, hash e chave de envio. Os bytes ficam em diretório privado; o download descomprime automaticamente e preserva nome e conteúdo.
- `Anexos:DiretorioPrivado` configura o diretório, com caminhos distintos por ambiente. Em desenvolvimento: `src/Grav8Workflow/private-storage/anexos`. Na publicação, defina `Anexos__DiretorioPrivado` para armazenamento persistente fora de `wwwroot` e preserve-o junto com o banco nos backups. Nunca publique esse diretório como estático.
- Prévia de fotos e vídeos autorizada, com Range para avançar nos vídeos. Documentos são baixados como arquivo. Reprodução depende do codec suportado pelo navegador; em incompatibilidade, a interface oferece download.
- Tipos são validados por extensão e assinatura (além do contêiner ZIP/Office e UTF-8 em textos); nome do cliente não determina caminho físico. Conteúdo de documentos/ZIP não é extraído nem executado. Isso não constitui análise antimalware; integração com scanner e política de retenção dependem da infraestrutura futura.
- Limpeza horária remove arquivos sem referência e temporários com mais de 24 horas, preservando arquivos registrados. Se o banco falhar, a limpeza é adiada. Arquivos órfãos de uma queda podem permanecer até a reconciliação.

Endpoints autorizados: `GET /api/chamados/{id}/anexos`, `POST /api/chamados/{id}/anexos`, `GET /api/chamados/{id}/anexos/{anexoId}/download` e `/conteudo` (só fotos/vídeos). Upload multipart exige `envioId` GUID, um arquivo e cabeçalho `X-CSRF-TOKEN`; o token/cookie é obtido em `GET /api/chamados/anexos/token`. Repetir o mesmo envio retorna o anexo já confirmado. Corpo máximo do multipart: 52 MB. Novos limites são decisões iniciais documentadas e podem ser ajustados em próxima tarefa.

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

## Área de Trabalho e Kanban

Área de Trabalho permite criar áreas (administradores), quadros, listas e cards, organizar por arraste ou ações de mover, arquivar/restaurar e editar cards em modal. Cards incluem responsáveis múltiplos, descrição formatada, checklists, datas/metas, capa, anexos, comentários e histórico. Cards vinculados compartilham conteúdo e arquivos com o chamado, preservando sua fonte e status.

As migrations do Kanban, incluindo ícones de listas e fotos de usuários, já foram aplicadas nesta máquina. Em outros ambientes, execute `dotnet ef database update --project src/Grav8Workflow --configuration Release` antes de iniciar a nova versão. Consulte [decisões, dependências, endpoints e testes do Kanban](docs/KANBAN.md).

## Escopo e pendências

A interface possui navegação, temas claro/escuro, listagem, busca e criação de chamados e uploads/downloads privados com compressão sem perda. A tela de login e os endpoints de saúde são públicos; páginas internas e dados de chamados exigem identidade e permissão por área. O histórico de criação é registrado automaticamente. Gestão detalhada de permissões por área e CRUD completo de chamados fora dos cards continuam pendentes. Título, descrição e comentários do chamado já podem ser alterados pelo card vinculado.

Continuam pendentes: matriz de permissões, relação coluna/status, limites e retenção dos anexos, infraestrutura e necessidade de acesso externo. A numeração única concorrente já está garantida por sequência e índice único no SQL Server; ordenação transacional de cards/listas e proteção de concorrência já estão implementadas no módulo Quadros. Consulte [as verificações realizadas](docs/VALIDACAO.md).

### Conexão com Codex

O vínculo individual com o Codex fica no próprio cadastro de usuário, junto a e-mail/senha, e em Editar meu perfil. Veja [conexão, segurança e publicação](docs/CODEX.md). A integração usa MCP/OAuth e fica desativada por padrão em produção.

### Fotos de perfil

Gerencie sua foto em **Avatar do cabeçalho → Editar meu perfil**. Administradores também podem usar **Usuários → usuário → Foto de perfil**. Selecione JPG/PNG/WebP de até 20 MB, ajuste posição/zoom no recorte circular e clique em Salvar. Cancelar preserva a foto anterior. O arquivo final é JPEG quadrado de 512×512, até 200 KB, em armazenamento privado compartilhado com a infraestrutura de anexos. A orientação EXIF é aplicada aos pixels; avatares mostram o mesmo enquadramento em todas as telas e usam iniciais sem foto ou em falha de imagem. Consulte [Identidade](docs/IDENTIDADE.md) para limites e autorização.

### Helpers por projeto e pesquisa no quadro

A aba Helper organiza conteúdo por projetos vinculados às áreas de trabalho, com pesquisa, editor formatado, imagens/vídeos, comentários e histórico persistidos. O avatar do cabeçalho abre Editar meu perfil. Nos quadros, pesquise por título/número do chamado; limpe a pesquisa para mover ou reordenar. Chamados oferece Criar card, com seleção de destino e proteção contra duplicação. Consulte [decisões e validações](docs/HELPERS-E-PERFIL.md).
