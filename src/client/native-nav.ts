/**
 * Hide/show DSH's own turn navigator. The official rail has no host toggle and
 * renders a `<nav aria-label="…">` whose label is localized; the style element
 * matches every shipped locale label so the rule survives a language change.
 *
 * The style element is global and idempotent: enabling twice keeps one node,
 * disabling removes it. It is not React state — the navigator is host DOM that
 * this plugin must not remount.
 *
 * @module dsh-question-nav/client/native-nav
 */

/** Locale labels of `chat.turnNavigation.label` shipped by ui-chat. */
export const NATIVE_NAV_LABELS = [
  '轮次导航',
  'Turn navigation',
  'ターン移動',
  'Navegación por turnos',
  'Navigation entre les tours',
  'Rundennavigation',
  'Навигация по ходам',
  'Navegação entre turnos',
] as const

/** Stable id of the injected style element. */
export const NATIVE_NAV_STYLE_ID = 'dsh-question-nav-hide-native'

/** Selector list that matches the official rail in every locale. */
export function nativeNavSelector(): string {
  return NATIVE_NAV_LABELS
    .map((label) => `nav[aria-label=${JSON.stringify(label)}]`)
    .join(',\n')
}

/**
 * Apply the built-in-navigator visibility preference.
 * @param hidden - true injects the hiding rule; false removes it.
 */
export function applyNativeNavHidden(hidden: boolean): void {
  if (typeof document === 'undefined') return
  const existing = document.getElementById(NATIVE_NAV_STYLE_ID)
  if (!hidden) {
    existing?.remove()
    return
  }
  if (existing !== null) return
  const style = document.createElement('style')
  style.id = NATIVE_NAV_STYLE_ID
  style.textContent = `${nativeNavSelector()} {\n  display: none !important;\n}\n`
  document.head.appendChild(style)
}
