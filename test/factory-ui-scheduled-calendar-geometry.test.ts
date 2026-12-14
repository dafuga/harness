import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { weekCalendar } from '../packages/reports/src/helpers/attention-timing/weekCalendar';
import { auditCalendarGeometryIssues, collectCalendarGeometryMetrics } from '../src/commands/development-tooling/factory-command/factoryRunUiEyeCalendar';
import type { RenderedDomSnapshot } from '../src/commands/development-tooling/factory-command/factoryRunUiEyeChecks.types';
import { loadChromium } from '../src/services/planning-collaboration/design-canvas-service/loadChromium';
import { normalizeProposalPlan } from '../src/commands/development-tooling/factory-command/uiWiringReplayNormalize';
import { SCHEDULED_FIXED_CLOCK, SCHEDULED_LISBON_TZ, SCHEDULED_WEEK_SAMPLE } from '../src/commands/development-tooling/factory-command/uiWiringScheduledStates';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import type { UiWiringPlan } from '../src/commands/development-tooling/factory-command/uiWiringSource.types';

const REJECTED_FLAT_PATH = join(
	process.cwd(),
	'output/ember/opus/builds/093445/Scheduled/rejected/2/packages/reports/src/built/components/ScheduledCalendar.svelte'
);
const SCHEDULED_PIN_PATH = existsSync(join(process.cwd(), 'output/ember/opus/pins/Scheduled.input.json'))
	? join(process.cwd(), 'output/ember/opus/pins/Scheduled.input.json')
	: '/Users/danielfugere/projects/harness-hub-ember/output/ember/opus/pins/Scheduled.input.json';

const baseSnap = (calendarWeek: RenderedDomSnapshot['calendarWeek']): RenderedDomSnapshot => ({
	isShell: false,
	viewport: { width: 1440, height: 900 },
	rootText: 'Scheduled',
	rootRect: { top: 0, left: 0, right: 1440, bottom: 900, width: 1440, height: 900 },
	firstContentTop: 0,
	h1s: [{ text: 'Scheduled', visible: true }],
	headings: [{ tag: 'H1', text: 'Scheduled', visible: true }],
	cards: [],
	looseIconsOrButtons: 0,
	clippedTexts: [],
	countLabels: [],
	visibleItemCount: 5,
	sectionTexts: ['Scheduled'],
	calendarWeek
});

describe('Scheduled calendar geometry eye-check & model-free code-part buildability proof', () => {
	test('rejects 093445/rejected/2 flat list (1 column + wrong vertical height) and accepts 7-column positioned week grid in Playwright', async () => {
		const cal = weekCalendar(SCHEDULED_WEEK_SAMPLE, Date.parse(SCHEDULED_FIXED_CLOCK), SCHEDULED_LISBON_TZ, 'week');
		const chromium = await loadChromium(process.cwd());
		const browser = await chromium.launch({ headless: true });
		try {
			// 1. Flat list matching 093445/Scheduled/rejected/2 (1 column, stacked top-to-bottom)
			const flatItems = cal.blocks
				.map((b) => `<li><button type="button" class="cal-event cal-block"><span>${b.timeLabel}</span><span>${b.title}</span></button></li>`)
				.join('');
			const flatHtml = `<!doctype html><html><head><style>
				.cal-time-scroll{max-height:440px;overflow-y:auto;width:1100px}
				.cal-time-body{display:grid;grid-template-columns:54px minmax(0,1fr);height:1104px}
				.cal-hours-col{width:54px;height:1104px}
				.cal-runs{list-style:none;margin:0;padding:10px;display:flex;flex-direction:column;gap:8px}
				button.cal-event{width:100%;height:48px}
			</style></head><body><section data-part="HubScheduledPage"><div class="cal-time-scroll" data-calendar-scroll="week-body"><div class="cal-time-body"><div class="cal-hours-col"></div><ul class="cal-runs">${flatItems}</ul></div></div></section></body></html>`;
			if (existsSync(REJECTED_FLAT_PATH)) {
				const raw = readFileSync(REJECTED_FLAT_PATH, 'utf8');
				expect(raw).toContain("<ul class='cal-runs'");
			}
			const p1 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
			await p1.setContent(flatHtml);
			const flatMetrics = await collectCalendarGeometryMetrics(p1, 'HubScheduledPage');
			await p1.close();
			const flatIssues = auditCalendarGeometryIssues(baseSnap(flatMetrics.calendarWeek), { expectedSections: [], state: 'populated' }, '1440x900');
			expect(flatIssues.some((i) => i.includes('collapsed into 1 column'))).toBe(true);
			expect(flatIssues.some((i) => i.includes('of week body height instead of'))).toBe(true);

			// 2. Correct 7-column positioned week grid using topPct/heightPct inline geometry
			const tracks = cal.days
				.map((d, idx) => {
					const dayBlocks = cal.blocks
						.filter((b) => b.dayIndex === idx)
						.map((b) => `<button type="button" class="cal-event" data-top-pct="${b.topPct}" style="position:absolute;top:${b.topPct}%;height:${b.heightPct}%;left:${(b.lane / b.lanes) * 100}%;width:${100 / b.lanes}%;"><span>${b.timeLabel}</span><span>${b.title}</span></button>`)
						.join('');
					return `<div class="cal-day-track" data-day="${d.key}">${dayBlocks}</div>`;
				})
				.join('');
			const goodHtml = `<!doctype html><html><head><style>
				.cal-time-scroll{max-height:440px;overflow-y:auto;width:1100px}
				.cal-time-body{display:grid;grid-template-columns:54px repeat(7,minmax(0,1fr));height:1104px;position:relative}
				.cal-hours-col{width:54px;height:1104px}
				.cal-day-track{position:relative;height:1104px}
				button.cal-event{box-sizing:border-box;padding:4px}
			</style></head><body><section data-part="HubScheduledPage"><div class="cal-time-scroll" data-calendar-scroll="week-body"><div class="cal-time-body"><div class="cal-hours-col"></div>${tracks}</div></div></section></body></html>`;
			const p2 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
			await p2.setContent(goodHtml);
			const goodMetrics = await collectCalendarGeometryMetrics(p2, 'HubScheduledPage');
			await p2.close();
			const goodIssues = auditCalendarGeometryIssues(baseSnap(goodMetrics.calendarWeek), { expectedSections: [], state: 'populated' }, '1440x900');
			expect(goodIssues).toEqual([]);
		} finally {
			await browser.close();
		}
	});

	test('proves normalized Scheduled plan is buildable under code-part rules without a model', () => {
		const rawWiring = existsSync(SCHEDULED_PIN_PATH)
			? structuredClone(JSON.parse(readFileSync(SCHEDULED_PIN_PATH, 'utf8')).approvedPlan.uiWiring)
			: {
					target: 'HubScheduledPage',
					kind: 'page',
					design: [{ viewport: 'desktop', html: '<main class="ny"><div class="cal-toolbar"></div><section class="cal-board"><div class="cal-time-wrap"><div class="cal-head-row"></div><div class="cal-time-scroll" data-calendar-scroll="week-body"><div class="cal-time-body"><div class="cal-hours-col"></div><div class="cal-day-track"><div class="cal-now-line"></div><button class="cal-event cal-block"></button></div></div></div></div></section></main>', css: 'main.ny{padding:0;margin:0;display:flex;flex-direction:column;gap:24px}' }],
					bindings: [
						{ kind: 'field', selector: 'main h1', label: 'title', component: 'packages/reports/src/built/components/PageHeading.svelte', prop: 'title', factory: 'ui-local', step: 'title', port: 'title', apiRequest: 'local only', module: 'output/built-factories/ui-local/steps/title/title.ts', moduleSha256: null, definitionSha256: null },
						{ kind: 'field', selector: 'section.cal-board', label: 'Scheduled runs', component: 'packages/reports/src/built/pages/HubScheduledPage.svelte', prop: 'scheduled', factory: 'ReadScheduled', step: 'read-scheduled', port: 'runs', apiRequest: 'GET /api/scheduled', module: 'output/built-factories/ReadScheduled/steps/read-scheduled/read-scheduled.ts', moduleSha256: null, definitionSha256: null },
						{ kind: 'field', selector: 'section.cal-board, [data-part="ScheduledCalendar"]', label: 'Calendar runs', component: 'packages/reports/src/built/components/ScheduledCalendar.svelte', prop: 'runs', factory: 'ReadScheduled', step: 'read-scheduled', port: 'runs', apiRequest: 'GET /api/scheduled', module: 'output/built-factories/ReadScheduled/steps/read-scheduled/read-scheduled.ts', moduleSha256: null, definitionSha256: null },
						{ kind: 'field', selector: 'section.cal-detail', label: 'Run', component: 'packages/reports/src/built/components/ScheduledCard.svelte', prop: 'run', factory: 'ReadScheduled', step: 'read-scheduled', port: 'runs', apiRequest: 'GET /api/scheduled', module: 'output/built-factories/ReadScheduled/steps/read-scheduled/read-scheduled.ts', moduleSha256: null, definitionSha256: null }
					],
					inventory: [],
					states: [{ name: 'populated', when: 'Loaded', shows: 'Calendar', fixtureProps: {} }],
					issues: []
				};
		const { plan } = normalizeProposalPlan(rawWiring);
		const calComp = `<script lang="ts">
import type { ScheduledCalendarProps } from './ScheduledCalendar.types';
let { runs = [], view = 'week', rangeLabel = '', days = [], hours = [], blocks = [], now = null, agenda = [], month = [], earlierWithoutResultCount = 0, selectRun }: ScheduledCalendarProps = $props();
function handleSelect(id: string) { selectRun?.(id); }
</script>
<section class="cal-board" data-part="ScheduledCalendar" data-field="runs" aria-label="Scheduled calendar">
  <span class="cal-range" data-field="rangeLabel">{rangeLabel}</span>
  {#if earlierWithoutResultCount > 0}<div class="cal-earlier-bar" data-field="earlierWithoutResultCount">{earlierWithoutResultCount} earlier runs without a result</div>{/if}
  {#if runs.length === 0 && blocks.length === 0}
    <p class="cal-scope-note">Nothing listed this week</p>
  {:else if view === 'month'}
    <div class="cal-month-grid" data-field="month">{#each month as cell (cell.key)}<div class="cal-month-cell">{cell.dayNumber}</div>{/each}</div>
  {:else}
    <div class="cal-time-wrap">
      <div class="cal-head-row" data-field="days"><div class="cal-axis-corner"></div>{#each days as d (d.key)}<div class="cal-col-head"><span class="cal-day-name">{d.label}</span><span class="cal-day-num">{d.dateLabel}</span></div>{/each}</div>
      <div class="cal-time-scroll" data-calendar-scroll="week-body">
        <div class="cal-time-body">
          <div class="cal-hours-col" data-field="hours">{#each hours as h (h)}<div class="cal-hour-label">{h}</div>{/each}</div>
          {#each days as d, dayIdx (d.key)}
            <div class="cal-day-track">
              {#if now && now.dayIndex === dayIdx}<div class="cal-now-line" aria-label="Current time" style="top: {now.topPct}%;"></div>{/if}
              {#each blocks.filter((b) => b.dayIndex === dayIdx) as b (b.id)}
                <button type="button" class="cal-event cal-block" data-action="selectRun" data-top-pct={b.topPct} style="top: {b.topPct}%; height: {b.heightPct}%; left: {(b.lane / b.lanes) * 100}%; width: {100 / b.lanes}%;" onclick={() => handleSelect(b.id)}>
                  <span class="cal-block-top">{b.timeLabel}</span>
                  <span class="cal-block-title">{b.title}</span>
                </button>
              {/each}
            </div>
          {/each}
        </div>
      </div>
    </div>
    <div class="cal-agenda" data-field="agenda">{#each agenda as group (group.dayKey)}<div><h3>{group.dayLabel}</h3>{#each group.items as item (item.id)}<span class="cal-agenda-item">{item.timeLabel} {item.title}</span>{/each}</div>{/each}</div>
  {/if}
</section>
<style>
.cal-board{width:100%;box-sizing:border-box;display:flex;flex-direction:column;gap:12px}
.cal-time-scroll{max-height:440px;overflow-y:auto;position:relative}
.cal-time-body{display:grid;grid-template-columns:54px repeat(7,minmax(0,1fr));height:1104px;position:relative}
.cal-day-track{position:relative;height:1104px}
.cal-now-line{position:absolute;left:0;right:0;height:2px;z-index:1}
.cal-event{position:absolute;z-index:2;box-sizing:border-box}
</style>`;
		const cardComp = `<script lang="ts">
import type { ScheduledCardProps } from './ScheduledCard.types';
import { timeLabel } from '$reports/helpers/strings/formatTime';
import { statusLabel } from '$reports/helpers/strings/humanize';
let { run, openChat }: ScheduledCardProps = $props();
</script>
<section class="cal-detail" data-part="ScheduledCard" data-field="run">
  <h2>{run.title}</h2>
  <p>{timeLabel(run.dueAt)} · {statusLabel(run.dueState)}</p>
  <button id="pg-open-chat" type="button" data-action="openChat" onclick={openChat}>Open chat</button>
</section>
<style>.cal-detail{width:100%;box-sizing:border-box;display:flex;flex-direction:column;gap:8px}</style>`;
		const pageComp = `<script lang="ts">
import PageHeading from '../components/PageHeading.svelte';
import ScheduledCalendar from '../components/ScheduledCalendar.svelte';
import ScheduledCard from '../components/ScheduledCard.svelte';
import type { HubScheduledPageProps } from './HubScheduledPage.types';
let { scheduled = [], referenceDate = '', view = 'week', rangeLabel = '', days = [], hours = [], blocks = [], now = null, agenda = [], month = [], earlierWithoutResultCount = 0, loading = false, loadError = null, openChatUnavailableReason = null, all, tracker, claude, prevRange, today, nextRange, viewWeek, viewMonth, selectRun, closeDetail, openEarlierRuns, onRetry, openChat }: HubScheduledPageProps = $props();
let activeSource = $state('all');
let activeView = $state(view);
let selectedId = $state<string | null>(null);
const visibleRuns = $derived(activeSource === 'all' ? scheduled : scheduled.filter((r) => r.source === activeSource));
const visibleBlocks = $derived(activeSource === 'all' ? blocks : blocks.filter((b) => b.source === activeSource));
const selectedRun = $derived(selectedId ? scheduled.find((r) => r.id === selectedId) ?? null : null);
function onAll() { activeSource = 'all'; all?.(); }
function onTracker() { activeSource = 'tracker'; tracker?.(); }
function onClaude() { activeSource = 'claude'; claude?.(); }
function onWeek() { activeView = 'week'; viewWeek?.(); }
function onMonth() { activeView = 'month'; viewMonth?.(); }
function onClose() { selectedId = null; closeDetail?.(); }
</script>
<main class="ny" data-part="HubScheduledPage" data-reference-date={referenceDate}>
  <PageHeading title="Scheduled" />
  <div class="cal-toolbar">
    <button id="pg-prev" type="button" data-action="prevRange" onclick={prevRange}>Prev</button>
    <button id="pg-today" type="button" data-action="today" onclick={today}>Today</button>
    <button id="pg-next" type="button" data-action="nextRange" onclick={nextRange}>Next</button>
    <span class="cal-range" data-field="rangeLabel">{rangeLabel}</span>
    <span class="cal-tz">Lisbon time</span>
    <button id="pg-view-week" type="button" data-action="viewWeek" aria-pressed={activeView === 'week'} onclick={onWeek}>Week</button>
    <button id="pg-view-month" type="button" data-action="viewMonth" aria-pressed={activeView === 'month'} onclick={onMonth}>Month</button>
    <button id="pg-all" type="button" data-action="all" aria-pressed={activeSource === 'all'} onclick={onAll}>All</button>
    <button id="pg-tracker" type="button" data-action="tracker" aria-pressed={activeSource === 'tracker'} onclick={onTracker}>Tracker</button>
    <button id="pg-claude" type="button" data-action="claude" aria-pressed={activeSource === 'claude'} onclick={onClaude}>Claude</button>
    <button id="pg-earlier-runs" type="button" data-action="openEarlierRuns" onclick={openEarlierRuns}>Earlier</button>
  </div>
  {#if loading}
    <p data-status="loading" data-field="loading">{loading ? 'Loading scheduled runs…' : ''}</p>
  {:else if loadError}
    <div data-status="error" data-field="loadError"><p>{loadError}</p><button id="pg-retry" type="button" data-action="onRetry" onclick={onRetry}>Try again</button></div>
  {:else}
    <div data-field="scheduled">
      <ScheduledCalendar runs={visibleRuns} view={activeView} {rangeLabel} {days} {hours} blocks={visibleBlocks} {now} {agenda} {month} {earlierWithoutResultCount} {selectRun} />
    </div>
    {#if selectedRun}
      <aside data-part="ScheduledDetail">
        <ScheduledCard run={selectedRun} {openChat} />
        {#if openChatUnavailableReason}<p class="cal-disabled-reason" data-field="openChatUnavailableReason">{openChatUnavailableReason}</p>{/if}
        <button id="pg-close-detail" type="button" data-action="closeDetail" onclick={onClose}>Close</button>
      </aside>
    {/if}
  {/if}
</main>
<style>
main.ny{padding:0;margin:0;display:flex;flex-direction:column;gap:24px;width:100%;box-sizing:border-box}
.cal-toolbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
</style>`;
		const cleanBundle = JSON.stringify({
			files: [
				{ path: 'packages/reports/src/built/components/ScheduledCalendar.svelte', content: calComp },
				{ path: 'packages/reports/src/built/components/ScheduledCard.svelte', content: cardComp },
				{ path: 'packages/reports/src/built/pages/HubScheduledPage.svelte', content: pageComp }
			]
		});
		const cleanIssues = verifyUi(
			plan as unknown as UiWiringPlan,
			cleanBundle,
			undefined,
			undefined,
			new Set(['packages/reports/src/built/components/PageHeading.svelte'])
		);
		expect(cleanIssues).toEqual([]);

		// Regression: putting technical values (topPct, referenceDate, view, blocks.length) in sr-only MUST be refused
		const srOnlyHackCal = calComp.replace(
			'<div class="cal-now-line" aria-label="Current time" style="top: {now.topPct}%;"></div>',
			'<div class="cal-now-line" style="top: {now.topPct}%;"><span class="sr-only">{now.topPct}</span></div>'
		);
		const srOnlyHackPage = pageComp.replace(
			'<span class="cal-tz">Lisbon time</span>',
			'<span class="cal-tz">Lisbon time<span class="sr-only">{referenceDate}</span><span class="sr-only">{view}</span><span class="sr-only">{blocks.length}</span></span>'
		);
		const hackBundle = JSON.stringify({
			files: [
				{ path: 'packages/reports/src/built/components/ScheduledCalendar.svelte', content: srOnlyHackCal },
				{ path: 'packages/reports/src/built/components/ScheduledCard.svelte', content: cardComp },
				{ path: 'packages/reports/src/built/pages/HubScheduledPage.svelte', content: srOnlyHackPage }
			]
		});
		const hackIssues = verifyUi(
			plan as unknown as UiWiringPlan,
			hackBundle,
			undefined,
			undefined,
			new Set(['packages/reports/src/built/components/PageHeading.svelte'])
		);
		expect(hackIssues.some((i) => i.includes('Technical value in sr-only/aria-hidden') && i.includes('now.topPct'))).toBe(true);
		expect(hackIssues.some((i) => i.includes('Technical value in sr-only/aria-hidden') && i.includes('referenceDate'))).toBe(true);
		expect(hackIssues.some((i) => i.includes('Technical value in sr-only/aria-hidden') && i.includes('view'))).toBe(true);
		expect(hackIssues.some((i) => i.includes('Technical value in sr-only/aria-hidden') && i.includes('blocks.length'))).toBe(true);
	});
});
