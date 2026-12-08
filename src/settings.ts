/**
 * Host-side durable settings for the question-nav plugin, registered into the
 * DSH profile by the Loader from the plugin's `Config` export. Two fields:
 * which edge of the conversation column the rail anchors to (`align`) and how
 * many hidden dots one ▲/▼ paging-button click reveals (`pageSize`). The
 * browser half reads the same namespace through the plugin's config form
 * (`ctx.configForms.get`) and routes the user's choice back through `form.set`.
 *
 * @module dsh-question-nav/settings
 */

import z from '@deepseek-ai/schemastery'
import {
  ALIGN_FIELD, ALIGN_OPTIONS, DEFAULT_ALIGN,
  type AlignPreference,
} from './core/align.ts'
import {
  DEFAULT_PAGE_SIZE, PAGE_SIZE_FIELD, PAGE_SIZE_OPTIONS,
  type PageSize,
} from './core/page-size.ts'
import {
  DEFAULT_HIDE_NATIVE, HIDE_NATIVE_FIELD,
} from './core/native-nav.ts'

/** Durable settings section shared by the Host schema and the browser form. */
export interface QuestionNavSettings {
  /** Anchor edge of the rail. */
  align: AlignPreference
  /** Dots revealed per ▲/▼ paging-button click. */
  pageSize: PageSize
  /** Hide DSH's own turn navigator so only this plugin's rail shows. */
  hideNativeNav: boolean
}

/** The plugin's `Config` schema: the Loader derives the profile entry (and the
 * settings page) from it; the entry id is the plugin's cordis name. */
export const QuestionNavSettingsSchema = z.object({
  // `.volatile()` is what lets the browser settings form mutate the field
  // live: the settings Host rejects writes to a plugin entry with no volatile
  // fields ("Plugin entry ... has no volatile fields"). Both fields apply
  // without remounting the rail, so both are volatile.
  [ALIGN_FIELD]: z.union([...ALIGN_OPTIONS]).default(DEFAULT_ALIGN).volatile(),
  [PAGE_SIZE_FIELD]: z.union([...PAGE_SIZE_OPTIONS]).default(DEFAULT_PAGE_SIZE).volatile(),
  [HIDE_NATIVE_FIELD]: z.boolean().default(DEFAULT_HIDE_NATIVE).volatile(),
})
