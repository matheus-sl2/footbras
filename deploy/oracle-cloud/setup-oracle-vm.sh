#!/usr/bin/env bash
set -euo pipefail

# ============================================================
# Footbras Online - Instalador Automático Oracle Cloud (Ubuntu)
# Instala Node.js 24, Caddy (HTTPS + WebSocket), Firewall e Systemd
# ============================================================

REPO_URL="${REPO_URL:-https://github.com/matheus-sl2/footbras.git}"
APP_DIR="/opt/footbras"
PORT="${PORT:-3001}"

echo "============================================================"
echo "  FOOTBRAS ONLINE - Setup Oracle Cloud Always Free"
echo "============================================================"

if [[ "$EUID" -ne 0 ]]; then
  echo "Execute como root: sudo bash setup-oracle-vm.sh"
  exit 1
fi

# 1. Atualizar pacotes e instalar dependências básicas
echo "[1/7] Atualizando sistema e instalando dependências..."
apt-get update -y
apt-get install -y curl git ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https iptables-persistent

# 2. Instalar Node.js 24 LTS
if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | cut -d. -f1)" != "v24" ]]; then
  echo "[2/7] Instalando Node.js 24 LTS..."
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
else
  echo "[2/7] Node.js $(node -v) já instalado."
fi

# 3. Instalar Caddy (HTTPS automático + WebSocket)
if ! command -v caddy >/dev/null 2>&1; then
  echo "[3/7] Instalando Caddy..."
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  apt-get update -y
  apt-get install -y caddy
else
  echo "[3/7] Caddy já instalado."
fi

# 4. Liberar portas 80 e 443 no firewall da VM Oracle (iptables)
echo "[4/7] Liberando portas 80 (HTTP) e 443 (HTTPS) no iptables..."
iptables -C INPUT -p tcp --dport 80 -j ACCEPT 2>/dev/null || iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
iptables -C INPUT -p tcp --dport 443 -j ACCEPT 2>/dev/null || iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
netfilter-persistent save || true

# 5. Clonar / atualizar projeto e compilar
echo "[5/7] Baixando e compilando Footbras em ${APP_DIR}..."
if [[ -d "${APP_DIR}/.git" ]]; then
  cd "${APP_DIR}"
  git pull --ff-only origin main
else
  git clone "${REPO_URL}" "${APP_DIR}"
  cd "${APP_DIR}"
fi

npm install
npm run build

# Criar .env se ainda não existir
if [[ ! -f "${APP_DIR}/.env" ]]; then
  cat > "${APP_DIR}/.env" <<EOF
PORT=${PORT}
HOST=127.0.0.1
# Opcional: descomente e cole sua DATABASE_URL do Neon para usar Postgres.
# Sem DATABASE_URL, os saves ficam salvos automaticamente no SQLite local da VM.
# DATABASE_URL=postgresql://neondb_owner:SENHA@HOST.neon.tech/neondb?sslmode=verify-full
EOF
  if [[ -n "${DATABASE_URL:-}" ]]; then
    echo "DATABASE_URL=${DATABASE_URL}" >> "${APP_DIR}/.env"
  fi
fi

# 6. Criar serviço systemd (roda 24/7 e reinicia automaticamente)
echo "[6/7] Configurando serviço systemd (footbras.service)..."
cat > /etc/systemd/system/footbras.service <<EOF
[Unit]
Description=Footbras Online Multiplayer Server
After=network.target

[Service]
Type=simple
WorkingDirectory=${APP_DIR}
Environment=NODE_ENV=production
ExecStart=/usr/bin/node ${APP_DIR}/apps/server/dist/index.js
Restart=always
RestartSec=3
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable footbras
systemctl restart footbras

# 7. Configurar Caddy com domínio próprio ou domínio HTTPS automático gratuito (.sslip.io)
echo "[7/7] Configurando HTTPS automático com Caddy..."
PUBLIC_IP="$(curl -4 -fsS https://ifconfig.me || curl -4 -fsS https://api.ipify.org)"
DOMAIN="${DOMAIN:-footbras.${PUBLIC_IP}.sslip.io}"

cat > /etc/caddy/Caddyfile <<EOF
${DOMAIN} {
    encode zstd gzip
    reverse_proxy 127.0.0.1:${PORT}
}
EOF

systemctl enable caddy
systemctl restart caddy

echo ""
echo "============================================================"
echo "  FOOTBRAS ONLINE INSTALADO COM SUCESSO NA ORACLE CLOUD!"
echo "============================================================"
echo "  Link HTTPS (24/7): https://${DOMAIN}"
echo "  Status do servidor: sudo systemctl status footbras"
echo "  Logs em tempo real: sudo journalctl -u footbras -f"
echo "  Para atualizar:     sudo bash ${APP_DIR}/deploy/oracle-cloud/update-footbras.sh"
echo ""
echo "  IMPORTANTE: Lembre-se de liberar as portas 80 e 443 nas"
echo "  'Regras de Entrada (Ingress Rules)' da VCN no painel da Oracle!"
echo "============================================================"
