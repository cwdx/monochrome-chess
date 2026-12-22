import { CLEAR, K, P, Surface } from './ink.ts'

// The title is cut on a 60-pixel grid. Initials and small capitals
// share a baseline. The two figures are a separate stamp for the last beat.
function letter(s: Surface, ch: string, left: number, scale: number) {
  function cut(color: number, ...points: number[]) {
    s.poly(color, ...points.map((n, i) => Math.round(i % 2 ? 60 + (n - 60) * scale : (left + n * scale) * 0.89)))
  }
  function stem(x: number) {
    // prettier-ignore
    cut(K, x,0, x+22,0, x+22,2, x+16,4, x+16,56, x+22,58, x+22,60, x,60, x,58, x+6,56, x+6,4, x,2)
  }
  switch (ch) {
    case 'C':
      // prettier-ignore
      cut(K, 40,1, 40,18, 38,18, 35,9, 30,5, 23,4, 17,7, 13,13, 11,24, 11,35, 14,46, 19,53,
        25,56, 33,54, 38,49, 41,41, 43,41, 41,55, 33,59, 22,60, 13,57, 6,50, 1,40, 0,29,
        2,17, 8,7, 17,1, 26,0, 37,4)
      break
    case 'H':
      stem(0)
      stem(24)
      cut(K, 15, 27, 31, 27, 31, 31, 15, 31)
      break
    case 'E':
      stem(0)
      cut(K, 13, 0, 38, 0, 39, 14, 37, 14, 33, 6, 28, 4, 13, 4)
      cut(K, 13, 27, 27, 27, 31, 20, 32, 20, 32, 37, 31, 37, 27, 31, 13, 31)
      cut(K, 13, 56, 30, 56, 35, 53, 39, 45, 41, 45, 38, 60, 13, 60)
      break
    case 'S':
      // prettier-ignore
      cut(K,32,0,32,17,30,17,27,9,22,4,14,4,9,7,8,14,10,18,29,32,35,40,36,46,33,54,
        26,59,18,60,6,57,2,60,0,41,2,41,7,51,14,56,22,56,28,51,28,45,25,41,6,27,
        1,20,1,12,5,5,12,1,20,0,29,3)
      break
    case 'D':
      stem(0)
      // prettier-ignore
      cut(K,12,0,26,0,37,3,43,10,47,20,48,31,46,43,39,54,29,59,19,60,12,60,
        12,56,21,56,29,53,34,47,37,37,37,22,34,12,29,6,21,4,12,4)
      break
    case 'U':
      // prettier-ignore
      cut(K,0,0,22,0,22,2,16,4,16,43,18,50,23,55,31,55,37,51,40,44,40,6,33,2,33,0,
        50,0,50,2,45,6,44,45,40,54,34,59,23,60,14,58,8,51,6,43,6,4,0,2)
      break
    case 'L':
      stem(0)
      cut(K, 13, 55, 29, 55, 35, 51, 39, 43, 41, 43, 38, 60, 13, 60)
      break
    case '6':
      // prettier-ignore
      cut(K,34,0,35,2,24,7,16,15,12,27,20,23,30,24,38,31,40,41,38,51,31,58,21,60,
        11,58,4,51,0,39,1,27,6,17,14,8,23,3)
      cut(P, 11, 32, 18, 28, 24, 29, 29, 35, 30, 47, 27, 54, 22, 56, 16, 54, 12, 47)
      break
    case '4':
      // prettier-ignore
      cut(K,28,0,35,0,35,37,43,37,42,44,35,44,35,56,41,58,41,60,18,60,18,58,25,56,
        25,44,0,44,0,39)
      cut(P, 7, 37, 25, 11, 25, 37)
      break
  }
}

function engrave(mask: Surface) {
  const { width, height, bits } = mask
  const plate = new Surface(width + 6, height + 7)
  const ink = (x: number, y: number) => x >= 0 && x < width && bits[y * width + x] === K
  // Knock out a white keyline between each glyph and its cast shadow.
  for (const [dx, dy, color] of [
    [2, 3, K],
    [0, 0, P],
  ])
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) if (ink(x, y)) plate.rect(x + dx, y + dy, 5, 5, color)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!ink(x, y)) continue
      const bevel = ink(x - 1, y) && ink(x + 1, y) && ink(x, y - 1) && ink(x, y + 1)
      const highlight = (!ink(x - 2, y) || !ink(x, y - 2)) && ink(x + 2, y + 1)
      const hatch = y > 35 && ((x + y) & 3) === 0 && ink(x - 2, y - 1) && ink(x + 2, y)
      plate.dot(x + 2, y + 2, bevel && (highlight || hatch) ? P : K)
    }
  }
  return plate
}

function logo() {
  const word = new Surface(299, 61)
  const digits = new Surface(63, 61)
  const positions = [0, 48, 85, 118, 149, 180, 232, 272, 304]
  positions.forEach((x, i) => letter(word, 'CHESSDUEL'[i], x, i === 0 || i === 5 ? 1 : 0.72))
  letter(digits, '6', 0, 0.8)
  letter(digits, '4', 35, 0.8)
  return { word: engrave(word), digits: engrave(digits) }
}

const { word, digits } = logo()
export const titleWidth = word.width + 6 + digits.width

export function drawTitle(s: Surface, x: number, y: number, reveal = 1, drop = 0) {
  const screen = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
  function place(a: Surface, left: number, top: number, progress: number) {
    for (let j = 0; j < a.height; j++)
      for (let i = 0; i < a.width; i++) {
        const c = a.bits[j * a.width + i]
        if (
          c !== CLEAR &&
          (progress === 1 || i + j * 0.35 + screen[(i & 3) + 4 * (j & 3)] * 2.4 < progress * (a.width + 60))
        )
          s.dot(left + i, top + j, c)
      }
  }
  place(word, x, y, reveal)
  place(digits, x + word.width + 6, y - drop, 1)
}
