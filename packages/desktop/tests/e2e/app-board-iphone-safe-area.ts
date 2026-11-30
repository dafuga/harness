import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import type {
	HomeAgent,
	HomeOpenAsk,
	OwnerHomeSnapshot
} from '../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';
import { captureBoardState, noSidewaysScroll, openBoardProjects, tasks } from './app-board-fixture';
import { sampleHome } from './app-board-sample';
import { ago } from './app-board-sample-work';

/** iPhone 16 Pro Max logical CSS viewport and Dynamic Island / home indicator insets. */
export const phoneProMax = { width: 440, height: 956 };
export const proMaxInsets = { top: 62, bottom: 34 };
const takeoverTitle = 'Harness container browser: private takeover for card entry';
export const nov30SessionSubtitle = `${takeoverTitle} · daniel-primary-mbp`;

/** MOCK DATA. Adds the Nov 30 named session with a long subtitle for safe-area and truncation checks. */
export function sampleHomeWithLongSession(): OwnerHomeSnapshot {
	const home = sampleHome();
	const since = ago(12);
	const agent: HomeAgent = {
		id: 'harness-takeover',
		name: 'harness',
		state: 'needs-you',
		sessions: 1,
		tasks: [
			{
				itemId: 'harness-takeover',
				title: takeoverTitle,
				machine: 'daniel-primary-mbp'
			}
		],
		subAgents: { sessions: 0, tasks: [] },
		itemId: 'harness-takeover',
		task: takeoverTitle,
		machine: 'daniel-primary-mbp',
		model: 'claude-sonnet-5-5',
		since,
		question: 'Ready for private card entry takeover?',
		messages: []
	};
	const ask: HomeOpenAsk = {
		itemId: 'harness-takeover',
		agentId: 'harness-takeover',
		agentName: 'harness',
		title: takeoverTitle,
		question: 'Ready for private card entry takeover?',
		options: [
			{ label: 'Start takeover', effect: 'Opens the private browser session.', recommended: true },
			{ label: 'Wait', effect: 'Keeps the session paused.' }
		],
		since
	};
	const chief = {
		...home.agents[0],
		task: 'Watching sessions across Harness container browser private takeover and desktop sync'
	};
	return {
		...home,
		agents: [chief, agent, ...home.agents.slice(1)],
		openAsks: [ask, ...(home.openAsks ?? [])]
	};
}

/** Asserts that a complete header frame (and every visible child control) clears the top safe area. */
export async function expectHeaderClearsSafeArea(header: Locator, label: string) {
	await expect(header, `${label} header is visible`).toBeVisible();
	const frame = (await header.boundingBox())!;
	expect
		.soft(frame.y, `${label} header frame clears ${proMaxInsets.top}px`)
		.toBeGreaterThanOrEqual(proMaxInsets.top);
	const children = header.locator(':scope > *');
	for (let index = 0; index < (await children.count()); index++) {
		const child = children.nth(index);
		if (!(await child.isVisible())) continue;
		const box = (await child.boundingBox())!;
		expect
			.soft(box.y, `${label} child ${index} clears ${proMaxInsets.top}px`)
			.toBeGreaterThanOrEqual(proMaxInsets.top);
	}
}

/** Asserts a subtitle stays on one truncated line with ellipsis and does not overflow horizontally. */
export async function expectSingleLineTruncated(subtitle: Locator, label: string) {
	await expect(subtitle, `${label} subtitle is visible`).toBeVisible();
	const m = await subtitle.evaluate((el) => {
		const s = getComputedStyle(el);
		const lh = Number.parseFloat(s.lineHeight) || Number.parseFloat(s.fontSize) * 1.4;
		return {
			whiteSpace: s.whiteSpace,
			overflowX: s.overflowX,
			textOverflow: s.textOverflow,
			height: el.getBoundingClientRect().height,
			lineHeight: lh,
			scrollWidth: el.scrollWidth,
			clientWidth: el.clientWidth
		};
	});
	expect.soft(m.whiteSpace, `${label} white-space`).toBe('nowrap');
	expect.soft(m.overflowX, `${label} overflow-x`).toBe('hidden');
	expect.soft(m.textOverflow, `${label} text-overflow`).toBe('ellipsis');
	expect.soft(m.height, `${label} stays on 1 line`).toBeLessThanOrEqual(m.lineHeight * 1.45);
	expect.soft(m.scrollWidth, `${label} truncates inside container`).toBeGreaterThan(m.clientWidth);
}

/** Asserts a fixed bottom bar keeps its interactive buttons above the home indicator safe area. */
async function expectBottomBarClearsIndicator(bar: Locator, label: string) {
	await expect(bar).toBeVisible();
	const buttons = bar.locator('button, summary');
	const limit = phoneProMax.height - proMaxInsets.bottom;
	for (let index = 0; index < (await buttons.count()); index++) {
		const item = buttons.nth(index);
		if (!(await item.isVisible())) continue;
		const box = (await item.boundingBox())!;
		expect
			.soft(box.y + box.height, `${label} control ${index} clears ${limit}px`)
			.toBeLessThanOrEqual(limit);
	}
}

async function auditNov30SessionChat(page: Page, info: TestInfo) {
	await page.getByRole('button', { name: /^Agents,/ }).click();
	const dock = page.getByRole('dialog', { name: 'Agents' });
	await expectHeaderClearsSafeArea(dock.locator('.hd-head'), 'Agents dock');
	await captureBoardState(page, info, 'promax-agents-dock');
	await dock.getByRole('button', { name: /^harness\b/ }).click();
	const chat = page.getByRole('dialog', { name: 'Chat with harness' });
	await expectHeaderClearsSafeArea(chat.locator('.hd-head'), 'Nov 30 harness session chat');
	const sub = chat.locator('.hd-sub');
	await expect(sub).toHaveText(nov30SessionSubtitle);
	await expectSingleLineTruncated(sub, 'Nov 30 harness session');
	await captureBoardState(page, info, 'promax-session-chat');
	await noSidewaysScroll(page);
	await chat.getByRole('button', { name: 'Close agents' }).click();
}

async function auditSheetsAndScopes(page: Page, info: TestInfo) {
	const tabs = page.getByRole('navigation', { name: 'Main tabs' });
	await expectHeaderClearsSafeArea(page.locator('.hh-topbar'), 'Home topbar');
	await expectBottomBarClearsIndicator(tabs, 'Home bottom tabbar');
	for (const scope of ['Work', 'Personal', 'Both']) {
		await page.getByRole('button', { name: scope, exact: true }).click();
		await expectHeaderClearsSafeArea(page.locator('.hh-topbar'), `Home (${scope})`);
	}
	await tasks(page, 'phone').click();
	await expectHeaderClearsSafeArea(page.locator('.hh-topbar'), 'Tasks board');
	await page.getByRole('button', { name: 'Answer' }).first().click();
	const detail = page.getByRole('dialog').filter({ has: page.locator('.hh-dialog-head') });
	await expectHeaderClearsSafeArea(detail.locator('.hh-dialog-head'), 'Task detail sheet');
	await captureBoardState(page, info, 'promax-task-detail');
	await detail.getByRole('button', { name: 'Close viewer' }).click();
	await tabs.getByRole('button', { name: 'Reminders', exact: true }).click();
	await page.getByRole('button', { name: 'New reminder' }).first().click();
	const reminderDialog = page.getByRole('dialog', { name: 'New reminder' });
	await expectHeaderClearsSafeArea(reminderDialog.locator('.hh-dialog-head'), 'New reminder sheet');
	await reminderDialog.getByRole('button', { name: 'Close viewer' }).click();
}

async function auditAgentsAndConnectionSheets(page: Page, info: TestInfo) {
	const tabs = page.getByRole('navigation', { name: 'Main tabs' });
	await tabs.getByRole('button', { name: 'Agents', exact: true }).click();
	await page.getByRole('button', { name: 'Add agent' }).click();
	const newAgent = page.getByRole('dialog', { name: 'New agent' });
	await expectHeaderClearsSafeArea(newAgent.locator('.pa-dialog-head'), 'New agent dialog');
	expect.soft((await newAgent.boundingBox())!.y, 'New agent phone sheet covers top edge').toBe(0);
	await captureBoardState(page, info, 'promax-new-agent');
	await newAgent.getByRole('button', { name: 'Close' }).click();
	await page.getByRole('button', { name: 'Open chat with Chief of Staff' }).click();
	const overlay = page.getByRole('complementary', { name: 'Chief of Staff chat' });
	await expectHeaderClearsSafeArea(overlay.locator('.hp-chat-head'), 'Personal chat overlay');
	await expectSingleLineTruncated(overlay.locator('.hp-chat-sub'), 'Personal chat overlay');
	await expectBottomBarClearsIndicator(
		overlay.locator('.hp-chat-compose'),
		'Personal chat compose'
	);
	await captureBoardState(page, info, 'promax-personal-chat');
	await overlay.getByRole('button', { name: 'Close Chief of Staff chat' }).click();
	await openBoardProjects(page, 'phone');
	const projects = page.getByRole('dialog', { name: 'Projects' });
	await expectHeaderClearsSafeArea(projects.locator('.hh-dialog-head'), 'Projects sheet');
	await projects.getByRole('button', { name: 'Close viewer' }).click();
	await page.getByRole('button', { name: 'Account', exact: true }).click();
	await page.getByRole('button', { name: 'Connection', exact: true }).click();
	const conn = page.getByRole('dialog', { name: 'Connection' });
	await expectHeaderClearsSafeArea(conn.locator('.viewer-header'), 'Connection sheet');
	await captureBoardState(page, info, 'promax-connection');
	await conn.getByRole('button', { name: 'Close viewer' }).click();
}

async function auditSecondaryRoutes(page: Page, info: TestInfo) {
	await page.goto('/?view=needs-you');
	await expectHeaderClearsSafeArea(page.locator('.hh-topbar'), 'Needs you route');
	await captureBoardState(page, info, 'promax-needs-you');
	await page.goto('/tracker');
	const inboxHome = page.getByRole('link', { name: 'Home', exact: true });
	await expect(inboxHome).toBeVisible();
	expect
		.soft((await inboxHome.boundingBox())!.y, 'Inbox Home clears 62px')
		.toBeGreaterThanOrEqual(proMaxInsets.top);
	await captureBoardState(page, info, 'promax-inbox');
	await page.goto('/settings');
	const back = page.getByRole('link', { name: 'Back to home' });
	await expect(back).toBeVisible();
	expect
		.soft((await back.boundingBox())!.y, 'Settings back clears 62px')
		.toBeGreaterThanOrEqual(proMaxInsets.top);
	await captureBoardState(page, info, 'promax-settings');
}

/** Runs the full iPhone 16 Pro Max safe-area and subtitle truncation audit across every screen. */
export async function auditIphoneProMaxSafeArea(page: Page, info: TestInfo) {
	await auditSheetsAndScopes(page, info);
	await auditNov30SessionChat(page, info);
	await auditAgentsAndConnectionSheets(page, info);
	await auditSecondaryRoutes(page, info);
}
