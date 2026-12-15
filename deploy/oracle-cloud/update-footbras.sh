#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/opt/footbras"

echo "Atualizando Footbras Online em ${APP_DIR}..."
cd "${APP_DIR}"
git pull --ff-only origin main
npm install
npm run build
sudo systemctl restart footbras
echo "Footbras atualizado e reiniciado com sucesso!"
sudo systemctl status footbras --no-pager -l | head -n 12
