/**
 * Conversation DOM anchors shared by the overlay rail and the jump loop.
 *
 * The plugin lives in the frame-wide `shell.overlay` slot, outside the
 * Conversation slot, so it has no React store to read the selected View from.
 * Two host-published markers carry that state instead:
 * - `[data-conversation-scroll]` — the transcript scrollport every Conversation
 *   variant renders (embedded included). The rail is positioned against it.
 * - `[data-chat-flow]` — the column the Chat view renders inside that
 *   scrollport. DSH mounts only the selected `conversation.view` entry (the
 *   outlet filters by id), so opening another tab — Trajectory, Memory, todos,
 *   skills, … — unmounts the Chat view and with it the chat flow.
 *
 * The rail's dots describe the transcript; on another View there is no
 * transcript to describe, so the rail follows the chat flow and hides.
 */

/** Scrollport each Conversation variant publishes. */
export const CONVERSATION_SCROLL_SELECTOR = '[data-conversation-scroll]'

/** Column the selected Chat view publishes; absent on every other View. */
export const CHAT_FLOW_SELECTOR = '[data-chat-flow]'

/**
 * The conversation column the rail anchors to.
 *
 * DSH 0.2.x moved the `data-phase` marker from a `[data-slot="conversation"]`
 * child onto the Conversation main panel root, and the transcript scrollport
 * (`[data-conversation-scroll]`) is the most stable, always-present anchor.
 * The older selectors stay as fallbacks so one host DOM change cannot drop the
 * rail into the frame's top-left corner (the sidebar).
 * @returns the anchored scrollport, or null before the Conversation mounts.
 */
export function findConversationAnchor(): HTMLElement | null {
  return document.querySelector<HTMLElement>(CONVERSATION_SCROLL_SELECTOR)
    ?? document.querySelector<HTMLElement>('[data-slot="conversation"] > div[data-phase]')
    ?? document.querySelector<HTMLElement>('[data-slot="conversation"]')
    ?? document.querySelector<HTMLElement>('[data-phase="active"]')
}

/**
 * Whether the anchored Conversation currently shows its Chat view.
 *
 * Reads the chat flow inside the anchor rather than anywhere in the document:
 * an embedded Conversation (a side panel) may legitimately keep its own chat
 * flow mounted while the main Conversation sits on another View. Mixing them
 * would leave the rail visible over a tab that has no transcript.
 * @param anchor - Conversation scrollport to inspect; resolved when omitted.
 * @returns true only while the anchor contains the Chat view's flow column.
 */
export function isChatViewActive(anchor: HTMLElement | null = findConversationAnchor()): boolean {
  return anchor !== null && anchor.querySelector(CHAT_FLOW_SELECTOR) !== null
}

/**
 * Follow the anchored Conversation's Chat-view liveness.
 *
 * View switches unmount/mount the Chat subtree, which shows up as childList
 * churn under the anchor — one listener call per settled mutation batch, and
 * only when the boolean actually flips. The observer is read-only and must be
 * disposed with the caller's fiber.
 * @param listener - called with the new liveness after a change.
 * @returns disposer removing the observer.
 */
export function observeChatViewActive(listener: (active: boolean) => void): () => void {
  let last = isChatViewActive()
  const observer = new MutationObserver(() => {
    const active = isChatViewActive()
    if (active === last) return
    last = active
    listener(active)
  })
  observer.observe(document.body, { childList: true, subtree: true })
  return () => observer.disconnect()
}
