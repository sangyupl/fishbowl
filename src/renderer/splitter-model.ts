import { SECTION_MIN } from '../shared/layout-limits'

// Prefer the low end if the range is impossible (window too small).
export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(v, hi))

export const equalFr = (n: number): number[] => Array.from({ length: n }, () => 1 / n)

// positions of every track edge as a fraction of the whole: [0, ..., 1]
export function cumulative(fr: number[]): number[] {
  const out = [0]
  for (const f of fr) out.push(out[out.length - 1] + f)
  return out
}

// Re-clamp stored fractions to the current size (window resize): every track at least `min` px, sum 1.
// If the minimums cannot all fit, fall back to equal tracks.
export function fitFractions(fr: number[], total: number, min: number): number[] {
  const n = fr.length
  const m = total > 0 ? min / total : 0
  if (n * m >= 1) return equalFr(n)
  if (fr.every((f) => f >= m - 1e-9)) return fr
  const c = fr.map((f) => Math.max(f, m))
  const room = c.reduce((a, b) => a + b, 0) - n * m // > 0 here
  const scale = (1 - n * m) / room
  return c.map((f) => m + (f - m) * scale)
}

// Splitter `b` sits between track b-1 and track b (b = 1..n-1). Values are px from the start of the grid.
export function boundaryRange(fr: number[], b: number, total: number, min: number): { value: number; min: number; max: number } {
  const x = cumulative(fr).map((v) => v * total)
  return { value: x[b], min: x[b - 1] + min, max: x[b + 1] - min }
}

export function setBoundary(fr: number[], b: number, px: number, total: number, min: number): number[] {
  const r = boundaryRange(fr, b, total, min)
  const v = clamp(px, r.min, r.max) / total
  const x = cumulative(fr)
  const out = fr.slice()
  out[b - 1] = v - x[b - 1]
  out[b] = x[b + 1] - v
  return out
}

export interface Span { axis: 'col' | 'row'; b: number; from: number; to: number }

// Which splitters a grid plan needs and how far each reaches (track indexes, `to` exclusive).
// A pane that spans a boundary (the lead pane of 3, the stretched last pane) blocks the splitter there.
export function splitterSpans(plan: { cols: number; rows: number; areas: string[] }): Span[] {
  const boxes = plan.areas.map((a) => {
    const [r1, c1, r2, c2] = a.split('/').map((s) => Number(s.trim()) - 1)
    return { r1, c1, r2, c2 }
  })
  const out: Span[] = []
  const scan = (axis: 'col' | 'row', tracks: number, cross: number): void => {
    for (let b = 1; b < tracks; b++) {
      let start = -1
      for (let k = 0; k <= cross; k++) {
        const blocked =
          k === cross ||
          boxes.some((x) =>
            axis === 'col' ? x.c1 < b && b < x.c2 && x.r1 <= k && k < x.r2 : x.r1 < b && b < x.r2 && x.c1 <= k && k < x.c2
          )
        if (!blocked && start < 0) start = k
        if (blocked && start >= 0) {
          out.push({ axis, b, from: start, to: k })
          start = -1
        }
      }
    }
  }
  scan('col', plan.cols, plan.rows)
  scan('row', plan.rows, plan.cols)
  return out
}

// Largest height a section may take: the column minus the footer and the other sections, leaving Agents SECTION_MIN.
export const maxSection = (room: number, others: number): number => Math.max(SECTION_MIN, room - others - SECTION_MIN)

// Saved section heights that must share `room` px (column minus footer, minus sections with auto height):
// every one at least SECTION_MIN, the total leaves SECTION_MIN for Agents; the last ones give way first.
export function fitSectionHeights(hs: number[], room: number): number[] {
  const out = hs.map((h) => Math.max(SECTION_MIN, h))
  let excess = out.reduce((a, b) => a + b, 0) - Math.max(0, room - SECTION_MIN)
  for (let i = out.length - 1; i >= 0 && excess > 0; i--) {
    const cut = Math.min(excess, out[i] - SECTION_MIN)
    out[i] -= cut
    excess -= cut
  }
  return out
}
