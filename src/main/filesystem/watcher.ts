import { watch, type FSWatcher } from 'chokidar';
import { relative, sep } from 'node:path';
import { buildFilter } from './scanner';

/** Watches one workspace root and reports debounced batches of changed workspace-relative paths. */
export class WorkspaceWatcher {
  private watcher: FSWatcher | null = null;
  private pending = new Set<string>();
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly root: string, private readonly exclusions: string[], private readonly onBatch: (relPaths: string[]) => void) {}

  start(): void {
    const filter = buildFilter(this.root, this.exclusions);
    this.watcher = watch(this.root, {
      ignoreInitial: true,
      followSymlinks: false,
      awaitWriteFinish: { stabilityThreshold: 400, pollInterval: 100 },
      depth: 30,
      ignored: (path: string, stats) => {
        const rel = relative(this.root, path).split(sep).join('/');
        if (!rel || rel.startsWith('..')) return false;
        return filter(rel, stats?.isDirectory() ?? false) !== null;
      },
    });
    const queue = (path: string) => {
      const rel = relative(this.root, path).split(sep).join('/');
      if (!rel || rel.startsWith('..')) return;
      this.pending.add(rel);
      if (this.timer) clearTimeout(this.timer);
      this.timer = setTimeout(() => this.flush(), 1200);
    };
    this.watcher.on('add', queue).on('change', queue).on('unlink', queue);
  }

  private flush() {
    const batch = [...this.pending];
    this.pending.clear();
    if (batch.length) this.onBatch(batch);
  }

  async stop(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    await this.watcher?.close();
    this.watcher = null;
  }
}
