# Histórico de versões

[English](CHANGELOG.md) · **Português (Brasil)**

## Unreleased

**Segurança** (de uma auditoria externa; cada correção tem um teste que reproduz o problema)
- **Nada é enviado a um repositório que você não confirmou.** Quando o arquivo de configurações trocava o repositório por fora, o sync pausava, mas o histórico, comparar, arquivos apagados, snapshots e *Atualizar a criptografia* ainda usavam o endereço novo, e os dois últimos podiam gravar nele. A conferência agora fica no cliente do GitHub, então todo comando obedece.
- **Pastas compartilhadas desligadas ou não confirmadas num aparelho não são acessadas, e você é avisado de que estão sem backup.** Histórico, comparar, usar a versão do repositório, abrir no GitHub e os marcadores de alteração não consultam mais o repositório delas. O painel de status, as configurações e um aviso único dizem que a pasta está sem backup naquele aparelho. Ela nunca vai sozinha para o repositório principal.
- **A lista de plugins não pode ser trocada por outra grafia.** `COMMUNITY-PLUGINS.JSON` no repositório podia ligar um plugin já instalado sem perguntar, ou fazer a lista sumir. Outras grafias nunca sincronizam, e uma lista apagada ou renomeada no repositório continua no aparelho.
- **Padrões de exclusão não travam mais o app.** Um padrão curto com muitos curingas, por exemplo num `.gitignore` vindo do repositório, podia travar o Obsidian. A comparação agora lê cada caminho uma vez só. Mais de 128 KB de regras de `.gitignore` param o sync com uma mensagem.
- **O formato antigo da criptografia é recusado num repositório já atualizado.** Alguém com acesso de escrita podia pôr o arquivo antigo de uma nota no lugar de outra. Versões antigas continuam abrindo pelo histórico, e restaurá-las grava no formato atual.
- **O marcador da criptografia é conferido antes do uso:** de 600.000 a 5.000.000 iterações, sal e valor de conferência válidos, no máximo 4 KB.
- **O limite de tamanho do celular para enviar também vale dentro das pastas compartilhadas.**
- Todo id que vira parte de um endereço do GitHub é conferido antes.
- **Uma nota com `sync: false` não é mais enviada quando você sincroniza logo depois de escrever o campo.** O plugin perguntava ao índice do Obsidian, que atrasa um instante, e guardava a resposta por 2 segundos. Uma nota que tinha acabado de ganhar `sync: false`, ou criada já com ele, podia ser enviada. Agora o plugin lê a própria nota, também logo antes do envio e nas abas abertas ainda não salvas. Se uma nota já foi enviada assim, ela continua no histórico do repositório: confira lá as suas notas particulares.
- **Marcador de criptografia ausente não quer mais dizer "não é criptografado".** O arquivo que diz que o cofre é criptografado fica no repositório, e quem pode gravar lá pode apagá-lo. Um aparelho sem a chave (novo, ou com a chave removida) passava a enviar as notas sem criptografia. Agora ele para quando o repositório ainda tem nomes criptografados, ou quando o próprio aparelho lembra que era criptografado, e explica como recuperar. Um aparelho com a chave de outro cofre também não grava mais o marcador dele nesse repositório. Se você deixou de usar criptografia de propósito, o diálogo de criptografia permite dizer isso.

**Correções**
- *Igualar este dispositivo ao repositório* só manda um arquivo local para a lixeira depois de baixar e abrir a versão do repositório.
- **Um aparelho não aparece mais com o nome de outro.** Um toque em *Juntar com…* no celular podia juntar dois aparelhos diferentes, e o computador passava a se chamar pelo nome do celular. O aparelho que você está usando agora aparece sempre com o próprio nome, *Juntar com…* pergunta antes e avisa quando os dois estão em uso, e uma junção errada já gravada não é seguida: o painel de status mostra os aparelhos separados, com o botão *Separar*.
- **Uma edição feita no mesmo instante não é mais sobrescrita.** *Resolver* uma cópia de conflito, *Usar a versão do repositório* e restaurar uma versão do histórico podiam gravar por cima de uma nota que tinha acabado de mudar. Agora conferem logo antes de gravar, inclusive o texto digitado e ainda não salvo; se mudou, nada é trocado e aparece "A nota mudou, tente de novo."
- ***Resolver* uma cópia de conflito guarda na lixeira a versão que estava na nota.** Antes, ela só era substituída.
- **Restaurar uma versão por cima do arquivo atual não roda durante um sync,** como *Usar a versão do repositório*. *Restaurar como cópia* continua funcionando durante um sync.
- **Um sync que não conseguiu enviar não desfaz mais o que outro aparelho fez depois.** Quando outro aparelho enviava no meio de um sync, ou a conexão caía depois dos downloads, a tentativa seguinte tomava o que tinha acabado de chegar por uma edição feita aqui. Ela podia mandar de volta uma versão que o outro aparelho tinha desfeito, trazer de volta uma nota apagada, apagar uma restaurada ou criar uma cópia de conflito falsa. O mesmo valia para renomeações, edições mescladas e pastas vazias. Agora este aparelho lembra de cada versão assim que ela é aplicada, mesmo se você fechar o Obsidian depois da falha.
- ***Igualar este dispositivo ao repositório* não perde mais uma nota renomeada só na caixa das letras.** Em discos que ignoram maiúsculas (Windows, macOS, celular), renomear `n.md` para `N.md` e depois usar essa opção removia a nota, e o sync seguinte a apagava no GitHub. Agora conta como uma nota substituída: a sua vai para a lixeira e fica a do repositório.
- **Os arquivos são conferidos de novo logo antes de serem removidos ou trocados.** *Liberar espaço* e *Excluir cópia* podiam remover um arquivo que você editou com a pergunta aberta, e um conflito que guarda as duas versões podia passar por cima de uma nota salva naquele instante. Agora o arquivo que mudou fica, e você é avisado. *Liberar espaço* sempre usa a lixeira, como a janela diz, mesmo com o Obsidian configurado para apagar de vez.
- **Uma nota apagada em outro aparelho não volta mais quando a lixeira do sistema não funciona.** No Obsidian 1.16, um arquivo que não consegue ir para a lixeira do sistema fica no lugar. O GitFerry o dava como apagado, e o sync seguinte o enviava de novo ao GitHub. Agora ele vai para a pasta `.trash` do cofre. Se isso também falhar, o sync mostra um erro e tenta de novo na próxima vez. O Obsidian ainda pode mostrar o aviso dele de que a lixeira do sistema falhou.
- **Criar um snapshot durante um sync não faz mais nenhum dos dois falhar.** Os dois gravam o estado do sync deste aparelho e usavam o mesmo arquivo temporário. O sync ou o snapshot podia parar com erro, e o arquivo de estado podia sumir até a gravação seguinte. Se o Obsidian fechasse antes disso, o aparelho comparava tudo do zero. Agora o estado é gravado uma vez de cada vez, e a leitura espera uma gravação em andamento.

**Painel de status**
- **Com a cara do resto do Obsidian.** Os botões e os filtros do histórico usam a forma e o tamanho do próprio Obsidian, então acompanham o seu tema. No aviso de versões diferentes, a versão é texto simples, em vez de uma etiqueta colorida.
- **Cada aparelho tem um ícone:** celular, tablet, notebook ou computador, tirado do nome. Um nome que não diz ganha um ícone neutro.
- **Mais fácil de tocar no celular e no tablet.** Todo botão do painel de status, da lista de dispositivos e da janela de pausa personalizada tem pelo menos 48 px de altura (eram 40).
- **Os botões não saem do lugar enquanto o painel carrega.** Barras cinza guardam o espaço da lista de dispositivos até o GitHub responder, do tamanho que ela teve da última vez naquele aparelho. Na primeira vez, ou quando entrou um aparelho novo, a lista ainda pode mudar de tamanho. Se a lista não carregar, o painel diz isso ali; antes, ela simplesmente sumia.
- **O nome do aparelho nunca é cortado.** Ele quebra em quantas linhas precisar, na lista e no aviso de versões diferentes. O campo do nome para em 64 letras, o máximo que a lista guarda.
- **A opção *reduzir movimento* do sistema é respeitada:** o ícone de sync não gira, e a folha do celular e as roletas da pausa mudam de posição sem deslizar. A folha continua seguindo o dedo.

## 0.1.1-beta.13 (2026-12-25)

> **Beta (pre-release).** Faça backup do seu cofre e teste antes num cofre de teste.

> **Token: por enquanto, use um token clássico.** Nos nossos testes no Android, um token **fine-grained** não sincronizou, e na 0.1.1-beta.12 um token fine-grained com o repositório privado do cofre escolhido listou só repositórios públicos, enquanto um token **clássico** funcionou bem. É um problema conhecido, que será conferido antes da 0.1.1 final (veja Limites). Com um token clássico, use só o escopo `repo` e uma validade curta, e revogue o token quando parar de testar.

> **Atualizando da 0.1.1-beta.5 ou anterior no celular:** desde a 0.1.1-beta.6 o limite padrão do celular é 20 MB por arquivo (era 25 MB para downloads). Um arquivo de 20 a 25 MB que o celular já baixou fica suspenso nele: nada se perde, e aumentar o limite do celular para 25 faz ele continuar sincronizando.

**Painel de status**
- **Botões principais lado a lado na janela larga.** Na janela de status no computador, *Pausar* e *Revisar* ficavam à esquerda, embaixo de *Sincronizar agora*, com um espaço vazio à direita. Quando o painel é largo (a janela no computador, ou uma barra lateral alargada), *Sincronizar agora*, *Pausar* e *Revisar* agora dividem uma linha só, com a mesma largura. No celular, numa janela estreita e no painel lateral continuam como antes: *Sincronizar agora* na largura toda e os outros embaixo.
- **A janela de status no celular fica abaixo da barra de status.** No Android, o título e o botão de fechar ficavam embaixo da barra de status do celular, e sobrava um espaço sem uso embaixo. No celular a janela agora é uma folha presa na parte de baixo da tela: da altura do conteúdo, nunca mais alta que o espaço abaixo da barra de status, e rola por dentro quando é mais longa.
- **Escolha mais simples de onde o painel de status abre.** Configurações → *Somente este dispositivo* → *Onde o painel de status abre* agora tem duas opções, *Janela por cima das notas (padrão)* e *Painel lateral*. Só com *Painel lateral* aparece uma segunda escolha, *Lado do painel*: *Barra da direita* ou *Barra da esquerda* no computador, *Gaveta da esquerda* ou *Gaveta da direita* no celular (as gavetas do Obsidian que abrem puxando da borda). Um lado escolhido antes é mantido. A explicação ficou numa linha curta.
- **Escolha do lado no Android.** Na 0.1.1-beta.12, no Android, escolher o lado esquerdo parecia deixar o painel na direita. Não deu para reproduzir na emulação de celular do Obsidian, onde os dois lados funcionam pela tela de configurações (agora coberto por testes). O log do sync agora registra cada troca de lugar (o que foi pedido, o que ficou guardado e onde a aba foi parar), para *Copiar diagnóstico* mostrar isso se acontecer de novo.
- **Arrastar a janela de status para baixo fecha no celular.** Arrastar pelo título agora acompanha o dedo e fecha depois de um quarto da janela (ou num puxão rápido); soltando antes, ela volta. Com o conteúdo rolado até o topo, puxar para baixo de qualquer ponto da janela também fecha; senão, o gesto só rola. Uma alça pequena no topo mostra que dá para arrastar. Antes só funcionava o gesto do próprio Obsidian no título, que pedia metade da janela, e o título ficava embaixo da barra de status, então o puxão muitas vezes abria a cortina de notificações do Android.

**Ferramentas**
- **O histórico de sincronização abre em janela.** *Ferramentas → Histórico de sincronização* (e o comando e o ícone da faixa lateral) abria uma aba na barra da direita; no celular ela ia parar escondida numa gaveta atrás da janela de status e parecia não fazer nada. Agora abre por cima das notas como a janela de status; no celular é uma folha que sobe de baixo e fecha arrastando para baixo. Uma aba de histórico guardada num layout antigo continua funcionando.
- **Um botão "Resolver divergência" no lugar dos dois "Igualar".** Ele compara este dispositivo com o repositório sem mudar nada e lista o que está só aqui, só no repositório e diferente nos dois. Você escolhe o lado que vence; a próxima tela continua listando cada arquivo e pedindo confirmação, e *Cancelar* em qualquer passo não muda nada. Um aparelho que só baixa não pode escolher a si mesmo. Os dois comandos antigos continuam na paleta de comandos.

**Adicionar outro dispositivo**
- **Botão Mostrar QR code.** O QR code veio do Vault Sync for Git, que nunca o mostrava no celular, embora o texto falasse em escanear. Ao lado de *Copiar link* agora há um botão **Mostrar QR code** com um ícone pequeno de QR, no celular e no computador. O código é desenhado no próprio aparelho. Com o token incluído, o QR code leva só o link com o token cifrado; o código de uso único fica na tela, separado.

**Testando no celular** (Android, como um Galaxy S25, num cofre de teste)
1. Abra a janela de status. O título e o **X** ficam abaixo da barra de status do celular, e não sobra faixa vazia embaixo.
2. Arraste a janela para baixo pelo título: ela acompanha o dedo e fecha, e a cortina de notificações do Android não abre. Arraste só um pouco e solte: ela volta.
3. Abra de novo, com o conteúdo no topo. Puxe para baixo do meio da janela: ela fecha. Role um pouco para baixo antes e puxe de novo: agora só rola.
4. **Ferramentas → Histórico de sincronização** abre por cima da janela de status, como uma folha que fecha arrastando para baixo; você volta para a janela de status.
5. **Ferramentas → Resolver divergência**, num cofre de teste com um arquivo só no celular: a janela lista esse arquivo em *Só neste dispositivo*. Toque em **Cancelar**: nada muda. Abra de novo, escolha **O GitHub vence** e cancele a tela seguinte: o arquivo continua lá.
6. **Ferramentas → Adicionar outro dispositivo → Mostrar QR code**: aparece um QR code; **Esconder QR code** esconde. Se puder, escaneie com a câmera de outro aparelho.
7. **Painel na esquerda:** em Configurações → *Somente este dispositivo* → *Onde o painel de status abre*, escolha **Painel lateral** e depois **Gaveta da esquerda** em *Lado do painel*, e abra o status. Se o painel aparecer na gaveta da **direita**, rode na hora **Copiar diagnóstico (para relatar um bug)** pela paleta de comandos e mande o texto: o log agora registra o que foi pedido, o que foi guardado e onde a aba foi parar.

**Testando no computador**
1. Abra a janela de status: *Sincronizar agora*, *Pausar* e *Revisar* ficam na mesma linha.
2. **Ferramentas → Histórico de sincronização** abre como janela, não como aba lateral; **Esc** fecha.
3. **Ferramentas → Adicionar outro dispositivo → Mostrar QR code** mostra o QR code embaixo do link.

## 0.1.1-beta.12 (2026-12-25)

> **Beta (pre-release).** Faça backup do seu cofre e teste antes num cofre de teste.

> **Token.** Nos nossos testes no Android, um token **fine-grained** não sincronizou, e um token **clássico** funcionou bem. Com um token fine-grained, confira **Repository access** (o repositório do seu cofre selecionado) e **Contents: Read and write**. Com um token clássico, use só o escopo `repo` e uma validade curta, e revogue o token quando parar de testar.

> **Atualizando da 0.1.1-beta.5 ou anterior no celular:** desde a 0.1.1-beta.6 o limite padrão do celular é 20 MB por arquivo (era 25 MB para downloads). Um arquivo de 20 a 25 MB que o celular já tinha baixado fica suspenso ali: nada se perde, e aumentar o limite do celular para 25 mantém o sync dele.

**Painel de status**
- **O painel de status abre como janela.** Abrir o status (ícone da faixa, comando, barra de status, botão das configurações) agora mostra uma janela por cima das notas, no celular e no computador, como a de *Exclusão em massa detectada*; ela fecha de volta para as notas e não abre mais sozinha quando o Obsidian inicia. Quando uma ação dela abre uma nota, a janela fecha para a nota ficar à vista.
- **Painel lateral como opção.** Para manter o painel de antes como aba numa barra lateral, escolha *Painel lateral à direita* (ou *à esquerda*) em Configurações → *Somente este dispositivo* → *Onde o painel de status abre*. Um lado escolhido antes é mantido; *Só quando for aberto* vira a janela.
- **Abrir o status mostra o painel lateral.** Com um painel lateral escolhido, abrir o status agora abre essa barra lateral (a gaveta, no Android) e põe a aba em foco. Antes, no celular, mexia na aba escondida e nada mudava na tela.

**Testando a janela de status** (celular Android como um Galaxy S25, e computador, num cofre de teste)
1. Depois de atualizar, feche e abra o Obsidian de novo. O painel de status não abre sozinho, e não sobra nenhuma aba *Status da sincronização* numa barra lateral (no celular, abra a gaveta da esquerda para conferir).
2. Toque no ícone **Status da sincronização** da faixa (ou rode o comando). Uma janela com o título *Status da sincronização* abre por cima da nota, cabe na tela sem nada cortado e rola se for longa.
3. Feche no **X** (no computador, **Esc** também funciona): você volta para a mesma nota.
4. **Botão voltar do Android:** abra a janela de novo e aperte o botão voltar do celular (ou use o gesto de voltar). A janela fecha e você volta para a nota, sem sair do cofre.
5. Abra a janela duas vezes seguidas (ícone da faixa, depois o comando): só aparece uma janela.
6. Opcional, com uma cópia de conflito no cofre: na janela, toque em **Abrir** ao lado da cópia. A janela fecha e a cópia abre como nota.

**Testando a opção de painel lateral** (celular Android e computador, num cofre de teste)
1. Em **Configurações → GitFerry → Somente este dispositivo → Onde o painel de status abre**, escolha **Painel lateral à esquerda** no celular e **Painel lateral à direita** no computador.
2. Feche a barra lateral (no celular, a gaveta). Toque no ícone **Status da sincronização** da faixa.
3. No celular, a gaveta da esquerda desliza aberta com a aba *Status da sincronização* à vista e em foco. Antes, nada mudava na tela. No computador, a barra lateral direita abre com a aba selecionada.
4. Escolha de novo **Janela por cima das notas (padrão)**: a aba lateral fecha e o ícone da faixa abre a janela.

## 0.1.1-beta.11 (2026-12-24)

> **Beta (pre-release).** Faça backup do seu cofre e teste antes num cofre de teste.

> **Token.** Nos nossos testes no Android, um token **fine-grained** não sincronizou, e um token **clássico** funcionou bem. Com um token fine-grained, confira **Repository access** (o repositório do seu cofre selecionado) e **Contents: Read and write**. Com um token clássico, use só o escopo `repo` e uma validade curta, e revogue o token quando parar de testar.

> **Atualizando da 0.1.1-beta.5 ou anterior no celular:** desde a 0.1.1-beta.6 o limite padrão do celular é 20 MB por arquivo (era 25 MB para downloads). Um arquivo de 20 a 25 MB que o celular já tinha baixado fica suspenso ali: nada se perde, e aumentar o limite do celular para 25 mantém o sync dele.

**Painel de status e janelas**
- **Avisos mais curtos, que dizem qual botão usar.** *Não configurado* mostrava *Adicione um token de acesso em Configurações → GitFerry.* na cor de link (clicar não fazia nada) e, embaixo, *Execute o assistente de configuração…*, repetindo a ideia. Agora diz *Nenhum token configurado. Clique em **Abrir configurações**.*, com o nome exato do botão ao lado; só o botão faz a ação, e a linha repetida saiu. Os outros motivos que bloqueiam o sync, o aviso de validade do token (*Clique em **Criar um novo token***) e as dicas do cartão de erro seguem o mesmo padrão.
- **Avisos não parecem mais links.** Continuam em destaque, na cor normal do texto (por exemplo *Pausado até…* e o resultado do último sync).
- **Os botões das janelas cabem em telas estreitas.** No celular, os botões da *Exclusão em massa detectada* passavam da janela: o primeiro saía cortado pela esquerda e os outros dois passavam da borda direita. As linhas de botões das janelas agora quebram de linha e, no celular ou numa janela estreita, empilham na largura toda (cancelar primeiro, o botão que exclui por último), em todas as janelas do GitFerry com dois ou mais botões.

**Testando os avisos curtos** (computador, num cofre de teste)
1. Em **Configurações → GitFerry**, remova o token de acesso (ou use um cofre de teste sem token) e abra o painel de status.
2. O cartão diz *Nenhum token configurado. Clique em **Abrir configurações**.* numa linha, com o nome do botão em negrito, e o botão **Abrir configurações** fica ao lado. A linha *Execute o assistente de configuração…* não aparece mais embaixo.
3. O texto do aviso não é link: tem a cor normal do texto, sem cursor de mão, e clicar nele não faz nada. Clicar em **Abrir configurações** abre as configurações do GitFerry.
4. Opcional: com um token que vence em menos de uma semana, o painel diz *Seu token expira em N dia(s). Clique em **Criar um novo token**.*, e esse botão abre a página de novo token.

**Testando os botões empilhados das janelas** (celular Android como o Galaxy S25, tema escuro, num cofre de teste)
1. **Exclusão em massa:** num cofre de teste com o sync funcionando, apague 20 ou mais notas de uma vez no celular e toque em **Sincronizar agora**.
2. A janela *Exclusão em massa detectada* mostra os três botões empilhados, um por linha, na largura toda: **Cancelar sincronização** em cima, **Sincronizar sem as exclusões** no meio, **Excluir** embaixo. Nenhum botão sai cortado ou passa da borda, e a janela não fica sobre o painel ao lado. Toque em **Cancelar sincronização** para manter as notas (ou restaure-as depois).
3. **Conflito:** edite a mesma linha de uma nota de jeitos diferentes no celular e no computador, sincronize o computador e depois o celular. Na janela de conflito, os botões de *Ou fique com um arquivo inteiro* (**Este dispositivo**, **Repositório** e os outros) ficam empilhados e todos dentro da tela; cada um responde ao toque.
4. No computador com a janela larga, as mesmas janelas mantêm os botões numa linha.

## 0.1.1-beta.10 (2026-12-24)

> **Beta (pre-release).** Faça backup do seu cofre e teste antes num cofre de teste.

> **Token.** Nos nossos testes no Android, um token **fine-grained** não sincronizou, e um token **clássico** funcionou bem. Com um token fine-grained, confira **Repository access** (o repositório do seu cofre selecionado) e **Contents: Read and write**. Com um token clássico, use só o escopo `repo` e uma validade curta, e revogue o token quando parar de testar.

> **Atualizando da 0.1.1-beta.5 ou anterior no celular:** desde a 0.1.1-beta.6 o limite padrão do celular é 20 MB por arquivo (era 25 MB para downloads). Um arquivo de 20 a 25 MB que o celular já tinha baixado fica suspenso ali: nada se perde, e aumentar o limite do celular para 25 mantém o sync dele.

**Correções de segurança da auditoria do ciclo beta**
- **A nova tentativa depois de um tempo limite espera o pedido antigo.** Quando o GitHub não respondeu a tempo, a nova tentativa agora espera pelo menos o tempo limite daquele pedido (até 20 minutos para um arquivo grande), e o aviso de "a rede voltou" não a antecipa mais. O pedido antigo ainda pode estar em andamento, e tentar antes poderia deixar um arquivo grande duas vezes na memória do celular.
- **A espera da nova tentativa recomeça depois de um erro que precisa de você.** Um token inválido ou uma permissão faltando encerram a sequência, e a próxima queda de rede volta a esperar 1 minuto em vez de 15 ou 30.
- **A chave de criptografia guardada some do log**, do histórico de execuções e do diagnóstico copiado, como os tokens.
- **Os comandos de instalação exigem os três arquivos no `SHA256SUMS`.** Uma lista incompleta ou vazia agora interrompe a instalação (antes, o comando do Windows copiava os arquivos sem conferir nada). O README também mostra como conferir o atestado do build com `gh attestation verify`.

**Projeto**
- **Ferramentas de desenvolvimento atualizadas** (esbuild 0.28, definições de tipos do Obsidian 1.16, regras de lint do Obsidian 0.6). Elas não mudam o plugin.
- **TypeScript 6.0.** A checagem de tipos ficou mais rigorosa; três pontos pequenos foram ajustados sem mudar o comportamento.

**Testando a nova tentativa automática** (celular Android, num cofre de teste)
1. **Desligue o Wi-Fi** (e os dados móveis, se estiverem ligados) e toque em **Sincronizar agora** no painel de status.
2. O cartão de erro diz *Verifique sua conexão com a internet.* e *Vai tentar de novo sozinho às HH:MM* (cerca de 1 minuto à frente).
3. Espere sem mexer: a cada falha o horário vai mais para a frente (1, 2, 5, 15 minutos, depois a cada 30).
4. **Religue o Wi-Fi**: em poucos segundos (ou, se o Android não avisar o Obsidian de que a rede voltou, no horário do cartão) o sync roda sozinho e o cartão some.
5. Com o Wi-Fi desligado de novo, toque em **Sincronizar agora**, depois use um token errado (ou tire a permissão do repositório) para o erro dizer que precisa de você, corrija, e desligue o Wi-Fi outra vez: a próxima tentativa volta a ficar cerca de 1 minuto à frente, não 15 ou 30.
6. **Tempo esgotado com arquivo grande (difícil de reproduzir, opcional):** com um arquivo de 15 a 20 MB para enviar e conexão fraca, se o cartão disser *O GitHub não respondeu em N s*, o horário da nova tentativa precisa ficar pelo menos N segundos depois (alguns minutos para um arquivo grande), e desligar e religar o Wi-Fi não pode antecipá-la.

**Testando os comandos de instalação** (Linux Mint e Windows, num cofre de teste)
1. Rode o comando de Linux (ou o de PowerShell no Windows) do README com o caminho do cofre de teste.
2. Ele precisa mostrar `OK` para `main.js`, `manifest.json` e `styles.css` e instalar os três arquivos. Se parar com *SHA256SUMS does not list ...* ou *SHA-256 mismatch*, nada foi instalado: avise.
3. A recusa de um `SHA256SUMS` incompleto ou vazio é coberta por testes automáticos que rodam os comandos exatos do README (Linux e macOS, e o de PowerShell num container); num Windows de verdade só falta conferir a instalação normal acima.

**Testando a chave de criptografia no diagnóstico** (qualquer aparelho com criptografia ligada)
1. Use **Copiar diagnóstico (para relatar um bug)** e cole num lugar privado.
2. O texto não pode conter a sua senha de criptografia nem nenhuma chave longa com cara de aleatória; tokens e a chave guardada aparecem como `[token]`.

**Testando o Personalizado… do menu de pausa** (celular Android, como um Galaxy S25, e computador)
1. Toque em **Pausar** → **Personalizado…**: a janela abre com o calendário do mês, hoje selecionado, e as roletas de hora embaixo.
2. Gire as roletas de hora e minuto com o dedo (no computador: roda do mouse, arrastando, ou as setas do teclado depois do Tab): cada roleta para exatamente num valor.
3. Escolha hoje, um horário alguns minutos à frente, e toque em **Pausar**: o cartão diz *Pausado até* esse horário. Um horário que já passou hoje é recusado.
4. Mude para o **tema escuro** (Configurações → Aparência) e abra o *Personalizado…* de novo: o dia selecionado, o dia de hoje, os dias desativados e o valor no meio das roletas precisam continuar legíveis.

**Testando o limite de 20 MB no celular** (num cofre de teste, no celular)
1. Coloque um arquivo maior que 20 MB no repositório (pelo computador) e sincronize o celular: ele não é baixado, e o painel de status mostra o arquivo com o motivo. Nada é apagado.
2. Copie um arquivo maior que 20 MB para o cofre no celular e sincronize: ele não é enviado, e o painel diz que a sincronização dele está suspensa e como liberar.

**Testando no Windows** (num cofre de teste, não no seu cofre de verdade)
1. Instale com a linha do PowerShell do README (ela confere o `SHA256SUMS`), ou pelo BRAT.
2. Faça o primeiro sync com um repositório que já existe e confira que notas, pastas e anexos chegam.
3. Edite uma nota no Windows e noutro aparelho, sincronize os dois e confira a junção.
4. Noutro aparelho, renomeie uma nota para um nome que o Windows não aceita (como `a:b.md`): o Windows mantém o nome antigo e o painel de status mostra o nome a corrigir.
5. Experimente também no Windows a nova tentativa automática (tire o cabo ou desligue a rede), o *Personalizado…* com mouse e teclado e o **tema escuro**.

## 0.1.1-beta.9 (2026-12-24)

> **Beta (pre-release).** Faça backup do seu cofre e teste antes num cofre de teste.

> **Token.** Nos nossos testes no Android, um token **fine-grained** não sincronizou, e um token **clássico** funcionou bem. Com um token fine-grained, confira **Repository access** (o repositório do seu cofre selecionado) e **Contents: Read and write**. Com um token clássico, use só o escopo `repo` e uma validade curta, e revogue o token quando parar de testar.

> **Atualizando da 0.1.1-beta.5 ou anterior no celular:** desde a 0.1.1-beta.6 o limite padrão do celular é 20 MB por arquivo (era 25 MB para downloads). Um arquivo de 20 a 25 MB que o celular já tinha baixado fica suspenso ali: nada se perde, e aumentar o limite do celular para 25 mantém o sync dele.

**Painel de status**
- **Pausa personalizada com calendário e roletas de hora.** *Personalizado…* no menu **Pausar** não mostra mais dois campos que abriam cada um o seletor do sistema: a janela agora traz o calendário do mês já aberto (hoje selecionado; dias passados e depois do limite de 7 dias desativados) e, embaixo, a hora em roletas de rolagem para hora e minuto, que encaixam no valor, mais uma roleta de AM/PM quando o idioma do aparelho usa 12 horas. Funciona com toque no celular, com a roda do mouse ou arrastando no computador e com o teclado (setas), com rótulos para leitores de tela. Um horário no passado continua recusado, e também qualquer um depois de 7 dias. As cores vêm do tema do Obsidian (claro, escuro e temas da comunidade).
- **Nova tentativa automática depois de uma falha, no lugar do botão "Tentar de novo".** O cartão de erro do painel de status não tem mais o botão **Tentar de novo**. Ele fazia o mesmo sync do **Sincronizar agora** e, tocado logo depois de uma queda de rede, muitas vezes falhava de novo enquanto a conexão ainda voltava. Agora uma falha que costuma passar sozinha (sem conexão, GitHub sem responder, erro do servidor, outro aparelho sincronizando no mesmo momento) é tentada de novo sozinha depois de 1, 2, 5, 15 e depois a cada 30 minutos, e o cartão diz em que horário. Quando o sistema avisa que a rede voltou, a tentativa roda poucos segundos depois. Pausado ou com economia de bateria, não tenta sozinho, e o cartão diz o porquê. O **Sincronizar agora** continua tentando na hora.
- **Erros de rede do Android aparecem como "sem conexão".** Uma queda rápida de Wi-Fi no Android ("UnknownHostException" e parecidos) aparecia como "Falha no sync" genérica; agora é reconhecida como problema de conexão.
- **O diagnóstico guarda a última falha.** O *Last error* do diagnóstico copiado dizia "none" assim que um sync seguinte funcionava, escondendo a causa. Agora mostra a falha mais recente, com hora e gatilho, marcada como resolvida, e o estado da nova tentativa automática.

**Testando o Personalizado… do menu de pausa** (celular Android, como um Galaxy S25, e computador)
1. Toque em **Pausar** → **Personalizado…**: a janela abre com o calendário do mês, hoje selecionado, e as roletas de hora embaixo.
2. Dias passados e dias depois de 7 dias aparecem desativados e não podem ser escolhidos. Use as setas para ir ao mês seguinte quando os 7 dias passarem para ele.
3. Gire as roletas de hora e minuto com o dedo (no computador: roda do mouse, arrastando, ou as setas do teclado depois do Tab): cada roleta para exatamente num valor, sem parar entre dois números.
4. Num celular com hora de 24 horas aparecem duas roletas; num idioma com 12 horas (inglês no computador, por exemplo) aparece uma terceira roleta de AM/PM. Anote o que aparece.
5. Escolha hoje, um horário alguns minutos à frente, e toque em **Pausar**: o cartão diz *Pausado até* esse horário. Escolha um horário que já passou hoje: a janela recusa e nada é pausado.
6. Escolha amanhã às 9:00: o cartão diz *Pausado até* com o dia de amanhã. Toque em **Retomar**.
7. Mude para o **tema escuro** (Configurações → Aparência) e abra o *Personalizado…* de novo: o dia selecionado, o dia de hoje, os dias desativados e o valor no meio das roletas precisam continuar legíveis, com contraste suficiente. Se usa um tema da comunidade, teste nele também.
8. Diga se a janela não cabe na tela, se o teclado abre sem pedir, ou se alguma roleta é difícil de girar.

**Testando a nova tentativa automática** (celular Android, num cofre de teste)
1. **Desligue o Wi-Fi** (e os dados móveis, se estiverem ligados) e toque em **Sincronizar agora** no painel de status.
2. O cartão de erro diz *Verifique sua conexão com a internet.* e *Vai tentar de novo sozinho às HH:MM* (cerca de 1 minuto à frente). Não há mais o botão **Tentar de novo**.
3. Espere sem mexer: a cada falha o horário vai mais para a frente (1, 2, 5, 15 minutos, depois a cada 30). A *Próxima sincronização* do painel mostra o mesmo horário.
4. **Religue o Wi-Fi**: em poucos segundos (ou, se o Android não avisar o Obsidian de que a rede voltou, no horário do cartão) o sync roda sozinho e o cartão some. Na lista dos últimos syncs ele aparece como *nova tentativa automática*.
5. Desligue o Wi-Fi de novo, toque em **Sincronizar agora** e depois em **Pausar** (qualquer opção): o cartão diz que não vai tentar de novo sozinho porque o sync está pausado. Toque em **Retomar**.
6. Depois que voltar a funcionar, use **Copiar diagnóstico (para relatar um bug)**: a linha *Last error* mostra a falha com a hora, marcada como resolvida, em vez de *none*.

**Testando o aviso de versões** (aparelhos em versões diferentes)
1. Deixe um aparelho na 0.1.1-beta.8 (ou anterior) e atualize outro para a 0.1.1-beta.9; sincronize os dois.
2. Abra o painel de status no aparelho atualizado: em *Dispositivos*, um cartão *Dispositivos em versões diferentes* mostra **este aparelho primeiro**, depois os outros, **do mais antigo para o mais novo**, um por linha.
3. Cada linha tem o nome à esquerda (nomes longos ocupam no máximo duas linhas) e a versão num **chip** à direita, alinhado com os outros chips; embaixo do nome aparece *mais antiga* ou *mais nova*.
4. Mude para o **tema escuro**: o cartão, os chips e o ícone de aviso continuam legíveis.
5. Atualize todos os aparelhos para a 0.1.1-beta.9 e sincronize: o cartão some.

**Testando o limite de 20 MB no celular** (num cofre de teste, no celular)
1. Coloque um arquivo maior que 20 MB no repositório (pelo computador) e sincronize o celular: ele não é baixado, e o painel de status mostra o arquivo com o motivo. Nada é apagado.
2. Copie um arquivo maior que 20 MB para o cofre no celular e sincronize: ele não é enviado, e o painel diz que a sincronização dele está suspensa e como liberar.
3. Renomeie ou apague esse arquivo no celular e sincronize: o repositório e os outros aparelhos continuam com ele.

**Testando no Windows** (num cofre de teste, não no seu cofre de verdade)
1. Instale com a linha do PowerShell do README (ela confere o `SHA256SUMS`), ou pelo BRAT.
2. Faça o primeiro sync com um repositório que já existe e confira que notas, pastas e anexos chegam.
3. Edite uma nota no Windows e noutro aparelho, sincronize os dois e confira a junção.
4. Noutro aparelho, renomeie uma nota para um nome que o Windows não aceita (como `a:b.md`): o Windows mantém o nome antigo e o painel de status mostra o nome a corrigir.
5. Experimente também no Windows o **Personalizado…** (calendário, roletas com mouse e teclado, AM/PM?), a nova tentativa automática (tire o cabo ou desligue a rede), o cartão de versões e o **tema escuro**.

## 0.1.1-beta.8 (2026-12-23)

> **Beta (pre-release).** Faça backup do seu cofre e teste antes num cofre de teste.

> **Token.** Nos nossos testes no Android, um token **fine-grained** não sincronizou, e um token **clássico** funcionou bem. Com um token fine-grained, confira **Repository access** (o repositório do seu cofre selecionado) e **Contents: Read and write**. Com um token clássico, use só o escopo `repo` e uma validade curta, e revogue o token quando parar de testar.

> **Atualizando da 0.1.1-beta.5 ou anterior no celular:** desde a 0.1.1-beta.6 o limite padrão do celular é 20 MB por arquivo (era 25 MB para downloads). Um arquivo de 20 a 25 MB que o celular já tinha baixado fica suspenso ali: nada se perde, e aumentar o limite do celular para 25 mantém o sync dele.

**Painel de status**
- **A pausa personalizada escolhe o momento em que acaba.** *Personalizado…* no menu **Pausar** agora pede a data e a hora em que a sincronização automática volta, com o calendário e o relógio do próprio aparelho (no formato dele, como 24 horas ou AM/PM), em vez de horas e minutos. Data vazia é hoje. Um horário no passado (ou o minuto atual) é recusado, e também qualquer um a mais de 7 dias, com o último horário permitido na mensagem. As outras quatro opções não mudaram.
- **Aviso de versões diferentes mais claro.** Em vez de uma frase comprida, um cartão mostra este aparelho primeiro e depois cada um dos outros numa linha, com a versão num chip à direita e a palavra *mais antiga* ou *mais nova*, do mais antigo para o mais novo, no celular e no computador.

**Testando o Personalizado… da pausa** (celular Android e computador)
1. Toque em **Pausar** → **Personalizado…**: uma janela pede **Data** e **Hora**.
2. Toque em **Data**: abre o calendário do próprio aparelho. Dias a mais de 7 dias não podem ser escolhidos (no computador, mês e ano podem aparecer cinza e fixos quando os 7 dias cabem no mesmo mês: é esperado).
3. Toque em **Hora**: abre o relógio do próprio aparelho. No Android ele deve seguir o ajuste de 24 horas do celular; no computador segue o idioma do sistema (12 horas com AM/PM em inglês, 24 horas em português). Anote o que aparece.
4. Deixe a data vazia, escolha uma hora daqui a alguns minutos e toque em **Pausar**: o cartão de status diz *Pausado até* essa hora, hoje.
5. Escolha uma hora que já passou hoje: aparece *Escolha um horário no futuro.* e nada é pausado. Deixe a hora vazia: *Escolha a hora.*
6. Escolha uma data daqui a 7 dias e uma hora depois da atual: a mensagem diz que passa de 7 dias e mostra o último horário permitido.
7. Escolha amanhã às 9:00: o cartão diz *Pausado até* com o dia de amanhã. Toque em **Retomar**.
8. Se algum campo **não** abrir um seletor (só teclado, ou nada), anote qual campo e em qual aparelho.

**Testando o aviso de versões** (aparelhos em versões diferentes)
1. Deixe um aparelho na 0.1.1-beta.7 (ou anterior) e atualize outro para a 0.1.1-beta.8; sincronize os dois.
2. Abra o painel de status no aparelho atualizado: em *Dispositivos*, um cartão *Dispositivos em versões diferentes* mostra **este aparelho primeiro**, depois os outros, **do mais antigo para o mais novo**, um por linha.
3. Cada linha tem o nome à esquerda (nomes longos ocupam no máximo duas linhas) e a versão num **chip** à direita, alinhado com os outros chips; embaixo do nome aparece *mais antiga* ou *mais nova*.
4. Mude para o **tema escuro** (Configurações → Aparência): o cartão, os chips e o ícone de aviso continuam legíveis.
5. A lista de dispositivos abaixo do cartão repete os mesmos aparelhos com versão e último sync. Diga se a repetição incomoda.
6. Atualize todos os aparelhos para a 0.1.1-beta.8 e sincronize: o cartão some.

**Testando o limite de 20 MB no celular** (num cofre de teste, no celular)
1. Coloque um arquivo maior que 20 MB no repositório (pelo computador) e sincronize o celular: ele não é baixado, e o painel de status mostra o arquivo com o motivo. Nada é apagado.
2. Copie um arquivo maior que 20 MB para o cofre no celular e sincronize: ele não é enviado, e o painel diz que a sincronização dele está suspensa e como liberar.
3. Renomeie ou apague esse arquivo no celular e sincronize: o repositório e os outros aparelhos continuam com ele.

**Testando no Windows** (num cofre de teste, não no seu cofre de verdade)
1. Instale com a linha do PowerShell do README (ela confere o `SHA256SUMS`), ou pelo BRAT.
2. Faça o primeiro sync com um repositório que já existe e confira que notas, pastas e anexos chegam.
3. Edite uma nota no Windows e noutro aparelho, sincronize os dois e confira a junção.
4. Noutro aparelho, renomeie uma nota para um nome que o Windows não aceita (como `a:b.md`): o Windows mantém o nome antigo e o painel de status mostra o nome a corrigir.
5. Experimente também no Windows o **Personalizado…** (qual formato de hora o Windows mostra?), o cartão de versões e o **tema escuro**.

## 0.1.1-beta.7 (2026-12-23)

> **Beta (pre-release).** Faça backup do seu cofre e teste antes num cofre de teste.

> **Token.** Nos nossos testes no Android, um token **fine-grained** não sincronizou, e um token **clássico** funcionou bem. Com um token fine-grained, confira **Repository access** (o repositório do seu cofre selecionado) e **Contents: Read and write**. Com um token clássico, use só o escopo `repo` e uma validade curta, e revogue o token quando parar de testar.

> **Atualizando da 0.1.1-beta.5 ou anterior no celular:** desde a 0.1.1-beta.6 o limite padrão do celular é 20 MB por arquivo (era 25 MB para downloads). Um arquivo de 20 a 25 MB que o celular já tinha baixado fica suspenso ali: nada se perde, e aumentar o limite do celular para 25 mantém o sync dele.

**Painel de status**
- **Lista de dispositivos corrigida para nomes longos.** Um nome de aparelho comprido não empurra mais o botão **⋮** para baixo: cada linha mostra o nome (até duas linhas) e, numa segunda linha, a versão do plugin e o último sync (por exemplo *0.1.1-beta.4 · há 20 h*), e o ⋮ fica à direita, centralizado, no celular e no computador. *Este dispositivo* foi para essa segunda linha.
- **Revisar** perdeu as reticências (*Revisar…* agora é *Revisar*).
- **Pausa com opções, ainda num botão só.** **Pausar** abre um menu: 30 minutos, 1 hora, até amanhã às 8h (horário do aparelho; antes das 8h o item diz *Até as 8h* e acaba na mesma manhã), até eu retomar, ou personalizado (horas e minutos, de 1 minuto a 7 dias; valores inválidos são recusados com mensagem). Pausado, o cartão de status diz até quando (*Pausado até 15:30*) e o botão vira **Retomar**. O mesmo menu está em *Somente este dispositivo*. A pausa sobrevive a reiniciar o Obsidian e acaba sozinha; com algum sync automático ligado, o GitFerry sincroniza assim que ela acaba.

**Projeto**
- **Dependabot** vigia as dependências: alertas e correções de segurança, mais pull requests semanais de atualização para npm e GitHub Actions, agrupados e com espera de 7 dias para versões novas. Nada muda no plugin em si.

**Testando o menu de pausa** (celular e computador)
1. Toque em **Pausar** no painel de status: abre um menu com **30 minutos**, **1 hora**, **Até amanhã (8h)**, **Até eu retomar** e **Personalizado…**. O painel não ganha botões novos.
2. Escolha **1 hora**: o cartão de status diz *Pausado até* e o horário, e o botão vira **Retomar**. Toque em **Retomar**: a pausa acaba.
3. Antes das 8h da manhã (por exemplo logo depois da meia-noite), abra o menu: o terceiro item diz **Até as 8h**, e a pausa acaba às 8h da mesma manhã. Depois das 8h ele diz **Até amanhã (8h)**.
4. **Personalizado…**: digite 0 horas e 0 minutos, depois `1.5`, depois 200 horas: cada vez aparece uma mensagem em vermelho explicando o problema, e nada é pausado. Depois 2 horas e 30 minutos: pausa até lá.
5. Escolha **Até eu retomar**, feche o Obsidian por completo e abra de novo: continua pausado (*Pausado até você retomar*). Retome.
6. O mesmo menu **Pausar** está em Configurações → *Somente este dispositivo*.

**Testando a lista de dispositivos** (um aparelho com nome longo)
1. Dê um nome longo a um aparelho (Configurações → *Nome do dispositivo*, por exemplo *Linux Mint - Nome do Meu Notebook*) e sincronize.
2. Noutro aparelho, abra o painel de status: o nome ocupa no máximo duas linhas, a versão e o último sync ficam na linha de baixo (*0.1.1-beta.7 · há 5 min*), e o botão **⋮** fica à direita, centralizado na linha, no celular e no computador.
3. **Revisar** não tem reticências.

**Testando o limite de 20 MB no celular** (num cofre de teste, no celular)
1. Coloque um arquivo maior que 20 MB no repositório (pelo computador) e sincronize o celular: ele não é baixado, e o painel de status mostra o arquivo com o motivo. Nada é apagado.
2. Copie um arquivo maior que 20 MB para o cofre no celular e sincronize: ele não é enviado, e o painel diz que a sincronização dele está suspensa e como liberar.
3. Renomeie ou apague esse arquivo no celular e sincronize: o repositório e os outros aparelhos continuam com ele.

**Testando no Windows** (num cofre de teste, não no seu cofre de verdade)
1. Instale com a linha do PowerShell do README (ela confere o `SHA256SUMS`), ou pelo BRAT.
2. Faça o primeiro sync com um repositório que já existe e confira que notas, pastas e anexos chegam.
3. Edite uma nota no Windows e noutro aparelho, sincronize os dois e confira a junção.
4. Noutro aparelho, renomeie uma nota para um nome que o Windows não aceita (como `a:b.md`): o Windows mantém o nome antigo e o painel de status mostra o nome a corrigir.
5. Experimente também no Windows o menu de pausa e a lista de dispositivos acima, e o **tema escuro** (Configurações → Aparência).

## 0.1.1-beta.6 (2026-12-22)

> **Beta (pre-release).** Faça backup do seu cofre e teste antes num cofre de teste.

> **Token.** Nos nossos testes no Android, um token **fine-grained** não sincronizou, e um token **clássico** funcionou bem. Com um token fine-grained, confira **Repository access** (o repositório do seu cofre selecionado) e **Contents: Read and write**. Com um token clássico, use só o escopo `repo` e uma validade curta, e revogue o token quando parar de testar.

> **Se você está atualizando no celular:** o limite padrão do celular agora é 20 MB por arquivo (era 25 MB para downloads). Um arquivo de 20 a 25 MB que o celular já tinha baixado passa a ficar suspenso ali: nada se perde, e aumentar o limite do celular para 25 mantém o sync dele.

**Painel de status**
- **Botões alinhados**, no celular e no computador em qualquer largura: cada grupo é uma grade uniforme (mesma largura e altura, no estilo Material 3), **Sincronizar agora** ocupa a linha inteira, e os filtros do histórico são um botão segmentado.
- **O botão de atualizar não parece mais "sincronizar"**: é um ícone no canto do cartão de status, chamado *Atualizar painel*, com uma dica dizendo que ele consulta o GitHub de novo e não sincroniza.
- **As ações dos aparelhos foram para um menu ⋮** na linha de cada aparelho: **Esconder**, **Mostrar de novo**, **Juntar com…** e **Separar** continuam todas lá.

**Correções de issues do plugin original** (revistas uma por uma antes de corrigir)
- **Arquivos grandes não fecham mais o Obsidian no celular** (issues #1 e #2 do Vault Sync for Git). O celular agora pula arquivos acima de **20 MB** nos dois sentidos: um arquivo maior no celular não é lido nem enviado, e um arquivo maior no repositório fica lá, sob demanda. Os pulados aparecem com o motivo, no resultado do sync e no painel de status, e nunca são apagados de nenhum lado. Mude o limite em *Somente este dispositivo* (**Não enviar arquivos maiores que este número de megabytes**; 0 = só o limite geral). O computador mantém o limite geral (50 MB por padrão). Arquivos grandes agora são enviados um de cada vez. O padrão do limite de download do celular passa de 25 MB para 20 MB.
  - **A sincronização fica suspensa no celular para um arquivo acima do limite dele**: mudanças, renomeações e exclusões desse arquivo não são sincronizadas daquele celular, então renomeá-lo ou apagá-lo ali nunca o remove do repositório nem dos outros aparelhos. O painel de status avisa, e diz como liberar: aumentar o limite em *Somente este dispositivo*, ou mexer no arquivo pelo computador.
  - **Se você está atualizando:** um arquivo de 20 a 25 MB que o celular já tinha baixado passa a ficar suspenso nesse celular (o limite de download antigo era 25 MB). Nada se perde; aumente o limite do celular para 25 para continuar sincronizando-o ali.
- **"Pendentes" não lista mais uma nota criada e apagada antes do sync** (issue #3). Uma nota que foi sincronizada e depois apagada continua na lista, como exclusão pendente.
- **Repositórios no formato SHA-256 do Git são recusados com uma mensagem clara**, antes de qualquer envio ou exclusão (issue #7). O GitFerry confere os arquivos com ids SHA-1 e ainda não consegue sincronizá-los com segurança; o suporte completo está planejado.

**Testando o limite de 20 MB no celular** (num cofre de teste, no celular)
1. Coloque um arquivo maior que 20 MB no repositório (pelo computador) e sincronize o celular: ele não é baixado, e o painel de status mostra o arquivo com o motivo. Nada é apagado.
2. Copie um arquivo maior que 20 MB para o cofre no celular e sincronize: ele não é enviado, e o painel diz que a sincronização dele está suspensa e como liberar.
3. Renomeie ou apague esse arquivo grande no celular e sincronize: o repositório e os outros aparelhos continuam com ele, no nome antigo.
4. Em *Somente este dispositivo*, aumente o limite acima do tamanho do arquivo e sincronize: ele sincroniza normalmente.
5. No computador, um arquivo de 40 MB (abaixo do limite geral de 50 MB) continua sincronizando.

**Testando o painel de status** (celular e computador)
1. Os botões ficam em colunas iguais, com a mesma altura, no celular e no computador; mude o tamanho da janela ou do painel lateral e eles continuam alinhados. **Sincronizar agora** ocupa a linha inteira; os filtros do histórico (Todos, Erros, Pulados, Conflitos) ficam numa linha só.
2. O ícone de atualizar no canto do cartão de status mostra *Atualizar painel* ao passar o mouse ou segurar o dedo, e não começa um sync.
3. A linha de cada outro aparelho tem um botão **⋮**: ele abre **Esconder** e **Juntar com…** (e **Separar** para nomes juntados). Um aparelho escondido oferece **Mostrar de novo**. A linha deste aparelho não tem ⋮, a não ser que tenha nomes juntados.
4. Pelo teclado: Tab chega ao botão ⋮ com o contorno de foco visível, e Enter abre o menu logo abaixo.
5. **Tema escuro** (Configurações → Aparência → Escuro) e, se você usa, um tema da comunidade: os botões continuam legíveis, alinhados e com foco visível. Isso não foi conferido antes da publicação.

## 0.1.1-beta.5 (2026-12-22)

> **Beta (pre-release).** Faça backup do seu cofre e teste antes num cofre de teste.

> **Token.** Nos nossos testes no Android, um token **fine-grained** não sincronizou, e um token **clássico** funcionou bem. Com um token fine-grained, confira **Repository access** (o repositório do seu cofre selecionado) e **Contents: Read and write**. Com um token clássico, use só o escopo `repo` e uma validade curta, e revogue o token quando parar de testar.

**Novo: gerenciar a lista de dispositivos** (painel de status → *Dispositivos*). Até agora a lista saía só dos últimos commits: aparelhos parados continuavam nela, um aparelho renomeado aparecia duas vezes e um aparelho ainda no Vault Sync for Git entrava no aviso de "versões diferentes".
- **Aparelhos sem sync há mais de 30 dias ficam escondidos** por padrão. Escolha 7, 30, 90 ou 365 dias no painel.
- **Esconder** tira um aparelho da lista na mão.
- **Juntar com…** junta o nome antigo ao nome novo do mesmo aparelho, então um laptop renomeado volta a ser um aparelho só. **Separar** desfaz.
- Os escondidos são sempre contados em *N dispositivo(s) escondido(s)*, com o motivo e **Mostrar de novo**.
- **O aviso de versões só conta aparelhos ativos e visíveis.**
- Essas escolhas valem em **todos os aparelhos**: ficam no repositório (`.vault-sync/devices.json`, ao lado do marcador de criptografia). O arquivo guarda só nomes de aparelho e o número de dias, nunca um token, e nunca aparece no seu cofre. Salvar faz um commit pequeno, só com esse arquivo. Não está disponível num aparelho no modo só baixar.
- Nada saiu do painel.

**Segurança**
- Um arquivo de lista de dispositivos maior que 256 KB no repositório é recusado pelo tamanho, antes de ser baixado, e vale o padrão. A próxima escolha grava um arquivo pequeno por cima.

**Testar no Windows** (num cofre de teste, não no seu cofre real)
1. Instale pela linha do PowerShell do README (ela confere o `SHA256SUMS`) ou pelo BRAT.
2. Faça o primeiro sync com um repositório que já existe e confira se notas, pastas e anexos chegam.
3. Edite uma nota no Windows e em outro aparelho, sincronize os dois e confira a mesclagem.
4. Em outro aparelho, renomeie uma nota para um nome que o Windows não aceita (como `a:b.md`): o Windows mantém o nome antigo e o painel de status lista o nome a corrigir.
5. Abra o painel de status pelo ícone da faixa, pelo comando e pelo botão *Abrir status* nas configurações.

**Testar a lista de dispositivos** (em dois aparelhos)
1. Renomeie um aparelho (Configurações → *Nome do dispositivo*) e sincronize: o nome antigo e o novo aparecem como dois aparelhos.
2. Nesse aparelho, use **Juntar com…** no nome antigo e escolha o nome novo: fica um aparelho só, com "também: nome antigo".
3. **Esconda** um aparelho num aparelho, sincronize o outro e abra o painel dele: lá ele também está escondido, em *N dispositivo(s) escondido(s)*.
4. Troque os dias para 7: aparelhos sem sync há uma semana vão para os escondidos. Volte para 30.
5. Um aparelho ainda no Vault Sync for Git, sem sincronizar há mais de 30 dias, sai do aviso de versões.

## 0.1.1-beta.4 (2026-12-22)

> **Beta (pre-release).** Faça backup do seu cofre e teste antes num cofre de teste.

> **Token.** Nos nossos testes no Android, um token **fine-grained** não sincronizou, e um token **clássico** funcionou bem. Com um token fine-grained, confira **Repository access** (o repositório do seu cofre selecionado) e **Contents: Read and write**. Com um token clássico, use só o escopo `repo` e uma validade curta, e revogue o token quando parar de testar.

**A Central fica fácil de achar no celular** (no teste da 0.1.1-beta.3 no Android ela só foi achada pela paleta de comandos)
- **Uma aba na barra lateral esquerda no celular**, ao lado do explorador de arquivos, então a Central abre sem nenhuma nota aberta. Escolha a barra esquerda ou direita, ou *Só quando for aberto*, em Configurações → *Somente este dispositivo* → *Aba do painel de status*. No celular o padrão é a barra esquerda; no computador, *Só quando for aberto*.
- **Botão Abrir status** no topo das configurações do GitFerry.
- **Ícones com desenho do Git:** o painel de status usa um branch do Git (no lugar do batimento cardíaco), sincronizar usa duas versões comparadas (no lugar das setas circulares, que pareciam o Obsidian Sync) e o histórico usa um commit. Se o seu Obsidian for antigo demais para ter um ícone, entra o anterior.
- **Uma marca no ícone da faixa:** um ponto quando precisa de atenção (ou está pausado) e um "!" num erro, para o estado não depender só da cor.
- **Os comandos têm ícone**, então *Abrir painel de status da sincronização* não aparece mais com "?" na barra de ferramentas do celular.
- **Nenhum acesso saiu:** o ícone da faixa, o comando e a barra de status continuam abrindo a Central como antes. A aba e o botão são acréscimos.

**Corrigido (achado na nossa revisão)**
- Trocar o lado da aba rapidamente, ou vários inícios ao mesmo tempo, não deixa mais duas abas: as mudanças da aba rodam uma de cada vez e as abas a mais são fechadas.

**Testar no celular** (num cofre de teste, não no seu cofre real)
1. Instale esta pre-release pelo BRAT (ou copie `main.js`, `manifest.json` e `styles.css` para `.obsidian/plugins/gitferry/`).
2. Sem nenhuma nota aberta, abra a barra lateral esquerda: a Central deve estar lá como aba.
3. O ícone da faixa deve continuar lá, como um branch do Git, com um ponto ou "!" quando algo precisar de você.
4. *Abrir painel de status da sincronização* na barra de ferramentas do celular ou na paleta deve mostrar um ícone, não "?".
5. Configurações → GitFerry: o botão **Abrir status** no topo deve abrir a Central.
6. Troque *Aba do painel de status* entre esquerda e direita algumas vezes rapidamente: deve sobrar uma aba só.

## 0.1.1-beta.3 (2026-12-21)

> **Beta (pre-release).** Faça backup do seu cofre e teste antes num cofre de teste.

> **Token.** Nos nossos testes no Android, um token **fine-grained** não sincronizou, e um token **clássico** funcionou bem. Com um token fine-grained, confira **Repository access** (o repositório do seu cofre selecionado) e **Contents: Read and write**. Com um token clássico, use só o escopo `repo` e uma validade curta, e revogue o token quando parar de testar.

**Novo: a Central do GitFerry** (o painel de status, aberto pelo ícone da faixa lateral)
- **Agora:** um estado claro (não configurado, sincronizando, precisa de atenção, pausado, erro, conflitos, nunca sincronizou, em dia). O ícone da faixa muda junto.
- **Sincronizar agora fica sempre visível.** Quando uma configuração bloqueia o sync, o botão fica desativado com o motivo, e o botão que resolve aparece ao lado.
- **Próximo sync:** quando e por quê (pausado até, economia de bateria, depois da sua edição, periódico, ao abrir ou voltar, só manual).
- **Último sync** e **histórico** das últimas 20 execuções, com filtros Todos, Erros, Pulados e Conflitos. O histórico fica neste aparelho, na pasta do plugin, que nunca sincroniza.
- **Mensagens explicadas:** cada erro mostra o que significa e o que fazer.
- **Arquivos pulados** com o motivo, e **Tentar de novo** nos motivos passageiros (editado durante o sync, deixado de fora na revisão e parecidos), só dentro do escopo do sync.
- **Diagnóstico:** ver log, copiar diagnóstico (o token sai removido, agora também pelo texto exato), **copiar o plano do próximo sync** (nomes de arquivo e contagens, nunca conteúdo; com criptografia, só contagens) e um botão só, **Apagar log e histórico**.

**Corrigido**
- **Tentar de novo respeita a revisão:** com *Revisar antes da sincronização manual* ligado, o botão abre a revisão só com aquele arquivo, em vez de enviar direto.
- **Apagar log e histórico nas configurações pede confirmação**, como na Central.

**Testar a Central** (num cofre de teste, não no seu cofre real; no PC e no Android)
1. Instale esta pre-release pelo BRAT (ou copie `main.js`, `manifest.json` e `styles.css` para `.obsidian/plugins/gitferry/`).
2. Abra o painel pelo ícone da faixa lateral. Sincronize algumas vezes e confira *Agora*, *Próximo sync*, *Último sync* e os filtros do histórico.
3. Tire o token por um momento: *Sincronizar agora* deve continuar visível, mas desativado, com o motivo e um botão de correção ao lado. Coloque o token de volta.
4. **Tentar de novo com revisão:** ligue *Revisar antes da sincronização manual*, edite uma nota durante um sync para ela ser pulada e toque em *Tentar de novo* ao lado dela. A revisão deve abrir só com aquele arquivo.
5. **Apagar nas configurações:** Configurações → Log da sincronização → *Apagar log e histórico* deve perguntar antes de apagar.
6. **Velocidade num cofre grande:** num celular com um cofre grande (milhares de notas), digite por um tempo e observe a barra de status e a digitação. Avise se ficar lento.
7. *Copiar o plano do próximo sync* com e sem criptografia: com criptografia, só contagens.

## 0.1.1-beta.2 (2026-12-20)

> **Beta (pre-release).** Faça backup do seu cofre e teste antes num cofre de teste.

> **Token.** Nos nossos testes no Android, um token **fine-grained** não sincronizou, e um token **clássico** funcionou bem. Com um token fine-grained, confira **Repository access** (o repositório do seu cofre selecionado) e **Contents: Read and write**. Com um token clássico, use só o escopo `repo` e uma validade curta, e revogue o token quando parar de testar.

**Corrigido**
- **Uma edição feita logo depois de um sync interrompido não vira mais cópia de conflito** ("commit fantasma", [#2](https://github.com/lukasuvinha/GitFerry/issues/2), herdado do Vault Sync for Git). Quando o GitHub aplicava um sync mas a resposta se perdia (queda de rede, ou o app fechado naquele instante), o sync seguinte tratava o seu próprio envio como mudança de outra pessoa. Agora o aparelho registra o commit que está publicando antes de mover o branch, e o sync seguinte o reconhece.
- **Um sync não fica mais "em andamento" para sempre.** Toda requisição ao GitHub agora tem tempo limite (30 s para leituras, mais para arquivos grandes, crescendo com o tamanho). Quando o GitHub não responde a tempo, o sync para com "O GitHub não respondeu em N s. Nada foi perdido; tente de novo." e o sync seguinte tenta de novo.
- **Restaurar, Atualizar criptografia e Remover arquivos sem criptografia** não mostram mais erro quando o GitHub aplicou a mudança mas a resposta se perdeu; antes, eles conferem o branch. Depois de atualizar a criptografia, o aparelho só troca de formato se o GitHub trocou.
- Um sync cortado pelo tempo limite cuja resposta chega atrasada ao GitHub também é reconhecido, em vez de transformar em cópia de conflito uma edição feita no meio.
- Um arquivo de estado do sync editado fora do plugin não consegue mais fazer o plugin chamar outros endereços da API do GitHub com o seu token: os identificadores de commit e de arquivo salvos são conferidos, e um estado que não passa na conferência recomeça com uma base nova (nada é apagado).

**Novo**
- **Syncs automáticos pulados dizem o porquê:** um ícone de atenção na barra de status, um aviso por causa (respeitando o nível de notificação), e o painel de status mostra a causa com o botão que a resolve.
- **Testar o token confere também a escrita:** o botão Testar e o assistente de configuração criam um blob vazio para provar a permissão de escrita; nada do cofre sai do aparelho. Um repositório arquivado aparece como arquivado, não como erro do token.
- **O log de sync sobrevive ao reinício:** as últimas 200 linhas ficam na pasta do plugin (que nunca sincroniza), com o token removido de cada linha. *Ver log* e *Apagar log* nas configurações.
- **Pastas compartilhadas sem criptografia** ganham um selo vermelho nas configurações e no painel de status, e compartilhar uma pede confirmação (em repositório público, você digita o nome da pasta).

**Documentação**
- A documentação está em inglês, com uma versão em português (Brasil) ao lado.

**Testar no Android** (num cofre de teste, não no seu cofre real)
1. Instale esta pre-release pelo BRAT (ou copie `main.js`, `manifest.json` e `styles.css` para `.obsidian/plugins/gitferry/`), num cofre de teste vazio e num repositório privado novo, só para teste.
2. Sincronize algumas notas, depois troque entre Wi-Fi e dados móveis durante um sync, e mande o Obsidian para segundo plano enquanto ele sincroniza.
3. O que observar: o ícone de sync nunca gira para sempre; se a rede travar, aparece "O GitHub não respondeu em N s"; edite uma nota logo depois de um sync interrompido e sincronize de novo: nenhuma cópia "(conflict …)" aparece.
4. Configurações → *Ver log* mostra o que aconteceu, com horário. Copie o log para uma issue se algo parecer errado (o token já sai removido).

## 0.1.1-beta.1 (2026-12-13)

> **Beta (pre-release).** Faça backup do seu cofre e teste antes num cofre de teste.

> **Token.** Nos nossos testes no Android, um token **fine-grained** não sincronizou, e um token **clássico** funcionou bem. Com um token fine-grained, confira **Repository access** (o repositório do seu cofre selecionado) e **Contents: Read and write**. Com um token clássico, use só o escopo `repo` e uma validade curta, e revogue o token quando parar de testar.

**Corrigido**
- Um token que lê o repositório mas não grava nele (um token fine-grained sem *Contents: Read and write*, ou um repositório público que não foi selecionado no token) agora falha com uma mensagem própria, que diz a permissão que falta: no aviso, no painel de status e no log. Antes, aparecia um genérico "acesso recusado".
- Um sync manual sempre mostra o resultado. No celular, um sync manual sem nada para enviar terminava sem nenhum aviso.

## 0.1.0 (2026-12-12)

Primeira versão do GitFerry: uma continuação do Vault Sync for Git 1.8.0 (MIT), reduzida só ao GitHub.

**Mudou**
- Identidade nova: id do plugin `gitferry`, nome GitFerry. Configurações, tokens e chaves de criptografia salvos pelo Vault Sync for Git não são trazidos; o formato do repositório não mudou, então um repositório existente (criptografado ou não) continua funcionando com a mesma senha.
- Só GitHub. O endereço da API é fixo em `api.github.com`: configurações, links de configuração ou valores antigos não conseguem mandar o token para outro servidor. Configurações que apontam para outro host pausam o sync com um aviso.
- Enquanto o Vault Sync for Git está ligado no mesmo cofre, o GitFerry não sincroniza (dois plugins enviariam para o mesmo branch).
- Entrar com o GitHub fica escondido até o GitHub App do próprio GitFerry ser registrado; o app do plugin original não é mais usado. Enquanto isso, cole um token fine-grained.
- **O código dos plugins nunca sincroniza** (regra fixa): na pasta de um plugin, só o `data.json` pode sincronizar, e só com criptografia de ponta a ponta; a pasta do próprio GitFerry nunca sincroniza. A exclusão antiga deixava passar outras grafias (`MAIN.JS`), arquivos auxiliares e podia ser desfeita por um padrão de exclusão.
- **O destino do sync é confirmado em cada aparelho;** um destino ou uma pasta compartilhada alterados pelo arquivo de configurações pausam até a confirmação.
- **Plugins ligados pelo repositório esperam confirmação** em cada aparelho; desligar um em outro aparelho continua valendo. A lista de espera fica junto com o estado do sync.
- **Nomes no formato de nome curto 8.3 do Windows** (`PLUGIN~1`, `Plan~1.md`) não sincronizam: no Windows, eles podem levar para dentro de `.obsidian` ou `.git` com outro nome.
- **Pastas compartilhadas vêm desligadas,** ligadas por aparelho.

**Removido**
- GitLab (e Entrar com o GitLab), Gitea / Forgejo / Codeberg, Bitbucket, GitHub Enterprise e endereços de API personalizados.
- *Instalar o código dos plugins a partir das releases oficiais* e as chaves de *código dos plugins*.
- Espelho de backup, conflitos como pull requests e Git LFS. Um repositório com arquivos de ponteiro LFS agora para o sync com uma mensagem, em vez de gravar o texto do ponteiro no cofre.

O histórico do Vault Sync for Git (versões 1.8.0 e anteriores) fica só no [CHANGELOG.md](CHANGELOG.md), em inglês, como referência.
