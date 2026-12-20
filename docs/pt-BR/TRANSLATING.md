# Traduzir a interface

[English](../TRANSLATING.md) · **Português (Brasil)**

A interface segue o idioma configurado no Obsidian (*Configurações → Geral → Idioma*). Toda tela pode ser traduzida: configurações, assistente de configuração, diálogos, painel de status e notificações.

Este guia é sobre os textos da interface do plugin. A documentação do projeto (README, `docs/`) é escrita em inglês, com uma versão em português mantida ao lado; veja [CONTRIBUTING.pt-BR.md](../../CONTRIBUTING.pt-BR.md#idioma-da-documentação).

1. Copie `src/locales/zh.ts` para `src/locales/<código>.ts`, usando o código de idioma do Obsidian (por exemplo `it`, `ru`, `zh-tw`, em minúsculas). O `src/locales/en.ts` é a referência.
2. Traduza os valores. Mantenha cada `{placeholder}` exatamente como está; um teste confere isso.
3. Registre o catálogo em `src/i18n.ts` (`const catalogs = { zh, de, … }`).
4. Rode `npm test` e depois abra um pull request.

Em tempo de execução, uma chave que falta volta para o inglês, mas o `npm test` exige todas as chaves (com os mesmos `{placeholders}`), então um idioma novo precisa do arquivo inteiro.

Disponíveis (todos completos): inglês, chinês simplificado (`zh`), alemão (`de`), espanhol (`es`), francês (`fr`), japonês (`ja`), coreano (`ko`) e português do Brasil (`pt`). Alemão, espanhol, francês, japonês, coreano e português foram feitos com ajuda de tradução automática na 1.2.0; correções de falantes nativos são muito bem-vindas. Um catálogo é procurado primeiro pelo código completo do idioma e depois pela primeira parte, então `pt-BR` usa `pt` e `zh-TW` cai no `zh`.

O `npm test` confere se todo catálogo tem todas as chaves, com os mesmos `{placeholders}`.
