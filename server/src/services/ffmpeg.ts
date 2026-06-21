import { spawn, ChildProcess } from "child_process";
import os from "os";
import fs from "fs";
import path from "path";
import { StatusResponse } from "../types/index";
import { telemetryBus } from "./bus";

const STREAM_OUTPUT =
  process.env.STREAM_OUTPUT ?? "tcp://0.0.0.0:1234?listen";

const ENCODE_ARGS = [
  "-c:v", "libx264",
  "-preset", "ultrafast",
  "-tune", "zerolatency",
  "-c:a", "aac",
  "-f", "mpegts",
];

const MAX_CRASHES      = 3;
const RESTART_DELAY_MS = 3000;

// Head-start: quanto baixar (yt-dlp → arquivo) antes de começar a transmitir.
const HEAD_START_BYTES      = Number(process.env.YT_HEAD_START_BYTES ?? 8 * 1024 * 1024);
const HEAD_START_TIMEOUT_MS = 30000;
const HEAD_START_POLL_MS    = 250;

function timestamp(): string {
  return new Date().toISOString();
}

interface OEmbedResponse {
  title?: string;
  thumbnail_url?: string;
}

async function fetchYouTubeMeta(url: string): Promise<{ title: string | null; thumbnail: string | null }> {
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`;
    const res = await fetch(oembedUrl, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return { title: null, thumbnail: null };
    const data = await res.json() as OEmbedResponse;
    return {
      title: data.title ?? null,
      thumbnail: data.thumbnail_url ?? null,
    };
  } catch {
    return { title: null, thumbnail: null };
  }
}

class FFmpegService {
  private ffmpegProcess: ChildProcess | null = null;
  private ytdlpProcess: ChildProcess | null = null;
  private currentType: "youtube" | "iptv" | null = null;
  private currentUrl: string | null = null;
  private currentTitle: string | null = null;
  private currentThumbnail: string | null = null;
  private startTime: Date | null = null;
  private crashCount = 0;
  private currentTmpFile: string | null = null;

  private clearState(): void {
    this.currentType      = null;
    this.currentUrl       = null;
    this.currentTitle     = null;
    this.currentThumbnail = null;
    this.startTime        = null;
    this.crashCount       = 0;
    if (this.currentTmpFile) {
      const f = this.currentTmpFile;
      this.currentTmpFile = null;
      // best-effort — no Windows pode falhar se o processo ainda segura o arquivo;
      // nesse caso o tmp órfão é limpo pelo SO.
      fs.unlink(f, () => { /* noop */ });
    }
  }

  private scheduleRestart(): void {
    const url            = this.currentUrl!;
    const type           = this.currentType!;
    const savedCrashCount = this.crashCount; // stopStream() reset before re-spawn; restore after
    console.log(
      `[${timestamp()}] [FFmpegService] crash detectado — restart em ${RESTART_DELAY_MS}ms (tentativa ${this.crashCount}/${MAX_CRASHES})`
    );
    setTimeout(() => {
      if (this.currentUrl !== url) return; // stream trocou durante o delay
      if (type === "youtube") this.startYouTube(url);
      else                    this.startIPTV(url);
      this.crashCount = savedCrashCount; // restore após reset do stopStream
    }, RESTART_DELAY_MS);
  }

  stopStream(): void {
    if (this.ytdlpProcess) {
      this.ytdlpProcess.kill("SIGTERM");
      this.ytdlpProcess = null;
    }
    if (this.ffmpegProcess) {
      this.ffmpegProcess.kill("SIGTERM");
      // não nulifica aqui — o close handler detecta via signal e limpa
    }
    this.clearState();
    console.log(`[${timestamp()}] [FFmpegService] stream parado`);
  }

  startYouTube(url: string): void {
    this.stopStream();

    const tmpFile = path.join(os.tmpdir(), `streambar-yt-${Date.now()}.mp4`);

    // yt-dlp baixa em velocidade total para um ARQUIVO (não pipe). Evita o estrangulamento
    // que truncava vídeos longos: a conexão com o YouTube nunca fica ociosa esperando o
    // player. O FFmpeg lê esse arquivo depois, com -re (ver spec youtube-buffer-stream).
    const ytdlp = spawn(
      "yt-dlp",
      ["--js-runtimes", "node", "--no-part", "-f", "best[ext=mp4]/best", "-o", tmpFile, url],
      { cwd: os.tmpdir() }
    );

    ytdlp.on("close", (code: number | null) => {
      this.ytdlpProcess = null;
      if (code === 0) {
        console.log(`[${timestamp()}] [FFmpegService] yt-dlp: download concluído`);
      } else if (code !== null) {
        console.error(`[${timestamp()}] [FFmpegService] yt-dlp falhou (code=${code}) — possível URL inválida, bloqueio ou yt-dlp desatualizado (rode yt-dlp -U)`);
      }
      // NÃO mata o ffmpeg: ele segue lendo o arquivo já baixado até o fim real do vídeo.
    });

    ytdlp.on("error", (err: Error) => {
      console.error(`[${timestamp()}] [FFmpegService] [ERRO] -> yt-dlp: ${err.message}`);
    });

    this.ytdlpProcess     = ytdlp;
    this.currentTmpFile   = tmpFile;
    this.currentType      = "youtube";
    this.currentUrl       = url;
    this.currentTitle     = null;
    this.currentThumbnail = null;
    this.startTime        = new Date();

    fetchYouTubeMeta(url).then(({ title, thumbnail }) => {
      if (this.currentUrl !== url) return; // stream trocou durante o fetch
      if (title)     { this.currentTitle     = title;     console.log(`[${timestamp()}] [FFmpegService] título: ${title}`); }
      if (thumbnail) { this.currentThumbnail = thumbnail; }
    });

    console.log(`[${timestamp()}] [FFmpegService] iniciando download YouTube — url: ${url}`);
    this.waitForHeadStart(tmpFile, url);
  }

  // Espera baixar um buffer inicial antes de transmitir (head-start). Cancela se o stream
  // for trocado/parado durante a espera (checa currentUrl, como o scheduleRestart).
  private waitForHeadStart(file: string, url: string): void {
    const startedAt = Date.now();

    const poll = (): void => {
      if (this.currentUrl !== url) return; // stream parado/trocado

      let size = 0;
      try { size = fs.statSync(file).size; } catch { size = 0; }
      const downloadDone = this.ytdlpProcess === null;

      if (size >= HEAD_START_BYTES || (downloadDone && size > 0)) {
        this.startFFmpegFromFile(file, url);
        return;
      }
      if (downloadDone && size === 0) {
        console.error(`[${timestamp()}] [FFmpegService] download não produziu dados — abortando`);
        telemetryBus.emit("stream:error", { reason: "yt_download_failed" });
        this.stopStream();
        return;
      }
      if (Date.now() - startedAt > HEAD_START_TIMEOUT_MS) {
        console.error(`[${timestamp()}] [FFmpegService] head-start timeout (${HEAD_START_TIMEOUT_MS}ms) — buffer insuficiente`);
        telemetryBus.emit("stream:error", { reason: "yt_headstart_timeout" });
        this.stopStream();
        return;
      }
      setTimeout(poll, HEAD_START_POLL_MS);
    };

    poll();
  }

  // FFmpeg lê de pipe:0 com -re, alimentado por um follow-reader (tail -f nativo, ver
  // startFollowReader). Ler de pipe — e não de "-i arquivo" — é o que elimina o premature-EOF:
  // um arquivo comum encerra no primeiro EOF (= "o download ainda não chegou aqui"), cortando
  // vídeos longos quando o yt-dlp engasga. O pipe só vê EOF quando o download conclui de verdade.
  // -re paceia a 1x sem estrangular nada — essencial p/ multicast (late-join no ponto ao vivo).
  private startFFmpegFromFile(file: string, url: string): void {
    if (this.currentUrl !== url) return;

    const ffmpeg = spawn("ffmpeg", ["-re", "-i", "pipe:0", ...ENCODE_ARGS, STREAM_OUTPUT]);
    const thisFFmpeg = ffmpeg; // referência local para detectar handler stale

    ffmpeg.on("close", (code: number | null, signal: NodeJS.Signals | null) => {
      if (this.ffmpegProcess !== thisFFmpeg) return; // handler stale
      this.ffmpegProcess = null;

      console.log(`[${timestamp()}] [FFmpegService] ffmpeg (YouTube) encerrou — code=${code} signal=${signal}`);

      if (this.ytdlpProcess) {
        this.ytdlpProcess.kill("SIGTERM");
        this.ytdlpProcess = null;
      }

      // Kill manual (SIGTERM) ou fim natural (code 0): limpa estado, não reinicia
      if (signal !== null || code === 0) {
        this.clearState();
        return;
      }

      // Crash inesperado (code !== 0 e signal === null)
      if (this.currentUrl && this.crashCount < MAX_CRASHES) {
        this.crashCount++;
        this.scheduleRestart();
      } else {
        console.error(`[${timestamp()}] [FFmpegService] máximo de restarts atingido — stream encerrado`);
        telemetryBus.emit("stream:error", { reason: "ffmpeg_crash_limit" });
        this.clearState();
      }
    });

    ffmpeg.on("error", (err: Error) => {
      console.error(`[${timestamp()}] [FFmpegService] [ERRO] -> ffmpeg (YouTube): ${err.message}`);
    });

    this.ffmpegProcess = ffmpeg;
    this.startFollowReader(file, url, ffmpeg);
    console.log(`[${timestamp()}] [FFmpegService] head-start ok — transmitindo YouTube (follow-reader)`);
  }

  // "tail -f" nativo: lê o arquivo enquanto o yt-dlp ainda escreve nele e despeja no stdin do
  // ffmpeg. Ao alcançar o fim do que já foi baixado (read = 0 bytes), decide pelo estado do
  // download: se o yt-dlp ainda vive, agenda nova leitura (ESPERA — não trunca); se concluiu,
  // fecha o stdin (EOF real → ffmpeg encerra no fim do vídeo). Sem dependência do binário `tail`
  // (roda no Windows do dev e no Linux de produção). Backpressure via write/drain casa com o -re.
  private startFollowReader(file: string, url: string, ffmpeg: ChildProcess): void {
    const stdin = ffmpeg.stdin;
    if (!stdin) return;

    stdin.on("error", (err: Error) => {
      // EPIPE = ffmpeg fechou a entrada (morreu/encerrou); esperado, não loga.
      if ((err as NodeJS.ErrnoException).code !== "EPIPE") {
        console.error(`[${timestamp()}] [FFmpegService] [ERRO] -> ffmpeg stdin: ${err.message}`);
      }
    });

    const BUF_SIZE = 256 * 1024;
    const buf = Buffer.allocUnsafe(BUF_SIZE);

    fs.open(file, "r", (openErr, fd) => {
      if (openErr) {
        console.error(`[${timestamp()}] [FFmpegService] follow-reader: open falhou: ${openErr.message}`);
        ffmpeg.kill("SIGTERM");
        return;
      }

      let position = 0;
      const done = (): void => { fs.close(fd, () => { /* noop */ }); };

      const readNext = (): void => {
        // stream trocado/parado ou ffmpeg substituído/morto → encerra o reader (o pipe já é
        // tratado pelos handlers de stop/close); só libera o fd.
        if (this.currentUrl !== url || this.ffmpegProcess !== ffmpeg) { done(); return; }

        fs.read(fd, buf, 0, BUF_SIZE, position, (readErr, bytesRead) => {
          if (readErr) {
            console.error(`[${timestamp()}] [FFmpegService] follow-reader: read falhou: ${readErr.message}`);
            done();
            return;
          }

          if (bytesRead > 0) {
            position += bytesRead;
            // Buffer.from copia: o buf é reutilizado na próxima leitura antes do flush do stream.
            const ok = stdin.write(Buffer.from(buf.subarray(0, bytesRead)));
            if (ok) setImmediate(readNext);
            else    stdin.once("drain", readNext); // backpressure (-re segura o consumo)
            return;
          }

          // bytesRead === 0 → fim do que já foi baixado
          if (this.ytdlpProcess === null) {
            stdin.end(); // download concluído → EOF real para o ffmpeg
            done();
            return;
          }
          // download ainda em curso → ESPERA mais bytes (anti premature-EOF)
          setTimeout(readNext, HEAD_START_POLL_MS);
        });
      };

      readNext();
    });
  }

  startIPTV(url: string): void {
    this.stopStream();

    const ffmpeg = spawn("ffmpeg", [
      "-reconnect", "1",
      "-reconnect_streamed", "1",
      "-reconnect_delay_max", "5",
      "-i", url,
      ...ENCODE_ARGS,
      STREAM_OUTPUT,
    ]);
    const thisFFmpeg = ffmpeg;

    ffmpeg.on("close", (code: number | null, signal: NodeJS.Signals | null) => {
      if (this.ffmpegProcess !== thisFFmpeg) return;
      this.ffmpegProcess = null;

      console.log(`[${timestamp()}] [FFmpegService] ffmpeg (IPTV) encerrou — code=${code} signal=${signal}`);

      // Kill manual (SIGTERM) ou fim natural (code 0): limpa estado, não reinicia
      if (signal !== null || code === 0) {
        this.clearState();
        return;
      }

      // Crash inesperado
      if (this.currentUrl && this.crashCount < MAX_CRASHES) {
        this.crashCount++;
        this.scheduleRestart();
      } else {
        console.error(`[${timestamp()}] [FFmpegService] máximo de restarts atingido — stream encerrado`);
        telemetryBus.emit("stream:error", { reason: "ffmpeg_crash_limit" });
        this.clearState();
      }
    });

    ffmpeg.on("error", (err: Error) => {
      console.error(`[${timestamp()}] [FFmpegService] [ERRO] -> ffmpeg (IPTV): ${err.message}`);
    });

    this.ffmpegProcess    = ffmpeg;
    this.currentType      = "iptv";
    this.currentUrl       = url;
    this.currentTitle     = url;
    this.currentThumbnail = null;
    this.startTime        = new Date();

    console.log(`[${timestamp()}] [FFmpegService] iniciando stream IPTV — url: ${url}`);
  }

  getStatus(): StatusResponse {
    return {
      isStreaming:      this.ffmpegProcess !== null,
      currentType:      this.currentType,
      currentUrl:       this.currentUrl,
      currentTitle:     this.currentTitle,
      currentThumbnail: this.currentThumbnail,
      startedAt:        this.startTime ? this.startTime.getTime() : null,
    };
  }
}

export const ffmpegService = new FFmpegService();
