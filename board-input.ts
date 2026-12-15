import type { Square } from 'chessops/types'
import { K, P, type Surface } from './ink.ts'

export type DragPreview = { from: Square; dx: number; dy: number; target?: Square }
type Point = { x: number; y: number }

// Ink over a paper keyline stays legible on either square and on a sprite.
export function brackets(s: Surface, corners: Point[], arm = 0.26) {
  const strokes = corners.map((p, i) => {
    const toward = (j: number) => {
      const q = corners[(i + j) % 4]
      return [p.x + (q.x - p.x) * arm, p.y + (q.y - p.y) * arm]
    }
    return [...toward(3), p.x, p.y, ...toward(1)]
  })
  function stroke(color: number, radius: number) {
    for (const path of strokes)
      for (let dx = -radius; dx <= radius; dx++)
        for (let dy = -radius + Math.abs(dx); dy <= radius - Math.abs(dx); dy++)
          s.line(color, ...path.map((value, i) => value + (i % 2 ? dy : dx)))
  }
  stroke(P, 2)
  stroke(K, 1)
}
