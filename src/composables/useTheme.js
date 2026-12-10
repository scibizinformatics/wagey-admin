/**
 * Light / dark theme state for the whole app.
 *
 * Quasar owns the switch. `Dark.set(true)` puts `body--dark` on <body>, and that
 * single class is what flips every built-in widget — menus, dialogs, pickers,
 * tables, skeletons, tooltips, checkboxes — as well as the token block in
 * `css/dashboard.scss`. Hand-rolling the mode would mean re-styling ~30 Quasar
 * components and re-deriving Quasar's dark palette from scratch, and it would
 * drift the first time the framework ships a new widget.
 *
 * Why a module-level singleton rather than a Pinia store or a ref per caller:
 * the two things that need the state are never mounted at the same time.
 * `boot/theme.js` runs before the app exists, and the header toggle lives inside
 * MainLayout. A store would need pinia to be installed first (it is, but the
 * ordering is another thing to get wrong), and a per-caller ref would give each
 * caller its own answer. One module, one state, no ordering coupling.
 *
 * Persistence is per browser, not per user: there is no theme endpoint, so a
 * saved choice can only live in localStorage. The key is absent until someone
 * actually touches the toggle, and an absent key is a real third state — it
 * means "follow the OS", not "light". That distinction is why the stored value
 * is `light` | `dark` | `auto` rather than a boolean: a reader who has never
 * chosen gets whatever their OS says, including a live switch when the OS flips
 * at sunset, which is what `Dark`'s `'auto'` mode carries.
 *
 * The two pieces outside the DOM tree that also have to follow are the
 * `<meta name="theme-color">` a mobile browser paints its chrome with, and
 * `color-scheme`, which is what makes native scrollbars, date inputs and
 * autofill agree with the page instead of staying white. Neither is Quasar's
 * job, so a watcher re-syncs them whenever the active mode changes — including
 * when `'auto'` follows the OS on its own.
 */
import { computed, watch } from 'vue'
import { Dark } from 'quasar'
import { readStoredJson, writeStored } from 'src/composables/utils/storage'

export const THEME_KEY = 'wagey_theme'
export const THEME_MODES = ['light', 'dark', 'auto']

// The two page canvases, kept in step with css/dashboard.scss by being the only
// place outside it that names a background. Used for the mobile chrome bar and
// for the pre-boot paint hint in index.html, which cannot read the tokens.
const THEME_CHROME = { light: '#f4f6f9', dark: '#080c12' }

/**
 * Coerce anything into a mode this app understands. An unknown value from an
 * older build, a hand-edited DevTools entry or a half-written key is treated as
 * "never chosen" rather than allowed through as a colour name.
 *
 * @param {unknown} value
 * @returns {'light'|'dark'|'auto'}
 */
export function normaliseThemeMode(value) {
  return THEME_MODES.includes(value) ? value : 'auto'
}

/**
 * The saved choice, or `null` when the reader has never touched the toggle.
 *
 * `null` and `'auto'` are deliberately different answers here: `null` means the
 * key has never been written, `'auto'` means the reader cleared their choice.
 * Both currently resolve to the same behaviour, but only one of them should be
 * written back on boot.
 *
 * @returns {'light'|'dark'|'auto'|null}
 */
export function storedThemeMode() {
  // Stored as JSON so `readStoredJson` can read it back; `writeStored` only
  // stringifies its argument, hence the `JSON.stringify` at the call site.
  const value = readStoredJson(THEME_KEY, null)
  return THEME_MODES.includes(value) ? value : null
}

/**
 * @param {'light'|'dark'|'auto'|null} mode
 */
function persistThemeMode(mode) {
  writeStored(THEME_KEY, mode ? JSON.stringify(mode) : null)
}

/**
 * Push a mode into Quasar and re-sync the browser chrome around it.
 *
 * @param {'light'|'dark'|'auto'} mode
 * @returns {'light'|'dark'|'auto'} the normalised mode that was applied
 */
export function applyThemeMode(mode) {
  const next = normaliseThemeMode(mode)
  Dark.set(next === 'auto' ? 'auto' : next === 'dark')
  syncThemeChrome(Dark.isActive)
  return next
}

/**
 * @param {boolean} isDark
 */
function syncThemeChrome(isDark) {
  if (typeof document === 'undefined') return
  const root = document.documentElement

  // Native controls, scrollbars and autofill read this, not our tokens.
  root.style.colorScheme = isDark ? 'dark' : 'light'

  // Painted behind <body>, so the blank moment before mount and any overscroll
  // bounce are the page's colour rather than white. Cleared rather than set to
  // the light value so the stylesheet owns the light canvas.
  root.style.backgroundColor = isDark ? THEME_CHROME.dark : ''

  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) {
    meta.setAttribute('content', isDark ? THEME_CHROME.dark : THEME_CHROME.light)
  }
}

/**
 * Boot-time setup. Called once from `boot/theme.js`, which is first in the boot
 * array so the class lands before the app mounts and no page renders light and
 * then flips.
 */
export function initTheme() {
  applyThemeMode(storedThemeMode() ?? 'auto')

  // `'auto'` is live: Quasar re-evaluates it when the OS preference changes, so
  // the browser chrome has to follow that too, not only explicit sets.
  watch(
    () => Dark.isActive,
    (isDark) => syncThemeChrome(isDark),
  )

  // A second tab changing the theme must not leave this one half-inverted:
  // localStorage is shared between tabs, the `body--dark` class is not.
  window.addEventListener('storage', (event) => {
    if (event.key !== THEME_KEY) return
    applyThemeMode(storedThemeMode() ?? 'auto')
  })
}

/**
 * @returns {{
 *   isDark: import('vue').ComputedRef<boolean>,
 *   mode: import('vue').ComputedRef<'light'|'dark'|'auto'>,
 *   setTheme: (mode: 'light'|'dark'|'auto') => void,
 *   toggleTheme: () => void,
 *   setThemeChrome: () => void,
 * }}
 */
export function useTheme() {
  return {
    isDark: computed(() => Dark.isActive),
    // `Dark.mode` is `true` / `false` / `'auto'`, so it is normalised back into
    // the vocabulary the rest of this module speaks.
    mode: computed(() => {
      if (Dark.mode === 'auto') return 'auto'
      return Dark.isActive ? 'dark' : 'light'
    }),
    setTheme(mode) {
      const next = applyThemeMode(mode)
      persistThemeMode(next)
    },
    toggleTheme() {
      const next = Dark.isActive ? 'light' : 'dark'
      applyThemeMode(next)
      persistThemeMode(next)
    },
    // For anything that paints outside the DOM tree and has to re-read the
    // tokens after a change (the ECharts canvases cannot read CSS at all).
    setThemeChrome() {
      syncThemeChrome(Dark.isActive)
    },
  }
}
