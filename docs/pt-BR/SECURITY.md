# Segurança

[English](../SECURITY.md) · **Português (Brasil)**

[README](../../README.pt-BR.md) · [Configuração](SETUP.md) · [Recursos](FEATURES.md) · [Segurança](SECURITY.md) · [Limites](LIMITS.md)

Sobre uso de rede, contas e privacidade, veja o [README](../../README.pt-BR.md#uso-de-rede-contas-e-privacidade).

- O token e o nome do aparelho ficam guardados em cada aparelho e nunca são sincronizados. O GitFerry só conversa com `api.github.com`: o endereço da API é fixo no código, então um `data.json` alterado, um link de configuração ou um valor deixado por uma versão antiga não conseguem mandar o token para outro lugar. Links de configuração que apontam outro serviço ou servidor de API são recusados.
- Use um token limitado ao repositório do cofre. Se ele vazar, o estrago fica limitado a esse repositório.
- **O login pelo GitHub** vai usar o GitHub App do próprio GitFerry, só com *Contents: read and write* nos repositórios que você escolher (mais o obrigatório *Metadata: read*). O token de acesso dele dura 8 horas e é renovado no aparelho; não existe client secret no plugin, e o autor nunca vê os seus tokens nem os seus dados. Até o app ser registrado, o login fica escondido. O app do plugin original não é usado.
- Para tokens do GitHub colados, o painel de status avisa duas semanas antes do vencimento, e um aviso aparece na última semana.
- **O código de plugins nunca sincroniza.** Dentro de `.obsidian/plugins/`, só o `data.json` de cada plugin pode sincronizar, e só com a criptografia de ponta a ponta ligada (as configurações de alguns plugins executam código ou comandos, como os scripts do Templater ou o Shell commands). Qualquer outra coisa numa pasta de plugin, escrita de qualquer jeito (`MAIN.JS`, `Plugins/`, workers, `.wasm`), nunca é enviada nem gravada, digam o que disserem as suas configurações ou os padrões de exclusão. A pasta do próprio GitFerry, incluindo o arquivo de configurações dele, nunca sincroniza. Código de plugin que já está num repositório fica lá, não é apagado.
- **Nomes curtos do Windows nunca sincronizam.** Um caminho com uma parte no formato de nome curto 8.3 do Windows (`PLUGIN~1`, `OBSIDI~1`, `GIT~1`, `COMMUN~1.JSO`) nunca é enviado nem gravado, em nenhum lugar do cofre: no Windows, um nome assim pode ser outro caminho para a `.obsidian`, as pastas de plugins ou uma pasta `.git`, o que contornaria as regras acima.
- **Plugins ligados pelo repositório** (`community-plugins.json`) ficam desligados em cada aparelho até você confirmá-los lá; desligar um plugin em outro aparelho vale aqui também. A lista de plugins esperando confirmação fica junto com o estado do sync, então limpar o armazenamento local do Obsidian não faz este aparelho desligá-los nos outros. Instale plugins pela loja da comunidade.
- **O destino do sync é confirmado em cada aparelho.** O repositório, o branch e a pasta do repositório que você escolhe ficam carimbados no armazenamento do aparelho. Se o arquivo de configurações do plugin os mudar por fora (outro plugin, um arquivo copiado), o sync pausa até você confirmar o novo destino. As pastas compartilhadas funcionam do mesmo jeito e precisam de *Ativar compartilhamento neste dispositivo*, que vem desligado.
- Os caminhos remotos são validados (sem `..`, sem caminhos absolutos, sem segmentos vazios) antes de qualquer gravação.
- **Links de configuração** contêm o serviço, o repositório, o branch e as escolhas de sync, e nenhum segredo, a não ser que você inclua o token, que vai criptografado com um código de uso único (AES-GCM, chave derivada por PBKDF2-SHA256) que nunca faz parte do link. Abrir um link só mostra o que ele mudaria; nada é aplicado até você confirmar. Só abra links que você mesmo criou.
- **Limites da criptografia de ponta a ponta.**
  - Arquivos criptografados ainda revelam o tamanho aproximado dos arquivos e dos caminhos, e se dois arquivos são idênticos. As mensagens de commit mostram o nome do aparelho, o horário e quantos arquivos mudaram.
  - Commits feitos antes da versão 1.6.2 listam os nomes dos arquivos alterados nas mensagens, e essas mensagens continuam no histórico do repositório.
  - O conteúdo de cada arquivo fica preso ao caminho dele (desde a 1.8.0): um arquivo movido para outro nome ou trocado com outro arquivo no repositório não decifra mais, então o sync relata o problema em vez de mostrar o texto errado. Alguém com acesso de escrita ainda consegue colocar de volta uma versão *antiga* de um arquivo com o mesmo nome, ou apagar arquivos; não consegue ler nem forjar conteúdo. Repositórios criptografados antes da 1.8.0 mantêm o formato antigo, em que o conteúdo não fica preso ao caminho, até você escolher *Atualizar a criptografia*.
  - As pastas compartilhadas nunca são criptografadas, porque os colaboradores precisam lê-las.
- **Exclusão de arquivos.** Exclusões que chegam de outro aparelho seguem a configuração *Arquivos excluídos* do Obsidian (lixeira do sistema, pasta `.trash` ou exclusão definitiva); elas também continuam no histórico do repositório. Conteúdo local que nunca foi enviado e é substituído (por exemplo, "o repositório vence" ou *Igualar este dispositivo ao repositório*) sempre vai para a lixeira do sistema ou para a `.trash`, mesmo com a exclusão definitiva ligada.
- **Garantias de proteção dos dados.**
  - Um arquivo que você está editando enquanto um sync roda nunca é sobrescrito; ele espera o próximo sync.
  - Um branch que sumiu ou foi renomeado nunca é lido como "tudo foi apagado", e um histórico reescrito à força (force-push) nunca faz arquivos parecerem apagados.
  - Uma nota apagada e uma nota nova feita do mesmo modelo não são confundidas com uma renomeação.
  - Estado de sync copiado de outro aparelho (por exemplo, pelo iCloud) é ignorado.
