import { spawn, ChildProcess } from "child_process";
import os from "os";
import { StatusResponse } from "../types/index";

const STREAM_OUTPUT =
  process.env.STREAM_OUTPUT ?? "tcp://0.0.0.0:1234?listen";

const ENCODE_ARGS = [
  "-c:v", "libx264",
  "-preset", "ultrafast",
  "-tune", "zerolatency",
  "-c:a", "aac",
  "-f", "mpegts",
];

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

  stopStream(): void {
    if (this.ytdlpProcess) {
      this.ytdlpProcess.kill("SIGTERM");
      this.ytdlpProcess = null;
    }

    if (this.ffmpegProcess) {
      this.ffmpegProcess.kill("SIGTERM");
      this.ffmpegProcess = null;
    }

    this.currentType = null;
    this.currentUrl = null;
    this.currentTitle = null;
    this.currentThumbnail = null;
    this.startTime = null;

    console.log(`[${timestamp()}] [FFmpegService] stream parado`);
  }

  startYouTube(url: string): void {
    this.stopStream();

    const ytdlp = spawn("yt-dlp", ["--js-runtimes", "node", "-o", "-", "-f", "best[ext=mp4]/best", url], { cwd: os.tmpdir() });
    const ffmpeg = spawn("ffmpeg", ["-i", "pipe:0", ...ENCODE_ARGS, STREAM_OUTPUT]);

    // Pipe yt-dlp stdout into ffmpeg stdin
    // Registrar erro no stdin antes do pipe para absorver EPIPE quando ffmpeg fechar
    if (ytdlp.stdout && ffmpeg.stdin) {
      ffmpeg.stdin.on("error", (err: Error) => {
        if ((err as NodeJS.ErrnoException).code !== "EPIPE") {
          console.error(`[${timestamp()}] [FFmpegService] [ERRO] -> ffmpeg stdin: ${err.message}`);
        }
      });
      ytdlp.stdout.pipe(ffmpeg.stdin);
    }

    ytdlp.on("close", (code: number | null) => {
      console.log(
        `[${timestamp()}] [FFmpegService] yt-dlp encerrou com código ${code}`
      );
      this.ytdlpProcess = null;

      // Vídeo terminou naturalmente — encerra FFmpeg e limpa estado
      if (code === 0 && this.ffmpegProcess) {
        console.log(`[${timestamp()}] [FFmpegService] vídeo concluído — encerrando stream`);
        this.ffmpegProcess.kill("SIGTERM");
        this.ffmpegProcess = null;
        this.currentType = null;
        this.currentUrl = null;
        this.currentTitle = null;
        this.currentThumbnail = null;
        this.startTime = null;
      }
    });

    ytdlp.on("error", (err: Error) => {
      console.error(
        `[${timestamp()}] [FFmpegService] [ERRO] -> yt-dlp: ${err.message}`
      );
    });

    ffmpeg.on("close", (code: number | null) => {
      console.log(
        `[${timestamp()}] [FFmpegService] ffmpeg (YouTube) encerrou com código ${code}`
      );
      // Garantir que yt-dlp também seja encerrado para não deixar processo zumbi
      if (this.ytdlpProcess) {
        this.ytdlpProcess.kill("SIGTERM");
        this.ytdlpProcess = null;
      }
      this.ffmpegProcess = null;
      this.currentType = null;
      this.currentUrl = null;
      this.startTime = null;
    });

    ffmpeg.on("error", (err: Error) => {
      console.error(
        `[${timestamp()}] [FFmpegService] [ERRO] -> ffmpeg (YouTube): ${err.message}`
      );
    });

    this.ytdlpProcess = ytdlp;
    this.ffmpegProcess = ffmpeg;
    this.currentType = "youtube";
    this.currentUrl = url;
    this.currentTitle = null;
    this.currentThumbnail = null;
    this.startTime = new Date();

    fetchYouTubeMeta(url).then(({ title, thumbnail }) => {
      if (title)     { this.currentTitle     = title;     console.log(`[${timestamp()}] [FFmpegService] título: ${title}`); }
      if (thumbnail) { this.currentThumbnail = thumbnail; }
    });

    console.log(
      `[${timestamp()}] [FFmpegService] iniciando stream YouTube — url: ${url}`
    );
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

    ffmpeg.on("close", (code: number | null) => {
      console.log(
        `[${timestamp()}] [FFmpegService] ffmpeg (IPTV) encerrou com código ${code}`
      );
      this.ffmpegProcess = null;
      this.currentType = null;
      this.currentUrl = null;
      this.startTime = null;
    });

    ffmpeg.on("error", (err: Error) => {
      console.error(
        `[${timestamp()}] [FFmpegService] [ERRO] -> ffmpeg (IPTV): ${err.message}`
      );
    });

    this.ffmpegProcess = ffmpeg;
    this.currentType = "iptv";
    this.currentUrl = url;
    this.currentTitle = url;
    this.currentThumbnail = null;
    this.startTime = new Date();

    console.log(
      `[${timestamp()}] [FFmpegService] iniciando stream IPTV — url: ${url}`
    );
  }

  getStatus(): StatusResponse {
    return {
      isStreaming: this.ffmpegProcess !== null,
      currentType: this.currentType,
      currentUrl: this.currentUrl,
      currentTitle: this.currentTitle,
      currentThumbnail: this.currentThumbnail,
      startedAt: this.startTime ? this.startTime.getTime() : null,
    };
  }
}

// Singleton instance — export a single shared instance, not the class
export const ffmpegService = new FFmpegService();
