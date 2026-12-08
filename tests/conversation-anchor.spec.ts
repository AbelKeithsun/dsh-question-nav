/**
 * Conversation anchor + Chat-view liveness probes (src/client/conversation-anchor.ts).
 *
 * The rail is a `shell.overlay` surface with no Conversation store, so it
 * reads the host DOM: the scrollport it positions against, and whether that
 * scrollport still contains the Chat view. These tests pin both halves of that
 * contract — including the embedded-Conversation case where another
 * scrollport's chat flow must not count for the anchored one.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  CHAT_FLOW_SELECTOR,
  CONVERSATION_SCROLL_SELECTOR,
  findConversationAnchor,
  isChatViewActive,
  observeChatViewActive,
} from '../src/client/conversation-anchor.ts'

/** Build a scrollport, optionally with the Chat view's flow column inside. */
function scrollport(id: string, chat: boolean): HTMLElement {
  const scroll = document.createElement('div')
  scroll.dataset.conversationScroll = ''
  scroll.id = id
  if (chat) {
    const flow = document.createElement('div')
    flow.dataset.chatFlow = ''
    scroll.append(flow)
  }
  return scroll
}

function flushMutations(): Promise<void> {
  // MutationObserver delivery is a microtask; settle one macrotask so a
  // batched childList change has been observed before asserting.
  return new Promise((resolve) => { setTimeout(resolve, 0) })
}

beforeEach(() => {
  document.body.replaceChildren()
})

afterEach(() => {
  document.body.replaceChildren()
})

describe('findConversationAnchor', () => {
  it('prefers the transcript scrollport', () => {
    const scroll = scrollport('main', true)
    document.body.append(scroll)
    expect(findConversationAnchor()).toBe(scroll)
  })

  it('falls back to the legacy conversation markers before the Conversation mounts', () => {
    const legacy = document.createElement('div')
    legacy.dataset.slot = 'conversation'
    document.body.append(legacy)
    expect(findConversationAnchor()).toBe(legacy)
  })
})

describe('isChatViewActive', () => {
  it('is true while the anchored scrollport carries the chat flow', () => {
    const scroll = scrollport('main', true)
    document.body.append(scroll)
    expect(isChatViewActive()).toBe(true)
    expect(isChatViewActive(scroll)).toBe(true)
  })

  it('is false when another conversation View replaced the chat flow', () => {
    const scroll = scrollport('main', false)
    const view = document.createElement('div')
    view.dataset.slot = 'conversation.view'
    view.append(document.createElement('div'))
    scroll.append(view)
    document.body.append(scroll)
    expect(isChatViewActive()).toBe(false)
    expect(document.querySelector(CHAT_FLOW_SELECTOR)).toBeNull()
  })

  it('ignores an embedded conversation that still shows its own chat flow', () => {
    // Main Conversation on the Memory tab: no chat flow under the anchored
    // scrollport. A side panel keeps a second scrollport with its own chat.
    const main = scrollport('main', false)
    const embedded = scrollport('embedded', true)
    document.body.append(main, embedded)
    expect(findConversationAnchor()).toBe(main)
    expect(isChatViewActive()).toBe(false)
    expect(isChatViewActive(embedded)).toBe(true)
  })
})

describe('observeChatViewActive', () => {
  it('reports a tab switch away from Chat and back, then stops after disposal', async () => {
    const scroll = scrollport('main', true)
    document.body.append(scroll)
    const seen: boolean[] = []
    const dispose = observeChatViewActive((active) => { seen.push(active) })

    // Switch to Trajectory: the Chat subtree unmounts, the scrollport stays.
    scroll.querySelector(CHAT_FLOW_SELECTOR)?.remove()
    await flushMutations()
    expect(seen).toEqual([false])

    // Switch back to Chat: the flow column mounts again.
    const flow = document.createElement('div')
    flow.dataset.chatFlow = ''
    scroll.append(flow)
    await flushMutations()
    expect(seen).toEqual([false, true])

    dispose()
    scroll.querySelector(CHAT_FLOW_SELECTOR)?.remove()
    await flushMutations()
    expect(seen).toEqual([false, true])
  })

  it('does not fire for unrelated churn while the liveness is unchanged', async () => {
    const scroll = scrollport('main', true)
    document.body.append(scroll)
    const seen: boolean[] = []
    const dispose = observeChatViewActive((active) => { seen.push(active) })

    // Streaming-style childList churn inside the transcript.
    scroll.append(document.createElement('div'))
    await flushMutations()
    expect(seen).toEqual([])
    dispose()
  })
})
