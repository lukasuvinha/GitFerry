# Como contribuir com o GitFerry

[English](CONTRIBUTING.md) · **Português (Brasil)**

Obrigado pela ajuda. Relatos de bug, traduções e pull requests são bem-vindos.

## Idioma da documentação

A documentação do GitFerry é escrita em inglês, o idioma do plugin em que ele se baseia, e cada página tem uma versão em português do Brasil mantida em dia ao lado dela: `README.pt-BR.md`, `CONTRIBUTING.pt-BR.md` e `docs/pt-BR/`. Uma mudança numa página em inglês deve atualizar a versão em português no mesmo pull request; se você não escreve em português, diga isso no pull request e um mantenedor faz a atualização. O histórico de versões e as notas de versão são em inglês com uma versão em português: cada versão tem a sua seção no `CHANGELOG.md` e a mesma seção no `CHANGELOG.pt-BR.md`, e as notas da release trazem as duas (o workflow de release se recusa a publicar sem a seção em português). O histórico do Vault Sync for Git fica só em inglês. Issues e pull requests podem ser escritos em inglês ou em português; as issues abertas pelos mantenedores trazem os dois. Código, comandos, nomes de arquivo e identificadores ficam como estão. A interface do plugin é traduzida à parte, em 8 idiomas (`src/locales/`, veja [docs/pt-BR/TRANSLATING.md](docs/pt-BR/TRANSLATING.md)), e o log de sync e o *Copiar diagnóstico* continuam em inglês, para que os relatos de bug sejam legíveis por qualquer pessoa.

## Relatar um bug

Abra uma issue com:

- a versão do Obsidian e a plataforma (Windows, macOS, Linux, iOS, Android)
- se a criptografia de ponta a ponta e a sincronização da pasta de configurações estão ligadas
- o que você fez, o que esperava e o que aconteceu
- o log de sync (paleta de comandos → **Mostrar registro de sincronização**). Tire antes qualquer coisa privada. O log nunca contém o seu token.

Problemas de segurança devem ser relatados em particular, pelo botão **Report a vulnerability** na aba Security do repositório, e não numa issue pública.

## Ambiente de desenvolvimento

```bash
npm ci
npm run dev      # watch build into main.js
npm test         # unit tests and simulated multi-device sync
npm run lint     # Obsidian's official review rules
npm run build    # type-check and production bundle
```

Para experimentar um build, copie `main.js`, `manifest.json` e `styles.css` para `<cofre de teste>/.obsidian/plugins/gitferry/`. Use um cofre e um repositório descartáveis, nunca os seus de verdade.

A suíte ao vivo roda contra a API real do GitHub, num repositório que você aceite ver sobrescrito:

```bash
VSG_LIVE_TOKEN=$(gh auth token) VSG_LIVE_REPO=owner/throwaway-repo npm run test:live
```

A suíte de ponta a ponta roda o Obsidian de verdade (desktop Linux) com o build do plugin, sem tela, num container Docker, controlado pelo [wdio-obsidian-service](https://webdriver.io/docs/wdio-obsidian-service). Ela não precisa de token: o teste liga o plugin, só no cofre de teste descartável, a um GitHub em memória (`FakeGitHub` de `tests/support/fakes.ts`); o endereço da API do plugin continua fixo em github.com e nada vai para a rede, fora o download do Obsidian. Ela cobre envio, recebimento, um conflito, um arquivo de 40 MB, a revisão de um arquivo de 40 MB renomeado, "Pendentes" o painel de status (alinhamento dos botões medido em larguras de celular, intermediária e de PC, com capturas em `e2e/results/`; avisos curtos que citam o botão ao lado pelo nome e nunca têm cara de link), onde o painel de status abre (janela por padrão, que nunca abre sozinha ao iniciar; com painel lateral escolhido, abrir mostra a barra lateral e foca a aba, no computador e na gaveta do celular; a escolha de janela ou painel lateral e do lado nas configurações; no celular, a janela como folha inferior abaixo de uma barra de status simulada; os botões principais lado a lado quando o painel é largo; no celular, arrastar a folha para baixo pelo título ou, com o conteúdo no topo, de qualquer ponto fecha, um puxão curto faz ela voltar e puxar com o conteúdo rolado só rola), *Ferramentas* (o histórico de sincronização como janela por cima do painel, nunca como aba lateral, no computador e como folha no celular; *Resolver divergência* no lugar dos dois *Igualar*, em que *Cancelar* e cancelar a confirmação seguinte não apagam nada), *Mostrar QR code* em *Adicionar outro dispositivo* (escondido até clicar, dentro da tela, com o código de uso único separado) e as linhas de botões das janelas (nenhum botão fora da tela, cortado ou coberto, a 412 px no celular emulado, a 360 px com a interface de computador em `*.narrow.e2e.ts` e numa janela larga), na versão mais antiga suportada do Obsidian e na mais nova, e mostra o uso de memória e CPU do Obsidian em cada teste.

```bash
npm run e2e:obsidian                                   # precisa do Docker
E2E_VERSIONS=latest npm run e2e:obsidian               # só o Obsidian mais novo
E2E_TZ=Asia/Tokyo npm run e2e:obsidian                 # outro fuso (padrão UTC), por exemplo para testar a pausa antes das 8h
E2E_LANG=pt_BR.UTF-8 npm run e2e:obsidian              # outro idioma do sistema: o Obsidian o segue, então só os testes que não dependem do idioma passam
E2E_MOBILE=0 npm run e2e:obsidian                      # pula a rodada de celular emulado (interface de celular do Obsidian em 412x915 com toque, *.mobile.e2e.ts)
E2E_PLUGIN_BUILD=caminho/do/build npm run e2e:obsidian # testa outro build (main.js, manifest.json, styles.css)
```

O projeto entra somente leitura no container; só `e2e/.obsidian-cache/` (o Obsidian baixado) e `e2e/results/` (logs, amostras de recursos, resumo) podem ser gravados. Ela não roda no CI público.

## Organização do projeto

| Arquivo | Função |
|---|---|
| `src/sync.ts`, `src/plan.ts` | Motor de sync e decisões de três vias |
| `src/merge.ts`, `src/smartmerge.ts` | Mesclagem por linha (diff3) e mesclagem pela estrutura para JSON, canvas e frontmatter |
| `src/remote.ts`, `src/hosts.ts`, `src/removed-hosts.ts` | Interface do serviço, a fábrica do cliente GitHub (API fixa em github.com) e a pausa para configurações que apontam outro serviço |
| `src/github.ts` | Cliente do GitHub sobre o `requestUrl` do Obsidian |
| `src/ghapp.ts`, `src/ghapp-ui.ts` | Login pelo GitHub (device flow) |
| `src/codec.ts`, `src/crypto.ts`, `src/lfs-guard.ts`, `src/ghformat.ts` | Mapeamento das pastas compartilhadas, criptografia, a guarda contra ponteiros do Git LFS e as camadas de Markdown amigável ao GitHub |
| `src/conflict-editor.ts` | Botões de manter/manter ambos nos marcadores de conflito no editor |
| `src/main.ts`, `src/settings-tab.ts`, `src/wizard.ts`, `src/health.ts`, `src/ui.ts` | Plugin, configurações, assistente, painel de status e diálogos |
| `src/central-model.ts`, `src/next-sync.ts`, `src/sync-runs.ts`, `src/message-help.ts`, `src/sync-plan-text.ts`, `src/panel-ui.ts`, `src/sheet-gesture.ts`, `src/qr.ts`, `src/divergence.ts` | Regras do painel de status, sem Obsidian para poderem ser testadas: o estado atual, o próximo sync, o histórico de execuções, os erros explicados, o plano copiável e os ícones e a aba lateral do painel |
| `src/locales/` | Traduções da interface |
| `e2e/` | Testes de ponta a ponta com o Obsidian de verdade no Docker (wdio-obsidian-service) |

## Regras para mudanças

- **Computador e celular.** O bundle só pode usar `require("obsidian")` e os pacotes `@codemirror/*` que o Obsidian fornece. Nada de APIs do Node ou do Electron, nada de módulos nativos, nada de dependências em tempo de execução. Use `requestUrl`, WebCrypto e o adaptador do cofre.
- **Nunca perder dados.** Edição vence exclusão, arquivos apagados vão para a lixeira, e qualquer caso ambíguo guarda as duas versões. Mudanças nas decisões de sync (`src/plan.ts`, `src/sync.ts`) precisam de testes.
- **Passar no lint e nos testes.** `npm run lint` deve mostrar 0 erros e `npm test` deve passar. Recursos novos vêm com testes em três níveis: o caminho feliz, entradas ruins e um caso de ataque ou abuso.
- **Lockfile.** Faça commit do `package-lock.json` sempre que as dependências mudarem, e confira que o `npm ci` funciona.
- **Textos da interface.** O texto que o usuário vê passa por `t()`, com uma chave em `src/locales/en.ts`. Veja [docs/TRANSLATING.md](docs/pt-BR/TRANSLATING.md).
- **Design.** Mudanças na interface seguem as regras de [docs/DESIGN.md](docs/DESIGN.md) (em inglês, com [resumo em português](docs/pt-BR/DESIGN.md)): visual do Obsidian, estrutura do Material 3. As telas atuais ainda não seguem tudo.
- Mantenha a documentação em dia para tudo o que o usuário vai perceber: `CHANGELOG.md` e o guia a que o assunto pertence ([configuração](docs/pt-BR/SETUP.md), [recursos e comandos](docs/pt-BR/FEATURES.md), [segurança](docs/pt-BR/SECURITY.md), [limites](docs/pt-BR/LIMITS.md)). O README continua sendo uma visão geral curta: apresentação, instalação, começo rápido e as informações de uso de rede.

## Traduções

Adicionar um idioma à interface é um arquivo. Veja [docs/TRANSLATING.md](docs/pt-BR/TRANSLATING.md).

## Dependências

O [Dependabot](.github/dependabot.yml) abre pull requests de atualização toda segunda de manhã (horário de Brasília), e o CI roda em cada um como em qualquer outro pull request. Para que sejam poucos e fáceis de revisar:
- **npm:** atualizações minor e patch vêm agrupadas, um pull request para produção (o que vai dentro do `main.js`, hoje só o `qrcode-generator`) e um para as ferramentas de desenvolvimento. Atualizações major vêm uma por pull request, porque podem quebrar.
- **GitHub Actions:** todas as atualizações num pull request só. Os workflows fixam cada action num SHA de commit completo, com a versão num comentário; o Dependabot atualiza os dois.
- **No máximo 3 pull requests de npm e 2 de Actions abertos** ao mesmo tempo.
- **Espera (cooldown) de 7 dias:** uma versão nova espera uma semana antes de virar pull request, porque versões publicadas por engano ou por um atacante costumam ser retiradas em poucos dias. Correções de segurança não esperam.
- **Sem atualização major automática para os testes com o Obsidian de verdade** (`@wdio/*`, `wdio-obsidian-*`, `obsidian-launcher`): esses testes só rodam na máquina do mantenedor, então o CI passaria sem testá-los. Eles sobem juntos, na mão, com `npm run e2e:obsidian`.
- **TypeScript 7 em espera:** o `typescript-eslint`, que o lint usa, só aceita TypeScript abaixo de 6.1. O Dependabot ignora o TypeScript 7 em diante até o `typescript-eslint` aceitá-lo; aí é só tirar esse item do `.github/dependabot.yml`. (O projeto está no TypeScript 6.0, e o `tsconfig.json` não usa mais o `baseUrl`, que o TypeScript 7 removeu.)
- **eslint 10 em espera até depois da 0.1.1:** as regras novas dele (`no-useless-assignment`, `preserve-caught-error`) apontam código que precisa ser revisto. O Dependabot ignora o `eslint` e o `@eslint/js` 10 em diante; para subir, tire os dois itens, suba os dois juntos e corrija o que o lint apontar.
- **O CodeMirror segue o `obsidian`:** o Dependabot ignora o `@codemirror/view` e o `@codemirror/state`, porque o `obsidian` exige versões exatas deles (veja abaixo). Eles sobem na mão, no mesmo pull request que subir o `obsidian`. Não precisa lembrar: quando as versões não batem, o `npm ci` falha no CI e o passo seguinte (`scripts/check-codemirror.ts`) diz quais versões o `obsidian` pede.

Antes de fazer o merge de um pull request de dependência, leia as mudanças, e para ferramentas de desenvolvimento que mexem nos testes com o Obsidian de verdade rode `npm run e2e:obsidian`.

O pacote `obsidian` (só as definições de tipos) fixa versões exatas do `@codemirror/view` e do `@codemirror/state`. Se um pull request agrupado subir esses dois além do que o `obsidian` pede, o `npm ci` falha com `ERESOLVE`: mantenha-os nas versões das `peerDependencies` do `obsidian` (`npm view obsidian@<versão> peerDependencies`).

## Versões

Os mantenedores publicam versões seguindo [docs/RELEASING.md](docs/pt-BR/RELEASING.md).

Ao contribuir, você concorda que as suas contribuições são licenciadas sob a licença MIT.
