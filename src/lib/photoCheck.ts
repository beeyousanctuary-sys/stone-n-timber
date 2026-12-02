/** Hard-block only thumbnail-sized photos. A normal 640×480 shot can continue. */

const HARD_SHORT_SIDE = 480;
const SOFT_SHORT_SIDE = 1000;
/** Neighbor-difference score. Too blunt to reject a photo, so it only warns. */
const SOFT_SHARPNESS = 6;

export interface PhotoReview {
  blocked: string | null;
  warning: string | null;
}

export function reviewPhoto(width: number, height: number, sharpness: number): PhotoReview {
  const shortSide = Math.min(width, height);
  if (shortSide < HARD_SHORT_SIDE) {
    return {
      blocked: 'This photo is too small. Use a photo of the area you want built, not a thumbnail.',
      warning: null,
    };
  }
  const warnings: string[] = [];
  if (shortSide < SOFT_SHORT_SIDE) {
    warnings.push('This photo is a bit small. A larger daylight photo will give a clearer design, and you can still continue.');
  }
  if (sharpness < SOFT_SHARPNESS) {
    warnings.push('This photo may be soft. A steadier shot is clearer, and you can still continue.');
  }
  return { blocked: null, warning: warnings.join(' ') || null };
}

export function sharpnessScore(pixels: Uint8ClampedArray, width: number, height: number): number {
  if (width < 2 || height < 2) return 0;
  let total = 0;
  let count = 0;
  const row = width * 4;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width - 1; x += 1) {
      const i = y * row + x * 4;
      const left = pixels[i] + pixels[i + 1] + pixels[i + 2];
      const right = pixels[i + 4] + pixels[i + 5] + pixels[i + 6];
      total += Math.abs(left - right);
      count += 1;
    }
  }
  return count === 0 ? 0 : total / count / 3;
}
