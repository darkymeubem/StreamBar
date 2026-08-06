import fs from 'node:fs'
import { Readable } from 'node:stream'

const POLL_MS = 250

/**
 * Creates a "follow-reader" Readable that tails a file as it is being written
 * (like `tail -f`). Emits chunks as they arrive, then ends when the download
 * process finishes. Unlike reading the file directly, this never lets the
 * consumer (ffmpeg) see a premature EOF while the writer (yt-dlp) is still
 * mid-download — it just waits for more bytes instead.
 *
 * @param file          Path to the file being written by yt-dlp
 * @param isDownloading A function that returns true while yt-dlp is still running
 */
export function createFollowReader(file: string, isDownloading: () => boolean): Readable {
  const BUF_SIZE = 256 * 1024
  const buf = Buffer.allocUnsafe(BUF_SIZE)
  let position = 0
  let pushed = false
  let fd: number | null = null
  let openError: NodeJS.ErrnoException | null = null
  // true enquanto esperamos fs.open() retornar, ou aguardando o próximo
  // read() do Node depois de backpressure (push() devolveu false). Em ambos
  // os casos, readNext() só deve rodar de novo quando alguém pedir mais.
  let waitingForNextRead = true

  const readable = new Readable({
    // Chamado pelo Node sempre que a stream quer mais dado — na primeira
    // vez (buffer interno vazio) e de novo depois que o consumidor (pipe
    // pro stdin do ffmpeg) drena o suficiente do buffer interno após um
    // push() que retornou false. É o único jeito correto de saber quando
    // retomar depois de backpressure — não existe um evento 'read' público
    // pra escutar (bug real encontrado testando com yt-dlp/ffmpeg de
    // verdade: sem isso, a leitura trava pra sempre assim que os chunks de
    // 256KB estouram o highWaterMark padrão de 16KB).
    read() {
      if (!waitingForNextRead) return // já tem uma leitura em andamento
      waitingForNextRead = false
      if (openError) {
        readable.destroy(openError)
        return
      }
      if (fd !== null) readNext()
      // Se fd ainda é null, fs.open() não voltou — o callback dele chama
      // readNext() assim que abrir.
    },
  })

  const done = (): void => {
    if (fd !== null) fs.close(fd, () => { /* noop */ })
  }

  const readNext = (): void => {
    if (readable.destroyed || fd === null) {
      done()
      return
    }

    fs.read(fd, buf, 0, BUF_SIZE, position, (readErr, bytesRead) => {
      if (readable.destroyed) {
        done()
        return
      }

      if (readErr) {
        done()
        readable.destroy(readErr)
        return
      }

      if (bytesRead > 0) {
        position += bytesRead
        pushed = true
        // Copy so the next iteration can reuse buf before the consumer flushes this chunk
        const ok = readable.push(Buffer.from(buf.subarray(0, bytesRead)))
        if (ok) {
          setImmediate(readNext) // ainda cabe mais no buffer interno — continua sem esperar read()
        } else {
          waitingForNextRead = true // backpressure — só volta quando o Node chamar read() de novo
        }
        return
      }

      // bytesRead === 0 → we have caught up to the current end of the file
      if (!isDownloading()) {
        if (!pushed) {
          // Download produced nothing
          done()
          readable.destroy(new Error('yt-dlp produced no data'))
          return
        }
        // Download complete — signal EOF
        done()
        readable.push(null)
        return
      }

      // Download still in progress — wait and retry
      setTimeout(readNext, POLL_MS)
    })
  }

  fs.open(file, 'r', (openErr, openedFd) => {
    if (openErr) {
      openError = openErr
      if (waitingForNextRead) return // read() ainda não foi chamado — ele vai ver openError e destruir
      readable.destroy(openErr)
      return
    }
    fd = openedFd
    if (!waitingForNextRead) readNext() // read() já tinha sido chamado antes do open() voltar
  })

  return readable
}
