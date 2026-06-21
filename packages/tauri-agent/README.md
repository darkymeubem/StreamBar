# tauri-agent

Tauri v2 shell for StreamBar Agent. Wraps the `agent-core` Node.js sidecar.

## Prerequisites
- Rust (https://rustup.rs/)
- `cargo install tauri-cli --version "^2"`
- Or: `pnpm install` then `pnpm tauri`

## Development
```bash
pnpm dev   # starts tauri dev (loads http://localhost:8080)
```

Ensure `agent-core` is running on port 8080 before starting.
