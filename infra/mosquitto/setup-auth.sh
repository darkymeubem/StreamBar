#!/bin/bash
# Cria o arquivo de senhas do Mosquitto para produção.
# Execute uma vez no servidor Linux:
#   sudo bash infra/mosquitto/setup-auth.sh

set -e

PASSWD_FILE="/etc/mosquitto/passwd"
USER="${MQTT_USER:-streambar}"

echo "Criando usuário MQTT: $USER"
sudo mosquitto_passwd -c "$PASSWD_FILE" "$USER"
sudo chown mosquitto:mosquitto "$PASSWD_FILE"
sudo chmod 600 "$PASSWD_FILE"

echo "Reiniciando Mosquitto..."
sudo systemctl restart mosquitto

echo "Pronto. Defina MQTT_USERNAME=$USER e MQTT_PASSWORD=<senha> no .env do servidor e do agent."
