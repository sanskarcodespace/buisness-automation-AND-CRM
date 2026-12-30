#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if [[ "${CODEX_NETWORK_PROXY_ACTIVE:-}" == 1 ]]; then
  echo "Setup requires a Mac login session with approved persistent HTTPS access."
  exit 1
fi
node node_modules/typescript/bin/tsc app/lib/n8n.ts --outDir .test-build --module node16 --target es2022 --strict --skipLibCheck --esModuleInterop
node scripts/n8n-service.cjs
