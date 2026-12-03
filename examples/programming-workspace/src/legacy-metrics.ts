// Not imported anywhere: SÉANCE's Ghost Files should flag this as an unreferenced file (heuristic).
export function averageLatency(samples: number[]): number {
  return samples.length ? samples.reduce((a, b) => a + b, 0) / samples.length : 0;
}
