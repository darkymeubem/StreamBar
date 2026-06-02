# Design: Core Stream Pipeline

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
