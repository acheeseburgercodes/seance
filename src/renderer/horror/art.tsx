// The Watcher is built from real nineteenth-century spirit photographs (public domain, see media.ts),
// cropped, feathered and composited over bundled footage. Nothing here is drawn by hand.
import { useEffect, useRef, type CSSProperties } from 'react';
import { CROPS, MEDIA } from './media';

type Crop = { src: string; cx: number; cy: number; h: number };

/** Shows one region of a photograph, scaled so the crop fills the box height. */
export function PhotoCrop({ crop, className, style, imgStyle }: { crop: Crop; className?: string; style?: CSSProperties; imgStyle?: CSSProperties }) {
  const positioned = /\b(absolute|fixed)\b/.test(className ?? '');
  return (
    <div className={`${positioned ? '' : 'relative '}overflow-hidden ${className ?? ''}`} style={style} aria-hidden>
      <img src={crop.src} alt="" draggable={false}
        className="pointer-events-none absolute left-1/2 top-1/2 max-w-none select-none"
        style={{ height: `${100 / crop.h}%`, width: 'auto', transform: `translate(-${crop.cx}%, -${crop.cy}%)`, ...imgStyle }} />
    </div>
  );
}

/** Looping, muted footage that pauses while the window is hidden or when `playing` is false (reduced motion). */
export function Footage({ src, className, style, playing = true, rate = 1 }: { src: string; className?: string; style?: CSSProperties; playing?: boolean; rate?: number }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.playbackRate = rate;
    const sync = () => { if (playing && !document.hidden) void v.play().catch(() => undefined); else v.pause(); };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, [playing, rate]);
  return <video ref={ref} src={src} muted loop playsInline preload="auto" disablePictureInPicture aria-hidden className={className} style={style} />;
}

const feather = (inner = 30, outer = 70): CSSProperties => {
  const m = `radial-gradient(ellipse at 50% 45%, #000 ${inner}%, transparent ${outer}%)`;
  return { maskImage: m, WebkitMaskImage: m };
};

/** The man who stands behind the sitter in the 1865 tintype, lifted out of the plate. */
export function WatcherSilhouette({ height = 300, opacity = 1, className, tilt = 0 }: { height?: number; opacity?: number; className?: string; tilt?: number }) {
  return (
    <PhotoCrop crop={CROPS.tintypeGhost} className={className}
      style={{ height, width: height * 0.62, opacity, mixBlendMode: 'screen', transform: tilt ? `rotate(${tilt * 0.3}deg)` : undefined, ...feather(18, 62) }}
      imgStyle={{ filter: 'grayscale(1) contrast(2.4) brightness(0.85) blur(0.3px)' }} />
  );
}

/** Her eyes, from the 1897 composite. */
export function WatcherEyes({ size = 60, className }: { size?: number; className?: string }) {
  return (
    <PhotoCrop crop={CROPS.evansEyes} className={className}
      style={{ width: size, height: size / 3, mixBlendMode: 'screen', ...feather(25, 70) }}
      imgStyle={{ filter: 'grayscale(1) contrast(1.8) brightness(0.9)' }} />
  );
}

/**
 * The face at the peak of a scare: the 1897 photograph, overexposed under analogue noise. `distort` 0..1
 * raises the exposure for the lunge; the shake and scale come from the caller.
 */
export function WatcherFace({ className, distort = 0.4 }: { className?: string; distort?: number }) {
  return (
    <div className={`relative overflow-hidden bg-black ${className ?? ''}`} aria-hidden>
      <PhotoCrop crop={CROPS.evansFace} className="absolute inset-0"
        style={{ maskImage: 'radial-gradient(ellipse 34% 52% at 53% 50%, #000 45%, transparent 100%)', WebkitMaskImage: 'radial-gradient(ellipse 34% 52% at 53% 50%, #000 45%, transparent 100%)' }}
        imgStyle={{ filter: `grayscale(1) contrast(1.5) brightness(${1.05 + distort * 0.2})` }} />
      <Footage src={MEDIA.tvNoise} className="absolute inset-0 h-full w-full object-cover opacity-25 mix-blend-overlay" />
    </div>
  );
}
