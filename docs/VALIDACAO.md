# Validação da base inicial

## Atualização: anexos privados com compressão sem perda

- Implementados seleção de fotos/vídeos/documentos em Novo chamado, envio para chamado existente, progresso por arquivo, prévias e download autorizado. Falha parcial mantém o chamado e os resultados de cada envio; reenvia somente os pendentes com a mesma chave, sem duplicar registros. Helper atualizado.
- Migration `20261129222044_UploadAnexosComCompressao` aplicada, preservando registros existentes e adicionando tipo Arquivo, compressão, tamanho original, hash e chave idempotente. Configurações de diretório separadas para Development, Staging e Production. Sem novas dependências: compressão GZip nativa do .NET.
- API real/SQL Server: texto de 1.040.000 bytes armazenado em 3.114 bytes, download byte a byte idêntico e nome preservado; foto PNG; vídeo MP4; Range de vídeo retornando 206 e bytes corretos; envio de 31 MB confirmado e restaurado com mesmo SHA-256. Compressão nunca mantém arquivo maior que o original.
- Reenvio simples e dois uploads concorrentes com a mesma chave retornaram o mesmo anexo. Assinatura incompatível, executável, arquivo vazio, documento acima de 20 MB e ausência de token anti-CSRF rejeitados. Áreas somente leitura e sem vínculo não aceitam upload; recurso incompatível retorna 404.
- Falha real de armazenamento, simulada com caminho que é arquivo: 503 sem referência de anexo no banco. Limpeza de resíduos validada em instância isolada: órfão/temporário antigos removidos, arquivo referenciado antigo e arquivo recente preservados. Fixtures SQL e de disco removidas ao fim.
- Interface validada com Microsoft Edge via Playwright: cadastro com foto/vídeo/documento, foto carregada, vídeo com metadados de reprodução, envio adicional pela lista, falha parcial seguida de recuperação sem duplicar chamado e sem reenviar o anexo concluído. Sem erros JavaScript. Layout de lista/formulário nos dois temas em 320, 375, 768, 1024 e 1440 sem overflow. Capturas inspecionadas visualmente.
- O Chromium de teste sem codecs proprietários não reproduz o MP4 usado; Edge reproduziu. Interface oferece download quando a mídia não é suportada. Firefox/Safari, dispositivos físicos e teclado virtual real não verificados nesta entrega.
- Executável de verificações ampliado com testes de compressão, restauração, stream com seek, rejeição de conteúdo/tamanho/extensão, normalização de nome, ausência de temporários e proibição de armazenamento dentro de wwwroot. Regressões de SQL/permissões continuam passando, incluindo 16 criações concorrentes. Build backend e frontend concluídos, modelo consistente com snapshot.
- Versão Debug iniciada no Visual Studio com F5 e testes da interface repetidos pelo Vite real em 5173: upload múltiplo, prévias no Edge, envio adicional, todos os breakpoints/tamanhos e reenvio após falha parcial passaram com o depurador conectado. Nenhum fixture mantido.

## Correção: carregamento inicial e busca durante digitação

- Diagnóstico feito na instância real do Visual Studio: SQL Server ativo e consulta direta funcionando, sem chamados cadastrados. A API inteira estava pausada pelo depurador em `AcessoLocalDesenvolvimento.HandleAuthenticateAsync`, primeiro em TaskCanceledException e depois em InvalidOperationException com mensagem de operação cancelada. Até `/api/health` ficava pendente enquanto o processo estava pausado.
- Cancelamentos agora são tratados no próprio método de autenticação e nas operações de chamados, verificando o token da requisição, sem depender do tipo/mensagem localizado do erro do provider. Falhas reais de conexão continuam distintas, com 503; permissões permanecem verificadas. Há relatos oficiais de diferenças na forma como o [SqlClient sinaliza cancelamentos](https://github.com/dotnet/SqlClient/issues/2424).
- Busca dispara a cada alteração do campo, sem Enter ou debounce. Removido o temporizador que repetia a consulta inicial. Respostas de buscas anteriores são canceladas e ignoradas; limpar a busca restaura a consulta geral e primeira página.
- Fetch limitado a 8 segundos em consultas/opções e 20 segundos em criação, incluindo leitura da resposta; falha oferece nova tentativa e mantém o aviso de verificar a lista antes de reenviar uma criação.
- Build Debug da solução e build TypeScript/Vite passaram. Aplicação recompilada e reiniciada pelo F5 no Visual Studio, com depurador conectado; API, banco e listagem responderam 200. Testadas 30 requisições canceladas e, após a correção completa, digitação sequencial produzindo consultas S, SE, SEA, …, SEARCHTEST, sem pressionar Enter e sem pausar o depurador.
- Teste pela interface/Vite real: carregamento inicial, chamado temporário criado no banco e listado, busca durante digitação, nenhum resultado e limpeza. API sem resposta simulada no navegador: carregamento encerrou em aproximadamente 8,2 segundos, erro apresentado e Tentar novamente recuperou os dados. A API permaneceu respondendo com o depurador anexado. Registro temporário removido.

## Atualização: listagem, busca e criação de chamados

- Removidos os cards “O que vem por aqui”. Aba Chamados substituída por listagem real, busca, paginação (50 registros) e formulário Novo chamado. Helper atualizado.
- Backend com GET lista/opções e POST de criação, todos autorizados. Migration `PermissoesChamadosPorArea` aplicada, com `MembrosAreas`. Filtro de consulta por área, permissão de criação e validação de responsável. Histórico de criação e chamado gravados em transação Serializable.
- Inicialização local executada: área Geral, usuário local de desenvolvimento e permissões reais, identificador em user secrets. Nenhum chamado de exemplo mantido. Ponte restrita a Development, loopback e origens permitidas, sem identidade fornecida pelo cliente. Fora de Development, API de chamados retorna 401; não representa login definitivo.
- Builds do backend e frontend concluídos sem erros. Testes de persistência ampliados: sem vínculo não consulta, concessão explícita permite criação, leitura não permite criar e revogação remove acesso; demais testes SQL e 16 criações concorrentes continuam passando.
- Testes Playwright/Chromium no Windows contra API real na porta 5083 e SQL Server: cadastro via formulário, listagem após confirmação, histórico no banco, busca numérica e sem resultados, limpar busca, todos os status, paginação com 53 resultados em duas páginas (50+3), área sem permissão oculta, POST sem acesso 403, responsável/prioridade/título inválidos 400 e origem não autorizada 401.
- Lista e formulário nos dois temas em 320, 375, 768, 1024 e 1440 pixels, sem overflow horizontal. Formulário fechado com Escape. Falha de consulta simulada no navegador e recuperação com Tentar novamente; nenhum erro JavaScript observado. Capturas inspecionadas visualmente. Fixtures removidas ao fim das verificações.
- Instância Production isolada: chamados 401 e saúde 200. Instância com conexão SQL inválida: chamados 503 com mensagem sem detalhes internos e saúde da API 200.
- Limitações: Firefox, Safari e Chrome/Edge de marca, aparelhos físicos e teclado virtual real não exercitados. Uploads, edição, exclusão e login multiusuário permanecem pendentes.
- Verificações adicionais: toque em viewport móvel, formulário com altura reduzida (375 × 360), dados mantidos após falha de criação, ausência de sucesso fictício, acionamento por Enter, fechamento por Escape e retorno de foco. Respostas de dados com `Cache-Control: no-store`. Perfil padrão iniciado em 5080, Vite iniciado automaticamente em 5173 e cadastro com responsável validado através do proxy real. Todos os registros temporários removidos.

## Atualização: banco e persistência de chamados

- Banco `Grav8Workflow_Development` criado em `.\SQLEXPRESS`, SQL Server Express 2022 (16.0.1220.3), com autenticação integrada. Nenhum banco anterior do Grav8Workflow foi encontrado antes da criação.
- Migration `20261129214103_EstruturaInicialChamados` aplicada. Seis tabelas funcionais, sequência, índices, FKs, CHECKs e rowversion conferidos no SQL Server; `__EFMigrationsHistory` registra a versão.
- `dotnet build Grav8Workflow.sln -c Release`: zero erros e avisos, incluindo o executável de verificações. Ferramenta local dotnet-ef 10.0.15 registrada.
- `has-pending-model-changes`: modelo consistente com snapshot. Segunda execução de `database update`: nenhuma alteração adicional. Script idempotente gerado em `artifacts/migrations.sql`.
- `dotnet run --project tests/Grav8Workflow.PersistenceChecks -c Release`: todos os testes contra SQL Server passaram. Criação com defaults e IDs, foto/vídeo pendentes, comentário e histórico; edição desatualizada rejeitada pelo EF Core; status/prioridade inválidos, título vazio, descrição acima do limite, área inexistente, tamanho inválido, mídia incompatível, disponibilidade sem data, exclusão com dependências e número duplicado rejeitados pelo banco. Dezesseis criações simultâneas produziram números distintos.
- Transações de teste revertidas; contagens finais de chamados, anexos, usuários e áreas iguais a zero. Sequência pode ter lacunas após os testes.
- API iniciada isoladamente na porta 5083: saúde da API e conexão SQL retornaram HTTP 200. `/api/chamados` permanece 404: esta entrega cria persistência sem CRUD público, uploads ou autenticação simulada. A execução isolada sem Vite gera aviso esperado de `wwwroot` ausente; a publicação continua responsável pelos estáticos.
- Interface não alterada. Modelo, limites iniciais e próximos passos documentados em `docs/BANCO-DE-DADOS.md`.

## Atualização: navegação horizontal

- Menu lateral e cabeçalho duplicado substituídos por um cabeçalho superior global: marca, navegação horizontal com seção ativa sublinhada e botão de tema. Em telas pequenas, a navegação ocupa uma segunda linha horizontal, com alvos de pelo menos 44 pixels e texto preservado em 320 pixels.
- Referências consultadas: [navegação do Trello](https://support.atlassian.com/trello/docs/navigation-in-trello/) e [abas e visualizações do Asana](https://help.asana.com/s/article/project-customization-and-views?language=en_US). A composição visual é própria do Grav8Workflow.
- Build TypeScript/Vite concluído. Chromium/Playwright no Windows: três links horizontais e navegação nos dois temas em 320, 375, 768, 1024 e 1440 pixels, sem overflow da página; botão de tema por teclado, toque no Helper e orientação horizontal também verificados. Capturas desktop e móvel inspecionadas em `artifacts/navigation-desktop.png` e `artifacts/navigation-mobile.png`.

## Atualização: logotipo Grav8

- Símbolo SVG original aplicado no menu e favicon, com assinatura Grav8 / WORKFLOW e nome acessível no link de início. Conceito e pesquisa registrados em `docs/IDENTIDADE-VISUAL.md`.
- Build TypeScript/Vite concluído. Playwright/Chromium no Windows verificou carregamento do SVG e ausência de overflow nas larguras 320, 375, 768, 1024 e 1440, nos dois temas, além do link de início e HTTP 200 do favicon. Nenhum erro JavaScript observado.
- Capturas do logotipo e da interface móvel inspecionadas visualmente. Demais navegadores e dispositivos físicos não foram exercitados nesta alteração.

## Atualização: navegação, Helper e temas

- Menu reduzido a Área de Trabalho, Chamados e Helper. O Helper documenta navegação, temas e consulta de serviços, explicitando funcionalidades pendentes.
- Paleta azul escuro com variáveis CSS compartilhadas. Modo escuro inicial e botão global no cabeçalho fixo para alternar modo claro/escuro em todas as seções. Preferência persistida no navegador; falha de acesso ao localStorage é tratada e não impede a alternância.
- `npm run build`: TypeScript e Vite concluídos.
- Playwright/Chromium no Windows: três seções em ambos os temas nas larguras 320, 375, 768, 1024 e 1440, sem overflow horizontal; alternância por teclado, persistência após recarregar e expansão de instruções do Helper verificadas. Nenhum erro JavaScript observado.
- Capturas dos dois temas inspecionadas visualmente, em `artifacts/theme-dark.png` e `artifacts/theme-light.png`. Teste em servidor Vite isolado na porta 5174; API não iniciada para esta alteração de interface, e seu estado de indisponibilidade foi exibido corretamente. As limitações de outros navegadores e dispositivos físicos continuam válidas.

## Atualização: execução pelo Visual Studio e cancelamento de consultas

- Adicionado Microsoft.AspNetCore.SpaProxy 10.0.15, ativado pelo perfil `http` em Development. `launchBrowser` habilitado para F5/Ctrl+F5. Dependências npm ausentes são instaladas na compilação Debug; falta de Node/npm gera orientação explícita.
- Compilação do projeto atualizado concluída sem erros ou avisos. Como havia uma execução do usuário bloqueando o executável e a porta 5080, a validação usou saída isolada `artifacts/startup-check` e porta 5082, preservando a execução existente.
- Validado com Playwright/Chromium: ao acessar a API, Vite iniciado automaticamente, redirecionamento para 5173 e interface React renderizada. API via proxy também verificada. A abertura de janela pelo Visual Studio depende de `launchBrowser`; não foi operado o F5 da IDE nesta verificação.
- Corrigida a verificação SQL para capturar `OperationCanceledException` quando a requisição é cancelada pelo cliente (inclui `TaskCanceledException`), retornando 499 sem registrar falha do banco. Cancelamentos internos/timeouts não causados pelo cliente seguem o tratamento de indisponibilidade, HTTP 503.
- Oito consultas SQL canceladas pelo cliente: API permaneceu respondendo 200; consulta seguinte ao banco indisponível retornou 503. A exceção não se propagou como falha não tratada nos logs da aplicação de teste.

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

## Autenticação e usuários — 29/11/2026

- Restore .NET com lockfile e npm ci concluídos; npm informou zero vulnerabilidades. Backend Release sem avisos/erros e frontend TypeScript/Vite compilados.
- Migrations IdentityUsuariosESessoes e InicializarIdentidadeLegada aplicadas no SQL Express. Sem alterações pendentes no modelo EF. Um chamado original e seus vínculos foram preservados; o usuário legado mantém seu GUID e recebe login técnico sem senha inventada.
- Administradores iniciais provisionados por User Secrets. Login testado; reinicializações preservam as contas existentes. Nenhuma senha foi incluída nos arquivos do projeto.
- Integração em Grav8Workflow_IdentityChecks: login dos dois administradores, criação/login comum, 401 anônimo, 403 não administrador, CSRF, e-mail único, responsável ativo, preservação da atribuição ao inativar, revogação de sessão inclusive cookie copiado e proteção do último administrador em requisições simultâneas.
- SMTP loopback real de teste, sem entrega externa: verificação de e-mail, acesso por código, consumo atômico concorrente, expiração, reenvio/código anterior, limite de tentativas, lockout e resposta genérica para e-mail desconhecido. Rate limiting de login retornando 429. Logout invalida cookie copiado.
- UI testada no Microsoft Edge headless: login, navegação administrativa, formulário de usuário, logout e alternância de tema. Larguras 320, 375, 768, 1024 e 1440 sem overflow horizontal. Capturas locais em artifacts/identity, fora do versionamento. Dispositivos físicos, Chrome, Firefox e Safari não foram verificados nesta entrega.
- Suíte anterior de persistência/anexos passou: vínculos, permissões por área, rowversion, limites, compressão/download, arquivos inválidos e 16 criações concorrentes; registros revertidos.
- Sem SMTP de produção configurado: tentativa no banco de uso retorna 503 com pendência clara. Entrega para caixas reais, HTTPS/certificado de hospedagem, múltiplas instâncias e recuperação de desastre do key ring dependem da infraestrutura e não foram validados.

Instruções completas: [Identidade e e-mail](IDENTIDADE.md). Reinicie a execução no Visual Studio após atualizar os arquivos para usar o backend novo.
- Publicação Release concluída em artifacts/publish-identity; HTML, bundle JavaScript e endpoint de saúde servidos pelo ASP.NET Core no mesmo endereço. O npm precisou de C:\Program Files\nodejs no PATH deste terminal; publicação repetida com o PATH ajustado passou.
- Provisionamento repetido comparado antes/depois: IDs, hashes e dados dos administradores preservados. Varredura dos arquivos do projeto confirmou ausência das senhas iniciais.
- Toque emulado em 375px no Edge: login, navegação Usuários, abertura/cancelamento de formulário e logout; foco por Tab confirmado. Inspeção visual de login desktop e lista móvel carregada realizada. Isso não substitui testes em dispositivos físicos.

## Lista e detalhes de chamados — 29/11/2026

- Lista reduzida a número e título, com busca e paginação preservadas. Seleção abre consulta específica autenticada GET /api/chamados/{id}; somente resumos são transferidos na listagem.
- Detalhes: descrição integral, status, prioridade, área, responsável, criador, criação/atualização, anexos com carregamento automático, comentários e histórico já persistidos. Sem alteração de esquema/migration. Inclusão de comentários e edição de chamados continuam pendentes.
- Backend compilado Release sem avisos/erros; TypeScript/Vite compilados. Teste reproduzível em tests/chamados-details/check.cjs, com os mesmos requisitos de Playwright/User Secrets/SQL Express de tests/identity, banco fixo Grav8Workflow_IdentityChecks e saída de build artifacts/chamados-details. Executar `dotnet build src/Grav8Workflow -c Release -o artifacts/chamados-details`, `npm run build --prefix frontend` e `node tests/chamados-details/check.cjs`. Portas 5088 livre; fixtures SQL próprias são removidas ao concluir. Arquivos temporários de teste ficam somente em artifacts/details-storage, fora do versionamento.
- API: projeção resumida id/numero/titulo; detalhes, comentário, histórico e anexo reais; anônimo 401; chamado inexistente e chamado de área sem acesso 404.
- Edge headless: seleção por Enter e toque emulado, anexos carregados sem ação extra, volta preservando busca e foco, falha 503 simulada seguida de nova tentativa bem-sucedida. Lista/detalhes sem overflow nas larguras 320,375,768,1024,1440. Inspeção visual da página móvel carregada. Chrome, Firefox, Safari e aparelhos físicos não verificados nesta alteração.
