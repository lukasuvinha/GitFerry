# Limites

[English](../LIMITS.md) · **Português (Brasil)**

[README](../../README.pt-BR.md) · [Configuração](SETUP.md) · [Recursos](FEATURES.md) · [Segurança](SECURITY.md) · [Limites](LIMITS.md)

## Só o GitHub

- O GitFerry só conversa com `api.github.com`. GitHub Enterprise, GitLab, Gitea / Forgejo / Codeberg e Bitbucket não são suportados. Um cofre configurado para outro serviço (por exemplo, com configurações copiadas do Vault Sync for Git) pausa o sync com um aviso até você escolher um repositório do GitHub; nada é enviado para outro lugar e nenhum arquivo muda.
- O Git LFS não é suportado. Um repositório que contém arquivos de ponteiro LFS para o sync com uma mensagem que nomeia o arquivo, em vez de gravar o texto do ponteiro no cofre. Exclua o arquivo do sync ou tire-o do LFS.
- Cada sync é um commit atômico, com atualizações só por fast-forward. Os snapshots são tags.

## Limites

- O tamanho máximo de arquivo é 50 MB por padrão e pode ir até 100 MB (o limite do próprio GitHub).
- Arquivos grandes criptografados usam muita memória no celular nesta versão (issues #1 e #2 do plugin original); há uma correção planejada.
- O código de plugins não sincroniza: instale os plugins pela loja da comunidade em cada aparelho. As configurações de plugins (`data.json`) precisam da criptografia de ponta a ponta para sincronizar.
- Um arquivo ou pasta cujo nome parece um nome curto 8.3 do Windows (até 8 caracteres terminando em `~` e um número, com extensão de até 3: `Plan~1.md`, `DRAFT~2`) não sincroniza em nenhum aparelho. Ele fica como está, nunca é apagado; renomeie para sincronizar. Nomes mais longos com til (`Plan~1 final.md`, `Notes~2024.md`) sincronizam normalmente.
- Arquivos que o Obsidian não indexa (a pasta de configurações, arquivos ocultos, `.gitignore`) são conferidos a cada poucos minutos (no máximo a cada 5 minutos, e em toda varredura completa), e não logo depois de cada mudança. Arquivos ocultos dentro de pastas normais só sincronizam com *Arquivos ocultos dentro de pastas* ligado.
- Um arquivo ou pasta renomeado só na caixa das letras em outro aparelho (`Note.md` → `note.md`, `Notes/` → `notes/`) é renomeado aqui no mesmo sync, também em discos que não diferenciam maiúsculas (macOS, Windows, iOS). Se este aparelho tiver arquivos nessa pasta que o outro não tinha, os arquivos que mudaram são renomeados um por um, e num disco que não diferencia maiúsculas a pasta mantém a grafia antiga aqui.
- O Markdown amigável ao GitHub (pastas compartilhadas) não reescreve links relativos à pasta da nota, e não converte callouts aninhados dentro de outras citações.
- As pastas compartilhadas não têm criptografia de ponta a ponta. Um compartilhamento seguro, redesenhado e opcional, está planejado.
- Pastas vazias não são mantidas com a criptografia de ponta a ponta ligada, nem com o cofre numa pasta do repositório.
- Fechar uma janela no computador começa um último envio das edições pendentes, mas uma janela fechando não consegue esperar as requisições de rede, então um envio grande ou lento pode não terminar; as edições simplesmente sincronizam na próxima vez. Use **Sincronizar e fechar o Obsidian** para ter certeza.
- Com o cofre numa pasta do repositório, o marcador de criptografia de ponta a ponta do cofre fica na pasta dele (`<pasta>/.vault-sync/encryption.json`), e a lista de dispositivos também (`<pasta>/.vault-sync/devices.json`).
- **A lista de dispositivos só enxerga os últimos 50 commits** do branch. Um aparelho cujo último sync é mais antigo que isso some do painel, escondido ou não. Os nomes de aparelho não são autenticados: quem consegue gravar no repositório pode fazer commits com qualquer nome de aparelho.
- `sync: false` é lido do cache de metadados do Obsidian; uma nota que o Obsidian ainda não indexou espera o próximo sync, em vez de ser enviada.
- No Windows, uma nota renomeada em outro aparelho para um nome que o Windows não aceita (como `a:b.md`) fica com o nome antigo aqui, e o painel de status lista o nome a corrigir.
- **O que já foi testado em aparelhos reais.** O GitFerry é testado no Android: nos primeiros testes das betas, um token fine-grained não sincronizou e um token clássico funcionou (veja a [Configuração](SETUP.md)), e na 0.1.1-beta.3 (22 de dezembro de 2026) o painel de status funcionou e mostrou tudo o que devia. A 0.1.1-beta.4 foi aprovada no Android e no Linux no computador (Linux Mint 22.3). **Ainda não testado:** Windows (incluindo a linha de instalação do PowerShell), macOS e iOS, e a lista de dispositivos da 0.1.1-beta.5 em qualquer aparelho. O plugin original foi testado no Android (Obsidian 1.14.4, Android 13).
- **O painel de status é difícil de achar no celular** (visto no Android, 0.1.1-beta.3): o ícone dele pode ficar escondido na faixa lateral do celular, e o ícone de sincronizar parece o do Obsidian Sync. A 0.1.1-beta.4 mantém o painel como aba na barra lateral esquerda no celular, acrescenta um botão **Abrir status** nas configurações, dá um ícone ao comando e usa ícones com desenho do Git (aprovado no Android na 0.1.1-beta.4). Nas versões anteriores, use a paleta de comandos: *Abrir painel de status da sincronização*.
- **Tempo limite nas requisições ao GitHub.** Toda requisição tem um tempo limite (30 s para leituras, mais para arquivos grandes, crescendo com o tamanho). Numa conexão muito lenta, um envio grande pode bater nele; o sync então para com "O GitHub não respondeu em N s", nada se perde, e o sync seguinte tenta de novo. Os limites serão ajustados depois de mais testes em celulares reais.
