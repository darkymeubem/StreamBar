# v2-screen-capture-source — Implementation Plan

**Goal:** Quarta fonte de transmissão — captura de tela + áudio do sistema do
próprio PC que roda o `StreamBar.exe`, via `gdigrab`+`dshow`, reaproveitando 100%
do pipeline HLS/watchdog existente.

**Não reabre:** decisões D1–D6 de `v2-hls-broadcast`; monitor único (v1); driver
de áudio manual (exceção documentada à RNF1).

## Global Constraints

- Nunca `any` em TypeScript.
- `Source.type` é a fonte de verdade em `packages/shared/src/index.ts` — toda
  mudança de union type começa ali.
- `spawn()` sem shell (`manager.ts`) — nunca incluir aspas literais em valores de
  args do dshow.
- Comandos de teste: `pnpm -F @streambar/agent-core test`.
- Commits atômicos por task, conventional commits em pt-BR.

---

### Task 1: `Source.type` estendido para `'screen'` + validação REST

**Files:**
- Modify: `packages/shared/src/index.ts`
- Modify: `packages/agent-core/src/ws/server.ts` (validação de `POST /api/source`)
- Test: `packages/agent-core/src/ws/server.test.ts`

**Interfaces:**
- Produces: `Source { type: 'iptv' | 'youtube' | 'file' | 'screen'; url: string }`.
  `url` continua obrigatória (string) para todos os tipos, mas só `'screen'`
  aceita vazia.

- [x] **Step 1: Teste falhando** — `screen`+`url:''` → 200; `screen` sem `url` →
  400 (cai no guard de campo ausente já existente).
- [x] **Step 2: Rodar e ver falhar** — `type must be iptv, youtube or file` não
  reconhecia `screen`.
- [x] **Step 3: Implementar** — union type + guard relaxado só para `screen`.
- [x] **Step 4: Rodar testes** — verdes, sem quebrar os testes existentes dos
  outros três tipos.
- [x] **Step 5: Commit** — `feat(source): aceita 'screen' como quarto tipo de fonte`

---

### Task 2: `resolveScreen` com preflight de áudio virtual + testes

**Files:**
- Modify: `packages/agent-core/src/ffmpeg/sources.ts`
- Test: `packages/agent-core/src/ffmpeg/sources.test.ts`

**Interfaces:**
- Produces: `resolveScreen(): Promise<FfmpegSpawnConfig>` — rejeita se o
  dispositivo dshow `virtual-audio-capturer` não aparecer no preflight; resolve
  com `{ args: [...] }` (sem `stdinStream`/`cleanup`, como `resolveIPTV`).
- Consumes: `buildHlsOutputArgs('transcode')` (já existe, sem mudança).

- [x] **Step 1: Teste falhando** — device presente → args contêm
  `gdigrab`+`dshow`+`-map` corretos e nenhuma aspa literal; device ausente →
  `resolveSource` rejeita com mensagem citando `virtual-audio-capturer`.
- [x] **Step 2: Rodar e ver falhar** — `resolveScreen` inexistente, `resolveSource`
  caía no fallback `resolveIPTV`.
- [x] **Step 3: Implementar** — `listDshowDevices()` (spawn próprio, lê stderr
  acumulado no `close` — exit code sempre ≠0 nesse flag, não é falha) +
  `resolveScreen()` + branch em `resolveSource` antes do fallback IPTV.
- [x] **Step 4: Rodar testes** — verde, `tsc --noEmit` limpo, resolvers existentes
  intactos (branch aditivo).
- [x] **Step 5: Commit** — `feat(screen): resolveScreen com preflight de áudio virtual dshow`

---

### Task 3: Botão "Tela do PC" no painel

**Files:**
- Modify: `packages/agent-core/static/panel.html`

**Interfaces:**
- Nenhuma automatizada — `panel.html` não tem suite de testes hoje. Verificação
  manual (Task 6).

- [x] **Step 1: HTML** — terceiro botão ("🖥️ Tela do PC") no bloco de fonte.
- [x] **Step 2: JS** — handler próprio que chama `api('/api/source', {type:
  'screen', url: ''})` direto, sem passar pelo guard de `srcUrl` vazio.
- [x] **Step 3: `SOURCE_LABELS`** — `screen: 'Tela do PC'`; exibição de "Tocando
  Agora" mostra o label em vez da `url` crua (vazia) quando `type === 'screen'`.
- [ ] **Step 4: Verificação manual** — coberta pela Task 6 (homologação).
- [x] **Step 5: Commit** — `feat(panel): botao Tela do PC como quarta fonte`

---

### Task 4: Documentação — driver de áudio virtual

**Files:**
- Modify: `README.md` (nova seção "Tela do PC como fonte")
- Modify: `.claude/skills/ffmpeg.md` (adendo, não reescrita)

**Não modifica:** `SETUP.md` (fora de escopo — ver D6 em design.md).

- [x] **Step 1: README.md** — instrução de instalação do
  `screen-capture-recorder`, passo único, nota da limitação de monitor único.
- [x] **Step 2: `.claude/skills/ffmpeg.md`** — adendo no fim do arquivo com o
  comando-alvo e a nota do preflight; não reescreve o resto do arquivo (V1
  abandonada, cleanup fora de escopo).
- [x] **Step 3: Commit** — `docs: instrucao de instalacao do driver de audio virtual para Tela do PC`

---

### Task 5 (recomendada, separável do MVP): Propagar erro real ao painel

**Motivo:** sem isso, RF9 ("erro claro") degrada para "só aparece no console do
servidor" — o banner do painel continua com o texto genérico atual mesmo quando o
motivo é específico ("driver de áudio ausente"). Adiada para uma iteração seguinte
sem bloquear as Tasks 1–4.

**Files:**
- Modify: `packages/agent-core/src/ffmpeg/manager.ts`
- Modify: `packages/agent-core/src/types/index.ts` (`ServerStatus.errorMessage?`)
- Modify: `packages/shared/src/index.ts` (`StreamState.errorMessage?`)
- Modify: `packages/agent-core/src/ws/server.ts` (incluir `errorMessage` em
  `/api/status` e no `state` broadcast)
- Modify: `packages/agent-core/static/panel.html` (mostrar a mensagem no banner)
- Test: `packages/agent-core/src/ffmpeg/manager.test.ts`

**Interfaces:**
- Produces: `FFmpegManager.getLastError(): string | null`.

- [ ] **Step 1: Teste falhando** — `resolveSource` rejeita → `mgr.status() ===
  'error'` e `mgr.getLastError()` retorna a mensagem.
- [ ] **Step 2: Ver falhar; implementar** — campo `lastError` em `manager.ts`,
  setado em todo `catch` de `_spawn` e no branch "max restarts reached"; limpo em
  `start()`/`stop()`. Getter público `getLastError()`.
- [ ] **Step 3: Expor no protocolo** — `errorMessage?: string` em
  `StreamState`/`ServerStatus`; `ws/server.ts` inclui nos dois pontos
  (`streamState()` e `GET /api/status`).
- [ ] **Step 4: panel.html** — banner exibe `errorMessage` com fallback pro texto
  genérico se ausente.
- [ ] **Step 5: Testes verdes** — `pnpm -F @streambar/agent-core test`.
- [ ] **Step 6: Commit** — `feat(erro): propaga mensagem de erro real do ffmpeg ao painel`

---

### Task 5.5 (achado real durante homologação): `-level` customizável em `buildHlsOutputArgs`

**Motivo:** primeiro teste real (máquina com 2 monitores) mostrou
`frame MB size (206x68) > level limit (8704)` no ffmpeg — desktop composto
multi-monitor estoura o teto de macroblocos do `-level 4.2` fixo. Ver D7 em
design.md.

**Files:**
- Modify: `packages/agent-core/src/hls/output.ts` (`buildHlsOutputArgs(video,
  level = '4.2')`)
- Modify: `packages/agent-core/src/ffmpeg/sources.ts` (`resolveScreen` passa `'5.1'`)
- Test: `packages/agent-core/src/hls/output.test.ts`,
  `packages/agent-core/src/ffmpeg/sources.test.ts`

- [x] **Step 1: Teste falhando** — `buildHlsOutputArgs('transcode', '5.1')`
  ainda devolvia `-level 4.2` (parâmetro ignorado).
- [x] **Step 2: Ver falhar; implementar** — segundo parâmetro opcional,
  default `'4.2'` preserva IPTV/arquivo; `resolveScreen` passa `'5.1'`.
- [x] **Step 3: Testes verdes** — `pnpm -F @streambar/agent-core test` (62/62),
  `tsc --noEmit` limpo.
- [x] **Step 4: Commit** — `fix(screen): -level 5.1 para captura de tela multi-monitor`

---

### Task 5.6 (achado real durante homologação): `-af aresample=async` no áudio da tela

**Motivo:** com o `-level` corrigido, o mesmo teste real mostrou spam contínuo
de `Non-monotonic DTS`/`Queue input is backward in time` no áudio — gdigrab e
dshow abrem com ~0,6s de diferença entre si e dshow entrega áudio em lotes. Ver
D8 em design.md.

**Files:**
- Modify: `packages/agent-core/src/ffmpeg/sources.ts` (`-af
  aresample=async=1:min_hard_comp=0.100000:first_pts=0` em `resolveScreen`)
- Test: `packages/agent-core/src/ffmpeg/sources.test.ts`

- [x] **Step 1: Teste falhando** — args de `resolveScreen` não incluíam `-af`.
- [x] **Step 2: Ver falhar; implementar** — filtro adicionado logo após os
  `-map`, antes de `buildHlsOutputArgs`.
- [x] **Step 3: Testes verdes** — `pnpm -F @streambar/agent-core test` (62/62),
  `tsc --noEmit` limpo.
- [x] **Step 4: Commit** — `fix(screen): aresample=async corrige DTS nao-monotonico entre gdigrab e dshow`
- [ ] **Step 5 (pendente, requer hardware real):** confirmar no próximo teste
  que o spam de `Non-monotonic DTS` sumiu ou reduziu drasticamente do log real.

---

### Task 6: Homologação manual fim-a-fim

Checklist manual (requer Windows real com o driver instalado — não executável por
mim neste ambiente):

- [ ] Instalar o `screen-capture-recorder` numa máquina Windows real.
- [ ] `pnpm -F @streambar/agent-core dev`, abrir `/`, clicar "Tela do PC" sem
  preencher URL → confirmar toast + "Tocando Agora: Tela do PC".
- [ ] Abrir `/tv` → confirmar vídeo da tela do servidor com áudio do sistema em
  ≤10s, sem drift perceptível após alguns minutos (valida D5).
- [ ] Desinstalar/renomear temporariamente o driver e repetir → confirmar erro
  específico citando `virtual-audio-capturer` (não um crash-loop).
- [ ] Matar o processo `ffmpeg.exe` manualmente enquanto "Tela do PC" está ativa →
  confirmar que o watchdog reinicia sozinho (`MAX_RESTARTS=3`).
- [ ] Trocar de "Tela do PC" para YouTube e de volta → confirmar sem processos
  ffmpeg órfãos (`tasklist | findstr ffmpeg` deve mostrar só 1).
- [x] **(achado real, Task 5.5)** Máquina com múltiplos monitores → confirmar
  que o ffmpeg não acusa mais `frame MB size > level limit` com `-level 5.1`.
- [ ] Numa **TV box real** (não Chrome desktop): confirmar que o decoder de
  hardware aceita `-level 5.1` — decoders de hardware baratos às vezes têm
  suporte pior a níveis altos que decoders de software; se travar, considerar
  limitar a captura a um monitor único em vez de subir o nível ainda mais.
- [ ] Atualizar `STATE.md`; commit final — `docs: homologacao v2-screen-capture-source`.
