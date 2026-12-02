/** Reject photos that are too small to judge a yard, or that look out of focus. */

const MIN_SHORT_SIDE = 640;
const MIN_LONG_SIDE = 960;
const MIN_SHARPNESS = 6;

export function photoProblem(width: number, height: number, sharpness: number): string | null {
  const shortSide = Math.min(width, height);
  const longSide = Math.max(width, height);
  if (shortSide < MIN_SHORT_SIDE || longSide < MIN_LONG_SIDE) {
    return 'This photo is too small. Photograph the area you want built, in daylight, with the fence, a door, or a chair in the frame.';
  }
  if (sharpness < MIN_SHARPNESS) {
    return 'This photo looks blurry. Hold the phone steady and take another in daylight.';
  }
  return null;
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
