import { describe, expect, it, vi } from 'vitest'
import { jumpToQuestion, type JumpPorts, type JumpSnapshot } from '../src/core/jump.ts'

function snapshot(over: Partial<JumpSnapshot> = {}): JumpSnapshot {
  return {
    openState: 'open',
    hasMore: false,
    loadingOlder: false,
    rows: [],
    ...over,
  }
}

function ports(over: Partial<JumpPorts> = {}): JumpPorts {
  return {
    snapshot: () => snapshot(),
    loadOlder: async () => {},
    isViewActive: () => true,
    findRow: () => null,
    scrollIntoView: () => {},
    now: () => 0,
    sleep: async () => {},
    ...over,
  }
}

describe('jumpToQuestion', () => {
  it('fails when the view is inactive', async () => {
    const result = await jumpToQuestion(ports({ isViewActive: () => false }), 'k')
    expect(result).toEqual({ ok: false, code: 'VIEW_INACTIVE' })
  })

  it('scrolls to the exact row when it is rendered', async () => {
    let scrolled = ''
    const result = await jumpToQuestion(ports({
      snapshot: () => snapshot({ rows: [{ key: 'k', anchorSeq: 1, visibility: 'visible' }] }),
      findRow: (key) => ({ tagName: 'DIV' } as HTMLElement),
      scrollIntoView: (row) => { scrolled = row.tagName },
    }), 'k')
    expect(result.ok).toBe(true)
    expect(scrolled).toBe('DIV')
  })

  it('pages older content until the key is in the window', async () => {
    const seen: string[] = []
    const snap = snapshot({ hasMore: true, rows: [{ key: 'k', anchorSeq: 5, visibility: 'visible' }] })
    await jumpToQuestion(ports({
      snapshot: () => { seen.push('read'); return snap },
      findRow: (key) => ({ tagName: 'DIV' } as HTMLElement),
    }), 'k')
    expect(seen.length).toBeGreaterThan(0)
  })

  it('loads through the turn anchor in one request when available', async () => {
    let loaded = false
    const loadThrough = vi.fn(async () => { loaded = true })
    const loadOlder = vi.fn(async () => {})
    const result = await jumpToQuestion(ports({
      loadThrough,
      loadOlder,
      snapshot: () => snapshot({
        hasMore: !loaded,
        rows: loaded ? [{ key: 'k', anchorSeq: 5, visibility: 'visible' }] : [],
      }),
      findRow: () => ({ tagName: 'DIV' } as HTMLElement),
    }), 'k', { turnSeq: 3 })
    expect(loadThrough).toHaveBeenCalledWith(3)
    expect(loadOlder).not.toHaveBeenCalled()
    expect(result.ok).toBe(true)
  })

  it('falls back to incremental paging when loadThrough rejects', async () => {
    const loadThrough = vi.fn(async () => { throw new Error('nope') })
    const loadOlder = vi.fn(async () => {})
    const result = await jumpToQuestion(ports({
      loadThrough,
      loadOlder,
      snapshot: () => snapshot({
        hasMore: false,
        rows: [{ key: 'k', anchorSeq: 5, visibility: 'visible' }],
      }),
      findRow: () => ({ tagName: 'DIV' } as HTMLElement),
    }), 'k', { turnSeq: 3 })
    expect(result.ok).toBe(true)
    expect(loadOlder).not.toHaveBeenCalled()
  })

  it('stops immediately when a newer jump aborted this one', async () => {
    const controller = new AbortController()
    controller.abort()
    const loadThrough = vi.fn(async () => {})
    const result = await jumpToQuestion(ports({ loadThrough }), 'k', {
      signal: controller.signal,
      turnSeq: 3,
    })
    expect(loadThrough).not.toHaveBeenCalled()
    expect(result.ok).toBe(false)
  })

  it('returns NOT_FOUND when the key never loads and no more history exists', async () => {
    const result = await jumpToQuestion(ports({
      snapshot: () => snapshot({ rows: [{ key: 'other', anchorSeq: 1, visibility: 'visible' }] }),
    }), 'missing')
    expect(result).toEqual({ ok: false, code: 'NOT_FOUND' })
  })
})
