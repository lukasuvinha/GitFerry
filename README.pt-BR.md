# GitFerry

[English](README.md) · **Português (Brasil)**

**Sincronize e faça backup do seu cofre do Obsidian num repositório privado do GitHub.** Funciona do mesmo jeito no computador e no celular (Windows, macOS, Linux, iOS, Android), e você não precisa instalar o Git.

Seu cofre fica num repositório do GitHub que é seu. Todos os aparelhos sincronizam por esse repositório, que também guarda o histórico completo de cada mudança. O GitFerry se concentra num único serviço, o GitHub, para que cada recurso possa ser testado de ponta a ponta, e trata a segurança e a proteção dos dados como os recursos principais.

> **Estado: 0.1.1-beta.13, em validação.** O GitFerry é uma continuação do [Vault Sync for Git](https://github.com/x-o-r-r-o/vault-sync-git), de Fadi (MIT), reduzido só ao GitHub e em processo de reforço. Espere mudanças antes da 1.0.

## Destaques

- **Sem instalar o Git.** Sem o programa `git` e sem pasta `.git`: o plugin conversa com a API do GitHub, então funciona igual em todo aparelho.
- **Syncs atômicos.** Cada sync é um commit, e o branch só anda para a frente (fast-forward), então dois aparelhos nunca sobrescrevem o envio um do outro.
- **Mesclagem de verdade.** Edições de dois aparelhos são mescladas linha a linha; canvas e frontmatter são mesclados pela estrutura. Quando as mesmas linhas mudam, as duas versões são guardadas, ou você escolhe mudança por mudança.
- **Seguro por padrão.** Edição vence exclusão, arquivos apagados vão para a lixeira, uma trava impede exclusões em massa, uma nota que você está editando nunca é sobrescrita, e você é avisado quando outra ferramenta de sync roda no mesmo cofre.
- **Backups e histórico.** Restaure um arquivo, uma pasta ou o cofre inteiro a qualquer ponto anterior, recupere arquivos apagados e acompanhe o histórico de uma nota mesmo depois de renomeações.
- **Veja antes de sincronizar.** As linhas alteradas ficam marcadas no editor, com desfazer em um clique e *quem alterou esta linha por último*. Revise as mudanças pendentes com diffs e confira tudo no painel **Status da sincronização**: o que está acontecendo agora, quando roda o próximo sync, o que o último fez e por que um arquivo foi pulado.
- **Privado por princípio.** Criptografia de ponta a ponta opcional: o GitHub só guarda dados ilegíveis, inclusive os nomes dos arquivos. O seu token fica preso a `api.github.com` e nunca é enviado para outro lugar.
- **Cabe em todo aparelho.** Sincronize só algumas pastas no celular, deixe anexos grandes no repositório até precisar deles, adicione um aparelho novo com um QR code e use em 8 idiomas.

## Instalar

> **Beta.** Todas as versões do GitFerry até agora são **pre-releases** para teste, marcadas como *Pre-release* no GitHub. Mantenha um backup do seu cofre, teste primeiro num cofre de teste e espere mudanças antes da 1.0. O Windows ainda não foi testado. Até sair a `0.1.1`, as atualizações só sobem o número da beta: `0.1.1-beta.1`, `0.1.1-beta.2`, `0.1.1-beta.3`, `0.1.1-beta.4`, `0.1.1-beta.5`, `0.1.1-beta.6`, `0.1.1-beta.7`, `0.1.1-beta.8`, `0.1.1-beta.9`, `0.1.1-beta.10`, `0.1.1-beta.11`, `0.1.1-beta.12`, `0.1.1-beta.13`...

O GitFerry ainda não está na lista de plugins da comunidade. A versão atual é a **pre-release 0.1.1-beta.13**: [todas as versões](https://github.com/lukasuvinha/GitFerry/releases) · [0.1.1-beta.13](https://github.com/lukasuvinha/GitFerry/releases/tag/0.1.1-beta.13). Cada versão traz `main.js`, `manifest.json`, `styles.css` e `SHA256SUMS`, gerados e testados pelo workflow de release, com atestado de procedência do build. O id do plugin é `gitferry`, então ele se instala ao lado do Vault Sync for Git (`vault-sync-git`) sem substituí-lo.

| Aparelho | Jeito mais rápido |
|---|---|
| Android, iPhone, iPad | Plugin BRAT: cole o link do repositório e ative |
| Linux | uma linha no terminal (abaixo) |
| macOS | uma linha no Terminal (abaixo) |
| Windows | uma linha no PowerShell (abaixo) |

**Antes de testar:** faça backup do cofre, desligue o Vault Sync for Git nesse aparelho e crie um token para o repositório do cofre (veja a nota sobre o token abaixo). Para um primeiro teste no celular, use um cofre novo e vazio: assim o primeiro sync só baixa.

> **Token: por enquanto, use um token clássico.** Nos nossos testes no Android, um token **fine-grained** não sincronizou (nada foi enviado), enquanto um token **clássico** funcionou bem. Se usar um token fine-grained, confira as duas coisas: **Repository access** → *Only select repositories* com o repositório do cofre selecionado, e **Repository permissions → Contents: Read and write** (Metadata: Read é adicionado sozinho). Desde a `0.1.1-beta.1`, um token que lê mas não grava mostra um aviso com o nome da permissão que falta. Se usar um token clássico, dê a ele só o escopo **`repo`** e uma **validade curta** (por exemplo, 30 dias): ele alcança todos os seus repositórios, então não deve durar muito. Revogue o token no GitHub quando parar de testar.

As linhas para computador baixam a versão numa pasta temporária, exigem que o `SHA256SUMS` cite cada um dos três arquivos, conferem os três com ele e só então os copiam para `<cofre>/.obsidian/plugins/gitferry/`. Mude só o caminho do cofre no começo. Depois, recarregue o Obsidian e ligue o GitFerry em Configurações → Plugins da comunidade.

O `SHA256SUMS` prova que os arquivos chegaram inteiros, não quem os publicou, porque vem do mesmo lugar. Para conferir também que o `main.js` foi gerado pelo workflow de release deste repositório, rode `gh attestation verify main.js --repo lukasuvinha/GitFerry` no arquivo baixado ([GitHub CLI](https://cli.github.com/) 2.49 ou mais novo).

### Android, iPhone e iPad (BRAT)

O [BRAT](https://github.com/TfTHacker/obsidian42-brat) é um plugin da comunidade que instala plugins direto das versões publicadas no GitHub, antes de eles estarem na lista da comunidade, e os mantém atualizados.

1. Configurações → Plugins da comunidade → ative os plugins da comunidade → **Procurar**, busque **BRAT** (Obsidian42 - BRAT), **Instalar** e depois **Ativar**.
2. Abra a paleta de comandos e rode **BRAT: Add a beta plugin for testing**.
3. Cole `https://github.com/lukasuvinha/GitFerry` e escolha **Add Plugin**. Se o BRAT pedir uma versão, escolha `0.1.1-beta.13` (ou a mais recente). Espere a mensagem do BRAT.
4. Configurações → Plugins da comunidade → atualize a lista e ligue o **GitFerry**.
5. O assistente de configuração abre: cole o token, escolha o repositório, escolha **baixar** no cofre de teste vazio e rode o primeiro sync.

Para atualizar, rode **BRAT: Check for updates to all beta plugins and UPDATE**, ou ligue a atualização automática ao iniciar nas configurações do BRAT. O BRAT também pega as pre-releases.

### Linux

```bash
( VAULT="$HOME/path/to/vault"; V=0.1.1-beta.13; set -e; test -d "$VAULT/.obsidian" || { echo "No $VAULT/.obsidian: check the vault path"; exit 1; }; T=$(mktemp -d); cd "$T"; for f in main.js manifest.json styles.css SHA256SUMS; do curl -fsSL -o "$f" "https://github.com/lukasuvinha/GitFerry/releases/download/$V/$f"; done; for f in main.js manifest.json styles.css; do awk -v f="$f" '$2 == f && length($1) == 64 && $1 ~ /^[0-9a-f]+$/ { ok = 1 } END { exit !ok }' SHA256SUMS || { echo "SHA256SUMS does not list $f"; exit 1; }; done; sha256sum -c SHA256SUMS; D="$VAULT/.obsidian/plugins/gitferry"; mkdir -p "$D"; cp main.js manifest.json styles.css "$D/"; echo "GitFerry $V installed in $D" )
```

### macOS

```bash
( VAULT="$HOME/path/to/vault"; V=0.1.1-beta.13; set -e; test -d "$VAULT/.obsidian" || { echo "No $VAULT/.obsidian: check the vault path"; exit 1; }; T=$(mktemp -d); cd "$T"; for f in main.js manifest.json styles.css SHA256SUMS; do curl -fsSL -o "$f" "https://github.com/lukasuvinha/GitFerry/releases/download/$V/$f"; done; for f in main.js manifest.json styles.css; do awk -v f="$f" '$2 == f && length($1) == 64 && $1 ~ /^[0-9a-f]+$/ { ok = 1 } END { exit !ok }' SHA256SUMS || { echo "SHA256SUMS does not list $f"; exit 1; }; done; shasum -a 256 -c SHA256SUMS; D="$VAULT/.obsidian/plugins/gitferry"; mkdir -p "$D"; cp main.js manifest.json styles.css "$D/"; echo "GitFerry $V installed in $D" )
```

### Windows (PowerShell)

Abra o PowerShell (Iniciar → digite `PowerShell`) e cole:

```powershell
& { $VAULT = "$HOME\Documents\MyVault"; $V = "0.1.1-beta.13"; $ErrorActionPreference = "Stop"; $ProgressPreference = "SilentlyContinue"; if (-not (Test-Path (Join-Path $VAULT ".obsidian"))) { throw "No $VAULT\.obsidian: check the vault path" }; $T = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid()); New-Item -ItemType Directory $T | Out-Null; foreach ($f in "main.js","manifest.json","styles.css","SHA256SUMS") { Invoke-WebRequest -UseBasicParsing "https://github.com/lukasuvinha/GitFerry/releases/download/$V/$f" -OutFile (Join-Path $T $f) }; $S = @{}; foreach ($l in Get-Content (Join-Path $T "SHA256SUMS")) { $h, $n = $l -split "\s+", 2; if ($n) { $S[$n] = $h } }; foreach ($f in "main.js","manifest.json","styles.css") { if (-not $S.ContainsKey($f)) { throw "SHA256SUMS does not list $f" }; if ((Get-FileHash (Join-Path $T $f) -Algorithm SHA256).Hash -ne $S[$f]) { throw "SHA-256 mismatch: $f" }; "${f}: OK" }; $D = Join-Path $VAULT ".obsidian\plugins\gitferry"; New-Item -ItemType Directory -Force $D | Out-Null; foreach ($f in "main.js","manifest.json","styles.css") { Copy-Item (Join-Path $T $f) $D }; "GitFerry $V installed in $D" }
```

O suporte ao Windows ainda não foi testado nesta pre-release.

**Vindo do Vault Sync for Git?** Desligue o plugin antigo primeiro (o GitFerry fica pausado enquanto ele está ligado, para que dois plugins nunca enviem ao mesmo branch). Depois aponte o GitFerry para o mesmo repositório, cole um token de novo e, se o cofre for criptografado, digite a mesma senha. O formato do repositório não muda, então nada é reenviado. Git LFS e serviços além do GitHub não são suportados. Por fim, revogue o token do plugin antigo no GitHub (Settings → Developer settings, ou Applications, no caso do login dele) e desinstale o plugin antigo: o GitFerry não lê nem apaga dados de outro plugin.

## Começo rápido

1. Instale e ative o plugin. O **assistente de configuração** abre.
2. Cole um token **clássico** só com o escopo `repo` e uma validade curta (veja o aviso sobre o token acima). O assistente também tem um link para uma página de token fine-grained já preenchida; se usar um, confira as duas configurações do aviso sobre o token.
3. Escolha ou crie um repositório **privado**.
4. Escolha se este aparelho envia, baixa ou mescla, e rode o primeiro sync.
5. Nos outros aparelhos, use **Adicionar outro dispositivo** (QR code ou link), ou rode o assistente com o mesmo repositório.

O primeiro sync nunca apaga nada: se um arquivo for diferente, as duas versões são guardadas. Os detalhes estão em [Configuração](docs/pt-BR/SETUP.md).

## Documentação

- [Configuração](docs/pt-BR/SETUP.md): tokens de acesso, adicionar aparelhos
- [Recursos e comandos](docs/pt-BR/FEATURES.md): tudo o que o plugin faz, e cada comando
- [Segurança](docs/pt-BR/SECURITY.md): tokens, limites da criptografia, garantias de proteção dos dados
- [Limites](docs/pt-BR/LIMITS.md): tamanhos de arquivo e limites conhecidos
- [Histórico de versões (em inglês)](CHANGELOG.md) · [Como contribuir](CONTRIBUTING.pt-BR.md)

## Requisitos

- Obsidian 1.11.4 ou mais novo, no computador (Windows, macOS, Linux) ou no celular (iOS, Android).
- Uma conta no GitHub.

## Uso de rede, contas e privacidade

Esta seção traz as informações que as políticas para desenvolvedores do Obsidian exigem.

- **Conta necessária.** Você precisa de uma conta no GitHub e de um token de acesso. O plugin é gratuito; não há pagamento.
- **Uso de rede.** O plugin só se conecta ao GitHub, para ler e gravar o seu repositório:
  - `api.github.com`, sempre
  - com o login pelo GitHub (quando o GitHub App do GitFerry existir), também `github.com/login/device/code` e `github.com/login/oauth/access_token`
- **Sem telemetria, sem anúncios, sem serviços de terceiros.** Nada é enviado a lugar nenhum além do GitHub. O autor não mantém servidores.
- **Arquivos.** O plugin lista e lê os arquivos do seu cofre para sincronizá-los, e só grava dentro do cofre, inclusive na pasta de configurações do cofre se você ligar a sincronização das configurações. Ele guarda o próprio estado na pasta do plugin.
- **Seus dados ficam no seu repositório.** Com a criptografia de ponta a ponta ligada, o GitHub só guarda conteúdo e nomes de arquivo criptografados.

## Créditos e licença

O GitFerry é baseado no [Vault Sync for Git](https://github.com/x-o-r-r-o/vault-sync-git) 1.8.0, de Fadi. Os dois são distribuídos sob a [licença MIT](LICENSE), que mantém o aviso de copyright original. O código de terceiros incluído (o gerador de QR code) está listado em [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
