import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/**
 * Extracts the AVFoundation capture screen device index from FFmpeg's device listing output.
 * e.g., "[2] Capture screen 0" -> returns "2" for screenNumber 0.
 */
export function parseDisplayDeviceIndex(stderrOutput: string, screenNumber = 0): string {
  const regex = /\[(\d+)\]\s+Capture screen\s+(\d+)/gi;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(stderrOutput)) !== null) {
    const deviceIndex = match[1];
    const matchedScreenNumber = parseInt(match[2], 10);
    if (matchedScreenNumber === screenNumber) {
      return deviceIndex;
    }
  }

  // Fallback to first Capture screen device found if exact screen number didn't match
  const fallbackMatch = /\[(\d+)\]\s+Capture screen/i.exec(stderrOutput);
  if (fallbackMatch) {
    return fallbackMatch[1];
  }

  throw new Error(
    `No AVFoundation screen capture device found in device list.\nOutput:\n${stderrOutput}`
  );
}

/**
 * Retrieves the display backing scale factor (e.g. 2.0 for Retina, 1.0 for standard displays).
 */
export async function getDisplayScaleFactor(): Promise<number> {
  try {
    const { stdout } = await execFileAsync('swift', [
      '-e',
      'import AppKit; print(NSScreen.main?.backingScaleFactor ?? 1.0)'
    ]);
    const scale = parseFloat(stdout.trim());
    return isNaN(scale) || scale <= 0 ? 1.0 : scale;
  } catch {
    return 2.0; // Standard fallback for modern MacBook Retina displays
  }
}

/**
 * Probes the duration of an audio or video file in seconds using ffprobe.
 */
export async function getMediaDuration(filePath: string): Promise<number> {
  const { stdout } = await execFileAsync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    filePath
  ]);
  const duration = parseFloat(stdout.trim());
  if (isNaN(duration)) {
    throw new Error(`Failed to parse duration for media file: ${filePath}`);
  }
  return duration;
}

export interface RecorderStartOptions {
  outputPath: string;
  screenNumber?: number;
  cropX?: number;
  cropY?: number;
  menuBarOffset?: number;
  width?: number;
  height?: number;
  scaleFactor?: number;
  maxOutputWidth?: number;
}

export class ScreenRecorder {
  private process: ChildProcess | null = null;
  public stderrLogs = '';

  /**
   * Queries AVFoundation device list from FFmpeg stderr.
   */
  async getDeviceList(): Promise<string> {
    try {
      await execFileAsync('ffmpeg', ['-f', 'avfoundation', '-list_devices', 'true', '-i', '']);
      return '';
    } catch (err: any) {
      // FFmpeg exits with non-zero code when listing devices; device list is in stderr
      return err.stderr || '';
    }
  }

  /**
   * Probes macOS Screen Recording permissions and device availability without blocking.
   */
  async preflightCheck(screenNumber = 0): Promise<string> {
    const deviceList = await this.getDeviceList();
    const screenIndex = parseDisplayDeviceIndex(deviceList, screenNumber);
    return screenIndex;
  }

  /**
   * Starts background FFmpeg recording of the cropped display region, scaled to HD.
   */
  async start(options: RecorderStartOptions): Promise<void> {
    const screenNumber = options.screenNumber ?? 0;
    const scale = options.scaleFactor ?? (await getDisplayScaleFactor());
    const logicalX = options.cropX ?? 0;
    const logicalY = options.cropY ?? options.menuBarOffset ?? 25;
    const logicalW = options.width ?? 1280;
    const logicalH = options.height ?? 720;
    const maxOutWidth = options.maxOutputWidth ?? 1280;

    // Convert logical points to physical Retina pixels
    const physX = Math.round(logicalX * scale);
    const physY = Math.round(logicalY * scale);
    const physW = Math.round(logicalW * scale);
    const physH = Math.round(logicalH * scale);

    const deviceList = await this.getDeviceList();
    const screenIndex = parseDisplayDeviceIndex(deviceList, screenNumber);

    // Crop physical window and downscale to HD with high-quality lanczos filtering
    const filterChain = `crop=${physW}:${physH}:${physX}:${physY},scale=min(${maxOutWidth}\\,iw):-2:flags=lanczos,fps=30`;

    const args = [
      '-y',
      '-f', 'avfoundation',
      '-capture_cursor', '0',
      '-r', '30',
      '-i', `${screenIndex}:none`,
      '-vf', filterChain,
      '-c:v', 'libx264',
      '-preset', 'ultrafast',
      '-tune', 'zerolatency',
      '-crf', '26',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+frag_keyframe+empty_moov',
      options.outputPath
    ];

    this.stderrLogs = '';

    await new Promise<void>((resolve, reject) => {
      this.process = spawn('ffmpeg', args, {
        stdio: ['pipe', 'pipe', 'pipe']
      });

      let started = false;
      const timeout = setTimeout(() => {
        if (!started) {
          started = true;
          // Even if frame= hasn't printed yet, process is active
          resolve();
        }
      }, 3000);

      this.process.stderr?.on('data', (chunk: Buffer) => {
        const text = chunk.toString();
        this.stderrLogs += text;

        if (!started && (text.includes('frame=') || text.includes('fps=') || text.includes('Output #0'))) {
          started = true;
          clearTimeout(timeout);
          resolve();
        }
      });

      this.process.on('error', (err) => {
        clearTimeout(timeout);
        reject(new Error(`Failed to start FFmpeg recording: ${err.message}`));
      });

      this.process.on('exit', (code) => {
        clearTimeout(timeout);
        if (!started && code !== 0) {
          reject(new Error(`FFmpeg exited prematurely with code ${code}.\n${this.stderrLogs}`));
        }
      });
    });
  }

  /**
   * Gracefully terminates FFmpeg recording, flushing trailing video frames.
   */
  async stop(): Promise<void> {
    if (!this.process) return;

    const proc = this.process;
    this.process = null;

    if (proc.exitCode !== null) return;

    return new Promise<void>((resolve) => {
      const timeout = setTimeout(() => {
        try {
          proc.kill('SIGINT');
        } catch {}
        setTimeout(() => {
          try {
            proc.kill('SIGKILL');
          } catch {}
          resolve();
        }, 1500);
      }, 5000);

      proc.on('exit', () => {
        clearTimeout(timeout);
        resolve();
      });

      // Write 'q\n' to stdin for clean MP4 container finalization
      try {
        proc.stdin?.write('q\n');
        proc.stdin?.end();
      } catch {
        proc.kill('SIGINT');
      }
    });
  }

  /**
   * Combines recorded video with narration audio, padding whichever track is shorter.
   */
  async muxNarration(videoPath: string, audioPath: string, outputPath: string): Promise<void> {
    const videoDuration = await getMediaDuration(videoPath);
    const audioDuration = await getMediaDuration(audioPath);
    const delta = Math.abs(videoDuration - audioDuration);

    let filterArgs: string[];

    if (videoDuration < audioDuration) {
      // Pad video with cloned trailing frames to match audio length
      filterArgs = [
        '-filter_complex', `[0:v]tpad=stop_mode=clone:stop_duration=${delta.toFixed(2)}[v]`,
        '-map', '[v]',
        '-map', '1:a',
        '-c:v', 'libx264',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-shortest'
      ];
    } else {
      // Pad audio with trailing silence to match video length
      filterArgs = [
        '-filter_complex', `[1:a]apad=pad_dur=${delta.toFixed(2)}[a]`,
        '-map', '0:v',
        '-map', '[a]',
        '-c:v', 'copy',
        '-c:a', 'aac',
        '-shortest'
      ];
    }

    await execFileAsync('ffmpeg', [
      '-y',
      '-i', videoPath,
      '-i', audioPath,
      ...filterArgs,
      outputPath
    ]);
  }
}
