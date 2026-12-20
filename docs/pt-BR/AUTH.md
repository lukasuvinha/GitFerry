# Autenticação

[English](../AUTH.md) · **Português (Brasil)**

Como o GitFerry se autentica: com um token de acesso fine-grained colado, ou (quando o GitHub App do próprio GitFerry for registrado) com o login pelo GitHub. Só o github.com é suportado. A avaliação abaixo vem do Vault Sync for Git e fica aqui como referência.

**Login pelo GitHub** (GitHub App + device flow, `src/ghapp.ts`). O GitFerry não usa o app do plugin original. O app próprio (*Contents: read and write* nos repositórios que você escolher, mais o obrigatório *Metadata: read*) ainda não foi registrado, então `GITHUB_APP` em `src/ghapp.ts` está vazio e o botão de login fica escondido. O plugin original verificou o login e a renovação do token contra a API real; o GitFerry vai verificar de novo com o próprio app.

## Tokens colados

Você sempre pode colar um **token de acesso pessoal**. O assistente de configuração e as configurações têm um link para a **página de token fine-grained já preenchida** do GitHub, que usa a URL de modelo do GitHub (agosto de 2025) para preencher o nome, uma validade de 366 dias e `contents=write`. Você só precisa escolher o repositório.

O token fica no **SecretStorage do Obsidian** (1.11.4+) e nunca no `data.json`. Um token clássico com o escopo `repo` é oferecido como alternativa mais simples.

## Opções avaliadas

| | OAuth App + device flow | **GitHub App + device flow** | Web flow + PKCE + `obsidian://` | Token fine-grained (atual) |
|---|---|---|---|---|
| O que o usuário faz | Copia um código de 8 caracteres e aprova no navegador | O mesmo, mais uma página única de "instalar no repositório" | Aprova no navegador e é redirecionado de volta | Abre o link preenchido, escolhe o repositório, copia e cola |
| Acesso concedido | Escopo `repo`: **todos** os repositórios privados | **Por repositório**, Contents leitura e escrita | Depende do tipo de app | Por repositório |
| Validade do token | Sem validade (revogado depois de 1 ano sem uso) | 8 h, renovado automaticamente por 6 meses, **sem precisar de secret** com device flow | Depende do tipo de app | 1 a 366 dias |
| Celular | Sim | Sim | Frágil | Sim (colar no celular é desconfortável) |
| Precisa de servidor ou client secret | Não | Não | **Sim**: o GitHub ainda exige o client secret para trocar o código | Não |
| Repositórios de organização | **Bloqueado por padrão** (restrições de OAuth app) | O dono da organização aprova a instalação | Depende do tipo de app | Valem as políticas de token da organização |
| Manutenção para o autor do plugin | Um OAuth App | Um GitHub App | App mais um servidor | Nenhuma |

Fontes:
- https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps
- https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/refreshing-user-access-tokens
- https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/differences-between-github-apps-and-oauth-apps
- https://docs.github.com/en/organizations/managing-oauth-access-to-your-organizations-data/about-oauth-app-access-restrictions
- https://github.blog/changelog/2025-07-14-pkce-support-for-oauth-and-github-app-authentication/
- https://github.com/orgs/community/discussions/15752
- https://github.blog/changelog/2025-08-26-template-urls-for-fine-grained-pats-and-updated-permissions-ui

## Decisão

- **Agora não:** um OAuth App precisaria do escopo amplo `repo` e é bloqueado em organizações, e o web flow precisa de um servidor. Um primeiro protótipo de OAuth App com device flow foi removido na v0.4.
- **Manter:** tokens fine-grained com o link preenchido e o SecretStorage. Isso funciona em todo lugar, inclusive em organizações restritas, sem manutenção.
- **Planejado (melhor opção):** "Login pelo GitHub" por um **GitHub App com device flow**.
  - O autor do plugin registra um GitHub App: Contents leitura e escrita, *Enable Device Flow* marcado, tokens de usuário com validade ligados. Nenhum secret vai no plugin; o client ID é público por natureza.
  - Fluxo de login:
    1. Copiar o código e abrir `github.com/login/device`.
    2. Consultar o token periodicamente, respeitando `interval` e `slow_down`.
    3. Se `GET /user/installations` não mostrar acesso ao repositório, abrir `github.com/apps/<slug>/installations/new`.
  - Renovar o token de acesso antes de vencerem as 8 horas, e salvar na hora o refresh token novo.
  - Manter a entrada de token como alternativa para organizações restritas e para quem preferir.
  - Risco: se o app for suspenso ou apagado, o login para de funcionar para todo mundo, mais um motivo para manter os tokens.

## Como funciona (1.2.0)

1. O plugin envia o client ID público para `https://github.com/login/device/code` e mostra o código do usuário.
2. **Copiar e abrir o GitHub** copia o código e abre `github.com/login/device`. O usuário cola o código e aprova.
3. O plugin consulta `login/oauth/access_token` no intervalo que o GitHub pede (e desacelera ao receber `slow_down`) até obter um token de acesso (8 horas) e um refresh token (6 meses).
4. Os tokens ficam no SecretStorage do Obsidian, só naquele aparelho, numa chave própria; o token colado fica guardado à parte, então sair do login volta para ele.
5. Antes de cada sync, e uma vez depois de qualquer 401, o token de acesso é renovado. Só uma renovação roda por vez, porque o GitHub troca o refresh token a cada uso. Nenhum client secret é enviado: o GitHub não exige um para tokens vindos do device flow.
6. Se o refresh token vencer (6 meses sem uso) ou for revogado, o usuário é convidado a entrar de novo.

O app só enxerga os repositórios em que o usuário o instalou. No assistente, **Escolher repositórios** abre `github.com/apps/<slug>/installations/new`, e a lista de repositórios é atualizada depois. O app não consegue criar repositórios, então o assistente leva para `github.com/new`.

## Registrar o GitHub App

Passo único para o mantenedor do GitFerry:

1. GitHub → Settings → Developer settings → GitHub Apps → **New GitHub App**.
2. Nome: *GitFerry* (o nome na URL vira o slug). Homepage: o repositório do plugin.
3. Callback URL: não é necessária. Desmarque *Expire user authorization tokens* só se quiser tokens sem validade (não recomendado).
4. Marque **Enable Device Flow**.
5. Webhook: desmarque *Active*.
6. Repository permissions: **Contents: Read and write**. Metadata: Read-only é adicionado automaticamente. Nada mais.
7. *Where can this GitHub App be installed?* **Any account**.
8. Crie o app e copie o **Client ID** (não o App ID) e o slug da URL pública do app para `GITHUB_APP` em `src/ghapp.ts`. Não é preciso client secret nem chave privada.

## Listar repositórios

`GET /user/repos` com um token de app lista todos os repositórios que o *usuário* enxerga, não os que o app pode gravar. Com um token `ghu_`, o plugin lista `GET /user/installations` e os repositórios de cada instalação, para que o assistente só ofereça repositórios que de fato vão sincronizar.
