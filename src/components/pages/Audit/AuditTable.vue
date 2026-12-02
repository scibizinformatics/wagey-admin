<template>
  <div class="aud-tbl dash-page-body">
    <!-- Built from the same column list the table renders, so the placeholder's
         column edges are the table's and nothing shifts on load. -->
    <TableSkeleton v-if="loading" :columns="columns" :min-width="tableMinWidth" />

    <div v-else-if="!rows.length" class="dash-empty">
      <span class="dash-featured-icon">
        <q-icon :name="isFiltered ? 'filter_alt_off' : 'o_history'" size="20px" />
      </span>
      <p class="dash-empty__title">
        {{ isFiltered ? 'Nothing matches this filter' : source.emptyTitle }}
      </p>
      <p class="dash-empty__sub">
        {{ isFiltered ? FILTERED_SUB : source.emptySub }}
      </p>
      <q-btn
        v-if="isFiltered"
        outline
        no-caps
        dense
        size="12px"
        icon="filter_alt_off"
        label="Clear filters"
        class="aud-tbl__empty-btn"
        @click="$emit('clear-filters')"
      />
    </div>

    <div v-else class="dash-scroll-x">
      <q-table
        :rows="rows"
        :columns="columns"
        row-key="key"
        flat
        hide-pagination
        :rows-per-page-options="[0]"
        class="dash-qtable aud-grid"
        :style="{ minWidth: `${tableMinWidth}px` }"
      >
        <!-- Header and body both iterate the descriptor's columns rather than
             naming six of them here. The sources no longer share a column set —
             attendance has no before/after "move" and adds a reason and a punch —
             so a hardcoded row would put the wrong heading above the wrong cell
             with nothing failing. -->
        <template v-slot:header="props">
          <q-tr :props="props">
            <q-th
              v-for="column in columns"
              :key="column.name"
              :props="props"
              :class="cellClass(column)"
            >
              {{ column.label }}
            </q-th>
          </q-tr>
        </template>

        <template v-slot:body="props">
          <q-tr :props="props" class="dash-qtable__row">
            <q-td
              v-for="column in columns"
              :key="column.name"
              :props="props"
              :class="cellClass(column)"
            >
              <!-- Same construction as the Employees table: the photograph when
                   the name resolves to exactly one employee who has one,
                   otherwise initials on that person's identity colour. -->
              <div v-if="column.name === 'employee'" class="who">
                <q-avatar v-if="props.row.avatar?.pictureUrl" size="28px" class="who__avatar">
                  <img :src="props.row.avatar.pictureUrl" :alt="props.row.employeeName" />
                </q-avatar>
                <q-avatar
                  v-else
                  size="28px"
                  class="who__avatar"
                  :style="{ background: props.row.avatar?.color }"
                >
                  <span class="who__initials">{{ props.row.avatar?.initials || '?' }}</span>
                </q-avatar>
                <span class="who__name">{{ props.row.employeeName }}</span>
              </div>

              <span
                v-else-if="column.name === 'change'"
                class="dash-chip"
                :class="chipClass(props.row.change.tone)"
              >
                <span class="dash-chip__dot" />
                {{ props.row.change.label }}
              </span>

              <!-- Both values in one cell rather than a "From" column that is empty on
                   every first entry. The move is the fact; the two names on their
                   own are not. -->
              <span v-else-if="column.name === 'move'" class="move">
                <span v-if="props.row.previousValue" class="move__from">
                  {{ props.row.previousValue }}
                </span>
                <q-icon
                  v-if="props.row.previousValue && props.row.newValue"
                  name="arrow_right_alt"
                  size="16px"
                  class="move__arrow"
                />
                <span v-if="props.row.newValue" class="move__to">{{ props.row.newValue }}</span>
                <span v-else class="move__none">{{ source.moveNoneLabel }}</span>
              </span>

              <!-- The payroll-transfer trail's whole event: the server-composed
                   sentence, verbatim. Wrapped rather than nowrap — it is the
                   primary content of the row, and a single line would push the
                   other columns off the panel. -->
              <span
                v-else-if="column.name === 'transfer'"
                class="transfer"
                :title="props.row.message || undefined"
              >
                {{ props.row.message || '—' }}
              </span>

              <!-- Attendance's "what happened". The reason is the label the
                   server already words; beneath it comes the attendance date
                   and the note parsed out of `details`, not that string
                   verbatim — see `parseDetails` in `attendanceHistory.js`. The
                   full string (including `Source:`) stays on the title. -->
              <div v-else-if="column.name === 'reason'" class="reason">
                <span class="reason__label">{{ props.row.reasonLabel || '—' }}</span>
                <span
                  v-if="reasonSummary(props.row)"
                  class="reason__detail"
                  :title="props.row.details || undefined"
                >
                  {{ reasonSummary(props.row) }}
                </span>
              </div>

              <!-- The punch as it stood, with the scheduled window beneath it as
                   context. Either side may legitimately be missing; both missing
                   is "no punch" rather than "00:00". -->
              <div v-else-if="column.name === 'punch'" class="punch">
                <span v-if="props.row.timeIn || props.row.timeOut" class="punch__times">
                  <span class="punch__value">{{ props.row.timeIn || '—' }}</span>
                  <q-icon name="arrow_right_alt" size="16px" class="punch__arrow" />
                  <span class="punch__value">{{ props.row.timeOut || '—' }}</span>
                </span>
                <span v-else class="punch__none">{{ source.punchNoneLabel }}</span>
                <span v-if="props.row.shiftStart || props.row.shiftEnd" class="punch__scheduled">
                  Scheduled {{ props.row.shiftStart || '—' }} – {{ props.row.shiftEnd || '—' }}
                </span>
              </div>

              <template v-else-if="column.name === 'date'">
                {{ props.row.dateLabel || '—' }}
              </template>

              <template v-else-if="column.name === 'updater'">
                {{ props.row.updaterName }}
              </template>

              <template v-else-if="column.name === 'recorded'">
                <span class="stamp">{{ props.row.updatedAtDay || '—' }}</span>
                <span v-if="props.row.updatedAtTime" class="stamp__time">
                  {{ props.row.updatedAtTime }}
                </span>
              </template>
            </q-td>
          </q-tr>
        </template>
      </q-table>
    </div>
  </div>
</template>

<script setup>
/**
 * Desktop view of an audit trail. Below 1024px the page swaps this for
 * AuditCardList — six columns inside a tablet's content width means a sideways
 * scroll on every row.
 *
 * Rows arrive already normalised by `composables/utils/auditRows.js`, which is
 * also what the card list reads, so the two cannot disagree about what a change
 * was. Nothing here is clickable: a trail entry is a statement of what happened,
 * and there is no record behind it to open.
 *
 * The `source` prop is a descriptor from `composables/utils/auditSources.js`, and
 * it supplies the columns, the labels, the empty state and the "nothing here"
 * wording. The header and body iterate those columns and pick a cell by its
 * `name`, so a source is described in one place: the shift and contract trails
 * draw a before/after "move", while attendance draws a reason and a punch. No
 * branch here names a source key.
 */
import { computed } from 'vue'
import TableSkeleton from '@/components/common/TableSkeleton.vue'
import { chipClass } from 'src/composables/utils/auditRows'
import { reasonSummary } from 'src/composables/utils/attendanceHistory'
import { AUDIT_TABLE_MIN_WIDTH } from 'src/composables/utils/auditSources'

const props = defineProps({
  rows: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  isFiltered: { type: Boolean, default: false },
  /** A descriptor from `auditSources.js`. */
  source: { type: Object, required: true },
})

defineEmits(['clear-filters'])

// Sorting is the page's job, over the whole trail, so no column declares
// `sortable` — a header click here would only reorder the page slice on screen
// and quietly answer a narrower question than it appears to. The columns come
// from the descriptor so their labels follow the selected source.
const columns = computed(() => props.source.columns)

/**
 * The table's minimum width, per source.
 *
 * Bound rather than left to the stylesheet because the skeleton needs the same
 * figure: a literal in CSS here and a prop there was two values that could drift.
 * Attendance's reason and punch cells ask for a little more room than the six
 * short columns of the other two.
 */
const tableMinWidth = computed(() => props.source.minWidth ?? AUDIT_TABLE_MIN_WIDTH)

/**
 * Cell classes, derived from the column rather than the position.
 *
 * `date` right-aligns the two time-shaped columns (they carry `dash-num`'s
 * tabular figures elsewhere), and `strong` keeps the employee's name the
 * heaviest thing in the row.
 */
function cellClass(column) {
  if (column.name === 'employee') return 'strong'
  return column.name === 'date' || column.name === 'recorded' ? 'date' : ''
}

/**
 * The empty state under an active filter.
 *
 * One sentence for every source: it describes what the reader did — typed, chose
 * a kind, picked dates — and none of those three controls mean anything specific
 * to shifts, contracts or attendance.
 */
const FILTERED_SUB =
  'No change matches what you typed, the kind you picked, or the dates you chose.'
</script>

<style scoped>
/* The minimum width arrives from the descriptor (`source.minWidth`), which is
   also what the skeleton is given, so the placeholder and the table cannot
   disagree about where the grid ends. */
.aud-grid {
  width: 100%;
}

/* ── Employee ── */
.who {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.who__avatar {
  flex-shrink: 0;
}
.who__initials {
  font-size: 11px;
  font-weight: 600;
  color: #fff;
}
.who__name {
  font-size: 13px;
  font-weight: 500;
  color: var(--dash-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ── Shift move ── */
.move {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}
/* The shift being left is dimmed rather than struck through: it was real, it
   is simply no longer current, and a strikethrough reads as cancelled. */
.move__from {
  font-size: 12.5px;
  color: var(--dash-ink-4);
  white-space: nowrap;
}
.move__arrow {
  color: var(--dash-ink-4);
  flex: none;
}
.move__to {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--dash-ink);
  white-space: nowrap;
}
.move__none {
  font-size: 12.5px;
  font-style: italic;
  color: var(--dash-ink-4);
  white-space: nowrap;
}

/* ── Transfer message ──
   A sentence rather than a value, so it wraps to two lines and is clamped; the
   full text stays on the cell's title so a verbose message cannot set the row
   height for the whole table. */
.transfer {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--dash-ink);
  word-break: break-word;
}

/* ── Reason ──
   The label is the fact; the details are free text and clamped, with the full
   value on the cell's title, so one long audit note cannot set the row height
   for the whole table. */
.reason {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.reason__label {
  font-size: 12.5px;
  color: var(--dash-ink);
}
.reason__detail {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 11px;
  line-height: 1.4;
  color: var(--dash-ink-4);
  word-break: break-word;
}

/* ── Punch ── */
.punch {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.punch__times {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}
.punch__value {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--dash-ink);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.punch__arrow {
  color: var(--dash-ink-4);
  flex: none;
}
.punch__none {
  font-size: 12.5px;
  font-style: italic;
  color: var(--dash-ink-4);
}
.punch__scheduled {
  font-size: 11px;
  color: var(--dash-ink-4);
  white-space: nowrap;
}

/* ── Recorded ── */
.stamp {
  display: block;
  font-size: 12.5px;
  color: var(--dash-ink-2);
  white-space: nowrap;
}
.stamp__time {
  display: block;
  margin-top: 1px;
  font-size: 11px;
  color: var(--dash-ink-4);
  white-space: nowrap;
}

.aud-tbl__empty-btn {
  margin-top: 4px;
  color: var(--dash-ink-2);
  border-color: var(--dash-line-strong);
}
</style>
