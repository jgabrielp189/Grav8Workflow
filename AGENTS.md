# AGENTS.md — Grav8Workflow

## Objetivo

Desenvolver o Grav8Workflow, um sistema web interno para uma única empresa, com vários usuários e permissões. O sistema deve controlar chamados e organizar sua execução em quadros Kanban, com fotos, vídeos, comentários e histórico.

## Tecnologias e arquitetura

- Backend em C# com ASP.NET Core, seguindo um monólito modular.
- Frontend em React com TypeScript.
- SQL Server com EF Core e migrations versionadas.
- Frontend e backend no mesmo repositório privado, chamado Grav8Workflow.
- Usar Grav8Workflow como nome da solução e namespace raiz do .NET.
- Começar com um projeto ASP.NET Core organizado por módulos e um DbContext compartilhado.
- Separar endpoints, regras de negócio e persistência conforme a necessidade de cada módulo.
- Manter regras de negócio e autorização no backend.
- Usar operações do módulo responsável quando uma funcionalidade envolver outros módulos.
- Permitir que o ASP.NET Core sirva a API e o frontend compilado no mesmo endereço.
- Registrar as versões das dependências escolhidas na implementação inicial.

## Módulos

| Módulo | Responsabilidades |
| --- | --- |
| Identidade | Login, usuários e permissões gerais. |
| Áreas de trabalho | Criação e configuração de áreas, membros e permissões por área. |
| Chamados | Numeração, título, descrição, prioridade, responsável, status, comentários e histórico. |
| Quadros | Quadros, colunas personalizáveis, cards vinculados a chamados e ordenação. |
| Anexos | Upload, metadados e acesso autorizado a fotos e vídeos. |

## Funcionalidades e regras

- Permitir criar toda a área de trabalho, incluindo quadros e colunas.
- Disponibilizar uma aba Trabalho com organização visual em cards Kanban.
- Permitir mover cards entre colunas e reordená-los dentro da coluna, persistindo as posições.
- Gerar o número do chamado no backend e garantir sua unicidade na empresa no SQL Server, inclusive com criações simultâneas.
- Manter o chamado como fonte dos seus dados. O card referencia o chamado e armazena sua organização no quadro.
- Tratar coluna e status do chamado separadamente até a definição da regra de negócio que os relaciona.
- Se a movimentação passar a alterar o status, executar a validação e o registro de histórico pelo módulo Chamados, mantendo a operação consistente.
- Validar permissões da área e do recurso em cada operação protegida da API.
- Tratar falhas parciais e alterações concorrentes para preservar a consistência dos dados e da ordenação.

## Fotos e vídeos

- Armazenar arquivos em local privado e persistir seus metadados no SQL Server.
- Registrar chamado, nome original, chave de armazenamento, tipo, tamanho e usuário responsável pelo envio.
- Autorizar upload, consulta e download conforme o acesso ao chamado.
- Validar tipos e tamanhos no backend conforme os limites que forem definidos.
- Tratar falhas de upload e persistência para evitar referências quebradas e arquivos órfãos.
- Apresentar progresso ou estado de envio e mensagens claras de sucesso ou falha.

## Frontend responsivo para todas as plataformas

A responsividade é obrigatória em todas as telas, incluindo login, áreas de trabalho, chamados, quadros, comentários e anexos.

- Atender navegadores em celulares, tablets, notebooks e desktops, em Android, iOS, Windows, macOS e Linux.
- Adotar mobile first e layouts fluidos, com pontos de quebra determinados pelo conteúdo.
- Suportar orientação vertical e horizontal, redimensionamento e diferentes densidades de tela.
- Garantir uso a partir de 320 pixels CSS de largura e aproveitar telas maiores sem prejudicar a leitura.
- Evitar rolagem horizontal da página. Nos quadros Kanban, permitir rolagem horizontal dentro da região do quadro.
- Adaptar navegação, formulários, tabelas, cards e diálogos ao espaço disponível.
- Manter ações essenciais acessíveis em telas pequenas, inclusive com o teclado virtual aberto.
- Suportar mouse, toque e teclado. Fornecer uma ação alternativa para mover e reordenar cards além do arrastar e soltar.
- Usar elementos semânticos, rótulos, foco visível, contraste legível e áreas de toque adequadas.
- Exibir fotos com proporção preservada e vídeos com controles acessíveis, respeitando o espaço disponível.
- Tratar carregamento, vazio, sucesso e erro em todos os tamanhos de tela.
- Validar fluxos principais em larguras representativas de 320, 375, 768, 1024 e 1440 pixels, incluindo toque e teclado.
- Verificar compatibilidade com Chrome, Edge, Firefox e Safari. Registrar os navegadores e dispositivos efetivamente verificados e as limitações encontradas.
- Manter uma interface visual própria para o Grav8Workflow, com interação Kanban semelhante ao Trello.

## Hospedagem e ambientes

- Separar desenvolvimento, homologação e produção, com banco, armazenamento e configurações próprios.
- Usar HTTPS na publicação e manter o SQL Server acessível pela aplicação.
- Guardar segredos e credenciais fora do repositório.
- Usar configurações por ambiente para conexão, armazenamento e endereços.
- A infraestrutura será definida conforme a necessidade de acesso interno ou remoto.
- Considerar servidor interno para acesso local, VPN para acesso remoto à rede interna ou hospedagem em nuvem.

## Git e GitHub

- Manter main como versão estável aprovada para produção.
- Manter homologacao para integração e validação das alterações.
- Criar branches temporárias por chamado a partir de homologacao atualizada, como feature/123-login e fix/124-upload-video.
- Integrar por Pull Request da branch do chamado para homologacao.
- Após os testes da versão integrada, abrir Pull Request de homologacao para main.
- Considerar que essa promoção inclui todas as alterações presentes em homologacao.
- Atualizar branches de chamados buscando o remoto e mesclando origin/homologacao, especialmente antes do PR e durante tarefas longas.
- Usar merge para preservar o histórico nas branches compartilhadas.
- Se uma correção urgente entrar em main, integrá-la também em homologacao por PR.
- Proteger main e homologacao com Pull Requests e remover branches temporárias após a integração.
- Configurar proteções e automações quando essa configuração fizer parte da tarefa autorizada.
- Manter cada sistema independente em seu próprio repositório.

## Decisões pendentes

- Necessidade de acesso externo ou apenas pela rede interna.
- Infraestrutura de hospedagem e armazenamento.
- Matriz de permissões gerais e por área de trabalho.
- Relação entre colunas dos quadros e status dos chamados.
- Limites de tamanho, formatos e retenção dos anexos.

## Orientações de implementação

- Implementar a tarefa solicitada no módulo correspondente, seguindo as convenções existentes.
- Manter o código legível e usar as funcionalidades existentes antes de criar abstrações adicionais.
- Versionar alterações de banco com migrations e avaliar impacto em dados existentes.
- Executar as verificações pertinentes às partes alteradas e relatar o que foi verificado.
- Validar fluxos pela interface e pela API quando ambos forem afetados.
- Ao depender de decisão pendente, explicitar a informação necessária e avançar nas partes independentes.
- Documentar decisões técnicas relevantes e informar suposições que afetem o comportamento.

## Diretriz de interface

Toda tela criada ou alterada deve ser limpa e objetiva. Exibir apenas textos que ajudem o usuário a identificar informações, navegar ou executar uma ação. Evitar frases decorativas, apresentações, descrições redundantes e explicações que repitam a função dos componentes. Priorizar hierarquia visual, controles compactos e uso eficiente do espaço. Manter rótulos, orientações indispensáveis, mensagens de validação e feedback das operações. Aplicar essa diretriz também a modais, cards, menus e estados vazios.

Dar acabamento visual às telas com ícones e elementos gráficos pertinentes, usando a biblioteca existente e marcas oficiais quando solicitadas. Manter espaçamento claro entre ações, especialmente Cancelar e Salvar, sem poluir a interface nem depender somente de ícones para identificar ações essenciais.
