/**
 * Question-nav minimap. Renders a vertical column of small round dots overlaid
 * on the edge of the conversation column (via the frame-wide `shell.overlay`
 * floating layer): one dot per turn that claimed at least one user question —
 * strictly aligned with the Trajectory view's turn numbering (turns without a
 * question produce no dot). The dot column is vertically centered and clamped
 * to at most 60% of the conversation height, scrolling within that band when
 * the session has more dots than fit.
 *
 * The rail belongs to the Chat view: DSH mounts only the selected
 * `conversation.view` entry, so while another conversation tab (Trajectory,
 * Memory, todos, …) is open the transcript is gone and the rail hides with
 * it, returning when Chat is selected again.
 *
 * The band is virtualized on a fixed pitch: only the dots inside the viewport
 * (plus an overscan and the hovered dot's magnification window) are mounted,
 * while a spacer keeps the scroll geometry exact. A 500-question session
 * therefore mounts a few dozen buttons, not five hundred.
 *
 * Hovering a dot "selects" it: the selected dot plus its two immediate
 * neighbors on each side magnify (progressively smaller with distance), and a
 * vertical cascade of question cards opens — the selected (center) card is the
 * focus (brand accent, elevated, full question text), the four neighbors are
 * narrower context cards clamped to fewer lines. Every card is clickable and
 * jumps to its question, exactly like clicking the dot. The cascade is
 * clamped to the viewport so a dot near an edge never pushes its cards
 * off-screen.
 *
 * Overflow is paged, not auto-scrolled: two small triangle buttons in the dot
 * style sit above and below the dot queue (▲ / ▼), each click revealing one
 * page of hidden dots (the page size is configurable in the plugin settings,
 * default 5) with a staggered pop-in animation as click feedback. The native
 * scrollbar stays hidden; the triangles themselves are the overflow cue (each
 * appears only while its direction has more to reveal).
 *
 * A scroll-spy marks the reader's position: the dot of the turn at the
 * reading line (35% down the scrollport) carries a ring marker. The marker
 * follows the conversation through an O(1) hit test instead of scanning every
 * rendered row. When it would leave the band, the band (not the transcript)
 * scrolls it back into view — only while the pointer is outside the rail.
 *
 * Data source: the host-folded `questionIndex` session projection (whole
 * history, persisted host-side, pushed live through session/projection
 * frames) read through the injected `questionProjection` face, plus the live
 * chat window's questions merged on top for the brief window before a
 * just-sent question lands in the projection.
 *
 * Data arrives through the props shares: the framework `useSessions` hook
 * (current session), the registrant inject face (read/subscribe/project/
 * jump), and the bound locale translator.
 */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-client-connection/client'
// Type-only: pulls the ui-layout SlotMap merge ('shell.overlay').
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { QuestionNode } from '../core/nodes.ts'
import type { QuestionEntry } from '../core/question-entry.ts'
import { groupQuestionsByTurn, mergeLiveQuestions, type TurnDot } from '../core/turn-dots.ts'
import type { AlignPreference } from '../core/align.ts'
import type { PageSize } from '../core/page-size.ts'
import type { JumpFailureCode } from '../core/jump.ts'
import { DOT_GAP, DOT_SIZE, FOCUS_RADIUS, clampScrollTop, focusCardMetrics, focusScale, focusTier, pageStep } from '../core/focus.ts'
import { dotInView, dotWindow } from '../core/virtual.ts'
import { readingLineOffset } from '../core/active-dot.ts'
import { formatQuestionTime } from '../core/time.ts'
import {
  findConversationAnchor, isChatViewActive, observeChatViewActive,
} from './conversation-anchor.ts'
import type { QuestionNavKey } from './locales.ts'
import styles from './question-nav.module.css'

/** Minimal observable shape of a session projection face. */
export interface ObservableFace {
  /** Current projection value (unknown — validated structurally at read). */
  getSnapshot: () => unknown
  /** Subscribe to value changes; returns an unsubscribe. */
  subscribe: (listener: () => void) => () => void
}

/** Values the registrant inject face supplies (wired in src/client/index.ts). */
export interface QuestionNavInjected {
  /** Extract the user questions of a session's currently loaded window. */
  readQuestions: (sessionId: SessionId) => QuestionNode[]
  /** Subscribe to the session list; returns an unsubscribe. */
  subscribeList: (cb: () => void) => () => void
  /** Subscribe to a session's content; returns an unsubscribe. */
  subscribeContent: (sessionId: SessionId, cb: () => void) => () => void
  /** The session's `questionIndex` projection face, when the host unit is registered. */
  questionProjection: (sessionId: SessionId) => ObservableFace | undefined
  /** Jump the chat to a question row (pages the window on demand); `turnSeq` is the one-shot anchor. */
  jump: (sessionId: SessionId, key: string, turnSeq?: number) => void
  /** Current rail anchor edge (defaults to 'left' before the settings section is ready). */
  align: () => AlignPreference
  /** Observe plugin-settings changes (align, page size); returns an unsubscribe. */
  subscribeSettings: (cb: () => void) => () => void
  /** Persist a new anchor edge. */
  setAlign: (align: AlignPreference) => void
  /** Current ▲/▼ page size (defaults to DEFAULT_PAGE_SIZE before the settings section is ready). */
  pageSize: () => PageSize
  /** Persist a new page size. */
  setPageSize: (pageSize: PageSize) => void
  /** Whether DSH's own turn navigator is hidden. */
  hideNativeNav: () => boolean
  /** Persist the built-in navigator visibility choice. */
  setHideNativeNav: (hidden: boolean) => void
}

type ComponentProps = PropsRuntime<'shell.overlay'> & QuestionNavInjected & PropsLocale<'question-nav'>

const FAILURE_HINTS: Record<JumpFailureCode, QuestionNavKey> = {
  VIEW_INACTIVE: 'jump.inactive',
  TARGET_HIDDEN: 'jump.hidden',
  NOT_FOUND: 'jump.notfound',
  TIMEOUT: 'jump.timeout',
}

/** Fixed distance between neighbouring dot tops (matches the CSS column gap). */
const PITCH = DOT_SIZE + DOT_GAP
/** Content padding above the first dot (matches `.list`'s block padding). */
const BAND_PADDING = 8
/** Extra dots rendered on each side of the viewport. */
const OVERSCAN = 4
/**
 * Below this conversation-column width the rail would cover the conversation
 * (and its scrollbar) more than it helps, so it hides — the built-in turn
 * rail applies the same policy at a wider threshold.
 */
const MIN_CONVERSATION_WIDTH = 700

/** One card of the focus cascade: a dot inside the magnification window. */
interface FocusWindowItem {
  dot: TurnDot
  /** Distance from the selected dot (0 = selected, 1/2 = cascade neighbors). */
  distance: number
}

/** The focus cascade: a vertical column of one card per window dot,
 *  non-overlapping, centered on the selected dot. */
interface FocusState {
  /** The selected (hovered) dot's key. */
  key: string
  /** Every dot of the focus window, in dot order. */
  items: FocusWindowItem[]
  /** Vertical center (viewport px) of the selected dot — the column centers on it. */
  centerY: number
  /** Horizontal anchor — left edge (left-aligned rail) or right edge (right-aligned). */
  right?: number
  left?: number
}

/** Read the projection face value as a question-entry list (structural guard). */
function projectionEntries(face: ObservableFace | undefined): QuestionEntry[] {
  const value = face?.getSnapshot()
  if (!Array.isArray(value)) return []
  return value.filter((item): item is QuestionEntry =>
    typeof item === 'object' && item !== null
    && typeof (item as QuestionEntry).id === 'string'
    && typeof (item as QuestionEntry).seq === 'number'
    && typeof (item as QuestionEntry).turn === 'number')
}

/** Structural equality of two dot lists (member keys fully capture a dot's
 *  folded questions, so identical key sequences mean identical content).
 *  Lets the strip skip a re-render when a refresh produced no change. */
function sameDots(a: readonly TurnDot[], b: readonly TurnDot[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    const da = a[i]
    const db = b[i]
    if (da.key !== db.key || da.memberKeys.length !== db.memberKeys.length) return false
    for (let j = 0; j < da.memberKeys.length; j++) {
      if (da.memberKeys[j] !== db.memberKeys[j]) return false
    }
  }
  return true
}

/** Structural equality of two loaded-key sets (paging changes them without
 *  changing the dot list). */
function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false
  for (const value of a) if (!b.has(value)) return false
  return true
}

/** Props of one virtualized dot button; primitives only so memo can bail out
 *  when the scroll-spy or hover state changes a different dot. */
interface DotViewProps {
  readonly index: number
  readonly top: number
  readonly scale: number
  readonly focused: boolean
  readonly current: boolean
  readonly jumping: boolean
  readonly loaded: boolean
  readonly revealDir: 1 | -1 | null
  readonly revealOrder: number
  readonly label: string
  readonly onEnter: (index: number, element: HTMLElement) => void
  readonly onClick: (index: number) => void
}

const DotView = memo(function DotView({
  index, top, scale, focused, current, jumping, loaded, revealDir, revealOrder, label, onEnter, onClick,
}: DotViewProps): React.JSX.Element {
  const cls = [styles.dot]
  if (focused) cls.push(styles.focused)
  if (jumping) cls.push(styles.active)
  if (current) cls.push(styles.current)
  if (!loaded) cls.push(styles.dotUnloaded)
  if (revealDir === 1) cls.push(styles.dotEnterFromBottom)
  else if (revealDir === -1) cls.push(styles.dotEnterFromTop)
  return (
    <button
      type="button"
      className={cls.join(' ')}
      style={{
        top,
        transform: `scale(${scale})`,
        ...(revealDir === null ? {} : { animationDelay: `${revealOrder * 35}ms` }),
      }}
      data-question-nav-focused={focused ? 'true' : undefined}
      data-question-nav-index={index}
      aria-label={label}
      aria-current={current ? 'true' : undefined}
      aria-busy={jumping ? 'true' : undefined}
      onMouseEnter={(event) => onEnter(index, event.currentTarget)}
      onClick={() => onClick(index)}
    />
  )
})

export function QuestionNavStrip(props: ComponentProps): React.JSX.Element | null {
  // The selected Session is the row the main view retains (DSH 0.2.x moved the
  // selection out of SessionListState; WorkspaceBrowser reads it the same way).
  const current = props.useSessions((s) => (
    s.ids.find((id) => (s.byId[id]?.retainedBy.mainView ?? 0) > 0)
  ))
  const summary = props.useSessions((s) => (current === undefined ? undefined : s.byId[current]))
  const visible = current !== undefined && summary !== undefined && summary.blank !== true

  const [dots, setDots] = useState<TurnDot[]>([])
  const [loadedKeys, setLoadedKeys] = useState<ReadonlySet<string>>(() => new Set())
  const [jumpingKey, setJumpingKey] = useState<string | null>(null)
  const [hint, setHint] = useState<string | null>(null)
  const [focus, setFocus] = useState<FocusState | null>(null)
  // Scroll-spy: the dot marking the reader's current turn (null outside chat).
  const [currentKey, setCurrentKey] = useState<string | null>(null)
  const [align, setAlign] = useState<AlignPreference>(() => props.align())
  // Dots revealed per ▲/▼ click (settings scope; drives pageBy's step).
  const [pageSize, setPageSize] = useState<PageSize>(() => props.pageSize())
  // Cascade top (viewport px), measured and clamped after each focus change.
  const [cascadeTop, setCascadeTop] = useState<number | null>(null)
  // Whether the conversation column is too narrow for an edge rail.
  const [narrow, setNarrow] = useState(false)
  // Whether the anchored Conversation shows its Chat view. Opening another
  // `conversation.view` tab (轨迹 / 记忆 / todos / …) unmounts the transcript;
  // the rail describes the transcript and hides with it.
  const [chatActive, setChatActive] = useState(() => isChatViewActive())
  // Whether the first successful anchor has been written; the rail stays
  // invisible until then so it can never paint in the frame's top-left
  // corner (over the session list) during startup.
  const [placed, setPlaced] = useState(false)
  const placedRef = useRef(false)
  placedRef.current = placed
  const panelRef = useRef<HTMLDivElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const cascadeRef = useRef<HTMLDivElement | null>(null)
  const hintTimerRef = useRef<number | null>(null)
  // Pending focus-clear timer: lets the mouse move from the rail onto a
  // cascade card without dropping the cascade mid-flight.
  const clearFocusTimerRef = useRef<number | null>(null)
  // Last rendered dot list, for the change-detection bail-out below.
  const lastDotsRef = useRef<TurnDot[]>([])
  const loadedKeysRef = useRef<ReadonlySet<string>>(new Set())
  // Latest dots for stable callbacks (memoized dots must not re-render on hover).
  const dotsRef = useRef<TurnDot[]>([])
  dotsRef.current = dots
  const focusRef = useRef<FocusState | null>(null)
  focusRef.current = focus
  // Whether the pointer works the rail; the active-marker follow must not
  // move the band under the hand.
  const pointerInsideRef = useRef(false)
  // Whether the dot band overflows its 60% clamp (drives the ▲/▼ paging
  // buttons).
  const [scrollable, setScrollable] = useState(false)
  // Scroll offset / viewport height of the band: the virtualization input and
  // the ▲/▼ visibility driver.
  const [scrollPos, setScrollPos] = useState<{ top: number; max: number; height: number }>({ top: 0, max: 0, height: 0 })
  // Dots revealed by the latest ▲/▼ click: key → stagger order + travel
  // direction. Drives a short staggered pop-in animation so the click has a
  // visible effect; cleared by a timer once the animation has played out.
  const [revealed, setRevealed] = useState<ReadonlyMap<string, { dir: 1 | -1; order: number }> | null>(null)
  const revealTimerRef = useRef<number | null>(null)

  const syncScroll = useCallback((): void => {
    const list = listRef.current
    if (list === null) return
    const max = Math.max(0, list.scrollHeight - list.clientHeight)
    const next = { top: list.scrollTop, max, height: list.clientHeight }
    setScrollPos((prev) => (
      prev.top === next.top && prev.max === next.max && prev.height === next.height ? prev : next
    ))
    // A user-driven scroll moves the dots under the cascade; close it rather
    // than leave the cards anchored to a dot that scrolled away.
    if (focusRef.current !== null) {
      setFocus(null)
      setCascadeTop(null)
    }
  }, [])

  // Page the band by one page of dots in the given direction, then mark the
  // dots the page just brought into view so they play a staggered pop-in
  // animation in the direction of travel (▼ → rise from below, ▲ → drop from
  // above) — the visual confirmation that the click revealed new dots.
  const pageBy = (dir: 1 | -1): void => {
    const list = listRef.current
    if (list === null) return
    const max = Math.max(0, list.scrollHeight - list.clientHeight)
    const target = clampScrollTop(list.scrollTop + dir * pageStep(DOT_SIZE, DOT_GAP, pageSize), max)
    if (target === list.scrollTop) return
    const before = dotWindow(dots.length, list.scrollTop, list.clientHeight, PITCH, BAND_PADDING, 0)
    list.scrollTop = target
    syncScroll()
    const after = dotWindow(dots.length, target, list.clientHeight, PITCH, BAND_PADDING, 0)
    const fresh: number[] = []
    for (let index = after.start; index <= after.end; index += 1) {
      if (index < before.start || index > before.end) fresh.push(index)
    }
    // Stagger radiates from the clicked triangle: paging down (▼) starts at
    // the bottom of the fresh batch, paging up (▲) at the top.
    if (dir === 1) fresh.reverse()
    const next = new Map<string, { dir: 1 | -1; order: number }>()
    fresh.forEach((index, order) => {
      const dot = dots[index]
      if (dot !== undefined) next.set(dot.key, { dir, order })
    })
    if (next.size === 0) return
    setRevealed(next)
    if (revealTimerRef.current !== null) window.clearTimeout(revealTimerRef.current)
    // Animation (320ms) + per-dot stagger (35ms each) + slack.
    revealTimerRef.current = window.setTimeout(() => setRevealed(null), 320 + next.size * 35 + 120)
  }

  const canPageUp = scrollable && scrollPos.top > 0
  const canPageDown = scrollable && scrollPos.top < scrollPos.max

  // Focus persists briefly after leaving the rail, so the mouse can reach the
  // clickable cascade cards; entering a card cancels the clear, leaving
  // everything re-arms it.
  const cancelClearFocus = (): void => {
    if (clearFocusTimerRef.current !== null) {
      window.clearTimeout(clearFocusTimerRef.current)
      clearFocusTimerRef.current = null
    }
  }
  const scheduleClearFocus = (): void => {
    cancelClearFocus()
    clearFocusTimerRef.current = window.setTimeout(() => {
      setFocus(null)
      setCascadeTop(null)
    }, 240)
  }

  // Follow the plugin settings from the settings scope (an align change
  // re-anchors the rail through the layout effect below; a page-size change
  // steps the ▲/▼ paging).
  useEffect(() => props.subscribeSettings(() => {
    setAlign(props.align())
    setPageSize(props.pageSize())
  }), [props])

  const showHint = (message: string): void => {
    setHint(message)
    if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current)
    hintTimerRef.current = window.setTimeout(() => setHint(null), 1800)
  }

  // Recompute the dot list from the projection + live window. Subscribed to
  // the projection push frames and the session's content only — session
  // switches are covered by `current` below (the effect re-runs on change),
  // so the session-list feed is not subscribed: it would re-run the full
  // recompute for unrelated list churn.
  useEffect(() => {
    if (!visible || current === undefined) {
      setDots([])
      lastDotsRef.current = []
      setLoadedKeys(new Set())
      loadedKeysRef.current = new Set()
      return
    }
    const sessionId = current
    const face = props.questionProjection(sessionId)
    const refresh = (): void => {
      const grouped = groupQuestionsByTurn(projectionEntries(face))
      const live = props.readQuestions(sessionId)
      const next = mergeLiveQuestions(grouped, live)
      const nextLoaded = new Set(live.map((question) => question.key))
      if (!sameSet(nextLoaded, loadedKeysRef.current)) {
        loadedKeysRef.current = nextLoaded
        setLoadedKeys(nextLoaded)
      }
      // Identical content (a streaming update that added no question): re-use
      // the previous array reference so React bails out of re-rendering the
      // strip — the common case during assistant streaming.
      if (sameDots(next, lastDotsRef.current)) {
        setDots(lastDotsRef.current)
        return
      }
      lastDotsRef.current = next
      setDots(next)
    }
    refresh()
    const unsubProjection = face?.subscribe(refresh) ?? (() => {})
    const unsubContent = props.subscribeContent(sessionId, refresh)
    return () => {
      unsubProjection()
      unsubContent()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, current, props])

  // Listen for jump-failure events and surface the hint.
  useEffect(() => {
    const onJumpFailed = (event: Event): void => {
      const code = (event as CustomEvent<JumpFailureCode>).detail
      showHint(props.t(FAILURE_HINTS[code] ?? 'jump.timeout'))
    }
    window.addEventListener('question-nav:jump-failed', onJumpFailed)
    return () => window.removeEventListener('question-nav:jump-failed', onJumpFailed)
  }, [props])

  // Follow the Chat view's liveness. DSH renders only the selected
  // `conversation.view` entry, so opening 轨迹 / 记忆 / any other conversation
  // tab unmounts the transcript while the scrollport stays behind. A rail of
  // question dots over a Trajectory or Memory tab has nothing to anchor to:
  // hide it with the transcript, and restore it when Chat comes back.
  useEffect(() => {
    if (!visible) {
      setChatActive(false)
      return
    }
    const sync = (active: boolean): void => {
      setChatActive((previous) => (previous === active ? previous : active))
      if (active) return
      // Drop transient hover output: it unmounts with the rail, so a held
      // cascade must not reappear when Chat returns.
      setFocus(null)
      setCascadeTop(null)
      setPlaced(false)
      pointerInsideRef.current = false
    }
    sync(isChatViewActive())
    return observeChatViewActive(sync)
  }, [visible])

  // Anchor the minimap to the conversation column: position it at the
  // configured edge of the conversation root and reserve a thin rail.
  //
  // A layout-correction loop keeps the rail pinned to the conversation even
  // when an outside panel (e.g. a browser-extension sidebar like Doubao) moves
  // or resizes the frame without resizing the browser window: `window resize`
  // never fires for in-page panels, and a ResizeObserver on the conversation
  // root alone misses remounts and the tail of the frame's grid-column
  // transition, which used to leave the rail drifting into the session list.
  // The loop runs while the layout is still moving, then parks itself after a
  // few stable frames; observers re-wake it on the next change.
  useLayoutEffect(() => {
    if (!visible || !chatActive) return
    let raf = 0
    let idle = 0
    let stopped = false
    let observer: ResizeObserver | null = null
    let mutations: MutationObserver | null = null
    const observed = { frame: null as Element | null, convRoot: null as Element | null }

    const applyLayout = (): boolean => {
      const convRoot = findConversationAnchor()
      if (convRoot === null) {
        // Not mounted yet (startup / view switch): stay hidden and park; the
        // mutation observer wakes us when the conversation lands.
        setPlaced(false)
        return false
      }
      const convRect = convRoot.getBoundingClientRect()
      const tooNarrow = convRect.width > 0 && convRect.width < MIN_CONVERSATION_WIDTH
      setNarrow((prev) => (prev === tooNarrow ? prev : tooNarrow))
      if (tooNarrow) {
        setPlaced(false)
        return false
      }
      const panel = panelRef.current
      if (panel === null) return true
      const frame = panel.closest('[data-shell-overlay]')?.parentElement ?? null
      // Never snap onto a transient box: keep correcting until the
      // conversation has a real footprint again.
      if (frame === null || convRect.height <= 0 || convRect.width <= 0) return true
      const frameRect = frame.getBoundingClientRect()
      // Keep observing the live nodes: the conversation root may remount
      // (e.g. after a panel-triggered reflow), which silently detaches an
      // earlier ResizeObserver target.
      if (observer !== null) {
        if (observed.frame !== frame) {
          observer.observe(frame, { box: 'border-box' })
          observed.frame = frame
        }
        if (observed.convRoot !== convRoot) {
          observer.observe(convRoot, { box: 'border-box' })
          observed.convRoot = convRoot
        }
      }
      const top = `${convRect.top - frameRect.top}px`
      const height = `${convRect.height}px`
      // Anchor to the configured edge: keep the other edge's inline style
      // cleared so the CSS class (left: auto on .railRight) owns it.
      if (align === 'right') {
        // Give back the conversation scrollbar's layout width so the 44px
        // rail never covers the bar: the WebKit path consumes 8px at the
        // column's right edge, which the rail would otherwise render on top
        // of, making the bar unclickable. ui-theme mirrors that width as
        // --dsh-scrollbar-width (the overlay composer seat offsets `right`
        // by the same variable); 8px fallback covers engines where the
        // variable is absent.
        const right = `calc(${frameRect.right - convRect.right}px + var(--dsh-scrollbar-width, 8px))`
        if (panel.style.top === top && panel.style.height === height
          && panel.style.right === right && panel.style.left === '') {
          return false
        }
        panel.style.top = top
        panel.style.height = height
        panel.style.right = right
        panel.style.left = ''
        setPlaced(true)
        return true
      }
      const left = `${convRect.left - frameRect.left}px`
      if (panel.style.top === top && panel.style.height === height
        && panel.style.left === left && panel.style.right === '') {
        return false
      }
      panel.style.top = top
      panel.style.height = height
      panel.style.left = left
      panel.style.right = ''
      setPlaced(true)
      return true
    }

    const loop = (): void => {
      if (stopped) return
      raf = 0
      idle = applyLayout() ? 0 : idle + 1
      if (idle < 3) raf = requestAnimationFrame(loop)
    }
    const wake = (): void => {
      if (stopped) return
      idle = 0
      if (raf === 0) raf = requestAnimationFrame(loop)
    }

    observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(wake)
    if (observer !== null) {
      const panel = panelRef.current
      const frame = panel?.closest('[data-shell-overlay]')?.parentElement ?? null
      const convRoot = findConversationAnchor()
      if (frame !== null) { observer.observe(frame, { box: 'border-box' }); observed.frame = frame }
      if (convRoot !== null) { observer.observe(convRoot, { box: 'border-box' }); observed.convRoot = convRoot }
    }

    // Initial alignment; the loop keeps correcting through layout transitions.
    // The conversation subtree mounts after the first frame (and remounts on
    // view switches): wake the layout on any child-list change while parked.
    if (typeof MutationObserver !== 'undefined') {
      mutations = new MutationObserver(() => {
        // Cheap guard: wake only while parked or after the anchor node was
        // replaced (a view remount). Streaming text changes stay ignored.
        if (!placedRef.current || findConversationAnchor() !== observed.convRoot) wake()
      })
      mutations.observe(document.body, { childList: true, subtree: true })
    }

    wake()
    window.addEventListener('resize', wake)
    return () => {
      stopped = true
      if (raf !== 0) cancelAnimationFrame(raf)
      observer?.disconnect()
      mutations?.disconnect()
      window.removeEventListener('resize', wake)
    }
  }, [visible, align, narrow, chatActive])

  // Detect band overflow: drives the ▲/▼ paging buttons. Re-checked when the
  // dots change and whenever the band itself resizes (the layout loop above
  // clamps it to the conversation height).
  useLayoutEffect(() => {
    const list = listRef.current
    if (list === null) return
    const check = (): void => {
      setScrollable(list.scrollHeight > list.clientHeight + 1)
      syncScroll()
    }
    check()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(check)
    observer.observe(list)
    return () => observer.disconnect()
  }, [dots, align, syncScroll])

  const keyToDot = useMemo(() => {
    const map = new Map<string, string>()
    for (const dot of dots) {
      for (const memberKey of dot.memberKeys) {
        if (!map.has(memberKey)) map.set(memberKey, dot.key)
      }
    }
    return map
  }, [dots])

  // Scroll-spy: mark the dot whose turn sits at the reader's position and
  // follow the conversation as it scrolls. The reading line is 35% down the
  // scrollport (see core/active-dot.ts). One hit test per animation frame
  // replaces the old per-row scan: the marker reads as "the question I am
  // looking at" without measuring every rendered row.
  useEffect(() => {
    if (!visible || !chatActive || dots.length === 0) {
      setCurrentKey(null)
      return
    }
    let raf = 0
    let disposed = false
    let observedFlow: Element | null = null

    const compute = (): void => {
      raf = 0
      const scrollport = document.querySelector<HTMLElement>('[data-conversation-scroll]')
      const flow = document.querySelector<HTMLElement>('[data-chat-flow]')
      // Trajectory view / chat not mounted: no marker.
      if (scrollport === null || flow === null) {
        setCurrentKey(null)
        return
      }
      // Content growth (streaming, paging) shifts rows without a scroll
      // event; re-observe the flow element across remounts.
      if (observer !== null && observedFlow !== flow) {
        observer.disconnect()
        observer.observe(flow)
        observedFlow = flow
      }
      const portRect = scrollport.getBoundingClientRect()
      if (portRect.height <= 0) return
      const x = portRect.left + portRect.width / 2
      const y = portRect.top + readingLineOffset(portRect.height)
      const stack = typeof document.elementsFromPoint === 'function'
        ? document.elementsFromPoint(x, y)
        : []
      // Walk from the reading line to the nearest question row above it: the
      // line usually sits on an assistant message, whose own key is not a dot.
      let row = stack.find((element) => element.closest('[data-chat-anchor-key]') !== null)?.closest<HTMLElement>('[data-chat-anchor-key]') ?? null
      let guard = 0
      while (row !== null && guard < 64) {
        const key = row.dataset.chatAnchorKey
        const dotKey = key === undefined ? undefined : keyToDot.get(key)
        if (dotKey !== undefined) {
          setCurrentKey((prev) => (prev === dotKey ? prev : dotKey))
          return
        }
        row = row.previousElementSibling as HTMLElement | null
        guard += 1
      }
      // Nothing above the line yet (still loading / reading above the first
      // question): keep the previous marker rather than flickering it off.
    }
    const schedule = (): void => {
      if (!disposed && raf === 0) raf = requestAnimationFrame(compute)
    }
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)

    compute()
    // Scroll events do not bubble; capturing at the document reaches the
    // conversation scrollport today and after any remount without tracking
    // the node. rAF-throttled, so hot scroll streams coalesce into one
    // measurement per frame.
    document.addEventListener('scroll', schedule, true)
    window.addEventListener('resize', schedule)
    return () => {
      disposed = true
      if (raf !== 0) cancelAnimationFrame(raf)
      observer?.disconnect()
      document.removeEventListener('scroll', schedule, true)
      window.removeEventListener('resize', schedule)
    }
  }, [visible, chatActive, dots, keyToDot])

  // Keep the active marker inside the band: when the reader's position leaves
  // the comfortable zone, scroll the band (never the transcript) to center
  // it. Suppressed while the pointer is on the rail so hover never moves the
  // dots under the hand.
  useEffect(() => {
    if (currentKey === null || !scrollable || pointerInsideRef.current) return
    const list = listRef.current
    if (list === null || list.clientHeight <= 0) return
    const index = dots.findIndex((dot) => dot.key === currentKey)
    if (index < 0) return
    if (dotInView(index, list.scrollTop, list.clientHeight, PITCH, BAND_PADDING, PITCH * 1.5)) return
    const top = BAND_PADDING + index * PITCH
    list.scrollTop = Math.max(0, Math.min(list.scrollHeight - list.clientHeight, top - list.clientHeight / 2))
  }, [currentKey, dots, scrollable])

  // Measure the cascade after each focus change and clamp it into the
  // viewport: a dot near the top or bottom edge must not push its cards
  // off-screen.
  useLayoutEffect(() => {
    if (focus === null) {
      setCascadeTop(null)
      return
    }
    const element = cascadeRef.current
    if (element === null) return
    const height = element.getBoundingClientRect().height
    if (height <= 0) return
    const desired = Math.max(8, Math.min(window.innerHeight - height - 8, focus.centerY - height / 2))
    setCascadeTop((prev) => (prev !== null && Math.abs(prev - desired) < 0.5 ? prev : desired))
  }, [focus])

  // Clear any pending timers on unmount.
  useEffect(() => () => {
    if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current)
    if (clearFocusTimerRef.current !== null) window.clearTimeout(clearFocusTimerRef.current)
    if (revealTimerRef.current !== null) window.clearTimeout(revealTimerRef.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onJump = (dot: TurnDot): void => {
    if (current === undefined) return
    setJumpingKey(dot.key)
    props.jump(current, dot.key, dot.turnSeq ?? undefined)
    window.setTimeout(() => setJumpingKey((k) => (k === dot.key ? null : k)), 600)
  }

  const openFocus = (dot: TurnDot, target: HTMLElement): void => {
    const index = dots.findIndex((d) => d.key === dot.key)
    if (index < 0) return
    cancelClearFocus()
    const r = target.getBoundingClientRect()
    // The cascade opens away from the rail: to the right of the dots on a
    // left-anchored rail, to the left on a right-anchored one.
    const horizontal = align === 'right'
      ? { right: window.innerWidth - r.left + 10 }
      : { left: r.right + 10 }
    const lo = Math.max(0, index - FOCUS_RADIUS)
    const hi = Math.min(dots.length - 1, index + FOCUS_RADIUS)
    const items: FocusWindowItem[] = []
    for (let i = lo; i <= hi; i++) {
      items.push({ dot: dots[i], distance: Math.abs(i - index) })
    }
    setFocus({ key: dot.key, items, centerY: r.top + r.height / 2, ...horizontal })
  }

  const onEnterDot = useCallback((index: number, element: HTMLElement): void => {
    const dot = dotsRef.current[index]
    if (dot !== undefined) openFocus(dot, element)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dots, align])

  const onClickDot = useCallback((index: number): void => {
    const dot = dotsRef.current[index]
    if (dot !== undefined) onJump(dot)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dots, current])

  const t = props.t
  const selectedIndex = focus === null ? -1 : dots.findIndex((d) => d.key === focus.key)

  // Virtualization: render the viewport slice, the hovered magnification
  // window, and a small overscan only.
  const pinned = useMemo(() => {
    if (selectedIndex < 0) return []
    const out: number[] = []
    const lo = Math.max(0, selectedIndex - FOCUS_RADIUS)
    const hi = Math.min(dots.length - 1, selectedIndex + FOCUS_RADIUS)
    for (let index = lo; index <= hi; index += 1) out.push(index)
    return out
  }, [selectedIndex, dots.length])

  const windowRange = useMemo(
    () => dotWindow(dots.length, scrollPos.top, scrollPos.height, PITCH, BAND_PADDING, OVERSCAN, pinned),
    [dots.length, scrollPos.top, scrollPos.height, pinned],
  )

  const visibleDots: { dot: TurnDot; index: number }[] = []
  for (let index = windowRange.start; index <= windowRange.end; index += 1) {
    const dot = dots[index]
    if (dot !== undefined) visibleDots.push({ dot, index })
  }

  // Every hook above runs unconditionally; only the output is conditional.
  if (!visible || narrow || !chatActive) return null

  return (
    <div
      ref={panelRef}
      className={[
        styles.rail,
        align === 'right' ? styles.railRight : '',
        placed ? '' : styles.railPending,
      ].filter(Boolean).join(' ')}
      data-question-nav="rail"
      onPointerEnter={() => { pointerInsideRef.current = true }}
      onPointerLeave={() => { pointerInsideRef.current = false }}
    >
      <div className={styles.queue}>
        {dots.length === 0 ? (
          <div className={styles.empty}>{t('strip.empty')}</div>
        ) : (
          <>
            <span className={styles.count}>{dots.length}</span>
            {scrollable ? (
              <button
                type="button"
                className={`${styles.navBtn} ${styles.navUp}`}
                aria-label={t('strip.up')}
                style={{ visibility: canPageUp ? 'visible' : 'hidden' }}
                onMouseEnter={cancelClearFocus}
                onMouseLeave={scheduleClearFocus}
                onClick={() => pageBy(-1)}
              />
            ) : null}
            <div
              ref={listRef}
              className={styles.list}
              onScroll={syncScroll}
              onMouseLeave={scheduleClearFocus}
            >
              <div
                className={styles.dots}
                style={{ height: dots.length === 0 ? 0 : dots.length * PITCH - DOT_GAP }}
              >
                {visibleDots.map(({ dot, index }) => {
                  const tier = selectedIndex < 0 ? null : focusTier(index - selectedIndex)
                  const scale = jumpingKey === dot.key ? 1.6 : tier !== null ? focusScale(tier) : 1
                  const reveal = revealed?.get(dot.key)
                  return (
                    <DotView
                      key={dot.key}
                      index={index}
                      top={index * PITCH}
                      scale={scale}
                      focused={focus !== null && focus.key === dot.key}
                      current={currentKey === dot.key}
                      jumping={jumpingKey === dot.key}
                      loaded={dot.memberKeys.some((key) => loadedKeys.has(key))}
                      revealDir={reveal === undefined ? null : reveal.dir}
                      revealOrder={reveal === undefined ? 0 : reveal.order}
                      label={dot.texts[0] ?? ''}
                      onEnter={onEnterDot}
                      onClick={onClickDot}
                    />
                  )
                })}
              </div>
            </div>
            {scrollable ? (
              <button
                type="button"
                className={`${styles.navBtn} ${styles.navDown}`}
                aria-label={t('strip.down')}
                style={{ visibility: canPageDown ? 'visible' : 'hidden' }}
                onMouseEnter={cancelClearFocus}
                onMouseLeave={scheduleClearFocus}
                onClick={() => pageBy(1)}
              />
            ) : null}
          </>
        )}
      </div>
      {hint !== null
        ? createPortal(
            <div
              className={styles.hint}
              style={align === 'right' ? { right: 60, top: 20 } : { left: 60, top: 20 }}
            >
              {hint}
            </div>,
            document.body,
          )
        : null}
      {focus !== null
        ? createPortal(
            /* The vertical cascade: one crisp card per window dot, stacked
               non-overlapping, vertically centered on the selected dot and
               clamped into the viewport. Hovering the cascade keeps it alive
               (the rail only re-arms its clear once the mouse leaves both). */
            <div
              ref={cascadeRef}
              className={align === 'right' ? `${styles.cascade} ${styles.cascadeRight}` : styles.cascade}
              style={{
                ...(focus.left === undefined ? {} : { left: focus.left }),
                ...(focus.right === undefined ? {} : { right: focus.right }),
                top: cascadeTop ?? focus.centerY,
                transform: cascadeTop === null ? 'translateY(-50%)' : undefined,
              }}
              onMouseEnter={cancelClearFocus}
              onMouseLeave={scheduleClearFocus}
            >
              {focus.items.map((item) => {
                const metrics = focusCardMetrics(item.distance)
                if (metrics === null) return null
                const isSelected = item.distance === 0
                // Cascade cards join their dot's texts into one clamped line;
                // the selected card keeps every line. Every card shows the
                // question's sent time, and clicking any card jumps to its
                // question exactly like clicking the dot.
                const text = item.dot.texts.join(' · ')
                const cls = isSelected
                  ? `${styles.card} ${styles.cardSelected}${align === 'right' ? ` ${styles.cardSelectedRight}` : ''}`
                  : styles.card
                return (
                  <div
                    key={item.dot.key}
                    className={cls}
                    role="button"
                    tabIndex={0}
                    style={{ width: metrics.widthPx }}
                    onFocus={cancelClearFocus}
                    onClick={() => onJump(item.dot)}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter' && event.key !== ' ') return
                      event.preventDefault()
                      onJump(item.dot)
                    }}
                  >
                    {isSelected && item.dot.turn !== null ? (
                      <div className={styles.cardTitle}>Turn {item.dot.turn}</div>
                    ) : null}
                    <div
                      className={isSelected ? styles.cardBody : styles.cardClamp}
                      style={
                        isSelected
                          ? undefined
                          : ({ WebkitLineClamp: metrics.maxLines, fontSize: metrics.fontSize } as React.CSSProperties)
                      }
                    >
                      {isSelected
                        ? item.dot.texts.map((line, lineIndex) => (
                            <div key={lineIndex} className={styles.cardLine}>{line}</div>
                          ))
                        : text}
                    </div>
                    <div className={styles.cardTime}>{formatQuestionTime(item.dot.time, Date.now())}</div>
                  </div>
                )
              })}
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}
