/**
 * Turning a CTO transaction's `reason` into something a person can read.
 *
 * The backend writes some reasons as a Python repr rather than a sentence:
 *
 *   [CTO-CUTOFF:197] cutoff = balance cleared for next cutoff
 *   {'earned': '0.00', 'used': '0.00', 'reset': true, 'ledger': '0.00'}
 *
 * Printed verbatim that is a wall of quotes and braces in a table cell. This
 * module splits it into three pieces — a reference tag, a sentence, and the
 * figures — without `eval` and without guessing at anything it does not
 * recognise. A reason that is already prose is returned untouched, so this can
 * run over every row rather than only the cutoff-generated ones.
 *
 * Deliberately free of app imports so it can be exercised on its own; turning a
 * fact's value into `0.00h` is `ctoTransactions.js`'s job, since that is where
 * the app's hour formatter lives.
 */

const HOUR_KEYS = new Set([
  'earned',
  'used',
  'ledger',
  'balance',
  'remaining',
  'amount',
  'balance_before',
  'balance_after',
])

function textOf(value) {
  if (value === null || value === undefined) return ''
  return String(value).trim()
}

function capitalise(word) {
  if (!word) return ''
  return word.charAt(0).toUpperCase() + word.slice(1)
}

/** `CTO-CUTOFF` + `197` -> `CTO cutoff #197`. */
function tagLabel(key, value) {
  const words = textOf(key)
    .split(/[-_\s]+/)
    .filter(Boolean)

  const name = words
    .map((word, index) => {
      // Keep short all-caps words as acronyms (`CTO`), sentence-case the rest.
      if (word.length <= 3 && word === word.toUpperCase()) return word
      return index === 0 ? capitalise(word) : word.toLowerCase()
    })
    .join(' ')

  const reference = textOf(value)
  return /^\d+$/.test(reference) ? `${name} #${reference}` : `${name} ${reference}`
}

/** `balance_before` -> `Balance before`. */
function labelOf(key) {
  return textOf(key)
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((word, index) => (index === 0 ? capitalise(word) : word.toLowerCase()))
    .join(' ')
}

function kindOf(key, value) {
  if (typeof value === 'boolean') return 'boolean'
  if (HOUR_KEYS.has(textOf(key).toLowerCase())) return 'hours'
  return 'text'
}

/**
 * A Python dict repr into JSON text.
 *
 * Python and JSON agree on numbers, arrays and double-quoted strings, and
 * disagree on exactly the things this payload uses: single-quoted strings and
 * the bare words `True` / `False` / `None`. A scanner rather than a regex,
 * because a global replace would also rewrite those words when they appear
 * inside a string value.
 */
function toJsonLiteral(source) {
  let out = ''
  let i = 0

  while (i < source.length) {
    const char = source[i]

    if (char === "'") {
      out += '"'
      i += 1
      while (i < source.length) {
        const current = source[i]

        if (current === '\\') {
          const next = source[i + 1]
          out += next === "'" ? "'" : current + (next ?? '')
          i += next === undefined ? 1 : 2
          continue
        }

        if (current === '"') {
          out += '\\"'
          i += 1
          continue
        }

        if (current === "'") {
          out += '"'
          i += 1
          break
        }

        out += current
        i += 1
      }
      continue
    }

    if (char === '"') {
      out += char
      i += 1
      while (i < source.length) {
        const current = source[i]
        out += current
        i += 1
        if (current === '\\') {
          if (i < source.length) {
            out += source[i]
            i += 1
          }
          continue
        }
        if (current === '"') break
      }
      continue
    }

    if (/[A-Za-z_]/.test(char)) {
      let end = i
      while (end < source.length && /[A-Za-z0-9_]/.test(source[end])) end += 1
      const word = source.slice(i, end)
      out +=
        word === 'True' ? 'true' : word === 'False' ? 'false' : word === 'None' ? 'null' : word
      i = end
      continue
    }

    out += char
    i += 1
  }

  return out
}

/** The trailing `{...}` as an object, or `null` when it is not one. */
function parseLiteralObject(source) {
  const text = source.trim()
  if (!text.startsWith('{') || !text.endsWith('}')) return null

  try {
    const parsed = JSON.parse(toJsonLiteral(text))
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

/**
 * The dict as ordered facts. Payload order is kept: the backend chose it, and
 * re-ordering by a hard-coded key list would drop any key a future version adds.
 */
function factsOf(object) {
  return Object.entries(object).map(([key, value]) => ({
    key,
    label: labelOf(key),
    kind: kindOf(key, value),
    value,
  }))
}

/**
 * The prose half, tidied. The backend writes `cutoff = balance cleared…`, which
 * is an assignment rather than a sentence; the tag already names the subject, so
 * the first `=` becomes a colon and a terminal period is added.
 */
function tidySentence(value) {
  const text = value.trim()
  if (!text) return ''
  const sentence = capitalise(text.replace(/\s*=\s*/, ': '))
  return /[.!?]$/.test(sentence) ? sentence : `${sentence}.`
}

export function describeCtoReason(value) {
  const raw = textOf(value)
  if (!raw) return { tag: '', text: '', facts: [] }

  let rest = raw
  let tag = ''

  // The tag is a prefix; a bracket further into the prose belongs to the prose.
  const tagMatch = rest.match(/^\[([^\]:]+):([^\]]+)\]\s*/)
  if (tagMatch) {
    tag = tagLabel(tagMatch[1], tagMatch[2])
    rest = rest.slice(tagMatch[0].length).trim()
  }

  let facts = []
  let parsedObject = null

  // `lastIndexOf` rather than a greedy match: the dict is the last brace-delimited
  // tail, and a reason whose prose happens to contain a `{` should not drag that
  // into the parse.
  const openBrace = rest.lastIndexOf('{')
  if (openBrace !== -1 && rest.trimEnd().endsWith('}')) {
    parsedObject = parseLiteralObject(rest.slice(openBrace))
    if (parsedObject) {
      facts = factsOf(parsedObject)
      rest = rest.slice(0, openBrace).trim()
    }
  }

  // Nothing structured here: a plain sentence is already the right display, and
  // a half-stripped one would not be.
  if (!tag && !parsedObject) {
    return { tag: '', text: raw, facts: [] }
  }

  // A tag with an unreadable brace tail keeps that tail rather than dropping it.
  const hasUnparsedObject = !parsedObject && rest.includes('{')

  return {
    tag,
    text: hasUnparsedObject ? rest : tidySentence(rest),
    facts,
  }
}
