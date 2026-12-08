/**
 * Fixed-pitch virtualization math for the question-nav dot band. The band is
 * a scroll container of uniformly spaced dots, so the rendered slice is pure
 * arithmetic: no measurement per dot, no ResizeObserver on every row.
 *
 * Pure (no React, no DOM) so the windowing rules stay unit-testable.
 *
 * @module dsh-question-nav/core/virtual
 */

/** One inclusive index window into the dot list. */
export interface DotWindow {
  /** First rendered index (inclusive); `0` for an empty list. */
  start: number
  /** Last rendered index (inclusive); `-1` for an empty list. */
  end: number
}

/**
 * The slice of dots a band viewport shows, plus an overscan margin and any
 * pinned indices (the hovered dot's magnification window, or the current
 * read-position marker) so a focused dot never unmounts mid-interaction.
 *
 * @param count - total dots.
 * @param scrollTop - band scroll offset.
 * @param viewport - band viewport height (`0` before the first measurement).
 * @param pitch - fixed distance between neighbouring dot tops.
 * @param padTop - content padding above the first dot.
 * @param overscan - extra dots rendered on each side.
 * @param pinned - indices that must stay mounted regardless of the viewport.
 * @returns the inclusive render window.
 */
export function dotWindow(
  count: number,
  scrollTop: number,
  viewport: number,
  pitch: number,
  padTop: number,
  overscan: number,
  pinned: readonly number[] = [],
): DotWindow {
  if (count <= 0) return { start: 0, end: -1 }
  // Before the band is measured render a bounded first slice (the band is
  // always at scrollTop 0 on mount): enough dots to cover a tall band without
  // mounting a 500-dot first frame that the layout effect would immediately
  // replace.
  if (viewport <= 0) return { start: 0, end: Math.min(count - 1, 48) }
  const first = Math.floor((scrollTop - padTop) / pitch) - overscan
  const last = Math.ceil((scrollTop + viewport - padTop) / pitch) + overscan
  let start = Math.max(0, Math.min(count - 1, first))
  let end = Math.max(0, Math.min(count - 1, last))
  for (const index of pinned) {
    if (index < 0 || index >= count) continue
    if (index < start) start = index
    if (index > end) end = index
  }
  if (start > end) return { start: 0, end: -1 }
  return { start, end }
}

/**
 * Whether a dot sits fully inside the band's comfortable zone — used by the
 * active-marker follow so it only scrolls when the marker reaches an edge.
 *
 * @param index - dot index.
 * @param scrollTop - band scroll offset.
 * @param viewport - band viewport height.
 * @param pitch - fixed distance between neighbouring dot tops.
 * @param padTop - content padding above the first dot.
 * @param margin - comfortable margin in pixels kept at each end.
 * @returns true when the dot is inside `[scrollTop + margin, scrollTop + viewport - margin]`.
 */
export function dotInView(
  index: number,
  scrollTop: number,
  viewport: number,
  pitch: number,
  padTop: number,
  margin: number,
): boolean {
  if (viewport <= 0) return true
  const top = padTop + index * pitch
  const bottom = top + pitch
  return top >= scrollTop + margin && bottom <= scrollTop + viewport - margin
}
