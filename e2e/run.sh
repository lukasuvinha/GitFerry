#!/usr/bin/env bash
# Testes com Obsidian de verdade num container. Uso: npm run e2e:obsidian
# Fora do CI público. Sem token: o GitHub é de mentira, em memória.
# O projeto entra SOMENTE LEITURA; só o cache do Obsidian e os resultados são graváveis.
set -euo pipefail
cd "$(dirname "$0")/.."
# E2E_PLUGIN_BUILD=<pasta com main.js, manifest.json e styles.css>: testa esse build (por exemplo, o de
# outra branch) em vez do build desta pasta. A pasta entra somente leitura em /plugin.
PLUGIN_ARGS=()
if [[ -n "${E2E_PLUGIN_BUILD:-}" ]]; then
  PLUGIN_ARGS=(-v "$(realpath "$E2E_PLUGIN_BUILD"):/plugin:ro" -e E2E_PLUGIN_DIR=/plugin)
else
  npm run build --silent
fi
node e2e/support/build-fake.mjs
# E2E_LANG=pt_BR.UTF-8: idioma do sistema dentro do container. O Obsidian no PC segue esse idioma (e o
# seletor da pausa, o formato dele: en-US = 12 h com AM/PM; pt-BR = 24 h). Sem ele, o padrão do container (en-US).
LANG_ARGS=()
if [[ -n "${E2E_LANG:-}" ]]; then
  LANG_ARGS=(-e LANG="$E2E_LANG" -e LANGUAGE="${E2E_LANG%%.*}")
fi
docker build -q -t gitferry-e2e e2e >/dev/null
mkdir -p e2e/.obsidian-cache e2e/results
rm -f e2e/results/*.jsonl e2e/results/summary.txt
docker run --rm \
  --user "$(id -u):$(id -g)" \
  --shm-size=1g \
  --memory=3g --cpus=2 \
  -v "$PWD:/work:ro" \
  -v "$PWD/e2e/.obsidian-cache:/cache" \
  -v "$PWD/e2e/results:/results" \
  -e HOME=/tmp \
  -e OBSIDIAN_CACHE=/cache \
  -e E2E_RESULTS=/results \
  -e E2E_VERSIONS="${E2E_VERSIONS:-earliest latest}" \
  -e E2E_MOBILE="${E2E_MOBILE:-1}" \
  -e TZ="${E2E_TZ:-UTC}" \
  "${PLUGIN_ARGS[@]}" \
  "${LANG_ARGS[@]}" \
  gitferry-e2e bash e2e/run-inside.sh
