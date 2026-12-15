import { expect, test, type Page } from '../../../../test/support/browserTest';
import { homeReadVersion } from '../../../remote/src/models/networking-security/RemoteValues';
import { linkedComputersFixture } from './linked-computers-fixture';

// Acceptance browser test for the first real-data preview pages (NeedsYouList + NeedsYouAnswer)
// over a FAKE encrypted device connection (LinkedReadsService -> homeOpenAsks + homeChat).
// Uses 100% invented questions and names; zero sample rows, zero cloud fallback, zero left-out mentions.

const VIEWPORTS = [
	{ name: 'desktop', width: 1440, height: 900 },
	{ name: 'tablet', width: 768, height: 1024 },
	{ name: 'phone', width: 390, height: 844 }
] as const;

const SAMPLE_LEAK_STRINGS = [
	'Review launch checklist',
	'Approve the release plan',
	'Approve vault access for release build',
	'Sample data'
];

const LEFT_OUT_RE = /\bleft[- ]?out\b|\bomitted\b|\bpersonal item/i;

const INVENTED_ASKS = [
	{
		itemId: 'syn-ask-1',
		agentId: 'Sample Builder',
		agentName: 'Sample Builder',
		title: 'Approve synthetic cache window',
		question: 'Which synthetic cache window should the test runner use?',
		since: '2026-12-14T10:00:00.000Z',
		options: [
			{ label: 'Keep 15 minutes', effect: 'Faster refresh in local tests', recommended: true },
			{ label: 'Use 60 minutes', effect: 'Fewer reads during long runs' }
		]
	},
	{
		itemId: 'syn-ask-2',
		agentId: 'Sample Planner',
		agentName: 'Sample Planner',
		title: 'Confirm synthetic retry limit',
		question: 'How many synthetic retries should run before pausing?',
		since: '2026-12-14T10:05:00.000Z',
		options: [
			{ label: 'Stop after 2', effect: 'Shorter cycle', recommended: true },
			{ label: 'Stop after 3', effect: 'One extra repair round' }
		]
	}
];

function livePath(route: string): string {
	const base = (process.env.FIRST_REAL_PAGE_BASE_URL ?? '').replace(/\/$/, '');
	return `${base}${route}?data=live`;
}

async function stubSignedInAuth(page: Page, cloudCalls: string[]) {
	await page.route('**/api/auth/status', (route) =>
		route.fulfill({
			status: 200,
			json: {
				configured: true,
				signedIn: true,
				actor: { id: 'syn-actor', name: 'Alex Tester', email: 'alex@example.invalid' }
			}
		})
	);
	await page.route('**/api/hub-home/**', (route) => {
		cloudCalls.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`);
		return route.fulfill({
			status: 403,
			json: { error: 'Cloud hub-home APIs must not be called in live mode' }
		});
	});
}

async function assertCleanLiveSurface(page: Page, pageErrors: string[], cloudCalls: string[]) {
	expect(pageErrors).toEqual([]);
	expect(cloudCalls).toEqual([]);
	expect(await page.locator('[data-sample-banner="true"]').count()).toBe(0);
	const bodyText = await page.locator('body').innerText();
	for (const leak of SAMPLE_LEAK_STRINGS) {
		expect(bodyText, `Sample string "${leak}" leaked in live mode`).not.toContain(leak);
	}
	expect(bodyText, 'Website must show nothing about left-out/omitted items').not.toMatch(
		LEFT_OUT_RE
	);
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
	);
	expect(overflow, 'Horizontal overflow detected').toBe(false);
}

test.setTimeout(90_000);

function taskReads(asks: Array<{ itemId: string; title: string; since: string }>) {
	const at = new Date().toISOString();
	const common = { version: homeReadVersion, status: 'ready', readAt: at, changedAt: at };
	const columns = ['needs-you', 'blocked', 'progress', 'todo', 'done'].map((column, n) => {
		const cards = Array.from({ length: n ? 10 : asks.length }, (_, i) => {
			const ask = n ? undefined : asks[i];
			const itemId = ask?.itemId ?? 'fixture-' + n + '-' + i;
			const title =
				ask?.title ??
				(i === 1
					? 'Check how the regional scheduling calendar handles a postponed visit when the booking coordinator has already sent a revised notice to every participant in the original group. Follow up with the service desk before closing the request.'
					: 'Review accessibility notes for the regional scheduling calendar ' + n + '-' + i);
			return {
				column,
				kind: 'task',
				project: 'Orchard',
				ask,
				row: {
					key: itemId,
					itemId,
					title,
					state: 'queued',
					status: ['blocked', 'blocked', 'in_progress', 'open', 'done'][n],
					outcome: null,
					stage: null,
					now: 'Review the schedule',
					owner: null,
					computer: null,
					model: null,
					startedAt: null,
					updatedAt: at
				}
			};
		});
		return { column, cards, offset: 0, total: cards.length };
	});
	return {
		homeTasksBoard: () => ({ ...common, columns }),
		homeOpenAsks: () => ({ ...common, asks, total: asks.length }),
		homeTaskDetail: (input?: unknown) => {
			const card = columns
				.flatMap((c) => c.cards)
				.find((c) => c.row.itemId === (input as { itemId: string }).itemId);
			return {
				...common,
				task: card
					? {
							card,
							ask: card.ask ?? null,
							notes: [{ at, text: 'The revised calendar is ready for review.' }]
						}
					: null
			};
		}
	};
}

for (const kind of ['deploy', 'money', 'secret'] as const) {
	test(
		'inline ' + kind + ' requires a fresh visible confirmation for the exact option',
		async ({ page }) => {
			const chats: Array<Record<string, unknown>> = [];
			const errors: string[] = [];
			const cloud: string[] = [];
			page.on('pageerror', (error) => errors.push(error.message));
			await stubSignedInAuth(page, cloud);
			const asks = [{ ...INVENTED_ASKS[0], confirm: kind }, INVENTED_ASKS[1]];
			await linkedComputersFixture(page, undefined, chats, ({ id }) => ({ id, status: 'sent' }), {
				reads: taskReads(asks)
			});
			await page.goto(livePath('/preview/needs-you'), { waitUntil: 'domcontentloaded' });
			const card = page.locator('article.ask-card').filter({ hasText: asks[0].title });
			const choose = card.getByRole('button', { name: /Use 60 minutes/ });
			await expect(choose).toBeVisible({ timeout: 20_000 });
			await expect(card.getByText('Other reply')).toHaveCount(0);
			await choose.click();
			const confirm = card.getByRole('button', { name: 'Confirm', exact: true });
			await expect(confirm).toBeVisible();
			await expect(card).toContainText('Use 60 minutes');
			await expect(card).toContainText('Fewer reads during long runs');
			await confirm.evaluate((button: HTMLButtonElement) => button.click());
			await card.getByRole('button', { name: 'Cancel' }).click();
			await expect(confirm).toHaveCount(0);
			expect(chats).toHaveLength(0);
			await card.getByRole('button', { name: /Keep 15 minutes/ }).click();
			await expect(card).toContainText('Keep 15 minutes');
			await expect(card).not.toContainText('Use 60 minutes');
			expect(chats).toHaveLength(0);
			await confirm.click();
			await expect(card).toBeHidden({ timeout: 200 });
			await expect(page.getByText('Sent: Keep 15 minutes', { exact: true })).toBeVisible();
			expect(chats).toHaveLength(1);
			expect(chats[0]).toMatchObject({
				itemId: asks[0].itemId,
				kind: 'answer',
				option: 1,
				text: 'Keep 15 minutes',
				confirmed: true
			});
			await expect(card).toBeHidden({ timeout: 8000 });
			await expect(page.getByText(asks[1].title)).toBeVisible();
			await assertCleanLiveSurface(page, errors, cloud);
		}
	);
}

const explanations = [
	'Keep the current review window for another week. The team will see changes shortly after they arrive and can respond before the next meeting. The test runners will keep checking four times an hour, even on quiet days. You can change this later without losing any results.',
	'Check once an hour instead. This reduces routine requests during long jobs. People waiting for the latest results may have to wait up to an hour before a change appears.',
	'Run a check only when someone opens the report. This keeps the background queue free for other work, but nobody receives an automatic update while the report is closed. Anyone who needs a current figure must open the report before sharing it with the group.'
];
const detail300 = explanations[0] + ' You can switch back anytime.';
const detail350 =
	explanations[2] +
	' The first person to open the report each morning waits for updated figures before sharing it.';

for (const { width, height } of VIEWPORTS) {
	test('full explanations and instant dismissal at ' + width, async ({ page }) => {
		await page.setViewportSize({ width, height });
		const chats: Array<Record<string, unknown>> = [];
		const errors: string[] = [],
			cloud: string[] = [];
		page.on('pageerror', (e) => errors.push(e.message));
		await stubSignedInAuth(page, cloud);
		const asks = [2, 3].map((count, i) => ({
			...INVENTED_ASKS[i],
			agentId: 'agent-sample-000' + i,
			title: i ? 'Choose the report schedule' : 'Review the queue schedule',
			question:
				'How often should the ' +
				(i ? 'report' : 'queue') +
				' refresh during the trial? Several groups rely on these results at different times of day. Choose the balance between quick updates and time available for other work before the next reporting period begins.',
			options: [detail300, explanations[1], detail350].slice(0, count).map((effect, j) => ({
				label: ['Every 15 minutes', 'Every hour', 'Only when opened'][j],
				effect,
				...(j === 0 ? { recommended: true } : {})
			}))
		}));
		let answered = false;
		await linkedComputersFixture(
			page,
			undefined,
			chats,
			async ({ id }) => {
				await new Promise((resolve) => setTimeout(resolve, 5000));
				answered = true;
				return { id, status: 'sent' };
			},
			{ reads: taskReads(asks) }
		);
		await page.goto(livePath('/preview/needs-you'));
		await expect(page).toHaveURL(/preview\/tasks\?column=needs-you/, { timeout: 20000 });
		const cards = page.locator('article.ask-card');
		await expect(cards).toHaveCount(2, { timeout: 20_000 });
		if (process.env.LIVE3_PICTURES) {
			await page.screenshot({ path: process.env.LIVE3_PICTURES + '/' + width + '-first.png' });
			await page.setViewportSize({ width, height: 4200 });
		}
		for (const [i, ask] of asks.entries()) {
			const card = cards.nth(i);
			await expect(card.getByText(ask.question, { exact: true })).toBeVisible();
			await expect(card.getByText(ask.agentName)).toBeVisible();
			const options = card.locator('button.ask-option');
			await expect(options).toHaveCount(ask.options.length);
			for (const [j, opt] of ask.options.entries()) {
				const effect = options.nth(j).getByText(opt.effect, { exact: true });
				await expect(effect).toBeVisible();
				const sizes = await effect.evaluate((el) => {
					const style = getComputedStyle(el);
					const px = parseFloat(style.fontSize);
					return [px, parseFloat(style.lineHeight) / px, el.scrollHeight - el.clientHeight];
				});
				expect(sizes[0]).toBeGreaterThanOrEqual(15);
				expect(sizes[0]).toBeLessThanOrEqual(16);
				expect(sizes[1]).toBeCloseTo(1.45, 1);
				expect(sizes[2]).toBeLessThanOrEqual(1);
			}
			const boxes = await options.evaluateAll((nodes) =>
				nodes.map((el) => el.getBoundingClientRect().toJSON())
			);
			expect(boxes[1].top).toBeGreaterThanOrEqual(boxes[0].bottom);
			if (process.env.LIVE3_PICTURES)
				await card.screenshot({
					path: process.env.LIVE3_PICTURES + '/' + width + '-' + ask.options.length + '.png'
				});
		}
		if (process.env.LIVE3_PICTURES)
			await page.screenshot({
				path: process.env.LIVE3_PICTURES + '/' + width + '-tasks.png',
				fullPage: true
			});
		await page.setViewportSize({ width, height });
		const first = cards.filter({ hasText: asks[0].title });
		await first.locator('button.ask-option').first().click();
		await expect(first).toHaveCount(0, { timeout: 200 });
		await expect(cards.first().locator('button.ask-option').first()).toBeFocused();
		expect(answered).toBe(false);
		await expect(page.getByText('Sent: Every 15 minutes', { exact: true })).toBeVisible({
			timeout: 10000
		});
		expect(chats).toHaveLength(1);
		expect(chats[0]).toMatchObject({
			itemId: asks[0].itemId,
			option: 1,
			text: 'Every 15 minutes',
			agentId: asks[0].agentId
		});
		expect(chats[0].confirmed).not.toBe(true);
		await assertCleanLiveSurface(page, errors, cloud);
	});
}

test('rapid answers keep identity, double tap is ignored and a refusal restores row order', async ({
	page
}) => {
	await stubSignedInAuth(page, []);
	const asks = [1, 2, 3, 4, 5].map((n) => ({
		...INVENTED_ASKS[0],
		itemId: 'syn-rapid-' + n,
		title: 'Review batch ' + n
	}));
	const chats: Array<Record<string, unknown>> = [];
	await linkedComputersFixture(
		page,
		undefined,
		chats,
		async (input: { id: string; itemId: string }) => {
			await new Promise((resolve) => setTimeout(resolve, 1500));
			return { id: input.id, status: input.itemId === asks[2].itemId ? 'refused' : 'sent' };
		},
		{ reads: taskReads(asks) }
	);
	await page.goto(livePath('/preview/needs-you'));
	await expect(page).toHaveURL(/preview\/tasks\?column=needs-you/, { timeout: 20000 });
	const cards = page.locator('article.ask-card');
	await expect(cards).toHaveCount(5, { timeout: 20_000 });
	await cards.first().locator('button.ask-option').first().dblclick();
	await expect(cards).toHaveCount(4, { timeout: 200 });
	await cards.first().locator('button.ask-option').nth(1).click();
	await cards.first().locator('button.ask-option').first().click();
	await expect(cards).toHaveCount(2, { timeout: 200 });
	await expect.poll(() => chats.length).toBe(3);
	expect(chats.map((c) => [c.itemId, c.option])).toEqual([
		[asks[0].itemId, 1],
		[asks[1].itemId, 2],
		[asks[2].itemId, 1]
	]);
	await expect(cards).toHaveCount(3);
	await expect(cards.first()).toContainText(asks[2].title);
	await expect(
		cards
			.first()
			.getByRole('alert')
			.filter({ hasText: /Not sent.*question has changed/ })
	).toBeVisible();
	expect(chats).toHaveLength(3);
});

for (const { width, height } of VIEWPORTS) {
	test('notification and typed reply stay in Tasks ' + width, async ({ page }) => {
		await page.setViewportSize({ width, height });
		const chats: Array<Record<string, unknown>> = [];
		await stubSignedInAuth(page, []);
		await linkedComputersFixture(page, undefined, chats, undefined, {
			reads: taskReads(INVENTED_ASKS)
		});
		await page.goto(livePath('/preview/needs-you/syn-ask-2'));
		await expect(page).toHaveURL(/preview\/tasks\?.*question=syn-ask-2/, { timeout: 20000 });
		await expect(page.getByRole('heading', { name: 'Tasks', exact: true })).toBeVisible();
		await expect(page.getByRole('link', { name: 'Needs you', exact: true })).toHaveCount(0);
		const card = page.locator('article.ask-card').filter({ hasText: INVENTED_ASKS[1].title });
		await expect(card.locator('.ask-option').first()).toBeFocused({ timeout: 15000 });
		await card.getByText('Other reply').click();
		const modal = page.getByRole('dialog');
		await modal.locator('textarea').fill('Use a separate queue.');
		await modal.getByText('Send reply').click();
		await expect.poll(() => chats.length).toBe(1);
		expect(chats[0]).toMatchObject({ itemId: 'syn-ask-2', text: 'Use a separate queue.' });
		await expect(card).toHaveCount(0);
	});
	test('empty inbox and task detail ' + width, async ({ page }) => {
		await page.setViewportSize({ width, height });
		await stubSignedInAuth(page, []);
		await linkedComputersFixture(page, undefined, [], undefined, { reads: taskReads([]) });
		await page.goto(livePath('/preview/tasks'));
		const lane = page.locator('section[data-column="blocked"]');
		await expect(page.locator('section[data-column="todo"]')).toBeVisible({ timeout: 20000 });
		const lanes = page.locator('section[data-column]');
		expect(
			await lanes.evaluateAll((els) => els.map((el) => el.getAttribute('data-column')))
		).toEqual(['todo', 'blocked', 'progress', 'done']);
		const tabs = page.locator('.tabs button');
		if (await tabs.first().isVisible())
			await expect(tabs).toHaveText([/^To do/, /^Blocked/, /^In progress/, /^Done/]);
		await expect(page.locator('[data-column="needs-you"]')).toHaveCount(0);
		if (width === 1440) {
			const boxes = await page
				.locator('section[data-column]')
				.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top));
			expect(boxes).toHaveLength(4);
			const left = await lanes.evaluateAll((els) =>
				els.map((el) => el.getBoundingClientRect().left)
			);
			expect(left.every((x, i) => !i || x > left[i - 1])).toBe(true);
			expect(new Set(boxes).size).toBe(1);
		}
		if (process.env.LIVE3_PICTURES)
			await page.screenshot({ path: process.env.LIVE3_PICTURES + '/' + width + '-board.png' });
		if (await tabs.first().isVisible()) await tabs.nth(1).click();
		await expect(lane).toBeVisible();
		const titles = lane.locator('button.title');
		const styles = await titles.evaluateAll((nodes) =>
			nodes.map((node) => {
				const style = getComputedStyle(node);
				return {
					color: style.color,
					font: style.fontFamily,
					clipped:
						node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1
				};
			})
		);
		expect(new Set(styles.map((s) => s.color)).size).toBe(1);
		expect(styles.every((s) => !s.clipped)).toBe(true);
		await titles.nth(1).click();
		await expect(page.getByRole('dialog').getByRole('heading')).toContainText(
			'closing the request.'
		);
		expect(await page.getByRole('dialog').evaluate((el) => getComputedStyle(el).fontFamily)).toBe(
			styles[0].font
		);
		await expect(page.getByRole('dialog')).toContainText(
			'The revised calendar is ready for review.'
		);
		if (process.env.LIVE3_PICTURES)
			await page.screenshot({ path: process.env.LIVE3_PICTURES + '/' + width + '-detail.png' });
	});
}

function privateBoard() {
	const work = taskReads([]);
	const at = new Date().toISOString();
	const stamp = { readAt: at, changedAt: at };
	const actions: string[] = [];
	let done = false;
	let permit = crypto.randomUUID();
	const itemId = 'garden1234';
	const card = () => ({
		column: done ? 'done' : 'todo',
		kind: 'task',
		project: 'Garden',
		row: {
			...work.homeTasksBoard().columns[3].cards[0].row,
			itemId,
			key: 'item:' + itemId,
			title: 'Plant the mint seedlings',
			now: 'Upcoming · Sat 21 Nov, 10:00',
			status: done ? 'done' : 'open'
		}
	});
	const reads = {
		...work,
		personalTasksBoard: () => ({
			...stamp,
			columns: ['todo', 'blocked', 'progress', 'done'].map((column) => {
				const cards = column === card().column ? [card()] : [];
				return { column, cards, offset: 0, total: cards.length };
			})
		}),
		personalTaskDetail: () => ({
			...stamp,
			permit,
			task: { card: card(), ask: null, notes: [{ at, text: 'Use the blue pot.' }] }
		}),
		personalCompletion: (input?: unknown) => {
			const action = done ? 'undo' : 'done';
			expect(input).toEqual({
				itemId,
				action,
				permit,
				version: homeReadVersion,
				epoch: expect.any(String)
			});
			actions.push(action);
			done = !done;
			permit = crypto.randomUUID();
			return done ? { status: 'closed', open: 0, permit } : { status: 'reopened' };
		}
	};
	return { reads, actions };
}

for (const { width, height } of VIEWPORTS) {
	test('Work to Personal, Done, Undo, Feedback isolation and back ' + width, async ({ page }) => {
		const { reads, actions } = privateBoard();
		const calls: string[] = [];
		await page.setViewportSize({ width, height });
		await stubSignedInAuth(page, calls);
		await linkedComputersFixture(page, undefined, [], undefined, { reads });
		page.on('request', (r) => {
			if (
				/Plant the mint seedlings|Private fixture note|garden1234/.test(
					r.url() + (r.postData() || '')
				)
			)
				calls.push('unexpected plaintext');
		});
		await page.goto(livePath('/preview/tasks'));
		const work = page.locator('[data-column="todo"] button.title').first();
		const mint = page.getByRole('button', { name: 'Plant the mint seedlings' });
		const snap = async (name: string) => {
			if (process.env.LIVE3_PICTURES)
				await page.screenshot({
					path: process.env.LIVE3_PICTURES + '/' + width + '-personal-' + name + '.png'
				});
		};
		await expect(work).toContainText('Review accessibility', { timeout: 20000 });
		await expect(mint).toHaveCount(0);
		await page.locator('[data-action="personalScope"]').click();
		await expect(mint).toBeVisible();
		await expect(page.locator('body')).not.toContainText('Review accessibility');
		await expect(page.locator('[data-column="needs-you"]')).toHaveCount(0);
		await snap('board');
		await mint.click();
		const dialog = page.getByRole('dialog');
		await expect(dialog).toContainText('Use the blue pot.');
		await snap('detail');
		await dialog.getByRole('button', { name: 'Done', exact: true }).click();
		await expect(page.locator('.toast span')).toHaveText('Closed.');
		await expect(page.locator('[data-column="todo"] button.title')).toHaveCount(0);
		await snap('closed');
		await page.getByRole('button', { name: 'Undo', exact: true }).click();
		await expect(page.locator('.toast span')).toHaveText('Reopened.');
		await expect(mint).toBeVisible();
		expect(actions).toEqual(['done', 'undo']);
		await page.getByRole('button', { name: 'Dismiss', exact: true }).click();
		const box = (await mint.boundingBox())!;
		await page.locator('.fb-trigger').click();
		await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
		await expect(page.locator('.fb-note img')).toBeVisible();
		await page.getByLabel('Note', { exact: true }).fill('Private fixture note');
		await snap('feedback');
		await page.locator('.fb-send').click();
		await expect(page.locator('.fb-note')).toContainText('Delivery unconfirmed');
		await page.keyboard.press('Escape');
		await page.locator('[data-action="workScope"]').click();
		await expect(work).toContainText('Review accessibility');
		await expect(page.locator('body')).not.toContainText('Plant the mint seedlings');
		await expect(page.locator('.fb-note')).toHaveCount(0);
		expect(calls).toEqual([]);
	});
}

test('Personal offline has no stale Work cards or actions', async ({ page }) => {
	await stubSignedInAuth(page, []);
	await linkedComputersFixture(page, undefined, [], undefined, { reads: taskReads([]) });
	await page.goto(livePath('/preview/tasks'));
	await expect(page.locator('button.title').first()).toBeVisible({ timeout: 20000 });
	await page.route(/\/api\/remote\/hosts\?linked=1$/, (route) =>
		route.fulfill({
			json: { computers: [{ hostId: 'b'.repeat(40), name: 'Offline', online: false }] }
		})
	);
	await page.locator('[data-action="personalScope"]').click();
	await expect(page.getByText('No linked computer answered.')).toBeVisible();
	await expect(page.locator('button.title,dialog,.toast')).toHaveCount(0);
	if (process.env.LIVE3_PICTURES)
		await page.screenshot({ path: process.env.LIVE3_PICTURES + '/personal-offline.png' });
});

test('signed out Tasks cannot switch scope or read linked computers', async ({ page }) => {
	let reads = 0;
	await page.route('**/api/auth/status', (route) =>
		route.fulfill({ json: { configured: true, signedIn: false, clientId: 'example.invalid' } })
	);
	await page.route('**/api/auth/challenge', (route) =>
		route.fulfill({ json: { nonce: 'mock', csrf: 'mock' } })
	);
	await page.route('**/api/remote/**', (route) => {
		reads++;
		return route.abort();
	});
	await page.route('https://accounts.google.com/**', (r) =>
		r.fulfill({
			contentType: 'application/javascript',
			body: 'window.google={accounts:{id:{initialize(){},renderButton(el){el.innerHTML="<button>Sign in with Google</button>"}}}}'
		})
	);
	await page.goto(livePath('/preview/tasks'));
	await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
	await expect(page.locator('[data-action="personalScope"],button.title,.fb-trigger')).toHaveCount(
		0
	);
	expect(reads).toBe(0);
});

const shapes = [
	[420, 420],
	[640, 240],
	[240, 520]
];
async function inventedTiles(page: Page) {
	return page.evaluate(
		(sizes) =>
			[...sizes, ...sizes].map(([w, h], i) => {
				const canvas = document.createElement('canvas');
				canvas.width = w;
				canvas.height = h;
				const ctx = canvas.getContext('2d')!;
				ctx.fillStyle = i < 3 ? '#154761' : '#275b45';
				ctx.fillRect(0, 0, w, h);
				for (let y = 0; y < h; y += 60)
					for (let x = 0; x < w; x += 60) {
						ctx.fillStyle = ((x + y) / 60 + i) % 3 ? '#faf2d0' : '#ef915e';
						ctx.beginPath();
						ctx.arc(x + 30, y + 30, 24, (i * Math.PI) / 2, ((i + 1.5) * Math.PI) / 2);
						ctx.fill();
					}
				ctx.strokeStyle = '#edb961';
				ctx.lineWidth = 8;
				ctx.strokeRect(4, 4, w - 8, h - 8);
				return canvas.toDataURL();
			}),
		shapes
	);
}
async function pictureReads(page: Page, errors: string[]) {
	const { reads } = privateBoard();
	const tiles = await inventedTiles(page);
	const keys = tiles.map((_, i) => 'faceba5e' + String(i + 1).repeat(56));
	const board = reads.homeTasksBoard();
	Object.assign(board.columns[3].cards[0], { pictureIds: keys.slice(0, 3) });
	const personal = reads.personalTasksBoard();
	Object.assign(personal.columns[0].cards[0], { pictureIds: keys.slice(3) });
	function image(input: unknown, privateSide: boolean) {
		const { id, picture, itemId } = input as Record<string, string>;
		const key = privateSide ? picture : id;
		const index = keys.indexOf(key);
		if (
			index < 0 ||
			index >= 3 !== privateSide ||
			itemId !== (privateSide ? 'garden1234' : 'fixture-3-0')
		) {
			errors.push('crossed scopes');
			return null;
		}
		return { markdown: 'Tile', images: { [key]: tiles[index] } };
	}
	return {
		tiles,
		reads: {
			...reads,
			homeTasksBoard: () => board,
			personalTasksBoard: () => personal,
			homeDocument: (input?: unknown) => image(input, false),
			personalTaskDetail: (input?: unknown) => image(input, true)
		}
	};
}
for (const { width, height } of VIEWPORTS) {
	test(
		'Encrypted square, wide and tall pictures on Work and Personal ' + width,
		async ({ page }) => {
			const errors: string[] = [];
			await page.setViewportSize({ width, height });
			const { tiles, reads } = await pictureReads(page, errors);
			await stubSignedInAuth(page, errors);
			await linkedComputersFixture(page, undefined, [], undefined, { reads });
			page.on('request', (r) => {
				if (/faceba5e|garden1234|iVBORw0KGgo/.test(r.url() + (r.postData() || '')))
					errors.push('plaintext');
			});
			await page.goto(livePath('/preview/tasks'));
			const part = page.locator('[data-part="TaskPictureCard"]');
			const thumb = part.locator('.openDialog img');
			for (const side of ['work', 'personal']) {
				if (side === 'personal') await page.locator('[data-action="personalScope"]').click();
				for (const [index, size] of shapes.entries()) {
					if (index) await part.locator(':scope > .controls .next').click();
					const expected = tiles[index + (side === 'personal' ? 3 : 0)];
					await expect(thumb).toBeVisible();
					await expect(part.locator('.openDialog svg')).toHaveCount(0);
					await expect(part.locator('.openDialog')).toHaveAccessibleName(/Enlarge picture/);
					await expect(part.locator('.openDialog')).toHaveCSS('cursor', 'zoom-in');
					const actions = page.locator('.corner-actions');
					await expect(actions).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
					await expect(actions).toHaveCSS('pointer-events', 'none');
					await expect(actions.locator('#chief-btn')).toHaveCSS('pointer-events', 'auto');
					await expect(actions.locator('.fb-trigger')).toHaveCSS('pointer-events', 'auto');
					expect(
						await actions.evaluate(
							(el) =>
								el.getBoundingClientRect().top <
								el.parentElement!.querySelector('main')!.getBoundingClientRect().bottom
						)
					).toBe(true);
					await page.evaluate(async () => {
						await document.fonts.ready;
					});
					for (const view of ['card', 'large']) {
						if (view === 'large') await thumb.click();
						const img = view === 'large' ? part.locator('dialog[open] img') : thumb;
						await expect
							.poll(
								() =>
									img.evaluateAll(
										(nodes, src) => nodes.length === 1 && nodes[0].getAttribute('src') === src,
										expected
									),
								{ timeout: 20000 }
							)
							.toBe(true);
						await expect(img).toBeVisible();
						expect(
							await img.evaluate(async (node: HTMLImageElement) => {
								await node.decode();
								return [node.naturalWidth, node.naturalHeight, getComputedStyle(node).objectFit];
							})
						).toEqual([...size, 'contain']);
						await img.scrollIntoViewIfNeeded();
						if (process.env.LIVE3_PICTURES)
							await page.screenshot({
								path:
									process.env.LIVE3_PICTURES +
									'/' +
									width +
									'-tiles-' +
									side +
									'-' +
									index +
									'-' +
									view +
									'.png'
							});
					}
					await page.keyboard.press('Escape');
					await expect(part.locator('dialog')).toBeHidden();
				}
				await assertCleanLiveSurface(page, [], errors);
			}
			await page.locator('[data-action="workScope"]').click();
			await expect
				.poll(() =>
					thumb.evaluateAll((nodes, src) => nodes[0]?.getAttribute('src') === src, tiles[0])
				)
				.toBe(true);
			expect(errors).toEqual([]);
		}
	);
}

for (const { width, height } of VIEWPORTS) {
	test(
		'MOCK encrypted Work draft copies exact text without delivery ' + width,
		async ({ page }) => {
			const errors: string[] = [];
			const draft = {
				recipient: 'Morgan',
				body: '  Hi Morgan,\n\nThe revised schedule is ready.\n<Review> ✓  '
			};
			const { reads } = privateBoard();
			const board = reads.homeTasksBoard();
			const first = board.columns[3].cards[0];
			first.row.title = 'MOCK · Review the revised schedule';
			Object.assign(first, { draftRecipient: draft.recipient });
			await page.setViewportSize({ width, height });
			await stubSignedInAuth(page, errors);
			await linkedComputersFixture(page, undefined, [], undefined, {
				reads: {
					...reads,
					homeTasksBoard: () => board,
					homeTaskDetail: (input?: unknown) => {
						const response = reads.homeTaskDetail(input);
						if (response.task?.card.row.itemId === first.row.itemId)
							Object.assign(response.task, { draft });
						return response;
					}
				}
			});
			await page.addInitScript(() => {
				const writes: string[] = [];
				Object.defineProperty(window, 'mockWrites', { value: writes });
				Object.defineProperty(navigator, 'clipboard', {
					value: {
						writeText: async (text: string) => {
							if (writes.length) throw new Error('Denied');
							writes.push(text);
						}
					}
				});
			});
			page.on('request', (r) => {
				if (/Morgan|revised schedule|outgoing-drafts/.test(r.url() + (r.postData() ?? '')))
					errors.push('unexpected plaintext or delivery request');
			});
			await page.goto(livePath('/preview/tasks'));
			const lane = page.locator('section[data-column="todo"]');
			const label = lane.getByText('Draft for Morgan', { exact: true });
			await expect(label).toBeVisible({ timeout: 20000 });
			await expect(page.getByText('Hi Morgan,', { exact: false })).toHaveCount(0);
			const shot = async (state: string) => {
				await page.evaluate(async () => {
					await document.fonts.ready;
					await Promise.all(
						Array.from(document.images)
							.filter((img) => img.getBoundingClientRect().width > 0)
							.map((img) => img.decode())
					);
					await new Promise<void>((done) =>
						requestAnimationFrame(() => requestAnimationFrame(() => done()))
					);
				});
				if (process.env.LIVE3_PICTURES)
					await page.screenshot({
						path: process.env.LIVE3_PICTURES + '/' + width + '-draft-' + state + '.png'
					});
			};
			await shot('board');
			await lane.getByRole('button', { name: first.row.title }).click();
			const dialog = page.getByRole('dialog');
			const card = dialog.locator('[data-part="TaskDraftCard"][data-private]');
			await expect(card).toContainText('Draft for Morgan');
			await expect(card.getByRole('button', { name: /send|discard/i })).toHaveCount(0);
			await expect(card.getByText('Hi Morgan,', { exact: false })).toBeVisible();
			await shot('detail');
			await card.getByRole('button', { name: 'Copy', exact: true }).click();
			await expect(card.getByText('Copied', { exact: true })).toBeVisible();
			expect(await page.evaluate(() => Reflect.get(window, 'mockWrites'))).toEqual([draft.body]);
			await shot('copied');
			await dialog.getByRole('button', { name: 'Close' }).click();
			await lane.getByRole('button', { name: first.row.title }).click();
			await dialog.getByRole('button', { name: 'Copy', exact: true }).click();
			await expect(card.getByRole('alert')).toContainText(/select/i);
			await expect(card.getByText('Copied', { exact: true })).toHaveCount(0);
			await dialog.getByRole('button', { name: 'Close' }).click();
			await page.locator('[data-action="personalScope"]').click();
			await expect(page.getByText('Plant the mint seedlings')).toBeVisible();
			await expect(page.getByText(/Morgan/)).toHaveCount(0);
			expect(errors).toEqual([]);
		}
	);
}
