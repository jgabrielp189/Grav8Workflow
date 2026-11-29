# Quadros

Quadros, colunas e cards vinculados a chamados. Cards guardarão apenas sua organização; coluna e status continuarão separados. Ordenação exigirá controle de concorrência e persistência consistente.

Adicionar endpoints, regras de negócio e persistência conforme a implementação de funcionalidades reais. Usar o WorkflowDbContext compartilhado; operações entre módulos devem passar pelo módulo responsável. Nenhuma operação de negócio está exposta nesta etapa.
