import { execFile } from 'node:child_process';
import { cpus, freemem, platform, totalmem } from 'node:os';
import type { HardwareProfile } from '@shared/types';

let cached: HardwareProfile | null = null;

/** Approximate hardware detection. GPU VRAM on Windows comes from the registry-backed WMI value, which caps at 4 GB on some drivers. */
export async function detectHardware(): Promise<HardwareProfile> {
  if (cached) return { ...cached, freeRamGb: freemem() / 1024 ** 3 };
  const gpus = await detectGpus().catch(() => []);
  cached = {
    totalRamGb: totalmem() / 1024 ** 3,
    freeRamGb: freemem() / 1024 ** 3,
    cpuModel: cpus()[0]?.model ?? 'unknown',
    cpuCores: cpus().length,
    gpus,
    platform: `${platform()} ${process.arch}`,
  };
  return cached;
}

function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: 6000, windowsHide: true }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
  });
}

async function detectGpus(): Promise<HardwareProfile['gpus']> {
  // nvidia-smi gives exact VRAM when present.
  try {
    const out = await run('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits']);
    const list = out.trim().split('\n').filter(Boolean).map((l) => {
      const [name, mem] = l.split(',').map((s) => s.trim());
      return { name: name ?? 'NVIDIA GPU', vramGb: mem ? Number(mem) / 1024 : null };
    });
    if (list.length) return list;
  } catch { /* not NVIDIA or not on PATH */ }
  if (process.platform === 'win32') {
    const out = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Get-CimInstance Win32_VideoController | ForEach-Object { "$($_.Name)|$($_.AdapterRAM)" }']);
    return out.trim().split(/\r?\n/).filter(Boolean).map((l) => {
      const [name, ram] = l.split('|');
      const bytes = Number(ram);
      return { name: name?.trim() ?? 'GPU', vramGb: Number.isFinite(bytes) && bytes > 0 ? bytes / 1024 ** 3 : null };
    });
  }
  return [];
}
