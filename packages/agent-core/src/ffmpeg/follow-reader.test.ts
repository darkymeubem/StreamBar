import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createFollowReader } from './follow-reader.js'

// Testes com arquivo real (não fs mockado): a lógica de backpressure aqui
// (push()/read() do Readable) é exatamente onde um bug real escapou de um
// mock — validar contra o comportamento de verdade do Node é mais confiável
// do que reimplementar as mesmas premissas erradas num mock.

function tmpFile(suffix: string): string {
  return path.join(os.tmpdir(), `follow-reader-test-${Date.now()}-${suffix}.bin`)
}

async function drain(readable: ReturnType<typeof createFollowReader>): Promise<Buffer> {
  const chunks: Buffer[] = []
  for await (const chunk of readable) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks)
}

describe('createFollowReader', () => {
  it('entrega todos os bytes e sinaliza EOF quando o download já terminou (com backpressure real)', async () => {
    const file = tmpFile('full')
    // Maior que o buffer interno de leitura (256KB) — força mais de uma
    // leitura e, como ninguém consome antes do primeiro push(), também força
    // backpressure de verdade (highWaterMark padrão do Readable é 16KB).
    // Regressão do bug real: sem o fix do read()-driven resume, isto trava
    // pra sempre e o teste estoura o timeout.
    const expected = Buffer.alloc(500 * 1024, 7)
    fs.writeFileSync(file, expected)

    try {
      const result = await drain(createFollowReader(file, () => false))
      expect(result.equals(expected)).toBe(true)
    } finally {
      fs.unlinkSync(file)
    }
  })

  it('espera novos bytes enquanto isDownloading() for true, depois entrega e fecha', async () => {
    const file = tmpFile('tail')
    fs.writeFileSync(file, '')
    let downloading = true

    try {
      const readPromise = drain(createFollowReader(file, () => downloading))

      // Simula o yt-dlp escrevendo mais dados depois que o follow-reader já
      // tinha alcançado o fim do arquivo (posição 0) e está esperando.
      await new Promise((r) => setTimeout(r, 50))
      fs.appendFileSync(file, 'hello')
      downloading = false

      expect((await readPromise).toString()).toBe('hello')
    } finally {
      fs.unlinkSync(file)
    }
  })

  it('rejeita com "no data" se o download terminar sem produzir nada', async () => {
    const file = tmpFile('empty')
    fs.writeFileSync(file, '')

    try {
      await expect(drain(createFollowReader(file, () => false))).rejects.toThrow(/no data/)
    } finally {
      fs.unlinkSync(file)
    }
  })

  it('destrói com erro se o arquivo não existir', async () => {
    const file = tmpFile('missing')
    await expect(drain(createFollowReader(file, () => false))).rejects.toThrow()
  })
})
