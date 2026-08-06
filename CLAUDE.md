# Pipeline AV over IP — CLAUDE.md

Sistema de transmissão simultânea de vídeo para múltiplas TVs em bares e restaurantes.

> **v2 (branch `v2`, ativa):** HLS via HTTP + hls.js. Substituiu a V1 (multicast+MQTT+mpv,
> branch `main`, abandonada) — ver `.specs/features/v2-hls-broadcast/spec.md`. Sem MQTT,
> sem Python, sem mpv, sem Tauri.

---

## Workflow SDD (Spec Driven Development)

Este projeto segue 4 fases adaptativas por feature. Antes de qualquer código:

```
SPECIFY → DESIGN → TASKS → EXECUTE
```

| Fase    | Arquivo                               | Obrigatório                      |
| ------- | ------------------------------------- | -------------------------------- |
| Specify | `.specs/features/<feature>/spec.md`   | ✅ sempre                        |
| Design  | `.specs/features/<feature>/design.md` | quando há decisões arquiteturais |
| Tasks   | `.specs/features/<feature>/tasks.md`  | quando >3 passos ou dependências |
| Execute | código + commit atômico               | ✅ sempre                        |

**Regra:** leia a spec antes de escrever qualquer linha de código. Se spec não existir, crie primeiro.

---

## Estrutura do repositório

```
/
├── CLAUDE.md
├── .claude/
│   └── skills/              ← conhecimento reutilizável para o agente
│       ├── ffmpeg.md
│       ├── mqtt.md
        |__ pipeline.md
│       └── typescript.md
├── .specs/
│   ├── project/
│   │   ├── PROJECT.md       ← visão, objetivos, stack
│   │   ├── ROADMAP.md       ← features e milestones
│   │   ├── STATE.md         ← memória entre sessões
│   │   └── DECISIONS.md     ← log de decisões arquiteturais (ADR)
│   ├── codebase/            ← análise do código existente (brownfield)
│   │   ├── STACK.md
│   │   ├── ARCHITECTURE.md
│   │   └── CONVENTIONS.md
│   └── features/            ← uma pasta por feature
│       └── [feature]/
│           ├── spec.md      ← O QUE construir (requisitos, user stories)
│           ├── design.md    ← COMO construir (arquitetura, componentes)
│           ├── tasks.md     ← tarefas atômicas com dependências
│           └── stories/     ← user stories detalhadas se necessário
└── packages/
    ├── agent-core/          ← Node.js sidecar: FFmpeg→HLS, WS /control, REST, painel (/) e receiver (/tv)
    ├── web-receiver/        ← Svelte 5 + hls.js, servido sob /tv
    └── shared/              ← protocolo WS compartilhado (tipos TS, sem build)
```

---

## Stack

| Camada            | Tecnologia                                          |
| ----------------- | ---------------------------------------------------- |
| Sidecar           | Node.js 20 + TypeScript (ESM) + `ws` — sem framework  |
| Receiver das TVs  | Svelte 5 + Vite + hls.js, kiosk browser em `/tv`      |
| Painel do gerente | HTML/JS estático (`static/panel.html`), servido em `/` |
| Pipeline de vídeo | FFmpeg (→ HLS) + yt-dlp (download-para-arquivo)       |
| Protocolo WS      | `@streambar/shared` — `ClientMessage`/`ServerMessage` |
| Monorepo          | pnpm workspaces                                       |
| Empacotamento     | `StreamBar.exe` único (pkg) — Task 11 do plano v2     |

---

## Comandos rápidos

```bash
pnpm install
pnpm -F @streambar/web-receiver build   # gera packages/agent-core/public/
pnpm -F @streambar/agent-core dev       # http://localhost:8080/ (painel) e /tv (receiver)
pnpm dev                                 # os dois juntos, com HMR do Vite em :5173

pnpm -F @streambar/agent-core test       # Vitest
pnpm -F @streambar/web-receiver test
pnpm -F @streambar/web-receiver run check   # svelte-check — .svelte não é coberto por tsc
```

---

## Regras críticas

- **Nunca `any` em TypeScript** — tipos do protocolo em `packages/shared/src/index.ts`
- **YouTube: nunca `--get-url`** — sempre download-para-arquivo + follow-reader (`packages/agent-core/src/ffmpeg/sources.ts`). URL de CDN direta expira e sofre SABR throttling; é a causa raiz da truncagem que existia na V1.
- **`yt-dlp -U`** roda automaticamente no boot do `agent-core` (lição da V1 — quebra com frequência)
- **Segmentos HLS de ~2s exigem `-force_key_frames`** — sem isso o corte segue o GOP do encoder (~8s), não o `-hls_time` configurado (achado real, ver `hls/output.ts`)
- **`svelte-check` é obrigatório pra validar `.svelte`** — `tsc --noEmit` só cobre `.ts`
- Antes de mexer no pipeline, ler `.specs/features/v2-hls-broadcast/spec.md` + `tasks.md` — o plano já está escrito passo a passo em TDD
