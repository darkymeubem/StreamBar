export type Maxrate = '8M' | '5M' | '3M'
let maxrate: Maxrate = '8M'
export function getMaxrate(): Maxrate { return maxrate }
export function setMaxrate(v: Maxrate): void { maxrate = v }
/** bufsize = 2x maxrate */
export function getBufsize(): string {
  return `${Number(maxrate.replace('M', '')) * 2}M`
}
