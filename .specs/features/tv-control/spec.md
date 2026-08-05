# Especificação de Feature — TV Control (CEC)

## Contexto e Justificativa

O operador de um bar ou restaurante precisa controlar fisicamente as TVs (ligar, desligar, trocar entrada HDMI) a partir do mesmo dashboard que gerencia os streams. Sem esse controle centralizado, é necessário interagir manualmente com cada TV ou controle remoto, o que é impraticável em ambientes com muitas telas.

A implementação usa **HDMI-CEC** — protocolo que trafega pelo cabo HDMI e permite enviar comandos de controle a TVs conectadas. O TV Agent (Python) já existente é o executor desses comandos, recebendo instruções via MQTT.

## Histórias de Usuário

- **Como** operador do estabelecimento,
  **eu quero** desligar uma TV específica pelo dashboard,
  **para que** eu possa apagar telas individuais sem me deslocar até elas.

- **Como** operador do estabelecimento,
  **eu quero** trocar a entrada HDMI de uma TV pelo dashboard,
  **para que** eu possa alternar entre o stream do sistema e outros dispositivos conectados.

- **Como** operador do estabelecimento,
  **eu quero** enviar um comando para todas as TVs ao mesmo tempo,
  **para que** eu possa desligar todas as telas no fechamento do estabelecimento com um único clique.

## Escopo Técnico

### 1. Endpoints da API REST

**Controle individual:**
```
POST /api/tv/:id/control
```

**Broadcast para todas as TVs:**
```
POST /api/tv/broadcast/control
```

**Contrato de request:**
```typescript
interface TVControlRequest {
  action: "power_off" | "power_on" | "set_input";
  input?: 1 | 2 | 3 | 4; // obrigatório apenas quando action === "set_input"
}
```

**Contrato de response:**
```typescript
interface TVControlResponse {
  published: true;
  targets: string[]; // IDs das TVs que receberam o comando MQTT
}
```

### 2. Protocolo MQTT

Reutiliza o tópico existente `tv/{id}/cmd` com novos tipos de `action`:

```json
{ "action": "power_off" }
{ "action": "power_on" }
{ "action": "set_input", "input": 2 }
```

O TV Agent confirma a execução publicando em `tv/{id}/status`:
```json
{ "lastCmd": "power_off", "cmdResult": "ok" }
{ "lastCmd": "set_input", "cmdResult": "error", "error": "cec-client not found" }
```

### 3. Módulo `cec_driver.py` (TV Agent)

Interface base abstrata:
```python
class CecDriver:
    def standby(self) -> None: ...
    def power_on(self) -> None: ...
    def set_input(self, n: int) -> None: ...
```

Implementações:
- `LibCecDriver` — usa `cec-client` (libcec). Padrão para Raspberry Pi.
- `MockCecDriver` — loga comandos sem executar. Usado em testes e quando hardware não suporta CEC.

Seleção via variável de ambiente `CEC_DRIVER` (`libcec` | `mock`). Padrão: `mock` até o hardware ser definido.

### 4. Regras de Negócio

- `power_off` **sempre** encerra o processo `mpv` antes de enviar o standby CEC, para não conflitar com o watchdog do agente.
- `power_on` não reinicia o stream automaticamente — o operador deve iniciar o stream separadamente após ligar a TV.
- `set_input` pode ser enviado independentemente do estado do stream.
- Broadcast itera sobre todas as TVs registradas no SQLite e publica em cada `tv/{id}/cmd`.
- Os endpoints retornam assim que o MQTT confirma a publicação — **fire-and-forget**, sem aguardar confirmação das TVs.

## Critérios de Aceite

1. `POST /api/tv/:id/control` com `{ "action": "power_off" }` resulta em publicação MQTT em `tv/{id}/cmd` e o agente responde com `cmdResult: "ok"` em `tv/{id}/status`.
2. `POST /api/tv/broadcast/control` com `{ "action": "power_off" }` publica o comando em **todas** as TVs cadastradas.
3. `POST /api/tv/:id/control` com `{ "action": "set_input" }` sem o campo `input` retorna `400 Bad Request`.
4. `POST /api/tv/desconhecida/control` retorna `404 Not Found`.
5. Com `CEC_DRIVER=mock`, o agente loga o comando sem erros e publica `cmdResult: "ok"`.
6. O processo `mpv` é encerrado antes do CEC standby (verificável via `ps aux | grep mpv` após o comando).

## Fora de Escopo (MVP)

- Nomes configuráveis para entradas HDMI (ex: "PlayStation") — entradas identificadas apenas por número.
- Feedback em tempo real no dashboard sobre o estado de energia de cada TV.
- Suporte a CEC via ADB (Android TV Box) — implementado futuramente via nova subclasse de `CecDriver`.
