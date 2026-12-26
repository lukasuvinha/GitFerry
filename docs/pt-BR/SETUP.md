# Configuração

[English](../SETUP.md) · **Português (Brasil)**

[README](../../README.pt-BR.md) · [Configuração](SETUP.md) · [Recursos](FEATURES.md) · [Segurança](SECURITY.md) · [Limites](LIMITS.md)

O jeito mais rápido é o **assistente de configuração**. Ele abre na primeira vez, ou rode **Executar assistente de configuração** pela paleta de comandos ou pelas configurações. Ele conecta a sua conta do GitHub, deixa você escolher ou criar um repositório privado, pergunta se este aparelho deve enviar, baixar ou mesclar, e roda o primeiro sync mostrando o progresso. Ele avisa quando outra ferramenta de sync (Obsidian Sync, iCloud, Obsidian Git, Vault Sync for Git…) está ativa no mesmo cofre, porque duas ferramentas de sync no mesmo cofre brigam pelos arquivos.

## Com um token de acesso (recomendado por enquanto)

1. Crie um repositório **privado** no GitHub, ou use **Criar repositório privado** nas configurações.
2. Crie um token. **Por enquanto, use um token clássico:** nos nossos testes no Android, um token fine-grained não sincronizou, e um token clássico funcionou bem.
   - **Token clássico** ([criar](https://github.com/settings/tokens/new)): só o escopo **`repo`** e uma **validade curta** (por exemplo, 30 dias). Ele alcança todos os seus repositórios, então revogue-o no GitHub quando parar de testar.
   - **Token fine-grained** ([criar](https://github.com/settings/personal-access-tokens/new); o assistente e as configurações têm um link para uma página já preenchida): *Only select repositories* → o repositório do cofre, **Contents: Read and write**. Acrescente **Administration: Read and write** só se quiser que o plugin crie o repositório; você pode tirar depois. Um token que lê mas não grava mostra um aviso com o nome da permissão que falta.
3. No Obsidian, abra Configurações → GitFerry, cole o token, informe o dono e o repositório (ou use **Escolher** ao lado de *Repositório* para escolher entre os seus) e depois **Testar conexão**.
4. Rode **Sincronizar agora** (ícone na faixa lateral, barra de status ou paleta de comandos).

Repita em cada aparelho com o mesmo repositório. Um cofre que já existe num segundo aparelho está seguro: o primeiro sync nunca apaga nada, e qualquer arquivo diferente é guardado nas duas versões.

O token só é enviado para `api.github.com`. Ele fica guardado no aparelho, no armazenamento seguro do Obsidian, nunca no `data.json`, então nunca é enviado ao repositório, mesmo com a sincronização da pasta de configurações ligada.

## Login pelo GitHub (em breve)

O GitFerry terá o próprio GitHub App (só *Contents: read and write* nos repositórios que você escolher, mais o obrigatório *Metadata: read*). Até ele ser registrado, o botão **Entrar** fica escondido e os tokens de acesso são o jeito de conectar. Com o App, não será possível criar um repositório pelo plugin (isso exige a permissão *Administration*, deixada de fora de propósito): crie-o antes no github.com.

## Adicionar outro aparelho com link ou QR code

Num aparelho que já sincroniza, escolha **Adicionar outro dispositivo** (painel de status, configurações ou paleta de comandos). Ele cria um link com o repositório, o branch e as suas escolhas de sync; **Mostrar QR code**, ao lado de *Copiar link*, desenha esse link como QR code (no celular e no computador, feito no próprio aparelho, sem enviar nada a outro serviço). Instale o plugin no aparelho novo e depois leia o código com a câmera dele ou abra o link lá. O aparelho novo mostra exatamente o que o link vai mudar e pergunta antes de aplicar.

- Se quiser, inclua o token. Ele é criptografado com um código de uso único, mostrado na tela separado do QR code e nunca incluído no link nem no QR code; digite esse código no aparelho novo.
- Links que apontam para outro serviço ou servidor de API são recusados.
- Só abra links de configuração que você mesmo criou.

## Vindo do Vault Sync for Git

Desligue o plugin antigo em todos os aparelhos primeiro: o GitFerry fica pausado enquanto ele está ligado. Depois configure o GitFerry com o mesmo repositório e cole um token. Se o cofre tiver criptografia de ponta a ponta, digite a mesma senha: o formato do repositório é o mesmo, então nada é reenviado. Configurações, tokens e chaves do plugin antigo não são trazidos. Repositórios que usam Git LFS não são suportados: o GitFerry para com uma mensagem, em vez de gravar arquivos de ponteiro LFS no cofre. Quando tudo estiver funcionando, revogue o token do plugin antigo no GitHub e desinstale o plugin antigo: o GitFerry não lê nem apaga dados de outro plugin.

Em cada aparelho, o GitFerry pede para você **confirmar o destino do sync** na primeira vez (e de novo se o arquivo de configurações dele mudar o destino por fora). Plugins ligados pelo repositório também esperam a sua confirmação em cada aparelho; veja [Segurança](SECURITY.md).

## Requisitos

- Obsidian 1.11.4 ou mais novo, no computador (Windows, macOS, Linux) ou no celular (iOS, Android).
- Uma conta no GitHub e um token de acesso.
