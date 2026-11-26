/**
 * The fetch half of an audit source, shared by every source on the page.
 *
 * `useAssignmentHistory.js` and `useContractHistory.js` differ only in which URL
 * they call and what they call the thing being listed. Everything that made the
 * first one non-trivial — walking the server's pages instead of trusting one,
 * narrowing a company-wide answer against the local roster, refusing to let a
 * slow response overwrite a newer one — is identical, and was going to be copied
 * verbatim otherwise. That is how two endpoints drift apart quietly: the copy is
 * correct on the day it is made and nobody revisits it.
 *
 * The row *shape* is not here. That is the source's own normaliser
 * (`utils/assignmentHistory.js`), because the two sources answer the same six
 * fields today but are not contractually obliged to, and a future contract
 * payload should not have to fight a shared reader to say so.
 *
 * ── Why the whole set is fetched, not one server page at a time ───────────────
 * The page sorts and filters over the complete result set and slices a page out
 * of that itself. Sorting or searching a single server page would only ever
 * reorder the rows already on screen, which silently answers a different
 * question than the one asked: "newest first" over page 3 of 12 is not newest
 * first. So the pages are walked and concatenated up to `MAX_PAGES`, and when
 * that cap is reached `truncated` says so rather than letting the view imply it
 * holds everything.
 *
 * Pages are walked by incrementing `page` on the request rather than by
 * following the absolute `next` URL the server sends. `next` points at the API
 * host directly, which in development would step around the dev-server proxy and
 * fail CORS.
 *
 * ── Why the company scoping happens here rather than at the endpoint ─────────
 * The shift and contract trails are asked for one company and answer with every
 * company the caller can see. The request carries the id (under both spellings
 * this API uses), but the payload has no company field at all, so there is
 * nothing to check the filter against on the way back — and in practice it is not
 * applied. The company's own employee roster is what closes that gap: a change to
 * somebody who is not on the roster happened in another workspace.
 * `scopeEntriesToRoster` applies it before normalisation, so `rows` and
 * `totalCount` describe the selected company alone. If the query parameter ever
 * does start being honoured, this second pass quietly becomes a no-op over rows
 * that already belong here.
 *
 * The attendance trail is the exception, and it is why `scope` is an option: its
 * endpoint carries the company in the path and its payload carries a `company`
 * field, so it narrows by that instead of by roster name. Narrowing it against
 * the roster would drop the rows of employees the trail no longer lists — the
 * deleted-employee history the payload deliberately survives. A source that
 * names its own scope also decides what its `count` means: `countFrom: 'server'`
 * keeps the server's figure when the endpoint is already company-scoped, where
 * the default `'rows'` prefers the narrowed length because the server's count
 * would otherwise overstate it.
 */

import { computed, ref } from 'vue'
import { api } from 'src/boot/axios'
import { useCompany } from 'src/composables/page/useCompany'
import { useEmployees } from 'src/composables/page/useEmployees'
import { createRequestToken } from 'src/composables/utils/requestToken'
import { extractErrorMessage } from 'src/composables/utils/http'
import { scopeEntriesToRoster } from 'src/composables/utils/auditRows'

// Asked for well over DRF's default so the common case is one request. The
// server may cap it below this; the walk below does not care, it asks for the
// next page until there is none.
export const HISTORY_PAGE_SIZE = 200

// Ten pages at the requested size. A backstop against years of history pulling
// megabytes into a table nobody scrolls to the end of — not a silent one:
// `truncated` is surfaced and the page says what was left out. The cap counts
// rows as the server sends them, i.e. across every company, so the selected
// company's share of them is smaller than the number suggests.
export const HISTORY_MAX_PAGES = 10

/**
 * Build one source's composable.
 *
 * @param {object}   options
 * @param {string}   [options.url]           the endpoint to walk, when the company
 *                                          is not part of its path
 * @param {Function} [options.urlFor]        the endpoint for a company, when it is
 *                                          (attendance: `/audit/attendance/history/
 *                                          {company_id}/`). Wins over `url`.
 * @param {Function} options.normalise       raw entries to rows, in server order
 * @param {Function} [options.scope]         how to narrow the assembled entries to
 *                                          the selected company. Defaults to the
 *                                          roster-name pass; a path-scoped source
 *                                          passes `scopeEntriesToCompany`.
 * @param {string}   [options.countFrom]     `'rows'` (default) uses the narrowed
 *                                          length once scoping applied; `'server'`
 *                                          trusts the payload's `count`, for an
 *                                          endpoint already scoped by its path.
 * @param {string}   options.subject         what is being listed, for error copy:
 *                                          "the assignment history" reads as
 *                                          "Could not load the assignment history."
 * @param {string}   options.permission      the same, for a 401/403:
 *                                          "the assignment history" reads as
 *                                          "You do not have permission to view
 *                                          the assignment history."
 */
export function createHistorySource({
  url,
  urlFor,
  normalise,
  scope = scopeEntriesToRoster,
  countFrom = 'rows',
  subject,
  permission,
}) {
  return function useHistorySource() {
    const { companyId } = useCompany()
    const { fetchEmployees } = useEmployees()

    const rows = ref([])
    const loading = ref(false)
    const error = ref('')

    // How many changes this company has in the trail as loaded — the same number
    // as `rows` once the roster scoping applies, and the server's company-wide
    // count only when it could not. Null until a response has been seen.
    const totalCount = ref(null)
    const truncated = ref(false)

    // Whether the rows on screen were actually narrowed to the selected company.
    // False only when the roster could not be read, which is the one case where
    // another workspace's rows can still be showing; the page says so rather than
    // implying a scoping it did not get.
    const companyScoped = ref(false)

    // Responses do not arrive in the order they were sent, and this list can be
    // refetched by a company switch or a refresh landing on top of a slow first
    // load. One guard for the one piece of state published here.
    const guard = createRequestToken()

    const hasRows = computed(() => rows.value.length > 0)

    /**
     * Load the trail for the company currently selected in the workspace
     * switcher.
     *
     * The company is resolved per call rather than captured when the composable
     * was created, so a switch mid-session cannot leave one workspace's history
     * on screen under another's name.
     *
     * The id is sent as a query parameter as well as (for a path-scoped source)
     * resolved into the endpoint, and the assembled rows are then narrowed by
     * this source's `scope`. The default narrows against the company's employee
     * roster, because the shift and contract endpoints answer company-wide with
     * no field to verify a filter against; attendance narrows by the payload's
     * own `company`. See the module header for both.
     */
    async function fetchHistory() {
      const company = companyId.value
      if (!company) {
        rows.value = []
        totalCount.value = null
        truncated.value = false
        companyScoped.value = false
        error.value = 'No company selected.'
        return []
      }

      const token = guard.next()
      loading.value = true
      error.value = ''

      // Resolved once per call, like the company id itself: a source whose
      // endpoint carries the company in its path must ask the same workspace the
      // rows are then narrowed to.
      const target = typeof urlFor === 'function' ? urlFor(company) : url

      try {
        // Started before the page walk so the roster is in the air while the
        // pages come back, and swallowed: a roster that will not load leaves the
        // rows unscoped and flagged, rather than failing a trail that did arrive.
        const rosterRequest = fetchEmployees().catch(() => [])

        const collected = []
        let count = null
        let page = 1
        let more = true

        while (more && page <= HISTORY_MAX_PAGES) {
          const response = await api.get(target, {
            params: {
              // Both spellings. This API is inconsistent about which one a
              // company-scoped list takes and DRF ignores the one it does not
              // read, so sending both costs nothing and means the filter lands
              // server-side if the endpoint ever grows it.
              company,
              company_id: company,
              page,
              page_size: HISTORY_PAGE_SIZE,
              // A hint only. DRF ignores an unknown query parameter, and the page
              // sorts the assembled set itself regardless, so an endpoint without
              // OrderingFilter still gets a correctly ordered table — it just
              // fills the cap from whichever end the server chose.
              ordering: '-updated_at',
            },
          })

          const payload = response.data
          const results = Array.isArray(payload) ? payload : (payload?.results ?? [])
          collected.push(...results)

          if (count === null && Number.isFinite(payload?.count)) count = payload.count

          // A bare array means the endpoint is not paginated at all: everything
          // already arrived, so stop rather than asking for a page 2 that would
          // hand back the same rows again.
          more = !Array.isArray(payload) && Boolean(payload?.next) && results.length > 0
          page += 1
        }

        const roster = await rosterRequest

        // A newer call has already answered; drop this one rather than letting an
        // older trail overwrite it.
        if (!guard.isCurrent(token)) return rows.value

        const { entries, scoped } = scope(collected, roster, company)

        rows.value = normalise(entries)
        companyScoped.value = scoped
        // The server's `count` is company-wide on the shift and contract
        // endpoints, so it stops describing what is on screen the moment the rows
        // are narrowed; once scoped, the count *is* the rows, and the server's
        // figure would only ever overstate them. An endpoint scoped by its own
        // path answers the company's real total, cap included, so that one asks
        // for `countFrom: 'server'`.
        totalCount.value =
          countFrom === 'server'
            ? (count ?? collected.length)
            : scoped
              ? entries.length
              : (count ?? collected.length)
        truncated.value = more
        return rows.value
      } catch (err) {
        if (!guard.isCurrent(token)) return rows.value

        const status = err?.response?.status
        // Permission is the one failure worth its own wording: an admin without
        // the audit role should be told they lack it, not that the trail is
        // broken. Everything else goes through the shared extractor.
        error.value =
          status === 401 || status === 403
            ? `You do not have permission to view ${permission}.`
            : extractErrorMessage(err, `Could not load ${subject}.`)
        rows.value = []
        totalCount.value = null
        truncated.value = false
        companyScoped.value = false
        return []
      } finally {
        if (guard.isCurrent(token)) loading.value = false
      }
    }

    function clearError() {
      error.value = ''
    }

    /**
     * Drop everything and invalidate any request still in the air.
     *
     * Called on a company switch and on a source switch: a shift name, a person
     * or a filter from the previous source means nothing in the next one, and a
     * response for the old source must not be allowed to land after the reset.
     */
    function reset() {
      guard.next()
      rows.value = []
      totalCount.value = null
      truncated.value = false
      companyScoped.value = false
      error.value = ''
      loading.value = false
    }

    return {
      // state
      rows,
      hasRows,
      loading,
      error,
      totalCount,
      truncated,
      companyScoped,
      // methods
      fetchHistory,
      clearError,
      reset,
    }
  }
}
