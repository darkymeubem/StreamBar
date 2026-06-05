# Design: Core Stream Pipeline

## Transporte de Saída

| Ambiente | Protocolo | Endereço | Comando FFmpeg |
|---|---|---|---|
| **Testes (atual)** | TCP (server mode) | `tcp://0.0.0.0:1234?listen` | `-f mpegts tcp://0.0.0.0:1234?listen` |
| Produção | UDP Multicast | `udp://239.0.0.1:1234` | `-f mpegts udp://239.0.0.1:1234` |

Player nas TVs em testes: `mpv tcp://<ip-do-servidor>:1234`

O endereço de saída deve ser lido de uma variável de ambiente `STREAM_OUTPUT` para facilitar a troca entre ambientes sem alterar código.

## Arquitetura (Módulos)

- `FFmpegService` (Singleton): Garante instância única mutável do `ChildProcess` para evitar memory leaks/CPU spikes.
- `Router`: Camada Express que recebe requisições e delega para o `FFmpegService`.

## Contratos de API (Types/Interfaces)

```typescript
// POST /api/source
interface SourceRequest {
  type: "youtube" | "iptv";
  url: string;
}

// GET /api/status
interface StatusResponse {
  isStreaming: boolean;
  currentType: "youtube" | "iptv" | null;
  currentUrl: string | null;
  uptimeSeconds: number;
}
```
