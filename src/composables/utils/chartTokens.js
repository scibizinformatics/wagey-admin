/**
 * Reads design-system tokens for a canvas renderer.
 *
 * ECharts paints to <canvas>, which cannot resolve CSS custom properties, so a
 * chart's colours have to be read out of the DOM before its option is built.
 * That is why these values used to be pasted hex constants with a "keep them in
 * step with dashboard.scss" comment: two copies of every colour, one of which
 * was always one release behind. Reading the token instead means the light and
 * dark blocks in `css/dashboard.scss` are the only place a chart colour is
 * defined.
 *
 * `getComputedStyle` returns the *substituted* value for a custom property, and
 * the dark block lives on `body.body--dark`, so one read returns whichever theme
 * is active — no branching on the mode here.
 *
 * The caller has to make its computed option depend on the theme
 * (`$q.dark.isActive`), or the chart keeps the colours it was first built with.
 *
 * An unreadable token yields `''` rather than a guessed colour: ECharts then
 * falls back to its own default, which is visible but wrong, where an invented
 * value would be invisible and impossible to explain.
 *
 * @param {Record<string, string>} tokens map of local name → custom property
 * @returns {Record<string, string>} the resolved value for each name
 */
export function readChartTokens(tokens) {
  const resolved = {}
  if (typeof document === 'undefined') return resolved

  const style = getComputedStyle(document.body)
  for (const [name, token] of Object.entries(tokens)) {
    resolved[name] = style.getPropertyValue(token).trim()
  }
  return resolved
}
