// Empacota o agent-core (+ o build do web-receiver) num único StreamBar.exe.
//
// Passos:
//   1. vite build do web-receiver → packages/agent-core/public/
//   2. esbuild agrupa src/index.ts (+ tudo que ele importa) num único
//      build/server.cjs — o pkg precisa de um arquivo só, não de um pacote
//      ESM com vários módulos.
//   3. @yao-pkg/pkg empacota build/server.cjs + os assets (public/**,
//      static/panel.html — configurados em package.json → "pkg") num
//      executável node20-win-x64.
//   4. Escreve release/README.txt com instruções de instalação.
import { execFileSync } from 'node:child_process'
import { build } from 'esbuild'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const agentCoreRoot = path.resolve(__dirname, '..')
const repoRoot = path.resolve(agentCoreRoot, '../..')

const README_TXT = `StreamBar — instalação no PC do bar
=====================================

1. Coloque os arquivos "ffmpeg.exe" e "yt-dlp.exe" NESTA MESMA PASTA
   (ao lado de StreamBar.exe):
     - FFmpeg (build "full" ou "essentials", Windows):
       https://www.gyan.dev/ffmpeg/builds/
     - yt-dlp:
       https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe

2. Dê dois cliques em StreamBar.exe.
   - Uma janela de console abre — NÃO FECHE ela; fechá-la para a transmissão.
   - O navegador abre sozinho no painel do gerente.
   - Na primeira execução, o Firewall do Windows vai perguntar se permite
     o StreamBar na rede — clique em "Permitir acesso".

3. Em cada TV: abra "http://<IP mostrado no painel>/tv" no navegador da
   TV Box (modo kiosk/tela cheia), uma única vez. A partir daí, tudo é
   controlado pelo painel (celular ou PC), sem tocar mais na TV.

Para parar a transmissão: feche a janela de console do StreamBar.
`

function step(n, total, label) {
  console.log(`\n[${n}/${total}] ${label}`)
}

step(1, 4, 'vite build do web-receiver (gera agent-core/public/)')
execFileSync('pnpm', ['-F', '@streambar/web-receiver', 'exec', 'vite', 'build'], {
  cwd: repoRoot,
  stdio: 'inherit',
  shell: process.platform === 'win32',
})

step(2, 4, 'esbuild — empacota src/index.ts num único build/server.cjs')
const buildDir = path.join(agentCoreRoot, 'build')
fs.mkdirSync(buildDir, { recursive: true })
await build({
  entryPoints: [path.join(agentCoreRoot, 'src/index.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: path.join(buildDir, 'server.cjs'),
  logLevel: 'info',
  // import.meta.url não existe em CJS — shim que usa o __filename do
  // próprio bundle (ver comentário no arquivo do shim).
  define: { 'import.meta.url': 'import_meta_url' },
  inject: [path.join(__dirname, 'import-meta-url-shim.js')],
})

step(3, 4, 'pkg — build/server.cjs → release/StreamBar.exe (node20-win-x64)')
const releaseDir = path.join(agentCoreRoot, 'release')
fs.mkdirSync(releaseDir, { recursive: true })
execFileSync(
  'pnpm',
  [
    'exec', 'pkg', 'build/server.cjs',
    '--targets', 'node20-win-x64',
    '--output', 'release/StreamBar.exe',
    // Apontando o pkg direto pro bundle (não pro package.json), ele NÃO lê a
    // config "pkg".assets do package.json sozinho por padrão — tem que
    // apontar explicitamente com --config. (Achado testando com o exe de
    // verdade: sem isso, public/ e static/panel.html não embutem no
    // snapshot e GET / / GET /tv voltavam 404. --assets não existe nessa
    // versão do pkg — tentei antes e falhou silenciosamente.)
    '--config', 'package.json',
  ],
  { cwd: agentCoreRoot, stdio: 'inherit', shell: process.platform === 'win32' },
)

step(4, 4, 'release/README.txt')
fs.writeFileSync(path.join(releaseDir, 'README.txt'), README_TXT)

console.log(`\nPronto: ${path.join(releaseDir, 'StreamBar.exe')}`)
console.log('Copie ffmpeg.exe e yt-dlp.exe pra dentro de release/ antes de testar (ver README.txt).')
