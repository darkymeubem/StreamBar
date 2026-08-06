import { exec } from 'node:child_process'

/** Abre a URL no browser padrão do SO — fire-and-forget, sem tratar erro
 * (se falhar, o operador só copia a URL manualmente; não é fatal). */
export function openBrowser(url: string): void {
  if (process.platform === 'win32') exec(`start "" "${url}"`)
  else if (process.platform === 'darwin') exec(`open "${url}"`)
  else exec(`xdg-open "${url}"`)
}
