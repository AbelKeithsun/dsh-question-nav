/**
 * Rail visibility across conversation Views (QuestionNavStrip wiring).
 *
 * The DOM probe (conversation-anchor.ts) is covered directly; this suite
 * covers the seam that regressed: the strip must unmount its rail while the
 * anchored Conversation shows another View (the Chat subtree unmounts), and
 * mount it again when Chat returns. The host DOM is faked with the two markers
 * DSH publishes, and the layout geometry is stubbed so the strip can position
 * itself inside jsdom.
 */
import { cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { QuestionNavStrip } from '../src/client/QuestionNavStrip.tsx'

type StripProps = Parameters<typeof QuestionNavStrip>[0]

const SESSION_ID = 'session-1'

interface Rect { top: number; left: number; right: number; bottom: number; width: number; height: number }

function stubRect(element: HTMLElement, rect: Rect): void {
  Object.defineProperty(element, 'getBoundingClientRect', { configurable: true, value: () => rect })
}

function makeProps(): StripProps {
  const sessions = {
    ids: [SESSION_ID],
    byId: {
      [SESSION_ID]: { blank: false, retainedBy: { mainView: 1 } },
    },
  }
  const useSessions = (selector: (state: typeof sessions) => unknown): unknown => selector(sessions)
  return {
    useSessions,
    t: (key: string) => key,
    readQuestions: () => [],
    subscribeList: () => () => {},
    subscribeContent: () => () => {},
    questionProjection: () => ({ getSnapshot: () => [], subscribe: () => () => {} }),
    jump: () => {},
    align: () => 'left',
    subscribeSettings: () => () => {},
    setAlign: () => {},
    pageSize: () => 5,
    setPageSize: () => {},
    hideNativeNav: () => true,
    setHideNativeNav: () => {},
  } as unknown as StripProps
}

let frame: HTMLElement
let scrollport: HTMLElement
let overlay: HTMLElement

beforeEach(() => {
  document.body.replaceChildren()
  frame = document.createElement('div')
  overlay = document.createElement('div')
  overlay.dataset.shellOverlay = ''
  scrollport = document.createElement('div')
  scrollport.dataset.conversationScroll = ''
  const flow = document.createElement('div')
  flow.dataset.chatFlow = ''
  scrollport.append(flow)
  frame.append(overlay, scrollport)
  document.body.append(frame)
  // The rail is positioned inside the frame; both boxes need a real footprint
  // so the layout loop settles instead of treating the DOM as not-ready.
  stubRect(frame, { top: 0, left: 0, right: 1200, bottom: 800, width: 1200, height: 800 })
  stubRect(scrollport, { top: 76, left: 200, right: 1100, bottom: 800, width: 900, height: 724 })
})

afterEach(() => {
  cleanup()
  document.body.replaceChildren()
})

function rail(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-question-nav="rail"]')
}

describe('QuestionNavStrip across conversation views', () => {
  it('keeps the rail on Chat and hides it while another View is selected', async () => {
    const props = makeProps()
    render(<QuestionNavStrip {...props} />, { container: overlay })

    await waitFor(() => { expect(rail()).not.toBeNull() })

    // Trajectory / Memory / …: the outlet unmounts the Chat view, so its flow
    // column disappears while the scrollport stays.
    scrollport.querySelector('[data-chat-flow]')?.remove()
    await waitFor(() => { expect(rail()).toBeNull() })

    // Back to Chat: the flow column mounts again.
    const flow = document.createElement('div')
    flow.dataset.chatFlow = ''
    scrollport.append(flow)
    await waitFor(() => { expect(rail()).not.toBeNull() })
  })
})
