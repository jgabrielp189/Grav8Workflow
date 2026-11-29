# Anexos

Upload, listagem, prévia de fotos/vídeos e download autorizados por chamado. `AcessoChamados` verifica as permissões da área e do recurso; anexar exige a mesma permissão de criação de chamados. Upload exige token anti-CSRF e chave GUID de envio, protegida por índice único contra repetição concorrente.

`AnexoChamado` guarda apenas metadados no SQL Server. `ArmazenamentoAnexos` valida extensão, assinatura, formato básico e tamanho, calcula SHA-256, comprime com GZip e armazena a menor versão em diretório privado. Compressão sem perda: nome e bytes do original são restaurados no download; prévia de vídeo suporta Range sem descomprimir tudo na memória.

Arquivo é concluído em disco antes da confirmação no banco, com nova verificação de permissão na transação. Falhas tentam remover arquivos sem referência; em commit ambíguo, uma consulta independente confirma a referência antes de excluir. `LimpezaAnexos` reconcilia resíduos sem referência com mais de 24 horas; não exclui nada quando não consegue consultar o banco. Temporários de download usam DeleteOnClose.

Limites iniciais: foto 10 MB, vídeo 50 MB, documento 20 MB, até 5 selecionados por vez na interface e um por requisição multipart. Formatos e configuração por ambiente estão no README da raiz. Retenção de anexos válidos e integração antimalware permanecem decisões futuras. Não há exclusão de anexos pela interface nesta entrega.
