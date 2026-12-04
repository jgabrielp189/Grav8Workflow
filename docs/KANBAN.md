# Quadros Kanban

Área de Trabalho implementada como módulo do monólito, usando WorkflowDbContext compartilhado. A interface mantém o tema azul, modos claro/escuro e navegação existente.

## Uso

1. Abra Área de Trabalho e escolha uma área. Administradores podem criar áreas; usuários com permissão de criação nessa área podem criar/editar quadros, listas e cards.
2. Crie um quadro e suas listas. Listas ficam lado a lado; a rolagem horizontal ocorre dentro da região do quadro.
3. Adicione um card independente ou selecione um chamado da mesma área. O vínculo é definido na criação e não pode ser trocado depois, evitando transferência ambígua de conteúdo e arquivos. Um chamado pode ter um card por quadro, inclusive arquivado, e estar em mais de um quadro.
4. Arraste pelos puxadores ⠿. No mouse, há distância mínima de ativação; no toque, pressione por 250 ms antes de mover. Arrastar o conteúdo do card não inicia o arraste, permitindo rolar normalmente. Pelo teclado, use Espaço, setas e Espaço para soltar; Escape cancela. Também há botões para mover listas à esquerda/direita e formulário Lista/Posição no modal para mover cards.
5. Clique no card para editar. O modal ocupa a tela no celular e tem rolagem própria. Fechar rascunho com alterações pede confirmação; o foco retorna ao elemento de origem.
6. Use Arquivados para consultar/restaurar. Arquivar uma lista arquiva também seus cards; restaurar a lista não restaura automaticamente seus cards. Restaure somente os desejados.

## Propriedade dos dados

| Informação | Card independente | Card vinculado |
| --- | --- | --- |
| Título e descrição formatada | Card | Chamado, atualizado via ConteudoChamados |
| Comentários e anexos | Card | Chamado, sem cópias |
| Responsáveis múltiplos, checklists, datas e conclusão da meta | Card | Card |
| Posição, lista, arquivamento e capa | Card | Card; capa referencia uma foto do chamado |
| Histórico de execução/organização | Card | Card; histórico do chamado também consultável |
| Status/prioridade do chamado e responsável único do chamado | Não aplicável | Permanecem dados do chamado, sem sincronização automática |

Responsáveis do card devem ser ativos e ter acesso à área. Responsáveis já vinculados são preservados quando inativados ou quando perdem acesso; podem ser removidos, mas não adicionados novamente sem acesso ativo. Administradores têm acesso às áreas ativas, conforme a regra existente. A edição utiliza a permissão existente PodeCriarChamados da área; uma matriz mais granular continua pendente.

A descrição rich text usa Tiptap. O backend usa HtmlSanitizer com allowlist de elementos, atributos, protocolos e estilos. São permitidas fontes Arial, Georgia e Courier New; tamanhos 12,14,16,18,24,32 px; cores seguras; alinhamento, títulos, parágrafos, listas e links http/https/mailto. Scripts, mídia embutida, eventos, estilos arbitrários e links executáveis são removidos. Imagens e vídeos são enviados pelo componente de anexos, não pelo HTML. Limites: título 200, texto extraído 10.000 e HTML 50.000 caracteres. Descrições anteriores de chamados continuam como texto e são escapadas ao abrir no editor; salvar pelo card passa a registrar também o HTML sanitizado.

## Datas e metas

Inicio e Prazo são DateOnly no .NET, SQL date e strings YYYY-MM-DD na API. A interface não converte esses valores para UTC. Início não pode ser posterior ao prazo. Critério visual, considerando o dia local do navegador:

- Concluída: marcada como concluída, independentemente do prazo.
- Atrasada: prazo anterior a hoje.
- Próxima: vence hoje ou nos próximos dois dias de calendário, inclusive.
- Pendente: prazo posterior; sem prazo é mostrado no modal como Sem prazo.

Datas de histórico, comentários e atualização são instantes UTC exibidos no fuso do navegador.

## Consistência e concorrência

Cada alteração do quadro exige sua Versao. Uma transação com lock de aplicação SQL exclusivo por quadro e validação da rowversion protege a operação inteira. Consultas usam lock compartilhado para não ler organização pela metade. Ordens recebidas devem ser permutações completas das listas/itens; posições de cards e listas ativos são normalizadas. Arrastes aplicam uma prévia otimista e restauram o estado anterior ao falhar; 409 exige atualização, sem sobrescrever a outra alteração.

Salvar o formulário do card também exige CardVersao, independente de atualizações de comentários, checklists ou anexos. Cards vinculados exigem ainda ChamadoVersao associada ao rascunho da descrição, protegendo a fonte quando editada por outro quadro. A interface não renova essa versão silenciosamente ao buscar comentários. Conflitos mantêm o rascunho aberto e mostram erro; reabra os dados atuais para reconciliar. Salve/descarte o rascunho antes de usar Mover card. Remover uma foto usada como capa invalida a versão do card e limpa a referência no servidor; se havia um formulário antigo aberto, reabra-o antes de salvar.

A regra coluna/status permanece separada: mover e arquivar cards não alteram o status do chamado. A auditoria registra criação, conteúdo, responsáveis/metas, movimentos, checklists, comentários, arquivamento e anexos. Não existe exclusão definitiva de cards/listas pela interface.

## Anexos compartilhados

A tabela AnexosChamados foi ampliada para aceitar exatamente um proprietário: ChamadoId ou CardId. O nome legado da tabela/classe foi preservado para reduzir impacto. Cards vinculados resolvem seu proprietário para o chamado. Upload idempotente, validação, compressão, armazenamento privado, compensação e reconciliação são compartilhados.

Rotas de card: GET/POST `/api/cards/{id}/anexos`, GET `/{anexoId}/conteudo` e `/download`, DELETE `/{anexoId}`. Rotas anteriores dos chamados continuam funcionando e também permitem DELETE autorizado. Imagens podem ser ampliadas em outra aba, vídeos usam controles nativos e documentos têm download. Excluir um anexo compartilhado o remove também do chamado e limpa capas que o referenciem. O arquivo é removido após o commit dos metadados; falhas físicas deixam resíduo para a limpeza já existente. Limites e formatos anteriores continuam válidos.

## Banco e dependências

Migrations adicionadas:

- `20261202163642_QuadrosKanban`: Quadros, ListasQuadros, Cards, ResponsaveisCards, ChecklistsCards, ItensChecklist, ComentariosCards, HistoricoCards; descrição HTML opcional do chamado; proprietário opcional de anexos com CHECK exclusivo e FKs sem cascata.
- `20261202165009_AjustarIdempotenciaAnexosCards`: índice idempotente filtrado por proprietário, mantendo independência entre uploads de cards e chamados.
- `20261202165439_VersaoConcorrenteCards`: rowversion do card para formulários abertos.

Dependências diretas fixadas: Tiptap React/PM/StarterKit/TextStyle/TextAlign **3.35.1**, dnd-kit core **6.3.1**, sortable **10.0.0**, utilities **3.2.2** e HtmlSanitizer **11.0.74**. Lockfiles atualizados. O editor é carregado em chunk separado quando se abre o modal.

Referências: [Tiptap React](https://tiptap.dev/docs/editor/getting-started/install/react), [text styling](https://tiptap.dev/docs/editor/extensions/text-styling), [dnd-kit sensores e teclado](https://github.com/dnd-kit/docs/blob/master/api-documentation/sensors/keyboard.md), [HtmlSanitizer](https://github.com/mganss/HtmlSanitizer).

## Executar e verificar

```powershell
dotnet restore --locked-mode
dotnet tool restore
dotnet ef database update --project src/Grav8Workflow --configuration Release
npm ci --prefix frontend
npm run build --prefix frontend
dotnet run --project src/Grav8Workflow
```

No Visual Studio, reinicie a execução com F5 após aplicar migrations. Não existe API sem autenticação ou identidade simulada.

Testes de integração em `tests/kanban/check.cjs`: requerem SQL Express, sqlcmd, administradores nos User Secrets e Playwright disponível em PLAYWRIGHT_MODULE (ou módulo externo instalado). Usam somente o banco fixo Grav8Workflow_IdentityChecks, porta 5091 e arquivos em artifacts/kanban-storage. Fixtures são mantidas nesse banco isolado para inspeção; nunca são criadas no banco de uso. A fixture MP4 opcional em artifacts/attachment-fixtures/flower.mp4 permite testar reprodução real; se ausente, a parte de vídeo é omitida.

```powershell
$env:ConnectionStrings__Workflow='Server=.\SQLEXPRESS;Database=Grav8Workflow_IdentityChecks;Integrated Security=True;TrustServerCertificate=True;Connect Timeout=3'
dotnet ef database update --project src/Grav8Workflow --configuration Release
Remove-Item Env:ConnectionStrings__Workflow
dotnet build src/Grav8Workflow -c Release -o artifacts/kanban-api
npm run build --prefix frontend
node tests/kanban/check.cjs
```

Veja os resultados e limitações de navegadores/dispositivos em VALIDACAO.md.

## Interface compacta, ícones e fotos

A Área de Trabalho usa uma barra única, sem apresentações/descrições redundantes nem botões Atualizar/Editar. Clique no título do quadro ou da lista para configurar. O menu de reticências da lista mantém movimentação e arquivamento por ícone, com nome acessível e tooltip. Mensagens de erro e nova tentativa permanecem disponíveis. Operações bem-sucedidas recarregam os dados automaticamente.

Os cards mostram título, avatares e, somente quando existentes, prazo, progresso de checklist e quantidade de anexos. Comentários, vínculo do chamado e conteúdo completo ficam no modal. Avatares são irmãos do botão de abertura, nunca botões aninhados; eventos do avatar não alcançam a abertura nem o puxador de arraste. O popover nativo auto exibe nome e foto ampliada, fecha com Escape/clique externo e respeita o viewport. Fotos novas usam recorte real de pixels, definido antes do envio, e apresentação circular; falta/falha de imagem retorna às iniciais. Veja limites e processamento em [IDENTIDADE.md](IDENTIDADE.md).

Listas podem ter ícone opcional Lucide: entrada, lista, círculo, relógio, execução, concluído, bandeira, arquivo, erro, ferramenta, foguete e estrela. Seletor por botões com nomes e estado pressionado; Sem ícone remove a escolha. Backend valida a allowlist. Listas existentes permanecem com Icone nulo. Dependência adicionada: lucide-react **1.86.0**.

Migration adicional: **20261203003705_FotosUsuariosEIconesListas** (timestamp UTC), aplicada em desenvolvimento e no banco isolado. Acrescenta Icone opcional em ListasQuadros e tabela FotosUsuarios; não altera usuários, chamados, cards, posições ou fotos de anexos existentes.

Teste tests/compact-profile/check.cjs usa porta 5092 e artifacts/compact-api (dotnet build src/Grav8Workflow -c Release -o artifacts/compact-api), com os mesmos requisitos de SQL/Playwright/User Secrets da suíte Kanban. Exercita fotos e seus controles, ícones, cards compactos, acesso autorizado, popover, arraste e viewports.
