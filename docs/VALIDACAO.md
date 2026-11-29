# Validação da base inicial

Verificação realizada em 29/11/2026, no Windows, mantendo a branch `main`.

## Compilação e publicação

- `dotnet restore`: concluído, EF Core 10.0.15 e dependências registradas no lockfile.
- `dotnet build --no-restore`: sucesso, zero erros e zero avisos.
- `npm install` e `npm ci`: concluídos; auditoria informou zero vulnerabilidades.
- `npm run build`: TypeScript e bundle de produção concluídos.
- `dotnet publish src/Grav8Workflow -c Release -o artifacts/publish`: concluído com restauração e build do frontend integrados; HTML, JS e CSS presentes em `wwwroot`.
- Resultado publicado iniciado a partir de `artifacts/publish`, em Development, porta 5081, para verificar os estáticos sem depender de certificado local. Publicação real com HTTPS ainda depende da infraestrutura.
- `git diff --check`: sem erros de whitespace.

O ambiente possuía Node, mas não tinha `npm` no PATH. Para as verificações, npm 12.2.3 foi baixado do registro oficial para uma pasta temporária fora do repositório. O README usa os comandos normais de uma instalação Node/npm.

## API e banco

- `/api/health`: 200 e `status: healthy`.
- `/api/health/database`: 503 e mensagem clara de indisponibilidade, sem interromper a API.
- `/api/missing`: 404, sem fallback HTML.
- SQL Server não estava acessível com a configuração local. Não foram verificados conexão bem-sucedida, esquema, migrations ou persistência; nenhuma entidade foi criada nesta fase.

## Interface

Automação com Playwright e Chromium **136.0.7103.25**, executado no Windows:

- Navegação pelas cinco seções em 320, 375, 768, 1024 e 1440 pixels CSS.
- Nenhuma rolagem horizontal da página nessas larguras.
- Estados reais de API funcionando e banco indisponível exibidos via proxy Vite.
- Falha de rede da API simulada pelo navegador e recuperação pelo botão de nova verificação.
- Link de salto acessível com Tab/Enter e foco transferido ao conteúdo principal.
- Navegação por toque em viewport móvel 375 × 812, emulação de toque; orientação horizontal 812 × 375 sem overflow.
- Interface publicada, fallback em `/chamados` e API no mesmo endereço verificados.
- Nenhum erro JavaScript nos fluxos exercitados.
- Capturas desktop e móvel inspecionadas visualmente; arquivos locais em `artifacts/interface-desktop.png` e `artifacts/interface-mobile.png` (ignorados pelo Git).

Não foram verificados Chrome e Edge de marca, Firefox, Safari, dispositivos físicos Android/iOS, macOS ou Linux. Chromium e emulação móvel não substituem essas verificações. Login, formulários, teclado virtual, diálogos, tabelas, cards interativos e mídia ainda não existem e deverão ser validados ao serem implementados. As seções atuais usam estados vazios e não apresentam resultados fictícios.
