// Bundled footage and photographs for the Haunting. Every file is public domain or openly licensed and
// credited in THIRD_PARTY_NOTICES.md. They ship inside the app because the CSP allows only local media.
import candle from '../assets/horror/candle.webm';
import corridor from '../assets/horror/doors-cobwebs.jpg';
import fog from '../assets/horror/fog.webm';
import pumpkinGrin from '../assets/horror/pumpkin-grin.jpg';
import pumpkinWindow from '../assets/horror/pumpkin-window.jpg';
import pumpkinsPair from '../assets/horror/pumpkins-pair.jpg';
import rainWindow from '../assets/horror/rain-window.webm';
import barrett from '../assets/horror/spirit-barrett-1924.jpg';
import britten from '../assets/horror/spirit-britten-mumler.jpg';
import carrington from '../assets/horror/spirit-carrington-1907.jpg';
import evans from '../assets/horror/spirit-evans-1897.jpg';
import tintype from '../assets/horror/spirit-tintype-1865.jpg';
import tvNoise from '../assets/horror/tv-noise.webm';

export const MEDIA = { candle, corridor, fog, pumpkinGrin, pumpkinWindow, pumpkinsPair, rainWindow, barrett, britten, carrington, evans, tintype, tvNoise };

/**
 * Crops of the photographs, as the point to centre (percent of the image) and the crop height as a fraction
 * of the image height. Measured by eye on the downloaded files.
 */
export const CROPS = {
  /** The faint man standing behind the sitter in the 1865 tintype. */
  tintypeGhost: { src: tintype, cx: 76, cy: 47, h: 0.52 },
  /** The woman's face on the right of Evans's 1897 composite. */
  evansFace: { src: evans, cx: 74, cy: 38, h: 0.5 },
  /** Her eyes only. */
  evansEyes: { src: evans, cx: 74.5, cy: 37, h: 0.075 },
  /** The faces floating around the sitter in Carrington's 1907 example. */
  carringtonFaces: { src: carrington, cx: 50, cy: 45, h: 0.8 },
} as const;
