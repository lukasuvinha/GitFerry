# Recursos e comandos

[English](../FEATURES.md) · **Português (Brasil)**

[README](../../README.pt-BR.md) · [Configuração](SETUP.md) · [Recursos](FEATURES.md) · [Segurança](SECURITY.md) · [Limites](LIMITS.md)

## Como um sync funciona

1. Calcula o hash dos arquivos locais (com cache por data de modificação e tamanho, então é rápido).
2. Lê o branch remoto. Se nada mudou em nenhum dos lados, para depois de uma requisição.
3. Compara cada arquivo com a versão do último sync (uma comparação de três vias):
   - mudou só neste aparelho → envia; mudou só no repositório → baixa
   - apagado só de um lado → apaga do outro (para a lixeira)
   - mudou dos dois lados → mescla, ou resolve o conflito
4. Envia tudo como **um commit**. Se outro aparelho enviou nesse meio-tempo, lê as mudanças novas e tenta de novo. O que já foi baixado fica anotado, também quando o envio falha, então a tentativa seguinte não toma isso por uma edição feita neste aparelho.

## Sincronização

- **Gatilhos:** ao iniciar, depois de edições (com espera), por tempo, quando o app volta para a frente ou vai para o segundo plano, e manualmente.
- **Modos:** sync nos dois sentidos, só backup (envia; nunca muda os seus arquivos, e quando o repositório também mudou um arquivo, a versão dele é guardada ao lado da sua como cópia de conflito) ou só baixar (cópia somente leitura).
- **Escopo:** padrões de exclusão no estilo gitignore (`*`, `**`, `?`, `/` para ancorar, `!` para incluir de novo; vale o último padrão que bater; colchetes são literais) e um tamanho máximo de arquivo. Arquivos fora do escopo nunca são tocados em nenhum dos lados. Com *Mostrar o estado do sync no explorador de arquivos* ligado, arquivos e pastas que não sincronizam aparecem esmaecidos (dica *Não sincronizado*). O menu do arquivo tem **Git: Deixar este arquivo fora da sincronização** e, para o que os seus padrões deixam de fora, **Git: Incluir na sincronização**; o comando **Editar padrões de exclusão** abre os padrões numa janela.
- **Deixar uma nota de fora com `sync: false`:** uma nota cujas propriedades (frontmatter) dizem `sync: false` fica no aparelho: nunca é enviada, e uma cópia que já está no repositório fica como está (não é apagada nem baixada por cima da nota local). Vale assim que você digita, mesmo sincronizando logo em seguida. Os outros aparelhos a sincronizam normalmente, a não ser que a cópia deles diga o mesmo. Ligado por padrão (*Respeitar sync: false no frontmatter*).
- **Cofre numa pasta do repositório** (Configurações → *Pasta no repositório*, ou o passo do repositório no assistente): guarda o cofre, por exemplo, em `vaults/personal/` de um monorepo ou de um repositório usado por vários cofres. Tudo fora dessa pasta nunca é baixado, alterado ou apagado. Mudar a pasta começa uma comparação nova que não apaga nada, mas os arquivos que já estão no novo lugar são baixados para o cofre, e os arquivos do cofre são enviados para lá (o plugin pergunta antes e avisa quando a pasta já tem arquivos). Com vários cofres num repositório, dê a cada um a sua pasta: as pastas não podem ficar uma dentro da outra (`vaults/a/` e `vaults/a/b/`), e nenhum cofre pode usar a raiz do repositório enquanto outros usam subpastas, senão um cofre veria os arquivos do outro como seus. Cada cofre numa pasta tem o próprio marcador de criptografia de ponta a ponta (`<pasta>/.vault-sync/encryption.json`), então criptografar um cofre não afeta os outros.
- **Pasta de configurações, parte por parte:** ligue a sincronização da pasta de configurações e escolha separadamente aparência e temas, snippets CSS, atalhos, configurações principais, quais plugins ficam ligados e as configurações dos plugins. **Escolher por plugin** define plugins individuais como "configurações" ou "só este aparelho", o que é útil para plugins que guardam caminhos específicos do aparelho. Os seus padrões de exclusão continuam tendo a última palavra, exceto em três regras fixas: o código de plugins (tudo na pasta de um plugin, menos o `data.json`) nunca sincroniza, a pasta do próprio GitFerry nunca sincroniza, e as configurações de plugins (`data.json`) só sincronizam com a criptografia de ponta a ponta ligada. Instale os plugins pela loja da comunidade em cada aparelho. Plugins ligados pelo repositório ficam desligados num aparelho até você confirmá-los lá; plugins desligados em outro aparelho são desligados aqui também.
- **Arquivos ocultos** (opcional): arquivos e pastas no topo do cofre cujos nomes começam com ponto, como `.github/` ou `.editorconfig`. Ligue **Arquivos ocultos dentro de pastas** para incluir também os que estão dentro das suas pastas de notas (por exemplo `Notes/.assets/`). Nunca `.git`, `.trash` ou a pasta de configurações.
- **`.gitignore`** (opcional): os arquivos listados nos `.gitignore` do cofre não sincronizam (um `.gitignore` dentro de uma pasta vale para aquela pasta, como no Git), e os próprios `.gitignore` sincronizam para todos os aparelhos. Mais de 128 KB de regras somadas param o sync com uma mensagem, em vez de travar o app ou enviar o que você excluiu.
- O comando **Sincronizar arquivo atual agora** sincroniza só a nota aberta; o resto espera o próximo sync. **Sincronizar ao abrir uma nota** (opcional) busca a versão mais recente dela antes, no máximo a cada 30 segundos.
- **Renomeações e movimentações** são detectadas, também quando o arquivo foi editado ao mesmo tempo. Nada é baixado de novo, abas abertas e favoritos acompanham o arquivo, e mover uma pasta inteira não dispara a trava de exclusão. Linhas que uma nota compartilha com as vizinhas (um modelo) não contam, então uma nota apagada e uma nota nova do mesmo modelo não são confundidas com uma renomeação.
- **Fim de linha:** uma mudança que é só CRLF ↔ LF é ignorada (ligado por padrão).
- **Rápido no celular:** só os arquivos cuja data mudou, ou que o Obsidian informa como editados, são conferidos de novo, com uma varredura completa periódica como rede de segurança. O cálculo de hash dá lugar à interface, para o Obsidian nunca travar.

## Mesclagem e conflitos

Quando um arquivo mudou dos dois lados, escolha o que acontece: **mesclar automaticamente** (padrão: mudanças em linhas diferentes são combinadas, e as duas versões são guardadas quando as mesmas linhas mudaram), mesclar com marcadores `<<<<<<<`, manter as duas, **perguntar toda vez**, este aparelho vence ou o repositório vence.

- O Markdown é mesclado linha a linha. O frontmatter é mesclado chave por chave, e listas como `tags` e `aliases` são mescladas como conjuntos: acrescentar a tag A no celular e a tag B no notebook dá as duas.
- Arquivos `.canvas` e JSON são mesclados cartão por cartão e configuração por configuração.
- **Marcadores de conflito no editor:** quando uma nota contém blocos `<<<<<<<` / `=======` / `>>>>>>>` (de *mesclar com marcadores*, ou de qualquer outro lugar), cada bloco ganha os botões **Manter este aparelho**, **Manter o repositório** e **Manter os dois**, dentro da própria nota. Os dois lados ganham cores e as linhas dos marcadores viram etiquetas pequenas. Se um dos lados tiver uma linha parecida com um marcador, o plugin guarda as duas versões como arquivos em vez de escrever marcadores.
- Com **Perguntar toda vez**, um diálogo lado a lado deixa você manter a versão deste aparelho, a do repositório ou as duas, para cada bloco alterado.
- Uma cópia de conflito pode ser **resolvida** depois, pelo painel de status: escolha mudança por mudança (imagens e outros arquivos binários: escolha a versão inteira), o resultado vai para a nota e a cópia vai para a lixeira. A versão que estava na nota também vai para a lixeira. Se a nota ou a cópia mudou com o diálogo aberto, nada é trocado e o plugin pede para tentar de novo. As cópias de conflito aparecem na lista mesmo antes de o sync ser configurado.
- Dois conflitos na mesma nota nunca sobrescrevem as cópias um do outro.

## Backups e histórico

- Um commit por sync. Os commits levam uma linha `Device:`, então dá para ver qual aparelho fez cada mudança.
- **Histórico de versões** de qualquer arquivo pelo menu do arquivo (**Git: Histórico de versões**, ao lado do *Abrir histórico de versões* do próprio Obsidian Sync), com **Comparar com o atual**. O histórico acompanha o arquivo através das renomeações: versões de antes de uma renomeação mostram o nome que o arquivo tinha na época, e abrem e restauram corretamente.
- **Linha do tempo:** percorra cada sync e snapshot, e restaure o cofre inteiro ou uma única pasta a um ponto anterior. As restaurações são commits novos, então o histórico nunca é reescrito e uma restauração pode ser desfeita do mesmo jeito.
- **Histórico de sincronização** (faixa lateral, **Abrir histórico de sincronização** ou *Ferramentas* no painel de status): abre como uma janela por cima das notas (no celular, uma folha que sobe de baixo e fecha arrastando para baixo). Cada sync com data, aparelho e autor, e os arquivos alterados (adicionados, modificados, apagados, renomeados; nomes criptografados aparecem decifrados). Clique num arquivo para ver o diff, restaure um único arquivo, veja os arquivos naquele ponto ou restaure uma pasta ou o cofre inteiro. Filtre por caminho, carregue syncs mais antigos; funciona pelo teclado e no celular.
- **Usar a versão do repositório** de um arquivo (em *Comparar com o repositório*, na lista de arquivos editados do painel de status, no menu do arquivo e num comando): troca o arquivo deste aparelho pela versão mais recente do repositório. A versão deste aparelho vai para a lixeira antes, e o próximo sync não envia nada para esse arquivo. Se a nota mudar bem nesse momento, ou tiver texto digitado e ainda não salvo, nada é trocado e o plugin pede para tentar de novo. Restaurar uma versão do histórico funciona do mesmo jeito.
- **Mudanças desde o último sync no editor:** linhas adicionadas, alteradas ou apagadas desde o último sync ficam marcadas ao lado do texto (computador e celular). Clique ou toque numa marca para ver o texto do último sync e **Reverter**; ou use **Reverter esta alteração**, **Ir para a próxima alteração** e **Ir para a alteração anterior**. O texto do último sync é lido uma vez por versão e guardado na memória, decifrado no aparelho; arquivos acima de 1 MB e arquivos binários não ganham marcas. Desligue em *Configurações → Comportamento do sync*.
- **Quem alterou esta linha por último:** percorre as últimas 30 versões do arquivo no aparelho (então funciona com criptografia), acompanhando o arquivo através das renomeações, e mostra a data, o aparelho e o commit da última mudança na linha sob o cursor, com um botão para abrir aquela versão. Também aparece no balão da mudança, para a linha como ela estava no último sync. Funciona também nas pastas compartilhadas, pelo repositório próprio da pasta.
- **Recuperar arquivos excluídos**, além de tags de snapshot diárias ou manuais.
- **Resolver divergência** (*Ferramentas* no painel de status, ou um comando): compara este dispositivo com o repositório sem mudar nada e lista o que está só aqui, só no repositório e diferente nos dois. Você escolhe o lado que vence; a próxima tela lista cada arquivo antes de qualquer mudança, e *Cancelar* em qualquer passo não muda nada. *O repositório vence* iguala este dispositivo ao repositório e descarta as mudanças locais não sincronizadas (arquivos substituídos e removidos vão para a lixeira antes). Ele substitui os dois botões *Igualar*; os dois comandos continuam na paleta de comandos.

## Veja antes de sincronizar

- **Diffs visuais:** lado a lado no computador, em uma coluna no celular.
- **Revisar alterações e sincronizar:** cada mudança pendente com uma caixa de seleção e um diff. Arquivos desmarcados ficam como estão, dos dois lados, até o próximo sync. Ligue *Revisar antes da sincronização manual* para tornar isso o padrão.
- **Pré-visualizar sincronização (simulação)** lista o que o próximo sync faria, com diffs, e não muda nada.
- **Painel de status da sincronização**. Abra pelo ícone na faixa lateral (um branch do Git), pelo comando *Abrir painel de status da sincronização* (com o mesmo ícone na barra de ferramentas do celular), pelo botão **Abrir status** no topo das configurações do GitFerry, ou pela barra de status no computador. Ele abre como uma janela por cima das notas, no celular e no computador, e fecha de volta para elas; não abre sozinho quando o Obsidian inicia. Para mantê-lo como aba numa barra lateral (prático no computador, à direita), escolha *Painel lateral* em Configurações → *Somente este dispositivo* → *Onde o painel de status abre*, e depois o lado em *Lado do painel*; aí abrir o status abre essa barra lateral (a gaveta, no celular) e mostra a aba. O ícone da faixa mantém o desenho e muda de cor conforme o estado, com um ponto quando precisa de atenção e um "!" num erro, para o estado não depender só da cor; a dica diz qual é o estado. Enquanto o GitHub responde, barras cinza guardam o lugar da lista de dispositivos, do tamanho que ela teve da última vez neste aparelho, para os botões de baixo não saírem do lugar. Com a opção *reduzir movimento* do sistema ligada, o ícone de sync não gira, e a folha do celular e as roletas da pausa mudam de posição sem deslizar. O botão das configurações e a opção de painel lateral são acréscimos: o ícone da faixa, o comando e a barra de status continuam onde estavam.
  - **Agora:** um estado (não configurado, sincronizando, precisa de atenção, pausado, erro, conflitos, nunca sincronizou, em dia). **Sincronizar agora** fica sempre visível: quando uma configuração bloqueia o sync, ele fica desativado com o motivo, e o botão que resolve aparece ao lado. O motivo é uma frase curta que cita esse botão pelo nome (*Nenhum token configurado. Clique em **Abrir configurações**.*); o aviso de validade do token cita **Criar um novo token** do mesmo jeito.
  - **Próximo sync:** quando e por quê (pausado até, economia de bateria, depois da sua edição, periódico, nova tentativa automática depois de uma falha, ao abrir ou voltar, só manual).
  - **Último sync** e **histórico** das últimas 20 execuções, com filtros Todos, Erros, Pulados e Conflitos. O histórico fica neste aparelho, na pasta do plugin, que nunca sincroniza.
  - cada erro explicado: o que significa e o que fazer, com um botão de correção. Uma falha que costuma passar sozinha (sem conexão, GitHub sem responder, erro do servidor, outro aparelho sincronizando no mesmo momento) ganha **nova tentativa automática** depois de 1, 2, 5, 15 e depois a cada 30 minutos (quando o GitHub não respondeu, nunca antes do tempo limite daquele pedido, que ainda pode estar em andamento), e o cartão diz em que horário; quando o sistema avisa que a rede voltou, a tentativa roda poucos segundos depois. Pausado ou com economia de bateria, não tenta sozinho, e o cartão diz isso. Para tentar na hora, use **Sincronizar agora**.
  - arquivos editados desde o último sync, e se o repositório tem mudanças mais novas
  - cópias de conflito, com os botões **Resolver** (escolha mudança por mudança, depois a cópia vai para a lixeira), Comparar, Abrir e Apagar cópia
  - arquivos pulados no último sync e o motivo, com **Tentar de novo** nos motivos passageiros (editado durante o sync, deixado de fora na revisão e parecidos), só dentro do escopo do sync; com *Revisar antes da sincronização manual* ligado, ele abre a revisão só com aquele arquivo. Os arquivos mantidos só no repositório também aparecem.
  - quando cada aparelho sincronizou pela última vez e a cota da API (GitHub)
  - **Diagnóstico:** ver o log, copiar o diagnóstico (sem os tokens; *Last error* também mostra a falha mais recente depois de um sync que a resolveu), copiar o plano do próximo sync (nomes de arquivo e contagens, nunca conteúdo; com criptografia, só contagens) e **Apagar log e histórico** (pergunta antes)
- **Explorador de arquivos:** um ponto nos arquivos editados desde o último sync, um alerta nas cópias de conflito, e os arquivos que não sincronizam esmaecidos com *Não sincronizado* (pode ser desligado). O menu do arquivo ganha *Git: Deixar este arquivo fora da sincronização* e *Git: Incluir na sincronização*.
- **Notificações:** por padrão, um aviso curto quando um sync mudou arquivos no celular (que não tem barra de status), e só erros no computador. Os erros aparecem no seu idioma, com uma dica da causa provável (login vencido, repositório não encontrado, limite de requisições, problema no servidor ou na rede).
- **Log de sync**, barra de status (computador; opcionalmente com o tempo até o próximo sync e o nome do branch) e o ícone de sincronizar girando na faixa lateral durante o sync. Os ícones de sincronizar, de status e de histórico têm desenhos do Git (comparar, branch, commit), para não serem confundidos com o Obsidian Sync.

## Criptografia de ponta a ponta

Configurações → *Criptografia de ponta a ponta*, ou no assistente de configuração.

- O conteúdo e os nomes dos arquivos são criptografados no seu aparelho antes do envio, com AES-256-GCM. A chave vem da sua senha por PBKDF2-SHA256 com 600.000 iterações, e os nomes dos arquivos viram caminhos opacos. As mensagens de commit também não citam arquivos: só dizem quantos foram adicionados, atualizados, renomeados ou apagados (`{{files}}` fica vazio).
- O conteúdo de cada arquivo fica preso ao caminho dele, então um arquivo movido ou trocado no repositório por outra pessoa não abre como outro arquivo. A detecção de mudanças, a mesclagem, o histórico, a restauração e a linha do tempo continuam funcionando; as renomeações continuam sendo reconhecidas pelo conteúdo.
- **Atualizar a criptografia** (repositórios criptografados antes da 1.8.0, pelo diálogo de criptografia ou pelas configurações): criptografa de novo cada arquivo uma vez, com a mesma senha, num commit, para que cada arquivo também fique preso ao caminho. Os outros aparelhos mudam no próximo sync; aparelhos com versões do plugin anteriores à 1.8.0 param de sincronizar até atualizar. A partir daí o formato antigo é recusado, exceto em versões que você abre ou restaura do histórico.
- Os outros aparelhos destravam com a mesma senha. Um aparelho sem ela, ou com outra, é recusado em vez de baixar arquivos ilegíveis.
- **Deixou de usar criptografia de propósito?** Um aparelho que lembra de um repositório criptografado não envia notas em texto aberto para ele por conta própria. Quando não houver mais arquivos criptografados no repositório, abra o diálogo de criptografia e escolha *Este cofre não é mais criptografado*, ou ative a criptografia de novo ali mesmo.
- Para criptografar um repositório que já existe, *Remover cópias não criptografadas* apaga os arquivos antigos em texto puro num commit. O histórico ainda os contém, então, para privacidade total, comece com um repositório novo e vazio.
- **Não existe recuperação de senha.** Guarde-a num gerenciador de senhas.

## Configurações por aparelho

Configurações → *Somente este dispositivo*. Ficam guardadas no aparelho e nunca são sincronizadas.

- Sincronize só algumas pastas (por exemplo `Daily/` no celular) e exclua mais padrões.
- **Anexos sob demanda:** arquivos acima de um limite de tamanho ficam no repositório e aparecem numa lista, em vez de serem baixados. No celular, o padrão é 20 MB. Baixe-os pelo painel de status, por **Baixar arquivos que não estão neste dispositivo**, ou pelo botão **Baixar** que o modo de leitura mostra no lugar de um anexo que falta. Um arquivo baixado continua sincronizado naquele aparelho.
- **Limite de tamanho por aparelho para enviar:** arquivos deste aparelho acima de **Não enviar arquivos maiores que este número de megabytes** (*Somente este dispositivo*) não são lidos nem enviados, para que um arquivo grande não esgote a memória do celular. Eles aparecem como pulados, no resultado do sync e no painel de status, e nunca são apagados de nenhum lado. A sincronização de um arquivo assim fica suspensa naquele aparelho: renomeá-lo ou apagá-lo ali também não é sincronizado, então o repositório e os outros aparelhos continuam com ele. No celular, o padrão é 20 MB; no computador vale só o limite geral (50 MB por padrão). Arquivos grandes são enviados um de cada vez.
- **Liberar espaço** remove cópias locais de que este aparelho não precisa, mas só quando são idênticas à cópia do repositório. Cada arquivo é conferido de novo logo antes de sair: o que você mudou com a pergunta aberta fica. Eles sempre vão para a lixeira, mesmo com o Obsidian configurado para apagar de vez.
- **Onde o painel de status abre:** uma janela por cima das notas (padrão, no celular e no computador), ou *Painel lateral*, uma aba que fica numa barra lateral. Com o painel lateral, uma segunda escolha, *Lado do painel*, define a barra da direita ou da esquerda no computador e a gaveta da esquerda ou da direita no celular (as gavetas abrem puxando da borda).
- Mudar as opções de escopo do sync acima dispara uma comparação completa no próximo sync.

## Pastas compartilhadas

Configurações → *Pastas compartilhadas*. Sincronize uma pasta com um repositório próprio, por exemplo `Work/` ↔ `team/notes`, enquanto o resto do cofre continua no seu repositório privado. O compartilhamento vem **desligado** e é ligado em cada aparelho (*Ativar compartilhamento neste dispositivo*); uma pasta compartilhada que chegou pelo arquivo de configurações do plugin espera uma confirmação em cada aparelho.

- A pasta corresponde à raiz do repositório compartilhado, para que os colaboradores possam usá-lo como um cofre ou repositório normal, ou a uma pasta dentro dele (por exemplo `docs/`), deixando o resto do repositório em paz.
- **Markdown amigável ao GitHub** (opcional, por pasta compartilhada): as notas são guardadas de um jeito que fica legível no GitHub (wikilinks viram links normais, callouts viram alertas do GitHub, `==destaques==` viram `<mark>`), enquanto o seu cofre mantém o texto exato do Obsidian. Um pequeno comentário oculto depois de cada trecho convertido permite voltar exatamente ao original; se um colaborador editar esse trecho no GitHub, a edição dele vence.
- Clique com o botão direito numa pasta → **Git: Compartilhar esta pasta com um repositório…** para começar.
- Cada pasta compartilhada tem o próprio estado, pode usar o próprio token e sincroniza depois do cofre principal. O estado dela aparece no painel de status. O limite de tamanho do aparelho para enviar também vale dentro dela.
- **Uma pasta compartilhada desligada ou não confirmada num aparelho fica sem backup naquele aparelho:** o repositório dela não é acessado ali e o principal a deixa de fora. O painel de status e as configurações a marcam, e um aviso diz isso uma vez.
- **As pastas compartilhadas não têm criptografia de ponta a ponta**, mesmo quando o cofre tem: os colaboradores as leem no GitHub. Um compartilhamento criptografado e opcional entre usuários do GitFerry está planejado.
- O repositório principal nunca toca nas pastas compartilhadas.

## Idiomas e busca nas configurações

A interface segue o idioma do Obsidian. Cada tela e mensagem de erro está disponível em inglês, chinês simplificado, alemão, espanhol, francês, japonês, coreano e português (Brasil). Correções são bem-vindas, e adicionar um idioma é um arquivo: veja [docs/TRANSLATING.md](TRANSLATING.md). No Obsidian 1.13+, as configurações do plugin aparecem na busca de configurações do Obsidian. O log de sync e o *Copiar diagnóstico* continuam em inglês, para que os relatos de bug sejam legíveis.

## Controle e conveniência

- **Pausar a sincronização automática** (painel de status, Configurações → *Somente este dispositivo* ou comandos): o botão **Pausar** abre um menu com **30 minutos**, **1 hora**, **Até amanhã (8h)** (8 da manhã, no fuso do aparelho; antes das 8h o item diz **Até as 8h** e acaba na mesma manhã), **Até eu retomar** e **Personalizado…** (o momento em que ela acaba: o calendário do mês já vem aberto na janela, com hoje selecionado e só os dias até 7 dias à frente disponíveis, e embaixo a hora em roletas de rolagem para hora e minuto, mais AM/PM quando o idioma do aparelho usa 12 horas; funciona com toque, roda do mouse, arrastar e teclado; um horário no passado ou a mais de 7 dias é recusado com mensagem). Pausado, o cartão de status diz *Pausado até 15:30* (com o dia, se acabar em outro dia, ou *até você retomar*) e o botão vira **Retomar**. A pausa fica guardada no aparelho, sobrevive a reiniciar o Obsidian e acaba sozinha no horário; se algum sync automático estiver ligado, o GitFerry sincroniza assim que ela acaba. O sync manual continua funcionando.
- **Economia de bateria** (este aparelho): sem sync por tempo, sem sync depois de cada edição, ao abrir uma nota ou ao sair do app; sincroniza ao iniciar, quando você volta ao Obsidian e manualmente.
- **Mudanças no servidor:** um ponto no ícone da faixa lateral e na barra de status quando outro aparelho enviou e este ainda não sincronizou (conferido a cada 5 minutos enquanto o Obsidian está aberto).
- **Escolha de repositório e branch** (Configurações → *Repositório* / *Branch* → *Escolher*): escolha entre os repositórios que o seu token ou o app conectado podem usar, e troque de branch ou crie um, por exemplo um branch de rascunhos. Trocar começa uma comparação nova; nada é apagado.
- **Abrir ou copiar o link de uma nota no servidor:** menu do arquivo (**Git: Abrir no …** / **Git: Copiar link no …**) ou comandos; os links apontam para o último commit sincronizado. Também as páginas de histórico.
- **Igualar o repositório a este dispositivo** (*Este dispositivo vence* em *Resolver divergência*, ou um comando): um commit para a frente que envia as versões deste aparelho e apaga o que não está aqui (continua no histórico). Não aparece num aparelho que só baixa.
- **Manter pastas vazias** entre aparelhos (desligado com criptografia).
- **Deixar uma pasta fora** pelo menu do arquivo (**Git: Deixar esta pasta fora da sincronização**).
- **Nomes que o Windows não aceita** (como `a:b.md`) aparecem no painel de status; um aparelho Windows os pula em vez de falhar.
- **Versões do plugin:** os commits registram a versão do plugin, e o painel de status avisa quando os aparelhos rodam versões diferentes: um cartão mostra este aparelho primeiro e depois cada um dos outros numa linha, com a versão e se ela é **mais antiga** ou **mais nova**, do mais antigo para o mais novo. Só contam os aparelhos ativos e visíveis.
- **Dispositivos** no painel de status saem dos últimos commits (cada um registra o nome do aparelho e a versão do plugin). Aparelhos sem sync há mais de 30 dias ficam escondidos por padrão (7, 30, 90 ou 365 dias, escolhidos no painel). Cada linha mostra um ícone do tipo de aparelho (celular, tablet, notebook ou computador, tirado do nome; um neutro quando o nome não diz), o nome inteiro do aparelho (até 64 letras, em quantas linhas precisar), e a versão do plugin e o último sync embaixo; o botão **⋮** (*Opções*), sempre à direita, guarda as ações dele: **Esconder** tira um aparelho da lista na mão, e **Juntar com…** junta o nome antigo ao nome novo do mesmo aparelho (um laptop renomeado volta a ser um aparelho só; **Separar** desfaz). Ele pergunta antes, e avisa quando os dois nomes vêm sincronizando alternados, sinal de dois aparelhos em uso. Uma junção já gravada entre dois aparelhos assim não é seguida: eles aparecem separados, com um aviso e o botão **Separar**. O aparelho que você está usando aparece sempre com o próprio nome. Os escondidos são contados e listados em *N dispositivo(s) escondido(s)*, com **Mostrar de novo**. Essas escolhas ficam no repositório (`.vault-sync/devices.json`, ao lado do marcador de criptografia), então valem em todos os aparelhos; guardam só nomes de aparelho e o número de dias, nunca um token. Salvar faz um commit pequeno, só com esse arquivo, e não está disponível num aparelho no modo só baixar.
- **Copiar diagnóstico** para um relato de bug, com os tokens escondidos.
- **Mensagens de commit:** um modelo com `{{device}}`, `{{summary}}`, `{{count}}`, `{{files}}` (os caminhos alterados, os 10 primeiros e depois "and N more"), `{{trigger}}` (`manual`, `startup`, `change`, `interval`, `resume`, `background`, `open` ou `close`), `{{date}}` (horário ISO) e `{{date:YYYY-MM-DD HH:mm}}` (qualquer formato do moment.js), com pré-visualização ao vivo nas configurações. Um segundo modelo opcional é usado nos syncs automáticos. **Sincronizar com uma mensagem própria…** pede a mensagem de um sync.
- **Sincronizar e fechar o Obsidian** (comando do computador): sincroniza e só fecha o Obsidian se todas as partes do sync deram certo (repositório principal e pastas compartilhadas; senão, lista o que falhou). Quando uma janela do computador é fechada sem ele, o plugin começa um último envio das edições pendentes, mas a janela não consegue esperar o fim (veja [Limites](LIMITS.md)).
- **Extras da barra de status** (computador, opcional): tempo até o próximo sync agendado ("em 4 min") e o nome do branch, atualizados a cada 30 segundos.
- Nome e e-mail do autor dos commits, e nomes dos aparelhos (mostrados nos commits e nas cópias de conflito).

## Para outros plugins

O plugin dispara dois eventos do workspace que outros plugins (ou scripts, como os do Templater) podem escutar:

```js
app.workspace.on("vault-sync-git:sync-start", ({ trigger, mode }) => { /* a sync started */ });
app.workspace.on("vault-sync-git:sync-done", (summary) => {
	// summary: { trigger, mode, upToDate, uploaded, downloaded, deleted, conflicts, error? }
});
```

As contagens são números de arquivos no sync do repositório principal; `error` é preenchido quando o sync falhou ou foi cancelado (ou com o primeiro erro de arquivo). Um ouvinte que lança erro não afeta o sync.

## Comandos

Os nomes abaixo são os que aparecem com o Obsidian em português.

| Comando | O que faz |
|---|---|
| Sincronizar agora | Sync nos dois sentidos |
| Revisar alterações e sincronizar | Escolher quais mudanças sincronizar, com diffs |
| Pré-visualizar sincronização (simulação) | Mostrar o que um sync faria |
| Somente baixar (receber alterações) | Baixar sem enviar |
| Somente backup (enviar alterações) | Enviar sem mudar os arquivos locais (um arquivo que o repositório também mudou guarda a versão do repositório como cópia de conflito ao lado) |
| Abrir painel de status da sincronização | Estado, próximo e último sync, histórico, mudanças pendentes, conflitos e aparelhos |
| Executar assistente de configuração | Conectar um serviço e um repositório |
| Criptografia de ponta a ponta: ativar ou desbloquear | Definir ou digitar a senha; num aparelho que já tem a chave, mostra que a criptografia está ligada, com *Bloquear este dispositivo* |
| Baixar arquivos que não estão neste dispositivo | Anexos sob demanda |
| Liberar espaço neste dispositivo | Remover cópias locais de que este aparelho não precisa |
| Linha do tempo: restaurar o cofre ou uma pasta a um ponto anterior | Restauração a um ponto no tempo |
| Igualar este dispositivo ao repositório (descartar alterações locais) | Redefinir este aparelho |
| Criar snapshot de backup | Marcar o estado atual com uma tag |
| Mostrar histórico do arquivo atual | Histórico de versões |
| Reverter esta alteração / Ir para a próxima alteração / Ir para a alteração anterior (desde a última sincronização) | Trabalhar com as marcas de mudança no editor |
| Mostrar quem alterou esta linha por último | Data, aparelho e commit da última mudança na linha sob o cursor |
| Comparar arquivo atual com o repositório | Diff com a versão mais recente do repositório |
| Usar a versão do repositório deste arquivo | Trocar a nota aberta pela versão mais recente do repositório (a local vai para a lixeira) |
| Abrir histórico de sincronização | Janela com os syncs recentes, os arquivos alterados, diffs e restauração |
| Recuperar arquivos excluídos | Restaurar arquivos apagados em syncs anteriores |
| Mostrar registro de sincronização | Atividade recente do sync |
| Abrir repositório no navegador | Abrir o repositório no serviço |
| Abrir o arquivo atual no servidor / Abrir o histórico do arquivo atual no servidor / Copiar link do arquivo atual no servidor | A página, o histórico ou o link permanente da nota no serviço |
| Pausar ou retomar a sincronização automática / Pausar a sincronização automática por uma hora | Parar os syncs automáticos neste aparelho |
| Igualar o repositório a este dispositivo | Um commit para a frente que deixa o repositório com os arquivos deste aparelho |
| Resolver divergência | Lista o que difere entre este aparelho e o repositório e pergunta qual lado vence |
| Copiar diagnóstico (para relatar um bug) | Versões, configurações e log recente, com os tokens escondidos |
| Sincronizar arquivo atual agora | Sincronizar só a nota aberta |
| Sincronizar com uma mensagem própria… | Sincronizar uma vez com uma mensagem de commit que você digita |
| Sincronizar e fechar o Obsidian | Sincronizar e fechar o Obsidian se o sync deu certo (computador) |
| Editar padrões de exclusão | Editar os padrões de exclusão numa janela |
| Adicionar outro dispositivo (link de configuração) | Link de configuração para um aparelho novo, com o botão *Mostrar QR code* |
