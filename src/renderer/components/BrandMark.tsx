// The SÉANCE mark: a planchette, the pointer that moves across a spirit board, with a lit lens.
// The same geometry is used for the app icon (assets/icon.svg).
export const PLANCHETTE_PATH = 'M128 30 C96 30 46 110 46 160 C46 198 82 216 128 216 C174 216 210 198 210 160 C210 110 160 30 128 30 Z';

export function BrandMark({ size = 18, stroke = '#b4a5ff', lens = '#f08a3c', className }: { size?: number; stroke?: string; lens?: string | null; className?: string }) {
  return (
    <svg viewBox="0 0 256 256" width={size} height={size} fill="none" className={className} aria-hidden>
      <path d={PLANCHETTE_PATH} stroke={stroke} strokeWidth="16" strokeLinejoin="round" />
      <circle cx="128" cy="118" r="28" stroke={stroke} strokeWidth="14" />
      {lens && <circle cx="128" cy="118" r="11" fill={lens} />}
      <circle cx="84" cy="182" r="9" fill={stroke} />
      <circle cx="172" cy="182" r="9" fill={stroke} />
    </svg>
  );
}
