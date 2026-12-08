/**
 * The built-in (official) turn navigator that DSH renders on the right edge of
 * the conversation column. It has no host toggle, so the plugin hides it with
 * a style element when the user asks for a single rail. Kept in `core` so the
 * Host schema, the browser settings form, and the DOM helper share one field
 * name and default.
 *
 * @module dsh-question-nav/core/native-nav
 */

/** Settings field that hides DSH's own turn navigator. */
export const HIDE_NATIVE_FIELD = 'hideNativeNav'

/** Default: hide the official rail, because this plugin draws its own. */
export const DEFAULT_HIDE_NATIVE = true
