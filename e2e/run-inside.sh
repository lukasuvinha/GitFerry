#!/usr/bin/env bash
# Roda DENTRO do container: tela virtual, gerenciador de janelas, medição de recursos e os testes.
set -euo pipefail
Xvfb :99 -screen 0 1280x1024x24 +extension GLX -noreset >/dev/null 2>&1 &
sleep 1
herbstluftwm >/dev/null 2>&1 &
sleep 1
mkdir -p /results
node e2e/support/sampler.mjs /results/resources.jsonl &
SAMPLER=$!
status=0
npx wdio run ./e2e/wdio.conf.mts || status=$?
kill "$SAMPLER" 2>/dev/null || true
wait "$SAMPLER" 2>/dev/null || true
node e2e/support/summarize.mjs /results/resources.jsonl /results/marks.jsonl > /results/summary.txt || true
cat /results/summary.txt || true
exit "$status"
