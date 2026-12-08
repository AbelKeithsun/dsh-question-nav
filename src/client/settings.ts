/**
 * Browser mirror of the `question-nav` settings namespace: reads the rail
 * anchor edge and the ▲/▼ page size from the plugin's config form
 * (`ctx.configForms.get(NS)`) and routes the user's choices back through
 * `form.set`. The namespace itself is registered by the host half
 * (src/settings.ts).
 *
 * The settings surface is optional and may apply after this plugin, so the
 * controller starts unbound and degrades to the defaults until {@link attach}
 * binds the form (called from a fiber that injects `configForms`). The
 * plugin keeps working everywhere it already did.
 *
 * @module dsh-question-nav/client/settings
 */

import type { ConfigForm, ConfigFormSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client'
import {
  ALIGN_FIELD, ALIGN_OPTIONS, DEFAULT_ALIGN,
  type AlignPreference,
} from '../core/align.ts'
import {
  DEFAULT_PAGE_SIZE, PAGE_SIZE_FIELD, PAGE_SIZE_OPTIONS,
  type PageSize,
} from '../core/page-size.ts'
import {
  DEFAULT_HIDE_NATIVE, HIDE_NATIVE_FIELD,
} from '../core/native-nav.ts'

/** Narrow a raw section value to the anchor field. */
function isAlignPreference(value: unknown): value is AlignPreference {
  return ALIGN_OPTIONS.some((option) => option === value)
}

/** Narrow a raw section value to the page-size field. */
function isPageSize(value: unknown): value is PageSize {
  return (PAGE_SIZE_OPTIONS as readonly unknown[]).includes(value)
}

/** The minimal face of the settings scope service this controller needs.
 * Structural (a {@link ConfigForm} over the plugin's namespace section) so the
 * controller stays decoupled from the full service and is unit-testable with a
 * stub form. */
export type SettingsScopeBinderLike = ConfigForm<QuestionNavSection>

/** Durable settings section this plugin reads and writes. */
export interface QuestionNavSection {
  align?: unknown
  pageSize?: unknown
  hideNativeNav?: unknown
}

/** Snapshot consumed by the strip and the settings rows. */
export interface QuestionNavSettingsState {
  /** Last accepted anchor edge (default while the scope is absent/loading). */
  align: AlignPreference
  /** Last accepted page size (default while the scope is absent/loading). */
  pageSize: PageSize
  /** Whether to hide DSH's own turn navigator. */
  hideNativeNav: boolean
  /** Whether the user layer overrides the composition default. */
  overridden: boolean
}

/** Reactive handle over the plugin's durable settings section. */
export class QuestionNavSettingsController {
  private scope: ConfigForm<QuestionNavSection> | undefined
  private readonly listeners = new Set<() => void>()
  private unsubscribe: () => void = () => {}
  private state: QuestionNavSettingsState = {
    align: DEFAULT_ALIGN,
    pageSize: DEFAULT_PAGE_SIZE,
    hideNativeNav: DEFAULT_HIDE_NATIVE,
    overridden: false,
  }

  /**
   * Bind the namespace form once the settings surface is present. Called
   * from a fiber that injects `configForms`, so the form subscription
   * lives on that fiber and is released with it. A no-op after the first
   * bind.
   * @param binder - the plugin's config form over its namespace section.
   */
  attach(binder: SettingsScopeBinderLike): void {
    if (this.scope !== undefined) return
    this.scope = binder
    this.state = this.derive(this.scope.getSnapshot())
    this.unsubscribe = this.scope.subscribe(() => {
      if (this.scope === undefined) return
      const next = this.derive(this.scope.getSnapshot())
      if (next.align === this.state.align && next.pageSize === this.state.pageSize
        && next.hideNativeNav === this.state.hideNativeNav
        && next.overridden === this.state.overridden) return
      this.state = next
      for (const listener of this.listeners) listener()
    })
  }

  private derive(snapshot: ConfigFormSnapshot<QuestionNavSection>): QuestionNavSettingsState {
    const user = snapshot.user as QuestionNavSection | undefined
    return {
      align: snapshot.status === 'ready' && isAlignPreference(snapshot.value?.align)
        ? snapshot.value.align
        : DEFAULT_ALIGN,
      pageSize: snapshot.status === 'ready' && isPageSize(snapshot.value?.pageSize)
        ? snapshot.value.pageSize
        : DEFAULT_PAGE_SIZE,
      hideNativeNav: snapshot.status === 'ready' && typeof snapshot.value?.hideNativeNav === 'boolean'
        ? snapshot.value.hideNativeNav
        : DEFAULT_HIDE_NATIVE,
      overridden: user !== undefined
        && (user.align !== undefined || user.pageSize !== undefined || user.hideNativeNav !== undefined),
    }
  }

  /** Release the scope subscription (bound on the settings fiber's lifecycle). */
  dispose(): void {
    this.unsubscribe()
    this.listeners.clear()
  }

  /** @returns the current state (stable reference until the next change). */
  getSnapshot(): QuestionNavSettingsState {
    return this.state
  }

  /** Observe state replacements; returns the disposer. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** Route the user's anchor-edge choice to the Host document. */
  setAlign(align: AlignPreference): void {
    if (this.scope === undefined) return
    void this.scope.set(ALIGN_FIELD, align)
  }

  /** Route the user's page-size choice to the Host document. */
  setPageSize(pageSize: PageSize): void {
    if (this.scope === undefined) return
    void this.scope.set(PAGE_SIZE_FIELD, pageSize)
  }

  /** Route the built-in-navigator visibility choice to the Host document. */
  setHideNativeNav(hidden: boolean): void {
    if (this.scope === undefined) return
    void this.scope.set(HIDE_NATIVE_FIELD, hidden)
  }
}
