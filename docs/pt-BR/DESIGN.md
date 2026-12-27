# Regras de design do GitFerry (resumo)

[English](../DESIGN.md) · **Português (Brasil)**

[README](../../README.pt-BR.md) · [Contribuindo](../../CONTRIBUTING.pt-BR.md)

**Decidido em 26/12/2026: visual do Obsidian, estrutura do Material 3.**

O GitFerry vive dentro do Obsidian, então quem manda no visual é o Obsidian: o tema que a pessoa escolheu, claro ou escuro, a cor de destaque dela e os componentes nativos (botão, modal, configurações). O plugin precisa parecer parte do app, inclusive com temas da comunidade.

- **Do Obsidian:** todas as cores, fontes, cantos e espaços vêm das variáveis CSS dele. Nenhuma cor escrita à mão. É o que as regras de plugins do Obsidian pedem.
- **Do Material 3:** a estrutura (uma ação principal por tela, a anatomia da lista de dispositivos, grade de 4px, camadas de estado), mas pintada com as variáveis do Obsidian. Nada de paleta, pílula ou fonte do Material.
- **Da Apple:** o comportamento (todo gesto com botão, desfazer em vez de pedir confirmação, alertas só para o que é grave, área de toque grande no celular, avisos que não somem antes de a pessoa agir).

- **Anti "cara de IA":** a seção "Avoiding the AI look" traz regras de consenso entre Google e Apple aplicadas ao plugin: nomes e caminhos quebram linha em vez de cortar, a Central não pula enquanto carrega, uma janela nunca abre outra, selo só para o que foge do normal.

**Duas exceções, decididas em 26/12/2026:**

- **"Juntar com…" continua pedindo confirmação.** Dá para voltar atrás com "Separar", mas a junção vale em todos os aparelhos que usam o cofre, então vale a pena perguntar antes.
- **Uma confirmação grave pode abrir por cima da Central.** Grave é a ação que perde dados ou que vale em todos os aparelhos. Para o resto, uma janela continua sem abrir outra.

As regras completas estão em inglês, em [docs/DESIGN.md](../DESIGN.md). Este resumo explica as escolhas.

**Etiquetas usadas lá:** [Obsidian] regra ou variável do Obsidian · [M3] Material 3 · [Apple] HIG · [Common] Google e Apple concordam · [Decision] decisão já registrada no projeto.
