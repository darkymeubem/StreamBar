# Pipeline AV over IP — CLAUDE.md

Sistema de transmissão simultânea de vídeo para múltiplas TVs em bares e restaurantes.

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
├── server/                  ← Backend Node.js + TypeScript
├── client/                  ← Frontend React + Tailwind
├── tv-agent/                ← Python agent nas TV Boxes
└── infra/
    ├── systemd/
    └── mosquitto/
```

---

## Stack

| Camada            | Tecnologia                                    |
| ----------------- | --------------------------------------------- |
| Backend           | Node.js 20 + TypeScript + Express + Socket.io |
| Frontend          | React 18 + Vite + Tailwind (PWA)              |
| Pipeline de vídeo | FFmpeg + yt-dlp                               |
| Player nas TVs    | mpv                                           |
| TV Agent          | Python 3.11 + paho-mqtt + psutil              |
| MQTT Broker       | Mosquitto                                     |
| Banco             | SQLite (better-sqlite3)                       |
| Deploy            | systemd (Linux)                               |

---

## Comandos rápidos

```bash
cd server && npm run dev          # backend
cd client && npm run dev          # frontend
cd tv-agent && python agent.py   # TV agent

mosquitto_sub -h localhost -t "tv/#" -v   # monitorar MQTT
```

---

## Regras críticas

- **MQTT é o único canal de controle remoto das TVs** — backend nunca fala direto com mpv
- **UDP Multicast exige AP Isolation = OFF** no roteador
- **Nunca `any` em TypeScript** — definir tipos em `server/src/types/index.ts`
- **`--demuxer-max-bytes=500K`** no mpv é obrigatório — não remover
- **yt-dlp quebra com frequência** — `yt-dlp -U` antes de investigar erros
