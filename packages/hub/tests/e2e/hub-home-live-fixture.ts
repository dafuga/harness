import { expect } from '../../../../test/support/browserTest';
import type { Page } from '@playwright/test';
import { buildHomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLiveOverview';
import {
	buildHomeSnapshot,
	noProviders
} from '../../../reports/src/lib/projects-sessions/hub-home/homeTrackerProjection';
import { readTrackerSources } from '../../../reports/src/lib/projects-sessions/project-overview/projectOverviewTracker';
import {
	expectedComputerOrder,
	seedLaunchPause,
	recordedTrackerFetch,
	type RecordedTracker
} from '../../test/support/recordedTracker';
import { cardPanel, column } from './hub-home-click-through';
import { hubHomeFixture } from './hub-home-fixture';
import { captureNeedsYou } from './hub-home-capture';
import { linkedComputersFixture } from './linked-computers-fixture';
import { liveWorkspaceFixture } from './hub-workspace-fixture';
import {
	boardComputerName,
	boardModel
} from '../../../reports/src/components/projects-sessions/hub-home/hubHomeBoardText';

/** What an updated Mac answers `homeSnapshot` with, built from the recorded Tracker reading. */
export async function macAnswer(tracker: RecordedTracker) {
	const now = Date.parse(tracker.recordedAt);
	const sources = await readTrackerSources(recordedTrackerFetch(tracker), true);
	return {
		...buildHomeSnapshot(sources, noProviders, now),
		liveOverview: buildHomeLiveOverview(sources, now)
	};
}

/** Hub as it runs in production: the owner is signed in and nothing is uploaded or stored. */
export async function productionHome(page: Page, answer?: object, live = false) {
	await hubHomeFixture(page, 'default');
	await liveWorkspaceFixture(page);
	const requests: { method: string; path: string }[] = [];
	page.on('request', (request) =>
		requests.push({ method: request.method(), path: new URL(request.url()).pathname })
	);
	await page.route('**/api/hub-home', (route) =>
		route.fulfill({ json: { granted: true, snapshot: null, controlled: [], live } })
	);
	if (answer) await linkedComputersFixture(page, answer);
	return requests;
}

export function seedLiveDisposition(tracker: RecordedTracker) {
	seedLaunchPause(tracker);
	const live = new Set(
		tracker.runs.filter((run) => run.ended_at === null).map((run) => run.item_id)
	);
	const [queued, blocked] = tracker.items.filter((item) => !live.has(item.id));
	queued.title = 'Synthetic queued task';
	queued.status = 'open';
	blocked.status = 'blocked';
	blocked.blocked_reason = 'Waiting on Daniel';
	tracker.runs = tracker.runs.filter(
		(run) => run.item_id !== queued.id && run.item_id !== blocked.id
	);
	tracker.runs.push({
		id: 2000,
		item_id: queued.id,
		node: 'studio-mac',
		model: 'gpt-6.2-sol',
		effort: null,
		state: 'queued',
		outcome: null,
		started_at: null,
		ended_at: null,
		queued_at: Date.parse(tracker.recordedAt),
		failure_reason: 'Tracker host is at session capacity'
	});
	return blocked.title;
}

/** The card of one task, found by its title in one column. */
export const taskCard = (
	page: Page,
	name: 'To do' | 'In progress' | 'Waiting' | 'Done',
	title: string
) =>
	column(page, name)
		.getByRole('listitem')
		.filter({ has: page.getByRole('button', { name: title, exact: true }) });

export const columnCount = (page: Page, name: 'In progress' | 'Done') =>
	column(page, name).locator('.hb-column-head .hb-count');

async function openCard(
	page: Page,
	name: 'To do' | 'In progress' | 'Waiting',
	title: string,
	check: { card?: RegExp; panel: RegExp }
) {
	await page.getByRole('searchbox', { name: 'Search tasks' }).fill(title);
	const card = taskCard(page, name, title);
	const group = page.getByRole('group', { name: 'Show one column' });
	if (await group.isVisible()) await group.getByRole('button', { name: new RegExp(name) }).click();
	if (check.card) await expect(card).toContainText(check.card);
	const trigger = card.getByRole('button', { name: title, exact: true });
	await trigger.click();
	const panel = cardPanel(page);
	await expect(panel).toContainText(check.panel);
	await captureNeedsYou(page, `board-detail-${name}`, panel);
	await panel.getByRole('button', { name: 'Close' }).click();
	await expect(trigger).toBeFocused();
}

/** A queued job, a block that waits on Daniel and a paused launch each keep their own words. */
export async function expectLiveDisposition(page: Page, blockedTitle: string) {
	await openCard(page, 'To do', 'Synthetic queued task', {
		card: /Queued #2,000/,
		panel: /Waiting for a slot/
	});
	await openCard(page, 'Waiting', blockedTitle, {
		card: /Waiting on Daniel/,
		panel: /Waiting on Daniel/
	});
	await openCard(page, 'To do', 'Waiting on CI maintenance', {
		card: /Launch paused/,
		panel: /Automatic launch paused by operator until .+, Lisbon time/
	});
	await page.getByRole('searchbox', { name: 'Search tasks' }).fill('');
}

/** Every job live now is a card In progress that says where it runs. */
export async function expectLiveCards(page: Page, tracker: RecordedTracker, titles: string[]) {
	const live = column(page, 'In progress');
	await expect(columnCount(page, 'In progress')).toHaveText(String(titles.length));
	const more = live.getByRole('button', { name: /^Show \d+ more$/ });
	while (await more.count()) await more.click();
	await expect(live.locator('.hb-card')).toHaveCount(titles.length);
	for (const title of titles) {
		const item = tracker.items.find((entry) => entry.title === title)!;
		const run = tracker.runs.find(
			(entry) => entry.item_id === item.id && entry.state === 'running' && !entry.ended_at
		)!;
		const card = taskCard(page, 'In progress', title);
		await expect(card).toBeVisible();
		await expect(card.getByRole('list', { name: 'Model and computer' })).toContainText(
			boardComputerName(run.node)!
		);
		await expect(card).toContainText(
			boardModel(run.effort ? `${run.model}:${run.effort}` : run.model)!
		);
	}
}

/** The tasks that are live now and wait on nothing, each listed once however many runs it has. */
export function liveTitles(tracker: RecordedTracker, asked: string[]) {
	const live = tracker.runs.filter((run) => run.state === 'running' && run.ended_at === null);
	const ids = new Set(live.map((run) => run.item_id));
	return tracker.items
		.filter((item) => ids.has(item.id) && !asked.includes(item.id))
		.filter((item) => item.status !== 'blocked' && item.status !== 'done')
		.map((item) => item.title);
}

export async function expectNoSidewaysScroll(page: Page, width: number) {
	const wide = await page.evaluate(() => document.documentElement.scrollWidth);
	expect(wide).toBeLessThanOrEqual(width);
}

export async function expectComputerWorkload(page: Page, device: string, titles: string[]) {
	const computers = page.getByRole('list', { name: 'Computers' });
	await expect(computers.getByRole('button')).toHaveText(
		expectedComputerOrder.map((name) => new RegExp(`^\\s*${boardComputerName(name)}`)),
		{ useInnerText: true }
	);
	const trigger = computers.getByRole('button', { name: /^MacBook 2/ });
	await captureNeedsYou(page, `host-work-${device}`, computers);
	const header = trigger.locator('.hb-meter-head');
	await expect(header).toHaveText(/MacBook 2\s*Overloaded\s*2 sessions/);
	await expect(computers.getByRole('button', { name: /^dcnuc3/ })).toContainText('0 sessions');
	await expect(computers.getByRole('button', { name: /^Box\b/ })).toContainText('0 sessions');
	await expect(computers.locator('.hb-computer-work')).toHaveCount(expectedComputerOrder.length);
	const nameFits = await header
		.locator('strong')
		.evaluate((name) => name.scrollWidth <= name.clientWidth);
	expect(nameFits, 'the overloaded computer name fits beside its status and session count').toBe(
		true
	);
	await expect(trigger.getByText('CPU', { exact: true })).toBeVisible();
	await expect(trigger.getByText('3.5 load / 10 cores', { exact: true })).toBeVisible();
	await expect(trigger.getByText('RAM', { exact: true })).toBeVisible();
	await expect(trigger.getByText('52 / 64 GB used', { exact: true })).toBeVisible();
	await expect(computers).not.toContainText(/pressure not reported|5-min load/i);
	await expect(trigger.locator('.hb-bar')).toHaveCount(2);
	const heights = await computers
		.getByRole('button')
		.evaluateAll((buttons) =>
			buttons.map((button) => Math.round(button.getBoundingClientRect().height))
		);
	expect(new Set(heights).size, 'online and offline computer cards have the same height').toBe(1);
	await trigger.click();
	const detail = page.getByRole('dialog', { name: 'harbor-mbp-2' });
	await expect(detail).toBeVisible();
	await captureNeedsYou(page, `host-detail-${device}`);
	await expect(detail).toContainText('memory pressure is critical');
	await expect(detail).toContainText('Critical pressure');
	await expect(detail).not.toContainText(/model processes|test runners/i);
	await expect(detail).toContainText('12 GB free of 64 GB');
	await expect(detail).toContainText('3.5 load / 10 cores');
	await expect(detail).toContainText('6.5 estimated free cores');
	await expect(detail).toContainText('45.5 GB free');
	await expect(detail).toContainText(/CPU 42% \/ 80% ·\s+RAM\s+61% \/ 75% target/);
	for (const title of titles) await expect(detail.getByText(title)).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(detail).toBeHidden();
	await expect(trigger).toBeFocused();
	const offline = computers.getByRole('button', { name: /^Box.*Offline/s });
	await offline.click();
	const offlineDetail = page.getByRole('dialog', { name: 'grok-box' });
	await expect(offlineDetail).toContainText('No current resource reading');
	await offlineDetail.getByRole('button', { name: 'Close' }).click();
	await expect(offline).toBeFocused();
}
