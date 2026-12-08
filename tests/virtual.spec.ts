import { describe, expect, it } from 'vitest'
import { dotInView, dotWindow } from '../src/core/virtual.ts'

const PITCH = 14
const PAD = 8

describe('dotWindow', () => {
  it('returns an empty window for an empty list', () => {
    expect(dotWindow(0, 0, 400, PITCH, PAD, 4)).toEqual({ start: 0, end: -1 })
  })

  it('renders a bounded first slice before the band is measured', () => {
    const window = dotWindow(500, 0, 0, PITCH, PAD, 4)
    expect(window.start).toBe(0)
    expect(window.end).toBeLessThan(60)
  })

  it('renders only the visible slice plus overscan', () => {
    const window = dotWindow(500, 280, 300, PITCH, PAD, 3)
    expect(window.start).toBe(16)
    expect(window.end).toBe(44)
  })

  it('clamps to the list bounds', () => {
    expect(dotWindow(10, 0, 300, PITCH, PAD, 4)).toEqual({ start: 0, end: 9 })
    expect(dotWindow(10, 10_000, 300, PITCH, PAD, 4)).toEqual({ start: 9, end: 9 })
  })

  it('keeps pinned indices mounted outside the viewport', () => {
    const window = dotWindow(500, 0, 300, PITCH, PAD, 2, [200, 201])
    expect(window.start).toBe(0)
    expect(window.end).toBe(201)
  })
})

describe('dotInView', () => {
  it('accepts a dot inside the comfortable zone', () => {
    expect(dotInView(10, 0, 400, PITCH, PAD, 20)).toBe(true)
  })

  it('rejects a dot that scrolled above the zone', () => {
    expect(dotInView(2, 200, 400, PITCH, PAD, 20)).toBe(false)
  })
})
