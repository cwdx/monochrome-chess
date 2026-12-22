import type { Piece, Role } from 'chessops/types'
import { Surface, CLEAR, K, P } from './ink.ts'
import { cell } from './projection.ts'

// Carve each chessman on the classic 48-pixel grid, lit from the left.
// Narrow cuts stay white in ebony, dark in ivory.
function carve(role: Role, c: number) {
  const s = new Surface(cell, cell)
  const t = 1 - c
  const rim = (y: number, w: number) => {
    s.shape(c, 24 - w, y, 24 - w + 2, y - 2, 22 + w, y - 2, 24 + w, y, 23 + w, y + 2, 25 - w, y + 2)
    s.line(t, 26 - w, y + 1, 22 + w, y + 1)
    s.line(P, 26 - w, y, 28 - w, y - 1)
  }
  const foot = (w: number) => {
    s.shape(c, 24 - w, 42, 24 - w, 39, 29 - w, 34, 19 + w, 34, 24 + w, 39, 24 + w, 42)
    s.line(t, 27 - w, 38, 30 - w, 35, 18 + w, 35, 21 + w, 38)
    s.line(t, 26 - w, 40, 22 + w, 40)
    s.line(P, 26 - w, 39, 29 - w, 36)
    s.poly(K, 19 + w, 36, 22 + w, 39, 20 + w, 39)
  }

  if (role === 'pawn') {
    s.shape(c, 14, 36, 18, 32, 20, 27, 20, 19, 28, 19, 28, 27, 30, 32, 34, 36)
    s.line(t, c ? 26 : 22, 24, c ? 26 : 22, 29, c ? 28 : 20, 33)
    s.oval(24, 15, 8, 8, c, K)
    s.line(P, 19, 14, 20, 11, 23, 10, 24, 10)
    s.line(K, 30, 14, 30, 17, 28, 20, 25, 21)
    rim(23, 8)
    foot(13)
  } else if (role === 'rook') {
    s.shape(
      c,
      11,
      35,
      14,
      31,
      14,
      18,
      10,
      15,
      10,
      6,
      16,
      6,
      16,
      11,
      21,
      11,
      21,
      6,
      27,
      6,
      27,
      11,
      32,
      11,
      32,
      6,
      38,
      6,
      38,
      15,
      34,
      18,
      34,
      31,
      37,
      35,
    )
    s.rect(12, 14, 25, 1, t)
    s.rect(15, 17, 19, 1, t)
    s.rect(15, 30, 19, 1, t)
    s.rect(16, 19, 2, 10, P)
    s.rect(31, 19, 2, 10, K)
    s.rect(34, 7, 2, 5, K)
    s.rect(12, 8, 1, 5, P)
    s.rect(23, 8, 1, 5, P)
    s.rect(23, 22, 3, 5, t)
    s.dot(24, 21, t)
    rim(33, 12)
    foot(16)
  } else if (role === 'knight') {
    // The ears, crest and bowed neck are one silhouette. The open throat
    // leaves white space between muzzle and breast even on dark squares.
    s.shape(
      c,
      10,
      35,
      12,
      31,
      18,
      27,
      22,
      22,
      23,
      18,
      19,
      21,
      14,
      22,
      11,
      26,
      7,
      26,
      5,
      23,
      6,
      20,
      12,
      13,
      13,
      10,
      16,
      8,
      15,
      3,
      21,
      7,
      25,
      3,
      25,
      7,
      30,
      8,
      35,
      11,
      39,
      17,
      41,
      25,
      40,
      34,
      36,
      36,
    )
    s.poly(t, 26, 8, 30, 9, 35, 13, 37, 17, 40, 26, 39, 33, 35, 33, 35, 24, 32, 16)
    for (let i = 0; i < 6; i++) s.line(c, 32 + Math.min(i * 2, 5), 13 + i * 3, 27 + Math.min(i * 2, 6), 14 + i * 3)
    s.line(t, 24, 10, 27, 13, 31, 21, 32, 26, 32, 32)
    s.line(t, 12, 34, 20, 29, 24, 24, 26, 18, 26, 16)
    s.poly(t, 13, 14, 17, 11, 20, 11, 17, 14)
    s.dot(16, 13, c)
    s.line(t, 8, 22, 10, 20)
    s.line(t, 7, 24, 10, 24, 14, 20, 18, 20, 23, 17)
    s.line(t, 16, 9, 20, 8, 22, 10)
    s.line(t, 23, 18, 24, 15, 22, 14)
    s.poly(K, 29, 30, 31, 25, 31, 33, 24, 33)
    foot(16)
  } else if (role === 'bishop') {
    // The mitre's split is a real notch in the contour.
    s.shape(
      c,
      15,
      34,
      19,
      29,
      20,
      24,
      15,
      20,
      14,
      16,
      16,
      12,
      24,
      5,
      27,
      8,
      21,
      16,
      23,
      18,
      30,
      11,
      33,
      15,
      33,
      19,
      29,
      24,
      29,
      29,
      33,
      34,
    )
    s.oval(24, 5, 3, 3, c, K)
    s.line(P, 17, 17, 18, 14, 23, 9)
    s.line(K, 31, 15, 31, 19, 28, 22)
    s.line(t, 17, 21, 21, 22, 27, 22, 31, 21)
    rim(25, 9)
    s.line(t, 22, 28, 21, 31, 19, 33)
    s.shape(
      c,
      23,
      33,
      26,
      33,
      31,
      35,
      36,
      35,
      43,
      31,
      42,
      37,
      38,
      40,
      29,
      40,
      24,
      38,
      19,
      40,
      10,
      40,
      6,
      37,
      5,
      31,
      12,
      35,
      17,
      35,
    )
    s.line(t, 8, 36, 13, 38, 18, 38, 24, 36, 30, 38, 35, 38, 40, 36)
    s.shape(c, 17, 42, 22, 37, 26, 37, 31, 42)
  } else {
    s.shape(c, 12, 36, 16, 31, 18, 25, 16, 18, 32, 18, 30, 25, 32, 31, 36, 36)
    s.line(t, 20, 25, 19, 30, 16, 34)
    s.poly(K, 27, 25, 29, 30, 32, 34, 29, 34)
    if (role === 'king') {
      s.rect(22, 2, 5, 12)
      s.rect(18, 5, 13, 3)
      s.rect(24, 3, 1, 8, P)
      s.rect(19, 6, 11, 1, P)
      s.shape(
        c,
        16,
        23,
        9,
        19,
        8,
        16,
        10,
        13,
        14,
        12,
        18,
        13,
        21,
        15,
        24,
        12,
        27,
        15,
        30,
        13,
        34,
        12,
        38,
        13,
        40,
        16,
        39,
        19,
        32,
        23,
      )
      s.line(t, 16, 21, 20, 20, 28, 20, 32, 21)
      s.line(t, 20, 15, 22, 17, 22, 20)
      s.line(t, 28, 15, 26, 17, 26, 20)
      s.line(P, 11, 18, 11, 16, 13, 14, 16, 14)
      s.line(K, 37, 14, 37, 16, 33, 19)
    } else {
      s.shape(c, 14, 23, 7, 10, 16, 16, 15, 7, 21, 15, 24, 5, 27, 15, 33, 7, 32, 16, 41, 10, 34, 23)
      for (const x of [7, 15, 24, 33, 41]) s.oval(x, 5 + Math.floor(Math.abs(x - 24) / 3), 2, 2, c, K)
      s.line(t, 14, 20, 20, 19, 28, 19, 34, 20)
      s.line(t, 15, 22, 20, 21, 28, 21, 33, 22)
    }
    rim(24, 11)
    foot(16)
  }
  return s
}

// The small set has its own proportions. Wide cuts in the mitre and
// crenellations, a four-pixel cross and a horse's eye survive at 1:1.
function miniature(role: Role, ink: number) {
  const s = new Surface(36, 36)
  const cut = 1 - ink
  const foot = role === 'pawn' ? 9 : 11
  if (role === 'knight') {
    s.shape(ink, 10, 28, 12, 23, 18, 16, 15, 17, 9, 21, 5, 19, 6, 15, 12, 9,
      12, 4, 16, 7, 20, 4, 20, 8, 24, 10, 28, 18, 28, 28)
    s.line(cut, 20, 10, 23, 13, 25, 19, 25, 25)
    s.line(cut, 9, 18, 12, 16)
    s.rect(13, 11, 3, 2, cut)
    s.dot(8, 16, cut)
  } else if (role === 'rook') {
    s.shape(ink, 9, 28, 11, 24, 11, 15, 8, 12, 8, 5, 12, 5, 12, 9,
      16, 9, 16, 5, 20, 5, 20, 9, 24, 9, 24, 5, 28, 5, 28, 12, 25, 15, 25, 24, 27, 28)
    s.rect(11, 12, 15, 1, cut)
    s.rect(13, 15, 11, 1, cut)
    s.rect(17, 18, 3, 5, cut)
    s.rect(13, 24, 11, 1, cut)
  } else {
    s.shape(ink, 18 - foot + 2, 28, 14, 22, 14, 16, 22, 16, 22, 22, 16 + foot, 28)
    s.line(cut, 16, 21, 16, 23, 14, 26)
    if (role === 'pawn') {
      s.oval(18, 13, 6, 6, ink, K)
      s.line(P, 14, 12, 16, 10, 18, 10)
    } else if (role === 'bishop') {
      s.oval(18, 5, 2, 2, ink, K)
      s.shape(ink, 13, 18, 11, 14, 13, 10, 18, 6, 23, 10, 25, 14, 23, 18)
      s.line(cut, 16, 9, 20, 14)
      s.line(cut, 17, 9, 21, 14)
    } else if (role === 'queen') {
      s.shape(ink, 11, 18, 6, 8, 13, 13, 12, 6, 16, 12, 18, 4, 20, 12, 24, 6, 23, 13, 30, 8, 25, 18)
      for (const x of [6, 12, 18, 24, 30]) s.oval(x, 4 + Math.abs(x - 18) / 3, 1, 1, ink, K)
      s.rect(12, 16, 13, 1, cut)
    } else {
      s.rect(18, 3, 1, 9)
      s.rect(15, 5, 7, 1)
      s.shape(ink, 12, 18, 8, 13, 9, 10, 12, 9, 18, 12, 24, 9, 27, 10, 28, 13, 24, 18)
      s.line(cut, 12, 12, 18, 15, 24, 12)
    }
    s.rect(11, 18, 15, 3)
    s.rect(12, 19, 13, 1, P)
  }
  s.shape(ink, 18 - foot, 31, 18 - foot, 29, 21 - foot, 26, 15 + foot, 26, 18 + foot, 29, 18 + foot, 31)
  s.rect(21 - foot, 28, foot * 2 - 5, 1, cut)
  return s
}

// One ink contour and one paper keyline keep the profiles distinct on
// patterned squares, including while sliding over the intervening pieces.
function outline(source: Surface, color: number) {
  const cell = source.width
  const out = new Surface(cell, cell)
  for (let i = 0; i < source.bits.length; i++) {
    if (source.bits[i] !== CLEAR) out.bits[i] = source.bits[i]
    else if ([1, -1, cell, -cell].some((d) => (source.bits[i + d] ?? CLEAR) !== CLEAR)) out.bits[i] = color
  }
  return out
}

const pieces = new Map<string, Surface>()
export function stamp(screen: Surface, piece: Piece, x: number, y: number, size = cell) {
  const key = piece.color + piece.role + size
  let art = pieces.get(key)
  if (!art) {
    const ink = piece.color === 'white' ? P : K
    const sourceArt = size < 44 ? miniature(piece.role, ink) : carve(piece.role, ink)
    art = outline(outline(sourceArt, K), P)
    if (size !== sourceArt.width) {
      const scaled = new Surface(size, size)
      const source = (pixel: number) => Math.floor((pixel + 0.5) * sourceArt.width / size)
      for (let j = 0; j < size; j++)
        for (let i = 0; i < size; i++) scaled.bits[j * size + i] = art.bits[source(j) * sourceArt.width + source(i)]
      art = scaled
    }
    pieces.set(key, art)
  }
  const left = Math.round(x) - size / 2,
    top = Math.round(y) - size / 2
  for (let j = Math.max(0, -top); j < Math.min(size, screen.height - top); j++)
    for (let i = Math.max(0, -left); i < Math.min(size, screen.width - left); i++) {
      const c = art.bits[j * size + i]
      if (c !== CLEAR) screen.bits[(top + j) * screen.width + left + i] = c
    }
}
