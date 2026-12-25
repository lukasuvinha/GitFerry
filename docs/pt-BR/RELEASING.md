# Publicar versões e listar no diretório da comunidade do Obsidian

[English](../RELEASING.md) · **Português (Brasil)**

Desde maio de 2026, os plugins são listados pelo **diretório da comunidade do Obsidian** (community.obsidian.md), que os revisa automaticamente. O antigo pull request para `obsidianmd/obsidian-releases` não é mais usado.

## Idioma

As notas de versão são escritas em inglês com uma versão em português: a seção da versão no `CHANGELOG.md` e a mesma seção no `CHANGELOG.pt-BR.md`. O `scripts/release-notes.ts` junta as duas na descrição da release (inglês, uma linha e depois "Português") e falha se faltar uma delas. A documentação é em inglês, com uma versão em português mantida ao lado; veja [CONTRIBUTING.pt-BR.md](../../CONTRIBUTING.pt-BR.md#idioma-da-documentação).

## A cada versão

1. Suba o `version` no `manifest.json` e no `package.json`. Acrescente `"<versão>": "<minAppVersion>"` ao `versions.json` e uma seção `## <versão>` ao `CHANGELOG.md` e ao `CHANGELOG.pt-BR.md` (mesmo título, texto em português).
2. Rode `npm run build && npm run lint && npm test` (o lint deve mostrar 0 erros).
3. Faça o commit, o push e depois a tag **exatamente com a versão, sem `v`**:

   ```bash
   git tag 1.0.1
   git push origin 1.0.1
   ```

   **Betas** levam um sufixo na versão (`0.1.1-beta.1`, `1.0.0-rc.1`), igual no `manifest.json`, no `versions.json` e na tag. O workflow publica qualquer versão com `-` como **pre-release** desde o início, então ela nunca aparece como *Latest*. Uma versão sem sufixo (`0.1.1`) é publicada como versão normal, por isso uma beta sempre precisa do sufixo.

   **Numeração das betas.** Enquanto uma beta não virou versão normal e o trabalho continua nas mesmas mudanças, **sobe só o número da beta**: `0.1.1-beta.1`, `0.1.1-beta.2`, `0.1.1-beta.3`... até a `0.1.1` final. Os números antes do sufixo só mudam quando sai uma versão normal (aí as próximas betas são `0.1.2-beta.1`, `0.1.2-beta.2`...); o número do meio (`0.2.0`) não é usado para a beta seguinte. **Se não estiver claro qual número usar, pergunte ao mantenedor antes de publicar.** Tags e versões publicadas nunca são renomeadas.

   **Quando uma beta avança e quando sai a final** (regra do mantenedor, dezembro de 2026). As betas continuam como pre-release. A beta seguinte pode sair quando a atual for aprovada em **pelo menos um** aparelho; um aparelho que ficou sem teste numa beta é testado numa beta seguinte. Uma versão sem sufixo (para o usuário, só `0.1.1`) só sai depois de **testada e aprovada em todos os aparelhos-alvo**: Android, Linux (Linux Mint 22.3) e Windows (incluindo a linha de instalação do PowerShell).

   **Antes da 0.1.1 final: conferir o token fine-grained** (decisão do mantenedor, 25 de dezembro de 2026). Na 0.1.1-beta.12, um token fine-grained com o repositório privado do cofre escolhido voltou a listar só repositórios públicos, enquanto um token clássico funcionou. O GitFerry lista os repositórios com `GET /user/repos` e mostra tudo o que o GitHub devolve. Antes da final, rode isto num terminal (o token não aparece e é apagado no fim; troque `DONO/REPO`):

   ```bash
   read -rsp "Token fine-grained: " T; echo
   curl -s -o /dev/null -w "Acesso direto: HTTP %{http_code}\n" -H "Authorization: Bearer $T" https://api.github.com/repos/DONO/REPO
   curl -s -H "Authorization: Bearer $T" "https://api.github.com/user/repos?per_page=100&affiliation=owner,collaborator,organization_member" | python3 -c 'import sys,json; d=json.load(sys.stdin); print("privados na lista:", [r["full_name"] for r in d if r["private"]] if isinstance(d,list) else d)'
   unset T
   ```

   - **HTTP 404 e nenhum privado na lista:** o próprio GitHub não entrega aquele repositório ao token, então é a configuração do token (*Repository access*, *Resource owner*, ou um token antigo colado). Acerte o token e confira que o plugin lista o repositório; a final pode sair.
   - **HTTP 200 e o repositório na lista, mas ausente no plugin:** é bug do GitFerry. Se der para corrigir (primeiro um teste que reproduz), corrija antes da final; se não, abra uma issue com este diagnóstico e deixe para a próxima versão, mantendo nos docs o conselho do token clássico.

   **Revisar a documentação ao fim de cada etapa** (regra do mantenedor, dezembro de 2026). Quando uma etapa termina, inclusive uma beta, toda a documentação (inglês e português) é revista e corrigida antes de começar a etapa seguinte.

   Por que as betas são `0.1.1-beta.N` e não `0.1.0-beta.N`: a `0.1.0` foi publicada sem sufixo, e o versionamento semântico coloca uma versão com sufixo *antes* da mesma versão sem sufixo (`0.1.0-beta.2` < `0.1.0`), então o BRAT a veria como mais antiga e não a ofereceria. Uma beta precisa sempre vir depois da última versão publicada.

4. O workflow **Release** confere a tag com o manifest e depois faz o build, o lint e os testes. Num repositório público, ele também gera o atestado de procedência do build. Então publica uma release no GitHub com `main.js`, `manifest.json`, `styles.css` e `SHA256SUMS`, usando as duas seções do changelog como notas. Ele para antes do build se faltar a seção em português.

O diretório verifica de novo cada versão nova. Se uma versão for reprovada, ela some da busca até sair uma versão corrigida.

## Primeira listagem (feita uma vez, pelo autor)

1. Deixe o repositório **público**. O diretório não aceita plugins de código fechado ou privados.
2. Refaça a última versão (apague a tag e envie de novo) para que ela tenha o atestado de procedência que dá o selo de "verificado".
3. Entre em community.obsidian.md com a sua conta do Obsidian e conecte o GitHub.
4. Escolha **Plugins → New plugin**, informe `https://github.com/lukasuvinha/GitFerry`, escolha o dono, aceite as políticas para desenvolvedores e envie.
5. O resultado da revisão aparece no painel em poucos minutos. Plugins listados aparecem no Obsidian em cerca de 24 horas.

## Requisitos que o plugin já cumpre

- **Manifest:** o id não tem "obsidian" e não termina em "plugin"; o nome usa só letras latinas básicas; a descrição começa com um verbo, termina com ponto e tem menos de 250 caracteres; `isDesktopOnly: false` (sem APIs do Node ou do Electron); o minAppVersion 1.11.4 corresponde às APIs usadas.
- **Arquivos:** LICENSE (MIT). O README informa que é preciso ter conta, o uso de rede (só o GitHub) e que não há telemetria, anúncios nem acesso fora do cofre.
- **Código:**
  - `eslint-plugin-obsidianmd` 0.6: 0 erros e 10 avisos: o `setWarning()` obsoleto, que as versões do Obsidian antes da 1.13 ainda exigem; o `.instanceOf()`, obsoleto no Obsidian 1.16 mas necessário abaixo dele (o minAppVersion é 1.11.4); e 8 sugestões de usar `activeDocument` ou `.instanceOf()` por causa das janelas destacadas, nenhuma um defeito na janela principal, deixadas para depois da 0.1.1. A regra `no-unsupported-api` confere as APIs usadas contra o minAppVersion.
  - Sem innerHTML, sem estilos inline, sem armazenamento do navegador, sem atalhos padrão; os nomes dos comandos não incluem o nome do plugin.
  - Usa `requestUrl`, `fileManager.trashFile`, `normalizePath` e `configDir`.
