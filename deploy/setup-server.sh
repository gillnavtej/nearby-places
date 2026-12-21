#!/usr/bin/env bash
# One-time setup for a fresh Ubuntu 22.04/24.04 server (Oracle Cloud Arm or any VPS). Run as the default user:
#   curl -fsSL https://raw.githubusercontent.com/<you>/<repo>/main/deploy/setup-server.sh | bash
#   (or copy the file over and run: bash setup-server.sh)
set -euo pipefail

echo "==> Installing Docker"
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
fi

echo "==> Opening ports 80 and 443 in the server firewall"
# Oracle's Ubuntu images ship iptables rules that block everything except SSH, even after you open the
# ports in the cloud console's security list. Insert ACCEPT rules before the final REJECT and persist them.
for port in 80 443; do
  sudo iptables -C INPUT -p tcp --dport $port -j ACCEPT 2>/dev/null || sudo iptables -I INPUT 5 -p tcp --dport $port -j ACCEPT
done
sudo iptables -C INPUT -p udp --dport 443 -j ACCEPT 2>/dev/null || sudo iptables -I INPUT 5 -p udp --dport 443 -j ACCEPT
if command -v netfilter-persistent >/dev/null; then sudo netfilter-persistent save; fi

echo "==> Adding 2 GB of swap (helps the Next.js build on small servers)"
if ! swapon --show | grep -q /swapfile; then
  sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile >/dev/null && sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

echo "==> Preparing /opt/nearby"
sudo mkdir -p /opt/nearby && sudo chown "$USER":"$USER" /opt/nearby

echo
echo "Done. Log out and back in (so the docker group applies), then:"
echo "  git clone https://github.com/<you>/<repo>.git /opt/nearby"
echo "  cd /opt/nearby && cp .env.prod.example .env.prod && nano .env.prod"
echo "  bash deploy/deploy.sh"
