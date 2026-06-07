#!/usr/bin/env python3
"""
tv-agent — publica status e métricas da TV Box via MQTT a cada 5s.

Tópicos publicados:
  tv/{TV_ID}/status  → { status, isStreaming, timestamp }
  tv/{TV_ID}/metrics → { cpu, temperature }

Variáveis de ambiente:
  TV_ID              ID único da TV (ex: tv-01)
  MQTT_BROKER        host:porta do broker  (padrão: localhost:1883)
  PUBLISH_INTERVAL   segundos entre publicações (padrão: 5)
  MPV_SOCKET         caminho do socket IPC do mpv (padrão: /tmp/mpv.sock)
"""

import json
import os
import socket
import subprocess
import time
import logging

import psutil
import paho.mqtt.client as mqtt

logging.basicConfig(
    level=logging.INFO,
    format="[%(asctime)s] [Agent] %(message)s",
    datefmt="%Y-%m-%dT%H:%M:%S",
)
log = logging.getLogger(__name__)

TV_ID             = os.environ.get("TV_ID", "tv-01")
MQTT_BROKER_RAW   = os.environ.get("MQTT_BROKER", "localhost:1883")
PUBLISH_INTERVAL  = float(os.environ.get("PUBLISH_INTERVAL", "5"))
MPV_SOCKET        = os.environ.get("MPV_SOCKET", "/tmp/mpv.sock")
MQTT_USERNAME     = os.environ.get("MQTT_USERNAME")
MQTT_PASSWORD     = os.environ.get("MQTT_PASSWORD")

_broker_parts = MQTT_BROKER_RAW.replace("mqtt://", "").split(":")
MQTT_HOST = _broker_parts[0]
MQTT_PORT = int(_broker_parts[1]) if len(_broker_parts) > 1 else 1883

STREAM_URL    = os.environ.get("STREAM_URL", f"tcp://{MQTT_HOST}:1234")
TOPIC_COMMAND = f"tv/{TV_ID}/command"

TOPIC_STATUS  = f"tv/{TV_ID}/status"
TOPIC_METRICS = f"tv/{TV_ID}/metrics"


# ── MPV IPC ──────────────────────────────────────────────────────────────────

def _mpv_command(cmd: dict) -> dict | None:
    """Envia um comando JSON ao socket IPC do mpv e retorna a resposta."""
    try:
        sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        sock.settimeout(1.0)
        sock.connect(MPV_SOCKET)
        sock.sendall((json.dumps(cmd) + "\n").encode())
        data = sock.recv(4096).decode().strip()
        sock.close()
        return json.loads(data.split("\n")[0])
    except Exception:
        return None


def is_mpv_streaming() -> bool:
    """Retorna True se o mpv está rodando e reproduzindo mídia."""
    resp = _mpv_command({"command": ["get_property", "playback-time"]})
    return resp is not None and resp.get("error") == "success"


# ── Métricas do sistema ───────────────────────────────────────────────────────

def get_cpu_percent() -> float:
    return psutil.cpu_percent(interval=0.5)


def get_temperature() -> float | None:
    """Lê temperatura da CPU. Retorna None se não disponível."""
    try:
        temps = psutil.sensors_temperatures()
        if not temps:
            return None
        # Prioriza coretemp / cpu_thermal / soc_thermal (Raspberry Pi)
        for key in ("coretemp", "cpu_thermal", "soc_thermal", "k10temp"):
            if key in temps and temps[key]:
                return round(temps[key][0].current, 1)
        # Fallback: primeiro sensor disponível
        first = next(iter(temps.values()))
        if first:
            return round(first[0].current, 1)
    except Exception:
        pass
    return None


mpv_should_run: bool = False  # controlado por comandos MQTT


def _mpv_running() -> bool:
    """Retorna True se já existe um processo mpv rodando."""
    result = subprocess.run(["pgrep", "--exact", "mpv"], capture_output=True)
    return result.returncode == 0


def _spawn_mpv() -> None:
    subprocess.Popen(
        ["mpv", STREAM_URL, "--demuxer-max-bytes=500K", "--fullscreen"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def handle_command(payload: dict) -> None:
    global mpv_should_run
    action = payload.get("action")
    if action == "stop":
        mpv_should_run = False
        subprocess.run(["pkill", "--exact", "mpv"], check=False)
        log.info("mpv encerrado por comando remoto")
    elif action == "start":
        mpv_should_run = True
        if _mpv_running():
            log.info("mpv já está rodando — comando start ignorado")
            return
        _spawn_mpv()
        log.info(f"mpv iniciado por comando remoto — {STREAM_URL}")


# ── Loop principal ────────────────────────────────────────────────────────────

def build_client() -> mqtt.Client:
    client = mqtt.Client(client_id=f"tv-agent-{TV_ID}")
    if MQTT_USERNAME and MQTT_PASSWORD:
        client.username_pw_set(MQTT_USERNAME, MQTT_PASSWORD)

    def on_connect(c, _userdata, _flags, rc):
        if rc == 0:
            log.info(f"Conectado ao broker {MQTT_HOST}:{MQTT_PORT}")
            c.subscribe(TOPIC_COMMAND)
        else:
            log.warning(f"Falha na conexão MQTT (rc={rc})")

    def on_disconnect(c, _userdata, rc):
        if rc != 0:
            log.warning("Desconectado inesperadamente — reconectando...")

    def on_message(_c, _userdata, msg):
        try:
            payload = json.loads(msg.payload.decode())
            handle_command(payload)
        except Exception as e:
            log.error(f"Erro ao processar comando: {e}")

    client.on_connect    = on_connect
    client.on_disconnect = on_disconnect
    client.on_message    = on_message
    client.reconnect_delay_set(min_delay=3, max_delay=30)
    return client


def run():
    log.info(f"Iniciando agente — TV_ID={TV_ID}, broker={MQTT_HOST}:{MQTT_PORT}")

    client = build_client()

    try:
        client.connect(MQTT_HOST, MQTT_PORT, keepalive=60)
    except Exception as e:
        log.error(f"Não foi possível conectar ao broker: {e}")

    client.loop_start()

    while True:
        try:
            # Watchdog: reinicia mpv se caiu inesperadamente
            if mpv_should_run and not _mpv_running():
                log.warning("mpv caiu inesperadamente — reiniciando")
                _spawn_mpv()

            streaming = is_mpv_streaming()
            cpu       = get_cpu_percent()
            temp      = get_temperature()

            status_payload = json.dumps({
                "status":      "online",
                "isStreaming": streaming,
                "timestamp":   int(time.time() * 1000),
            })
            client.publish(TOPIC_STATUS, status_payload, qos=0)

            metrics_payload: dict = {"cpu": round(cpu, 1)}
            if temp is not None:
                metrics_payload["temperature"] = temp

            client.publish(TOPIC_METRICS, json.dumps(metrics_payload), qos=0)

            log.info(
                f"CPU={cpu:.1f}%  "
                f"Temp={f'{temp}°C' if temp is not None else 'N/A'}  "
                f"Streaming={streaming}"
            )

        except Exception as e:
            log.error(f"Erro no loop: {e}")

        time.sleep(PUBLISH_INTERVAL)


if __name__ == "__main__":
    run()
