// @harness-uid u_kw7hf3onif
import type { StateLike } from './uiWiringReplayNormalize.types';
import type { UiFilterRule } from './uiWiringFilterRules.types';

const PAGE_COMP = 'packages/reports/src/built/pages/HubScheduledPage.svelte';
const CAL_COMP = 'packages/reports/src/built/components/ScheduledCalendar.svelte';
const CARD_COMP = 'packages/reports/src/built/components/ScheduledCard.svelte';
const HEAD_COMP = 'packages/reports/src/built/components/PageHeading.svelte';

export const SCHEDULED_FIXED_CLOCK = '2026-12-14T12:00:00.000Z';
export const SCHEDULED_LISBON_TZ = 'Europe/Lisbon';

export type ScheduledStatusLabel = 'Upcoming' | 'Running' | 'Queued' | 'Has not started' | 'No result recorded';

/** Derive honest display status from dueAt vs now (never dueState alone, never "ran" or "done"). */
export function scheduledRunStatus(
	run: { dueAt: string | number; dueState: string; source: string },
	nowIsoOrMs: string | number
): ScheduledStatusLabel {
	const dueMs = typeof run.dueAt === 'number' ? run.dueAt : Date.parse(run.dueAt);
	const nowMs = typeof nowIsoOrMs === 'number' ? nowIsoOrMs : Date.parse(nowIsoOrMs);
	if (dueMs >= nowMs) return 'Upcoming';
	const st = run.dueState.trim().toLowerCase();
	if (st === 'running') return 'Running';
	if (st === 'queued') return 'Queued';
	if (run.source.trim().toLowerCase() === 'claude') return 'No result recorded';
	return 'Has not started';
}

const lisbonFmt = new Intl.DateTimeFormat('en-CA', {
	timeZone: SCHEDULED_LISBON_TZ,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	hourCycle: 'h23'
});

/** Format an instant into Europe/Lisbon YYYY-MM-DD and HH:MM (never UTC, never browser local). */
export function formatLisbonDayAndTime(isoOrMs: string | number): { dateYmd: string; hhmm: string } {
	const ms = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(isoOrMs);
	const parts = Object.fromEntries(lisbonFmt.formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
	return { dateYmd: `${parts.year}-${parts.month}-${parts.day}`, hhmm: `${parts.hour}:${parts.minute}` };
}

function lisbonMidnightUtcMs(year: number, month: number, day: number): number {
	const guess = Date.UTC(year, month - 1, day, 0, 0, 0);
	const target = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
	for (const offsetHours of [0, -1, -2, 1]) {
		const cand = guess + offsetHours * 3_600_000;
		const f = formatLisbonDayAndTime(cand);
		if (f.dateYmd === target && f.hhmm === '00:00') return cand;
	}
	return guess;
}

/** Inclusive-from, exclusive-to epoch ms boundaries for a Europe/Lisbon calendar day (handles 23h/25h DST days). */
export function lisbonDayBounds(dateYmd: string): { from: number; to: number } {
	const [y, m, d] = dateYmd.split('-').map(Number);
	const next = new Date(Date.UTC(y, m - 1, d + 1));
	return {
		from: lisbonMidnightUtcMs(y, m, d),
		to: lisbonMidnightUtcMs(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate())
	};
}

const makeRun = (
	id: string,
	title: string,
	source: 'tracker' | 'claude',
	dueState: string,
	dueAt: string,
	agent: string,
	recurrence: string | null
) => ({
	id,
	title,
	source,
	dueState,
	dueAt,
	agent,
	machine: 'Example Mac',
	recurrence,
	updatedAt: '2026-12-13T18:00:00.000Z',
	syncedAt: '2026-12-13T18:05:00.000Z'
});

export const SCHEDULED_WEEK_SAMPLE = [
	makeRun('run-tr-due', 'Morning tracker sync', 'tracker', 'due', '2026-12-14T08:00:00.000Z', 'Sam Example', 'Daily'),
	makeRun('run-tr-run', 'Active queue sweep', 'tracker', 'running', '2026-12-14T09:30:00.000Z', 'Alex Rivera', 'Hourly'),
	makeRun('run-cl-miss', 'Claude morning review', 'claude', 'scheduled', '2026-12-14T11:00:00.000Z', 'Jordan Smith', 'Weekdays'),
	makeRun('run-tr-up', 'Release readiness check', 'tracker', 'queued', '2026-12-17T14:00:00.000Z', 'Alex Rivera', 'Weekly'),
	makeRun('run-cl-up', 'Claude weekly digest', 'claude', 'scheduled', '2026-12-18T16:00:00.000Z', 'Taylor Lee', null)
];

const MONTH_RUNS = [
	makeRun('run-m-1', 'Sprint kickoff audit', 'tracker', 'due', '2026-12-03T09:00:00.000Z', 'Sam Example', 'Weekly'),
	...SCHEDULED_WEEK_SAMPLE.slice(0, 3),
	makeRun('run-m-4', 'Holiday freeze check', 'claude', 'scheduled', '2026-12-23T15:00:00.000Z', 'Taylor Lee', null)
];

const OVERLAP_RUNS = [
	makeRun('run-ov-1', 'Tracker queue triage', 'tracker', 'queued', '2026-12-15T10:00:00.000Z', 'Sam Example', 'Daily'),
	makeRun('run-ov-2', 'Claude diff check', 'claude', 'scheduled', '2026-12-15T10:00:00.000Z', 'Jordan Smith', 'Daily'),
	makeRun('run-ov-3', 'Tracker deploy gate', 'tracker', 'due', '2026-12-15T10:00:00.000Z', 'Alex Rivera', null)
];

const OVERFLOW_DAY_RUNS = [
	makeRun('run-od-1', 'Alpha build sync', 'tracker', 'queued', '2026-12-15T08:00:00.000Z', 'Sam Example', 'Daily'),
	makeRun('run-od-2', 'Claude lint pass', 'claude', 'scheduled', '2026-12-15T09:00:00.000Z', 'Jordan Smith', 'Daily'),
	makeRun('run-od-3', 'Tracker index check', 'tracker', 'queued', '2026-12-15T11:00:00.000Z', 'Alex Rivera', null),
	makeRun('run-od-4', 'Claude docs audit', 'claude', 'scheduled', '2026-12-15T13:00:00.000Z', 'Taylor Lee', 'Weekly'),
	makeRun('run-od-5', 'Release smoke run', 'tracker', 'queued', '2026-12-15T15:00:00.000Z', 'Sam Example', null)
];

const MANY_PAST_RUNS = [
	makeRun('run-p-1', 'Earlier tracker audit', 'tracker', 'due', '2026-12-08T09:00:00.000Z', 'Sam Example', 'Daily'),
	makeRun('run-p-2', 'Earlier claude review', 'claude', 'scheduled', '2026-12-09T10:00:00.000Z', 'Jordan Smith', 'Daily'),
	makeRun('run-p-3', 'Earlier blocked check', 'tracker', 'blocked', '2026-12-10T11:00:00.000Z', 'Alex Rivera', 'Weekly'),
	makeRun('run-p-4', 'Earlier claude summary', 'claude', 'scheduled', '2026-12-11T15:00:00.000Z', 'Taylor Lee', null),
	...SCHEDULED_WEEK_SAMPLE.slice(3)
];

const SUMMER_DST_RUNS = [
	makeRun('run-dst-1', 'Midnight Lisbon rollover', 'tracker', 'queued', '2026-07-15T23:30:00.000Z', 'Sam Example', 'Daily'),
	makeRun('run-dst-2', 'Summer afternoon sync', 'claude', 'scheduled', '2026-07-16T13:00:00.000Z', 'Jordan Smith', 'Weekly')
];

const LONG_TITLE =
	'Nightly cross-repository regression verification, artifact integrity check, release bundle audit, and dependency compatibility report for multi-workspace readiness across desktop, tablet, and mobile preview environments before scheduled publication window closes';

const NEXT_WEEK_RUNS = [
	makeRun('run-nw-1', 'Next week tracker sweep', 'tracker', 'queued', '2026-12-22T11:00:00.000Z', 'Alex Rivera', 'Weekly')
];

function fixtures(
	scheduled: ReturnType<typeof makeRun>[],
	extra: Record<string, unknown> = {},
	referenceDate = SCHEDULED_FIXED_CLOCK
): Record<string, Record<string, unknown>> {
	const first = scheduled[0] ?? SCHEDULED_WEEK_SAMPLE[0];
	return {
		[HEAD_COMP]: { title: 'Scheduled' },
		[CAL_COMP]: { runs: scheduled, view: 'week', referenceDate, timeZone: SCHEDULED_LISBON_TZ },
		[CARD_COMP]: { run: first, referenceDate, timeZone: SCHEDULED_LISBON_TZ },
		[PAGE_COMP]: { scheduled, referenceDate, timeZone: SCHEDULED_LISBON_TZ, loading: false, loadError: null, ...extra }
	};
}

export function isHubScheduledTarget(target: string): boolean {
	return /^(?:Hub)?Scheduled(?:Page)?$/i.test(target.trim());
}

export function hubScheduledCalendarFilterRules(): UiFilterRule[] {
	return [
		{ selector: 'button#pg-all', actionProp: 'all', collectionProp: 'scheduled', matchField: 'source', allowedValues: '*', emptyText: 'Nothing listed this week' },
		{ selector: 'button#pg-tracker', actionProp: 'tracker', collectionProp: 'scheduled', matchField: 'source', allowedValues: ['tracker'], emptyText: 'Nothing listed this week' },
		{ selector: 'button#pg-claude', actionProp: 'claude', collectionProp: 'scheduled', matchField: 'source', allowedValues: ['claude'], emptyText: 'Nothing listed this week' }
	];
}

export function hubScheduledCalendarStates(): StateLike[] {
	const pop = fixtures(SCHEDULED_WEEK_SAMPLE);
	return [
		{ name: 'populated', when: 'Default Mon-Sun week view (Dec 14-20, 2026, fixed clock 12:00 Europe/Lisbon) with detail closed', shows: 'Full-width 00-24 scrolling week grid (.cal-time-scroll) scrolled to 11:00 with thin now line at 12:00, fixed day headers, blank empty days, "Lisbon time" pill, quiet scope line, earlier/later indicators, and agenda list below 900px', fixtureProps: pop },
		{ name: 'month', when: 'User switches to Month view via button#pg-view-month', shows: '7-column Monday-start December 2026 month grid with coloured dots per day (tapping a day opens its list)', fixtureProps: fixtures(MONTH_RUNS), reach: { clicks: [{ selector: 'button#pg-view-month' }] } },
		{ name: 'filterTracker', when: 'User clicks Tracker filter button#pg-tracker', shows: 'Only Tracker runs visible; Claude runs hidden', fixtureProps: pop, reach: { clicks: [{ selector: 'button#pg-tracker' }] } },
		{ name: 'filterClaude', when: 'User clicks Claude filter button#pg-claude', shows: 'Only Claude runs visible; Tracker runs hidden', fixtureProps: pop, reach: { clicks: [{ selector: 'button#pg-claude' }] } },
		{ name: 'filterAll', when: 'User clicks Tracker then All button#pg-all', shows: 'All 5 runs visible again in the week calendar', fixtureProps: pop, reach: { clicks: [{ selector: 'button#pg-tracker' }, { selector: 'button#pg-all' }] } },
		{ name: 'detailOpen', when: 'User clicks a run in the calendar', shows: 'Detail panel ([data-part="ScheduledDetail"]) opens with ScheduledCard (beside grid on desktop, inline directly below the tapped run inside the agenda list on tablet/phone) with Close and disabled Open chat reason', fixtureProps: pop, reach: { clicks: [{ selector: 'button.cal-event', nth: 0 }] } },
		{ name: 'detailEscapeCloses', when: 'User opens run detail and presses Escape', shows: 'Detail closes and focus returns to clicked run button', fixtureProps: pop, reach: { clicks: [{ selector: 'button.cal-event', nth: 0 }, { selector: 'button.cal-event', nth: 0, press: 'Escape' }], expectClosedAfter: ['[data-part="ScheduledDetail"]'], expectFocusedAfter: 'button.cal-event' } },
		{ name: 'openChatUnavailable', when: 'User opens run detail when Open chat has no live run id', shows: 'Open chat button disabled with visible reason ("Chat is not available for scheduled runs yet."), never a dead button', fixtureProps: fixtures(SCHEDULED_WEEK_SAMPLE, { openChatUnavailableReason: 'Chat is not available for scheduled runs yet.' }), reach: { clicks: [{ selector: 'button.cal-event', nth: 0 }] } },
		{ name: 'overlappingRuns', when: '3 runs share Tue Dec 15 10:00 Europe/Lisbon', shows: 'First two concurrent runs stand side by side, third shows "+1 more"', fixtureProps: fixtures(OVERLAP_RUNS) },
		{ name: 'overflowingDay', when: '5 runs fall on Tue Dec 15 in Month view', shows: 'Month cell shows coloured dots / at most 3 runs plus "+2 more" button opening the day list', fixtureProps: fixtures(OVERFLOW_DAY_RUNS), reach: { clicks: [{ selector: 'button#pg-view-month' }] } },
		{ name: 'manyPastDue', when: 'Multiple earlier runs exist before the current week', shows: 'Summary strip "4 earlier runs without a result" opens earlier runs agenda without flooding the week grid', fixtureProps: fixtures(MANY_PAST_RUNS, { earlierWithoutResultCount: 4 }) },
		{ name: 'longTitle', when: 'A scheduled run has a long title (up to 500 chars)', shows: 'Compact block clamps to 2 lines cleanly; full title wraps in detail panel without overflow', fixtureProps: fixtures([makeRun('run-long-1', LONG_TITLE, 'claude', 'scheduled', '2026-12-16T11:00:00.000Z', 'Jordan Smith', 'Daily'), SCHEDULED_WEEK_SAMPLE[3]]) },
		{ name: 'summerDst', when: 'Summer date (UTC+1) in Europe/Lisbon with 23:30 UTC run rolling into next Lisbon day 00:30', shows: '"Lisbon time" pill and run placed on Thu Jul 16 at 00:30 in Europe/Lisbon (not Jul 15 UTC)', fixtureProps: fixtures(SUMMER_DST_RUNS, {}, '2026-07-15T12:00:00.000Z') },
		{ name: 'empty', when: 'No runs are scheduled for the visible week', shows: 'Visible empty-state message "Nothing listed this week"', fixtureProps: fixtures([]) },
		{ name: 'nextWeek', when: 'User clicks Next week button#pg-next', shows: 'Calendar advances to Dec 21-27, 2026 and opens at its first run "Next week tracker sweep"', fixtureProps: fixtures(NEXT_WEEK_RUNS), reach: { clicks: [{ selector: 'button#pg-next' }] } },
		{ name: 'loading', when: 'loading prop is true while ReadScheduled fetches runs', shows: 'Calm loading notice "Loading scheduled runs…"', fixtureProps: fixtures([], { loading: true }) },
		{ name: 'error', when: 'loadError prop carries a ReadScheduled failure message', shows: 'Visible error notice "Could not load scheduled runs right now. Try again in a moment." with "Try again" button (button#pg-retry, 44px on phone) calling onRetry once', fixtureProps: fixtures([], { loadError: 'Could not load scheduled runs right now. Try again in a moment.' }), reach: { clicks: [{ selector: 'button#pg-retry' }], action: { prop: 'onRetry', outcome: 'resolves', expectedCalls: 1 }, expectedActionCalls: 1 } },
		{ name: 'phoneAgenda', when: 'Populated week rendered on phone (390px) or tablet (<900px)', shows: 'Two-row toolbar (44px touch targets) and day-grouped agenda list opening with today in view and no inner scroll box', fixtureProps: fixtures([SCHEDULED_WEEK_SAMPLE[0], SCHEDULED_WEEK_SAMPLE[2], SCHEDULED_WEEK_SAMPLE[3]]) },
		{ name: 'disabled', notApplicable: 'Scheduled calendar has no disabled page mode; unavailable Open chat is covered by openChatUnavailable.' },
		{ name: 'offline', notApplicable: 'Offline banner is owned by HubPagesShell.' },
		{ name: 'pending approval', notApplicable: 'Scheduled runs do not carry approval requests; Vault owns approvals.' }
	];
}
