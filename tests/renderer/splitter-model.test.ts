import { describe, it, expect } from 'vitest'
import { fitFractions, equalFr, cumulative, boundaryRange, setBoundary, splitterSpans, maxSection, fitSectionHeights } from '../../src/renderer/splitter-model'
import { gridPlan } from '../../src/renderer/grid-layout'

const sum = (a: number[]): number => a.reduce((x, y) => x + y, 0)

describe('fractions', () => {
  it('equal and cumulative', () => {
    expect(equalFr(2)).toEqual([0.5, 0.5])
    expect(cumulative([0.25, 0.75])).toEqual([0, 0.25, 1])
  })
  it('fitFractions raises small tracks to the minimum and keeps sum 1', () => {
    const r = fitFractions([0.05, 0.95], 1000, 160)
    expect(r[0] * 1000).toBeCloseTo(160)
    expect(sum(r)).toBeCloseTo(1)
  })
  it('too small for the minimums: equal split', () => {
    expect(fitFractions([0.2, 0.8], 300, 160)).toEqual([0.5, 0.5])
  })
  it('leaves valid fractions alone', () => {
    expect(fitFractions([0.4, 0.6], 1000, 160)).toEqual([0.4, 0.6])
  })
})

describe('boundaries', () => {
  it('range is bounded by neighbours plus the minimum', () => {
    expect(boundaryRange([0.5, 0.3, 0.2], 1, 1000, 160)).toEqual({ value: 500, min: 160, max: 640 })
    expect(boundaryRange([0.5, 0.3, 0.2], 2, 1000, 160)).toEqual({ value: 800, min: 660, max: 840 })
  })
  it('setBoundary moves one edge and clamps', () => {
    const r = setBoundary([0.5, 0.5], 1, 300, 1000, 160)
    expect(r[0]).toBeCloseTo(0.3)
    expect(sum(r)).toBeCloseTo(1)
    expect(setBoundary([0.5, 0.5], 1, 10, 1000, 160)[0]).toBeCloseTo(0.16)
    expect(setBoundary([0.5, 0.5], 1, 990, 1000, 160)[0]).toBeCloseTo(0.84)
  })
  it('three tracks: moving the first edge leaves the last track alone', () => {
    const r = setBoundary([0.3, 0.3, 0.4], 1, 400, 1000, 160)
    expect(r[0]).toBeCloseTo(0.4)
    expect(r[1]).toBeCloseTo(0.2)
    expect(r[2]).toBeCloseTo(0.4)
  })
})

describe('splitterSpans', () => {
  it('2 panes: one full-height column splitter', () => {
    expect(splitterSpans(gridPlan(2))).toEqual([{ axis: 'col', b: 1, from: 0, to: 1 }])
  })
  it('3 panes: row splitter only beside the right column', () => {
    expect(splitterSpans(gridPlan(3))).toEqual([
      { axis: 'col', b: 1, from: 0, to: 2 },
      { axis: 'row', b: 1, from: 1, to: 2 }
    ])
  })
  it('5 panes: the stretched last pane blocks the second column splitter below row 1', () => {
    const s = splitterSpans(gridPlan(5))
    expect(s.filter((x) => x.axis === 'col' && x.b === 2)).toEqual([{ axis: 'col', b: 2, from: 0, to: 1 }])
    expect(s.filter((x) => x.axis === 'col' && x.b === 1)).toEqual([{ axis: 'col', b: 1, from: 0, to: 2 }])
  })
  it('1 pane: none', () => {
    expect(splitterSpans(gridPlan(1))).toEqual([])
  })
})

describe('sections', () => {
  it('maxSection leaves 64 px for Agents', () => {
    expect(maxSection(600, 100)).toBe(436)
    expect(maxSection(100, 100)).toBe(64)
  })
  it('fitSectionHeights shrinks restored heights so Agents and the footer keep room', () => {
    const r = fitSectionHeights([300, 300], 500)
    expect(r[0] + r[1]).toBe(436)
    expect(r[0]).toBe(300)
    expect(r[1]).toBe(136)
  })
  it('never below 64 each; untouched when it fits', () => {
    expect(fitSectionHeights([200, 100], 800)).toEqual([200, 100])
    expect(fitSectionHeights([10], 800)).toEqual([64])
    expect(fitSectionHeights([300, 300], 100)).toEqual([64, 64])
  })
})
