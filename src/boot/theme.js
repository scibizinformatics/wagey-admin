/**
 * Applies the saved light/dark choice before the app mounts.
 *
 * Registered first in `quasar.config.js`'s boot array on purpose: Quasar's boot
 * files run before `app.mount()`, so the `body--dark` class is on <body> for the
 * first frame the shell renders. Moved later in the list and the shell paints
 * light, then flips — a visible flash on every reload of a dark session.
 *
 * All the logic lives in `composables/useTheme.js`, which the header toggle also
 * uses; this file is only the place Quasar will call.
 */
import { initTheme } from 'src/composables/useTheme'

export default () => {
  initTheme()
}
