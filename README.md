# Central COPEL v0.7.1

- **Dados não somem mais entre abas**: se a Central estiver aberta em duas abas, a aba antiga recebe as alterações na hora e é impedida de gravar dados velhos por cima (era o que fazia os processos "sumirem").
- **Banco interno do navegador (IndexedDB)** com cópia de tudo a cada alteração; se o armazenamento rápido encher ou for apagado, os dados são recuperados ao abrir.
- **Backup e histórico** (`#backup`): cópia automática do dia, antes de importar o Trello, antes de restaurar e antes de qualquer alteração que reduza os processos; restaurar qualquer cópia; baixar e restaurar arquivo; lembrete na Visão geral quando o último backup baixado tiver mais de 7 dias. O navegador é solicitado a não apagar os dados sozinho.
- Menu: logo da COPEL sem fundo branco e logo do Núcleo Regional de Saúde no rodapé; nomes "Central COPEL" e SESAB retirados.

## v0.7

## Novidades da v0.7

- **Visual institucional**: menu lateral azul-marinho com ícones desenhados, fonte Inter, busca rápida de processo ou nº SEI no topo (Ctrl+K).
- **Monitoramento** (`#monitoramento`): uma lista única de avisos separada por quem precisa agir (Ação da COPEL, Novidades, Acompanhar, Corrigir dados). Cada aviso traz a prova (documento ou andamento) e o próximo passo. "Visto" esconde até surgir fato novo; "Adiar" esconde por 2 dias úteis.
- **Quadro de produtividade** (`#produtividade`): finalizado com sucesso = Nota de Ordem Bancária (NOB) ou despacho de arquivamento, na data em que o documento entrou no SEI. Mostra finalizados, tempo mediano até a NOB (dias úteis), entradas × finalizações, por responsável, onde o tempo é gasto, CSV e modo apresentação.
- **Esquema do processo** (`#esquema/<id>`): 10 fases iguais às listas do Trello (Demanda → Autorização → Instrução → DED/DOD → Disputa PCE → AFM e empenho → Entrega → Liquidação → NOB → Finalizado), reconhecidas pelo nome dos documentos. Mostra onde o processo está aberto, o último fato real, valor, itens do memorando e a linha do tempo.
- **Revisor de documentos**: o Conector lê o texto dos despachos, memorandos, DFD, TR, DOD e AFM e aponta cabeçalho com outro número de processo, campo de modelo não preenchido ("[Insira…]") e objeto em branco.
- **Regras do monitoramento** (`#regras`): prazos dos avisos, textos de finalização e de cancelamento, feriados extras. Ao salvar, mostra quantos processos mudaram de situação.
- **Trello × SEI**: aponta cartão atrasado em relação ao SEI, "cancelado" sem documento de cancelamento e "finalizado" sem NOB. Cartões arquivados e duplicados do mesmo número SEI não entram na conta.
- **Planejamento**: o código SIMPAS lido no memorando sugere o processo SEI do item ("sugerido pelo SEI · vincular").
- Dias úteis com feriados nacionais e da Bahia (2 de julho, Carnaval, Sexta-feira Santa, Corpus Christi, 20 de novembro).
- Armazenamento enxuto: andamentos de blocos e assinaturas não são guardados; processos finalizados são compactados se o navegador ficar sem espaço.

Requer o **Conector COPEL v0.4** (leitura completa). O conector v0.2/v0.3 continua funcionando para documentos novos, mas sem fases, revisor e produtividade.

Testes: `npm test` (regras de documentos com textos reais, fases e avisos com 4 processos reais, sincronização).

## Histórico — versão 0.4

## Atualizar o site

1. Antes de atualizar, exporte um backup em Relatórios na Central atual.
2. Extraia Central-COPEL-v0.4-GitHub.zip e envie o conteúdo extraído para a raiz do mesmo repositório GitHub. Substitua os arquivos antigos e preserve a pasta assets. Não envie apenas o ZIP.
3. Aguarde a publicação do GitHub Pages e atualize o site com Ctrl+F5.
4. Os dados continuam no mesmo navegador e endereço. Não limpe os dados do navegador. Não precisa importar o Trello novamente se os processos já estão cadastrados.
5. Instale o conector v0.2 seguindo seu LEIA-ME. Os pacotes do site e do conector são separados.

Nunca envie o JSON privado do Trello, backups ou consultas dos processos ao repositório público. Este pacote não inclui a exportação real do quadro.

## Revisão na abertura

Com o conector habilitado, uma aba autenticada do SEI aberta e a opção “Revisar os processos ao abrir” marcada, abrir a Central inicia a fila de consultas. O intervalo mínimo padrão é de 15 minutos entre lotes concluídos. “Atualizar agora” permite antecipar uma revisão. O intervalo não agenda consultas com o site fechado.

A tela inicial mostra progresso, novidades ainda não marcadas como vistas, prazos de acompanhamento, metas locais, pendências de checklist, divergências e falhas. Em Atualizações é possível escolher os processos monitorados. Por padrão entram os ativos e os finalizados com checklist pendente; modelos, arquivados e cancelados ficam fora.

O conector usa uma aba separada para pesquisar um processo por vez. A primeira consulta cria uma referência; não anuncia documentos antigos como novos. Nas próximas compara números dos documentos e metadados observados. O painel salva cada consulta antes de autorizar o próximo processo. Entregas repetidas não duplicam o resultado. Mantém até oito consultas por número SEI e os dados continuam locais neste navegador.

Se o login expirar, o lote para com aviso. Entre no SEI e clique em Continuar revisão. Se fechar a Central, a revisão pausa ao detectar a ausência da aba; reabra para continuar. Fechar o Chrome ou recarregar a extensão pode perder a fila temporária; uma nova abertura inicia outra consulta. Os resultados já salvos permanecem.

## Como interpretar

- Documento observado pela primeira vez: apareceu em uma consulta posterior à referência. Não comprova a data em que chegou à sua unidade.
- Prazo vencido / meta excedida: regras locais cadastradas; não são uma avaliação de prazo legal. O tempo de etapa depende do histórico disponível do Trello e de registros locais.
- Evidência localizada: documento candidato para um item de checklist. Requer conferir conteúdo e adequação. Nenhum item é concluído automaticamente.
- Consulta parcial: nem todos os dados puderam ser lidos. Não prova ausência de documentos.
- Falha: a consulta não foi concluída. Não significa que o processo ficou sem alterações.

A leitura usa a interface do SEI; não é integração oficial por API. Lê a árvore de documentos, indicação de assinatura, unidades disponíveis, referência do despacho exibido e histórico de andamento quando acessível. Não lê integralmente todos os PDFs, não assina, não tramita nem altera processos. Mudanças na interface podem exigir ajustes.

## Validação desta entrega

Passaram verificações de sintaxe, construção do pacote e testes simulados de fila única, bloqueio entre abas, confirmação de gravação, reentrega, falha de armazenamento, pausa sem login, comparação de documentos, preservação após importação Trello e renderização de dez telas. O campo e o botão da pesquisa rápida foram conferidos na sessão real do SEI. O lote completo da extensão ainda precisa de teste piloto após instalação; esta entrega não afirma funcionamento integral já validado em produção.

## GitHub / desenvolvimento

O site é estático e pode ser publicado diretamente na raiz, como nas versões anteriores. Também aceita `npm run check` e `npm run build`; a construção gera dist/. Não há dependências externas para instalar. A extensão exige Chrome e só se conecta aos caminhos Sistema-COPEL e Painel-Cordeiro em rch-kym.github.io. Para outro endereço, será necessário ajustar o manifesto e a lista de portais autorizados.
