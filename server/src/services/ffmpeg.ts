import { spawn, ChildProcess } from "child_process";
import os from "os";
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

  private clearState(): void {
    this.currentType      = null;
    this.currentUrl       = null;
    this.currentTitle     = null;
    this.currentThumbnail = null;
    this.startTime        = null;
    this.crashCount       = 0;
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

    const ytdlp  = spawn("yt-dlp", ["--js-runtimes", "node", "-o", "-", "-f", "best[ext=mp4]/best", url], { cwd: os.tmpdir() });
    const ffmpeg = spawn("ffmpeg", ["-i", "pipe:0", ...ENCODE_ARGS, STREAM_OUTPUT]);
    const thisFFmpeg = ffmpeg; // referência local para detectar handler stale

    if (ytdlp.stdout && ffmpeg.stdin) {
      ffmpeg.stdin.on("error", (err: Error) => {
        if ((err as NodeJS.ErrnoException).code !== "EPIPE") {
          console.error(`[${timestamp()}] [FFmpegService] [ERRO] -> ffmpeg stdin: ${err.message}`);
        }
      });
      ytdlp.stdout.pipe(ffmpeg.stdin);
    }

    ytdlp.on("close", (code: number | null) => {
      this.ytdlpProcess = null;
      if (code === 0) {
        console.log(`[${timestamp()}] [FFmpegService] yt-dlp: vídeo concluído — encerrando stream`);
        if (this.ffmpegProcess) this.ffmpegProcess.kill("SIGTERM");
      } else {
        console.error(`[${timestamp()}] [FFmpegService] yt-dlp falhou (code=${code}) — possível URL inválida, bloqueio ou yt-dlp desatualizado (rode yt-dlp -U)`);
      }
    });

    ytdlp.on("error", (err: Error) => {
      console.error(`[${timestamp()}] [FFmpegService] [ERRO] -> yt-dlp: ${err.message}`);
    });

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

    this.ytdlpProcess    = ytdlp;
    this.ffmpegProcess   = ffmpeg;
    this.currentType     = "youtube";
    this.currentUrl      = url;
    this.currentTitle    = null;
    this.currentThumbnail = null;
    this.startTime       = new Date();

    fetchYouTubeMeta(url).then(({ title, thumbnail }) => {
      if (title)     { this.currentTitle     = title;     console.log(`[${timestamp()}] [FFmpegService] título: ${title}`); }
      if (thumbnail) { this.currentThumbnail = thumbnail; }
    });

    console.log(`[${timestamp()}] [FFmpegService] iniciando stream YouTube — url: ${url}`);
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
