<template>
  <PageShell>
    <div class="aud-page">
      <!-- ── Page header ─────────────────────────────────────────────────── -->
      <header class="aud-head">
        <div class="aud-head__titles">
          <h1 class="aud-head__title">Audit trail</h1>
          <p class="aud-head__sub">{{ headerSummary }}</p>
        </div>
      </header>

      <!-- ── Error ───────────────────────────────────────────────────────── -->
      <div v-if="error" class="aud-alert" role="alert">
        <q-icon name="o_error" size="18px" class="aud-alert__icon" />
        <p class="aud-alert__text">{{ error }}</p>
        <q-btn
          flat
          dense
          no-caps
          size="12px"
          label="Retry"
          class="aud-alert__btn"
          @click="refresh"
        />
        <q-btn
          flat
          dense
          round
          size="sm"
          icon="close"
          aria-label="Dismiss"
          class="aud-alert__close"
          @click="clearError"
        />
      </div>

      <!-- What the view is not showing. Said out loud rather than left implied:
           a capped list that looks complete is worse than a shorter one that
           admits where it stops. The filters below run over what is loaded, so
           this does not promise that narrowing them reaches the rest. -->
      <div v-if="truncated" class="aud-note" role="status">
        <q-icon name="o_info" size="17px" class="aud-note__icon" />
        <p class="aud-note__text">
          Showing the {{ rows.length.toLocaleString() }} most recent changes in this workspace.
          Older changes are past the amount this page loads at once.
        </p>
      </div>

      <!-- The trail is narrowed to this workspace using its employee list (the
           endpoint answers company-wide). If that list did not load, the rows
           can still include other companies — better said than left to be read
           as this workspace's history. -->
      <div
        v-if="!companyScoped && rows.length && !loading"
        class="aud-note aud-note--warn"
        role="status"
      >
        <q-icon name="o_warning" size="17px" class="aud-note__icon" />
        <p class="aud-note__text">
          These changes could not be narrowed to this workspace — the employee list did not load, so
          other companies may appear below. Refresh to try again.
        </p>
      </div>

      <!-- ── Trail ───────────────────────────────────────────────────────── -->
      <section class="dash-panel aud-panel">
        <AuditToolbar
          ref="toolbarRef"
          :search="search"
          :kind="kindFilter"
          :sort="sortBy"
          :source-key="sourceKey"
          :range="dateRange"
          :count="filteredRows.length"
          :loading="loading"
          @update:search="onFilterChange('search', $event)"
          @update:kind="onFilterChange('kind', $event)"
          @update:sort="sortBy = $event"
          @update:range="onFilterChange('range', $event)"
          @update:source="onSourceChange"
          @refresh="refresh"
        />

        <!-- Cards below 1024px, table above — the same threshold Attendance,
             Manning and Contributions use. Both renderers take the same source
             descriptor, so a contract change cannot read as a shift one on a
             phone while reading correctly on a desktop. -->
        <AuditCardList
          v-if="$q.screen.lt.md"
          :rows="displayRows"
          :loading="loading"
          :is-filtered="isFiltered"
          :source="source"
          @clear-filters="clearFilters"
        />
        <AuditTable
          v-else
          :rows="displayRows"
          :loading="loading"
          :is-filtered="isFiltered"
          :source="source"
          @clear-filters="clearFilters"
        />

        <footer v-if="!loading && filteredRows.length" class="aud-foot">
          <div class="aud-foot__left">
            <span class="aud-foot__range dash-num">
              {{ (page - 1) * pageSize + 1 }}–{{
                Math.min(page * pageSize, filteredRows.length)
              }}
              of {{ filteredRows.length.toLocaleString() }}
            </span>
            <q-select
              v-model="pageSize"
              :options="pageSizeOptions"
              emit-value
              map-options
              dense
              outlined
              hide-bottom-space
              class="aud-foot__size dash-field"
              aria-label="Rows per page"
              @update:model-value="page = 1"
            />
          </div>
          <q-pagination
            v-model="page"
            :max="totalPages"
            :max-pages="$q.screen.lt.md ? 3 : 6"
            boundary-numbers
            direction-links
            :ripple="false"
            icon-prev="chevron_left"
            icon-next="chevron_right"
            icon-first="first_page"
            icon-last="last_page"
            class="aud-pager"
          />
        </footer>
      </section>
    </div>
  </PageShell>
</template>

<script setup>
/**
 * AUDIT TRAIL
 * ----------------------------------------------------------------------------
 * Who moved whose shift, or changed whose contract, from what to what, and when.
 *
 * Two sources behind one dropdown: shift assignments
 * (`GET /audit/assignment/history/`) and contracts
 * (`GET /audit/contracts/history/`). Both answer with the same six fields today,
 * so the columns do not change — what changes is the vocabulary, and that comes
 * from one descriptor (`composables/utils/auditSources.js`) read by the toolbar,
 * the table and the card list alike. Nothing here switches a boolean through a
 * component; the page holds a source *key* and looks the descriptor up.
 *
 * Attendance (`GET /audit/attendance/history/{company_id}/`) is the third, and
 * its payload is a different family: it names its own `action` and `reason`,
 * carries `details` and a punch, and has no before/after pair. The page does not
 * care — it holds the same key and the descriptor supplies the columns and the
 * cell types the renderers draw. What it does change is the company scoping:
 * that source narrows by the payload's `company` field rather than the roster,
 * because its rows are meant to outlive the employees they name.
 *
 * Payroll transfers (`GET /audit/payroll-transfers/history/{company_id}/`) are
 * the fourth and the thinnest: a message, who made the transfer, and when. Its
 * descriptor draws a `message` layout rather than a move, and the page treats it
 * like any other key — the only thing it must not do is narrow it against the
 * roster, which would drop every row because these entries name no employee. That
 * decision lives in the source's own composable, not here.
 *
 * Only the selected source is fetched, on demand. The others are created but
 * never called until picked, so opening the page costs the same single
 * request it always did — the dropdown does not mean four trails on the wire.
 *
 * Filtering, sorting and paging all happen here, in that order, over the complete
 * set. That order is the point. Sorting the fifty rows already rendered would
 * answer a different question than the control claims to — "oldest first" has to
 * mean the oldest change there is, not the oldest of the page you happen to be on
 * — so the slice is always taken last, from an already-sorted, already-filtered
 * list. Both sources page the server identically for the same reason; see
 * `composables/utils/historySource.js`.
 *
 * The trail is scoped to the workspace in the header switcher. The endpoints
 * themselves answer company-wide, so each narrows the rows against that company's
 * employee list before publishing them — see that module's header. A company
 * change drops the rows *and* the filters before refetching: a person's name or a
 * shift name from the previous workspace means nothing in the next one, and a
 * filter left set would show an empty table with no visible reason why.
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useQuasar } from 'quasar'
import { useCompany } from 'src/composables/page/useCompany'
import { useAssignmentHistory } from 'src/composables/page/useAssignmentHistory'
import { useAttendanceHistory } from 'src/composables/page/useAttendanceHistory'
import { useContractHistory } from 'src/composables/page/useContractHistory'
import { useEmployees } from 'src/composables/page/useEmployees'
import { useLoadedToast } from 'src/composables/useLoadedToast'
import { usePayrollTransferHistory } from 'src/composables/page/usePayrollTransferHistory'
import { matchesSearch, SORTS } from 'src/composables/utils/assignmentHistory'
import { matchesAttendanceSearch, ATTENDANCE_SORTS } from 'src/composables/utils/attendanceHistory'
import { matchesContractSearch, CONTRACT_SORTS } from 'src/composables/utils/contractHistory'
import {
  matchesPayrollTransferSearch,
  PAYROLL_TRANSFER_SORTS,
} from 'src/composables/utils/payrollTransferHistory'
import { auditSource, AUDIT_SOURCE_KEYS } from 'src/composables/utils/auditSources'
import { avatarFor, buildEmployeeNameIndex } from 'src/composables/utils/employee'
import PageShell from '@/components/layout/PageShell.vue'
import AuditToolbar from '@/components/pages/Audit/AuditToolbar.vue'
import AuditTable from '@/components/pages/Audit/AuditTable.vue'
import AuditCardList from '@/components/pages/Audit/AuditCardList.vue'

const $q = useQuasar()
const { companyId } = useCompany()
const { notifyLoaded } = useLoadedToast()

// ─── Source ───────────────────────────────────────────────────────────────────
/**
 * Which trail is on screen, as a key rather than an object.
 *
 * The key is what a URL or a test would carry; the descriptor is looked up from
 * it. Holding the object instead would let a component mutate the shared
 * descriptor, and there is only meant to be one of each.
 */
const sourceKey = ref('shifts')

/** The descriptor for the selected source — the toolbar's and the table's source. */
const source = computed(() => auditSource(sourceKey.value))

// Every source is created up front but only one is ever fetched. Creating the
// others is free; calling one would multiply the requests on load.
const shifts = useAssignmentHistory()
const contracts = useContractHistory()
const attendance = useAttendanceHistory()
const payrollTransfers = usePayrollTransferHistory()

/** Keyed by descriptor key, so the page can look one up from a URL or a switch. */
const HISTORY_SOURCES = { shifts, contracts, attendance, payrollTransfers }

/** The composable matching the selected source. */
const active = computed(() => HISTORY_SOURCES[sourceKey.value] || shifts)

const rows = computed(() => active.value.rows.value)
const loading = computed(() => active.value.loading.value)
const error = computed(() => active.value.error.value)
const totalCount = computed(() => active.value.totalCount.value)
const truncated = computed(() => active.value.truncated.value)
const companyScoped = computed(() => active.value.companyScoped.value)
const fetchHistory = (...args) => active.value.fetchHistory(...args)
const clearError = () => active.value.clearError()

/** Per-source search and sort, so neither leaks across the switch. */
const SEARCHES = {
  shifts: matchesSearch,
  contracts: matchesContractSearch,
  attendance: matchesAttendanceSearch,
  payrollTransfers: matchesPayrollTransferSearch,
}
const SORTERS = {
  shifts: SORTS,
  contracts: CONTRACT_SORTS,
  attendance: ATTENDANCE_SORTS,
  payrollTransfers: PAYROLL_TRANSFER_SORTS,
}

const matchesFor = computed(() => SEARCHES[sourceKey.value] || matchesSearch)
const sortersFor = computed(() => SORTERS[sourceKey.value] || SORTS)

// Read here for the avatars: a trail names a person but carries no photograph,
// so the faces come from the employee list. The shift and contract composables
// read the same list for a different reason — it is what narrows those trails to
// this workspace — and `useEmployees` de-duplicates, so this is one request.
// Attendance narrows by its payload's company instead, but still gets its faces
// from the same name index: the roster is the only thing that maps a name to a
// photograph.
const { employees, fetchEmployees } = useEmployees()

const toolbarRef = ref(null)

// ─── Filters ──────────────────────────────────────────────────────────────────
const search = ref('')
const kindFilter = ref('all')
const dateRange = ref({ from: null, to: null })
const sortBy = ref('newest')

const isFiltered = computed(
  () =>
    Boolean(search.value.trim()) ||
    kindFilter.value !== 'all' ||
    Boolean(dateRange.value.from || dateRange.value.to),
)

const filteredRows = computed(() => {
  const term = search.value.trim().toLowerCase()
  const { from, to } = dateRange.value
  const kind = kindFilter.value
  const matches = matchesFor.value
  const sorters = sortersFor.value

  const narrowed = rows.value.filter((row) => {
    if (kind !== 'all' && row.change.key !== kind) return false
    // ISO days compare correctly as strings, so no date is constructed here —
    // which also means a row with no date is excluded from a date filter
    // rather than silently treated as the epoch.
    if (from && (!row.dateValue || row.dateValue < from)) return false
    if (to && (!row.dateValue || row.dateValue > to)) return false
    return matches(row, term)
  })

  // Sorted after filtering and before the page slice below. `filter` already
  // returned a new array, so this sorts a copy and never mutates the rows the
  // composable published.
  return narrowed.sort(sorters[sortBy.value] ?? sorters.newest)
})

function clearFilters() {
  search.value = ''
  kindFilter.value = 'all'
  dateRange.value = { from: null, to: null }
}

/**
 * Switch trails.
 *
 * Three things have to happen together, and each is for its own reason:
 *
 *   - the trail being left is reset, so its rows cannot still be on screen while
 *     the new one loads, and so its request cannot land afterwards;
 *   - the filters are cleared, because a filter value is only meaningful within
 *     its own source. `kind: 'removed'` means "Unassigned" on shifts, "Removed"
 *     on contracts and "Deleted" on attendance, and a "Last 7 days" span that
 *     was narrowing shift edits silently re-narrows attendance ones. Keeping
 *     either set would show an empty table with no visible reason why;
 *   - the sort returns to the default, since a comparator keyed on one source's
 *     notion of a date is not necessarily the right one for the other.
 *
 * The new trail is then fetched. It is not prefetched on mount — see the module
 * header — so this is the first request that source has made.
 */
function onSourceChange(next) {
  const key = AUDIT_SOURCE_KEYS.some((option) => option.value === next) ? next : 'shifts'
  if (key === sourceKey.value) return

  active.value.reset()
  sourceKey.value = key
  clearFilters()
  sortBy.value = 'newest'
  page.value = 1
  load()
}

// ─── Paging ───────────────────────────────────────────────────────────────────
const pageSizeOptions = [
  { label: '25 per page', value: 25 },
  { label: '50 per page', value: 50 },
  { label: '100 per page', value: 100 },
]

const page = ref(1)
const pageSize = ref(50)

const totalPages = computed(() => Math.ceil(filteredRows.value.length / pageSize.value) || 1)

const pagedRows = computed(() => {
  const start = (page.value - 1) * pageSize.value
  return filteredRows.value.slice(start, start + pageSize.value)
})

// ─── Avatars ──────────────────────────────────────────────────────────────────
/**
 * Name to employee record, for putting a face against a trail entry.
 *
 * A name that belongs to two employees resolves to null — see
 * `buildEmployeeNameIndex`. On an audit screen, one colleague's photograph
 * against another's actions is worse than no photograph at all.
 */
const employeeIndex = computed(() => buildEmployeeNameIndex(employees.value))

/**
 * The page slice with an avatar attached, which is what both renderers read.
 *
 * Decorating here rather than at normalisation time keeps the two independent:
 * the trail can render before the employee list has landed (initials first,
 * photographs when they arrive) and only the fifty-odd rows actually on screen
 * are touched, not the whole trail. Both the table and the card list read the
 * same decorated rows, so they cannot disagree about a face.
 */
const displayRows = computed(() =>
  pagedRows.value.map((row) => ({
    ...row,
    avatar: avatarFor(employeeIndex.value, row.employeeName),
  })),
)

/**
 * Any filter change returns to page 1.
 *
 * Without this, narrowing 900 rows to 12 while sitting on page 8 leaves the
 * table empty and the pager pointing past the end — which reads as "no results"
 * when there are twelve.
 */
function onFilterChange(which, value) {
  if (which === 'search') search.value = value
  else if (which === 'kind') kindFilter.value = value
  else if (which === 'range') dateRange.value = value ?? { from: null, to: null }
  page.value = 1
}

// A shrinking list can also strand the pager when the rows themselves change
// under a stable filter — a refresh that returns fewer changes, say.
watch(totalPages, (max) => {
  if (page.value > max) page.value = max
})

// ─── Header ───────────────────────────────────────────────────────────────────
const headerSummary = computed(() => {
  const label = source.value.label
  if (loading.value && !rows.value.length) return `Loading ${label.toLowerCase()}…`
  if (!rows.value.length) return label
  const count = totalCount.value ?? rows.value.length
  const total = count.toLocaleString()
  const noun = count === 1 ? source.value.singular : source.value.plural
  // "loaded" rather than "recorded" once the cap was hit: the trail holds more
  // than this, and the header is the one line that states the size of it.
  return `${total} ${noun} ${truncated.value ? 'loaded' : 'recorded'}`
})

// ─── Actions ──────────────────────────────────────────────────────────────────
/**
 * The employee list, wanted only for the avatars.
 *
 * Deliberately quiet in every respect. It runs alongside the trail rather than
 * before it, because a face is decoration and the trail is the page — waiting
 * on this would delay the rows for nothing. It raises no "loaded" toast, since
 * only a page's primary data set announces itself. And a failure is swallowed:
 * the trail is complete and correct without photographs, so an error here would
 * report a problem the reader has no reason to care about and cannot act on.
 * The avatars simply stay as initials.
 *
 * `useEmployees` caches per company for five minutes and de-duplicates
 * in-flight calls, so arriving here from the Employees page usually costs no
 * request at all.
 */
async function loadAvatars() {
  try {
    await fetchEmployees()
  } catch {
    // Initials it is.
  }
}

async function load() {
  // `source` is read after the await, not captured before it: a switch during the
  // fetch would otherwise announce the trail just left as the one that arrived,
  // under the previous source's noun.
  const [loaded] = await Promise.all([fetchHistory(), loadAvatars()])
  notifyLoaded('Audit trail', loaded.length, {
    noun: source.value.singular,
    nounPlural: source.value.plural,
  })
}

function refresh() {
  clearError()
  load()
}

// ─── Company scoping ──────────────────────────────────────────────────────────
// Every trail is reset, not just the one on screen: the others are holding rows
// for the previous company, and switching back to one must not show them.
watch(companyId, (next, previous) => {
  if (next === previous) return
  Object.values(HISTORY_SOURCES).forEach((history) => history.reset())
  clearFilters()
  page.value = 1
  if (next) load()
})

// ─── "/" focuses search, matching the other list pages ────────────────────────
function onGlobalKey(event) {
  if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return
  const tag = event.target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || event.target?.isContentEditable) return
  event.preventDefault()
  toolbarRef.value?.focusSearch()
}

onMounted(() => {
  window.addEventListener('keydown', onGlobalKey)
  load()
})

onUnmounted(() => window.removeEventListener('keydown', onGlobalKey))
</script>

<style scoped>
.aud-page {
  display: flex;
  flex-direction: column;
  gap: var(--dash-gap);
}

/* ── Page header ── */
.aud-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}

.aud-head__titles {
  min-width: 0;
}

.aud-head__title {
  margin: 0;
  font-size: 22px;
  font-weight: 600;
  letter-spacing: -0.025em;
  color: var(--dash-ink);
  line-height: 1.2;
}

.aud-head__sub {
  margin: 3px 0 0;
  font-size: 13px;
  color: var(--dash-ink-3);
}

/* ── Error ── */
.aud-alert {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px 10px 14px;
  border-radius: var(--dash-r-lg);
  background: var(--dash-critical-bg);
  border: 1px solid var(--dash-critical-line);
}
.aud-alert__icon {
  color: var(--dash-critical-mark);
  flex-shrink: 0;
}
.aud-alert__text {
  flex: 1;
  margin: 0;
  min-width: 0;
  font-size: 13px;
  color: var(--dash-critical);
}
.aud-alert__btn {
  color: var(--dash-critical);
  font-weight: 600;
  padding: 0 8px;
}
.aud-alert__close {
  color: var(--dash-critical);
}

/* ── Truncation notice ── */
.aud-note {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 9px 12px;
  border-radius: var(--dash-r-lg);
  background: var(--dash-info-bg);
  border: 1px solid var(--dash-info-line);
}
.aud-note__icon {
  color: var(--dash-info);
  flex-shrink: 0;
}
.aud-note__text {
  margin: 0;
  font-size: 12.5px;
  color: var(--dash-info);
}

/* Same note, warning tone — used when the workspace scoping could not be
   applied, which is a caveat about the rows rather than information about
   them. */
.aud-note--warn {
  background: var(--dash-warn-bg);
  border-color: var(--dash-warn-line);
}
.aud-note--warn .aud-note__icon,
.aud-note--warn .aud-note__text {
  color: var(--dash-warn);
}

/* ── Panel ── */
.aud-panel {
  /* Clipped so the last row and the footer cannot paint square over the
     panel's bottom radius. */
  overflow: hidden;
}

/* ── Footer ── */
.aud-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 10px 16px;
  border-top: 1px solid var(--dash-line);
}

.aud-foot__left {
  display: flex;
  align-items: center;
  gap: 10px;
}

.aud-foot__range {
  font-size: 12px;
  color: var(--dash-ink-3);
  white-space: nowrap;
}

.aud-foot__size {
  width: 140px;
}
.aud-foot__size :deep(.q-field__control) {
  height: 32px;
  min-height: 32px;
  border-radius: var(--dash-r-md);
  background: var(--dash-surface);
}
.aud-foot__size :deep(.q-field__native) {
  font-size: 12px;
  color: var(--dash-ink-2);
  min-height: 32px;
  padding: 0;
}
.aud-foot__size :deep(.q-field__marginal) {
  height: 32px;
  color: var(--dash-ink-4);
}

.aud-pager :deep(.q-btn) {
  color: var(--dash-ink-3);
  font-weight: 500;
}
.aud-pager :deep(.q-btn--active) {
  color: var(--dash-accent);
  background: var(--dash-accent-bg);
}

@media (max-width: 1023px) {
  .aud-foot {
    padding: 10px 12px;
  }
}
</style>
