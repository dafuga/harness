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
		return route.fulfill({ status: 403, json: { error: 'Cloud hub-home APIs must not be called in live mode' } });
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
	expect(bodyText, 'Website must show nothing about left-out/omitted items').not.toMatch(LEFT_OUT_RE);
	const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2);
	expect(overflow, 'Horizontal overflow detected').toBe(false);
}

test.setTimeout(90_000);

for (const vp of VIEWPORTS) {
	test(`NeedsYouList + NeedsYouAnswer live acceptance at ${vp.name} (${vp.width}x${vp.height})`, async ({ page }) => {
		await page.setViewportSize({ width: vp.width, height: vp.height });
		const pageErrors: string[] = [];
		const cloudCalls: string[] = [];
		const chats: Array<Record<string, unknown>> = [];
		page.on('pageerror', (e) => pageErrors.push(e.message));
		await stubSignedInAuth(page, cloudCalls);

		let currentAsks = [...INVENTED_ASKS];
		let nextReply: 'sent' | 'refused' = 'sent';
		let dropActiveSocket: (() => void) | undefined;
		let connectionDropped = false;

		await linkedComputersFixture(
			page,
			undefined,
			chats,
			(input: { id: string }) => ({ id: input.id, status: nextReply }),
			{
				reads: {
					homeOpenAsks: () => {
						if (connectionDropped) throw new Error('connection-lost');
						return {
							version: homeReadVersion,
							status: 'ready',
							asks: currentAsks,
							total: currentAsks.length,
							readAt: '2026-12-14T10:10:00.000Z'
						};
					}
				},
				onSocket: (drop) => {
					dropActiveSocket = drop;
				}
			}
		);

		// 1. List loads with invented questions (no sample rows, nothing about left-out items)
		await page.goto(livePath('/preview/needs-you'), { waitUntil: 'domcontentloaded' });
		await expect(page.getByText('Approve synthetic cache window')).toBeVisible({ timeout: 20_000 });
		await expect(page.getByText('Confirm synthetic retry limit')).toBeVisible();
		await assertCleanLiveSurface(page, pageErrors, cloudCalls);

		// 2. Answer with one tap (option) + verify Undo / choice change before final submit
		const first = page.getByRole('listitem').filter({ hasText: 'Approve synthetic cache window' });
		await expect(first.getByText('Recommended', { exact: true })).toBeVisible();
		await expect(first.getByText('Sample Builder')).toBeVisible();
		await expect(first.locator('[data-field="createdAt"]')).not.toBeEmpty();
		await expect(first.locator('textarea')).toHaveCount(0);
		await expect(first.getByRole('button', { name: /Keep 15 minutes.*Faster refresh/ })).toBeVisible();
		await first.getByRole('link', { name: 'Other reply' }).click();
		await expect(page.getByText('Which synthetic cache window should the test runner use?')).toBeVisible({ timeout: 15_000 });
		await page.getByRole('radio', { name: /Keep 15 minutes/i }).click();
		await page.getByRole('button', { name: /Submit/i }).click();

		// If an Undo window is shown, verify Undo cancels the send; otherwise verify the single sent answer
		const undoBtn = page.getByRole('button', { name: /^Undo$/i });
		if (await undoBtn.isVisible({ timeout: 500 }).catch(() => false)) {
			await undoBtn.click();
			await page.waitForTimeout(300);
			expect(chats).toHaveLength(0);
			await page.getByRole('radio', { name: /Keep 15 minutes/i }).click();
			await page.getByRole('button', { name: /Submit/i }).click();
		}
		await expect.poll(() => chats.length, { timeout: 10_000 }).toBe(1);
		expect(chats[0]).toMatchObject({ itemId: 'syn-ask-1', kind: 'answer' });
		await expect(page.locator('body')).toContainText(/Answer sent|Sent\./i);
		await assertCleanLiveSurface(page, pageErrors, cloudCalls);

		// 3. Own reply ("Other / reply")
		await page.goto(livePath('/preview/needs-you/syn-ask-2'), { waitUntil: 'domcontentloaded' });
		await expect(page.getByText('How many synthetic retries should run before pausing?')).toBeVisible({ timeout: 15_000 });
		await page.getByRole('button', { name: /Other/i }).click();
		await page.locator('textarea').fill('Use 4 synthetic retries');
		await page.getByRole('button', { name: /Submit/i }).click();
		await expect.poll(() => chats.length, { timeout: 10_000 }).toBe(2);
		expect(chats[1]).toMatchObject({ itemId: 'syn-ask-2', kind: 'answer', text: 'Use 4 synthetic retries' });
		await assertCleanLiveSurface(page, pageErrors, cloudCalls);

		// 4. Question already answered elsewhere (refused by fake Mac -> never shown as sent)
		nextReply = 'refused';
		await page.goto(livePath('/preview/needs-you/syn-ask-2'), { waitUntil: 'domcontentloaded' });
		await expect(page.getByText('How many synthetic retries should run before pausing?')).toBeVisible({ timeout: 15_000 });
		await page.getByRole('radio', { name: /Stop after 2/i }).click();
		await page.getByRole('button', { name: /Submit/i }).click();
		await expect.poll(() => chats.length, { timeout: 10_000 }).toBe(3);
		await expect(page.locator('body')).not.toContainText(/Answer sent/i);
		await expect(page.locator('body')).toContainText(/Not delivered|already answered|no longer open/i);
		await assertCleanLiveSurface(page, pageErrors, cloudCalls);

		// 5. Connection drops in the middle -> honest error/stale notice, zero sample rows
		connectionDropped = true;
		dropActiveSocket?.();
		await page.goto(livePath('/preview/needs-you'), { waitUntil: 'domcontentloaded' });
		await expect(page.locator('body')).toContainText(/No linked Mac answered|Try again|Not connected/i, { timeout: 15_000 });
		await assertCleanLiveSurface(page, pageErrors, cloudCalls);

		// 6. Empty list (fake Mac returns 0 open asks -> honest empty state, zero sample rows)
		connectionDropped = false;
		currentAsks = [];
		await page.goto(livePath('/preview/needs-you'), { waitUntil: 'domcontentloaded' });
		await expect(page.locator('body')).toContainText(/Nothing needs you|No open questions|All caught up/i, { timeout: 15_000 });
		await assertCleanLiveSurface(page, pageErrors, cloudCalls);
	});
}

test('connection missing (no linked Mac) shows honest link prompt with zero sample rows', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	const pageErrors: string[] = [];
	const cloudCalls: string[] = [];
	page.on('pageerror', (e) => pageErrors.push(e.message));
	await stubSignedInAuth(page, cloudCalls);
	await page.route(/\/api\/remote\/hosts\?linked=1$/, (route) =>
		route.fulfill({ status: 200, json: { computers: [] } })
	);

	await page.goto(livePath('/preview/needs-you'), { waitUntil: 'domcontentloaded' });
	await expect(page.locator('body')).toContainText(/Link your Mac|Not connected here yet/i, { timeout: 15_000 });
	await assertCleanLiveSurface(page, pageErrors, cloudCalls);
});

test('confirm question: notice visible before typing, typed text sends 0, option sends once only after second step', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	const pageErrors: string[] = [];
	const cloudCalls: string[] = [];
	const chats: Array<Record<string, unknown>> = [];
	page.on('pageerror', (e) => pageErrors.push(e.message));
	await stubSignedInAuth(page, cloudCalls);

	const confirmAsk = {
		itemId: 'syn-ask-confirm',
		agentId: 'Sample Builder',
		agentName: 'Sample Builder',
		title: 'Approve synthetic production deploy',
		question: 'Deploy synthetic build to production?',
		confirm: 'deploy' as const,
		since: '2026-12-14T10:12:00.000Z',
		options: [
			{ label: 'Deploy now', effect: 'Publishes synthetic build', recommended: true },
			{ label: 'Hold', effect: 'Keeps current build' }
		]
	};

	await linkedComputersFixture(
		page,
		undefined,
		chats,
		(input: { id: string }) => ({ id: input.id, status: 'sent' }),
		{
			reads: {
				homeOpenAsks: () => ({
					version: homeReadVersion,
					status: 'ready',
					asks: [confirmAsk],
					total: 1,
					readAt: '2026-12-14T10:12:00.000Z'
				})
			}
		}
	);

	// 1. Notice is visible immediately when the question opens, BEFORE typing
	await page.goto(livePath('/preview/needs-you/syn-ask-confirm'), { waitUntil: 'domcontentloaded' });
	await expect(page.getByText('Deploy synthetic build to production?')).toBeVisible({ timeout: 20_000 });
	await expect(page.getByText('Please answer this one on your Mac or phone')).toBeVisible();

	// 2. Typed answer completes second step -> wrapper blocks send (0 sends), error shown, draft stays
	await page.getByRole('button', { name: /Other/i }).click();
	const textarea = page.locator('textarea');
	await textarea.fill('Deploy with custom flag');
	await page.locator('#pg-submit-answer').click();
	const confirmBtn = page.locator('button.ask-confirm-btn');
	await expect(confirmBtn).toBeVisible({ timeout: 5_000 });
	await confirmBtn.click();
	await expect(page.locator('.ny-status--error[role="alert"]')).toBeVisible({ timeout: 5_000 });
	expect(chats).toHaveLength(0);
	await expect(textarea).toHaveValue('Deploy with custom flag');

	// 3. Same-page option tap after refused typed attempt MUST still show second confirmation step (0 sends before confirm), then 1 send with confirmed:true
	await page.getByRole('radio', { name: /Deploy now/i }).click();
	await page.locator('#pg-submit-answer').click();
	await expect(confirmBtn).toBeVisible({ timeout: 5_000 });
	expect((await page.locator('.ask-confirm').innerText()).trim()).toContain('This starts a deploy. Send this answer?');
	expect(chats).toHaveLength(0);
	await confirmBtn.click();
	await expect.poll(() => chats.length, { timeout: 10_000 }).toBe(1);
	expect(chats[0]).toMatchObject({ itemId: 'syn-ask-confirm', kind: 'answer', option: 1, text: 'Deploy now', confirmed: true });
	await assertCleanLiveSurface(page, pageErrors, cloudCalls);
});

test('confirm question (fresh tap): option shows readable second step before sending once with confirmed:true', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	const pageErrors: string[] = [];
	const cloudCalls: string[] = [];
	const chats: Array<Record<string, unknown>> = [];
	page.on('pageerror', (e) => pageErrors.push(e.message));
	await stubSignedInAuth(page, cloudCalls);

	const confirmAsk = {
		itemId: 'syn-ask-confirm-fresh',
		agentId: 'Sample Builder',
		agentName: 'Sample Builder',
		title: 'Approve synthetic production deploy',
		question: 'Deploy synthetic build to production?',
		confirm: 'deploy' as const,
		since: '2026-12-14T10:12:00.000Z',
		options: [
			{ label: 'Deploy now', effect: 'Publishes synthetic build', recommended: true },
			{ label: 'Hold', effect: 'Keeps current build' }
		]
	};
	await linkedComputersFixture(page, undefined, chats, (input: { id: string }) => ({ id: input.id, status: 'sent' }), {
		reads: {
			homeOpenAsks: () => ({ version: homeReadVersion, status: 'ready', asks: [confirmAsk], total: 1, readAt: '2026-12-14T10:12:00.000Z' })
		}
	});
	await page.goto(livePath('/preview/needs-you/syn-ask-confirm-fresh'), { waitUntil: 'domcontentloaded' });
	await expect(page.getByText('Please answer this one on your Mac or phone')).toBeVisible({ timeout: 20_000 });
	await page.getByRole('radio', { name: /Deploy now/i }).click();
	await page.locator('#pg-submit-answer').click();
	const confirmBtn = page.locator('button.ask-confirm-btn');
	await expect(confirmBtn).toBeVisible({ timeout: 5_000 });
	expect((await page.locator('.ask-confirm').innerText()).trim()).toContain('This starts a deploy. Send this answer?');
	expect(chats).toHaveLength(0);
	await confirmBtn.click();
	await expect.poll(() => chats.length, { timeout: 10_000 }).toBe(1);
	expect(chats[0]).toMatchObject({ itemId: 'syn-ask-confirm-fresh', kind: 'answer', option: 1, text: 'Deploy now', confirmed: true });
	await assertCleanLiveSurface(page, pageErrors, cloudCalls);
});

const SENSITIVE_CONFIRM_CASES = [
	{ kind: 'deploy' as const, prompt: 'This starts a deploy. Send this answer?' },
	{ kind: 'money' as const, prompt: 'This spends money. Send this answer?' },
	{ kind: 'secret' as const, prompt: 'This touches a secret. Send this answer?' }
] as const;

for (const c of SENSITIVE_CONFIRM_CASES) {
	test(`extra confirm (${c.kind}): typed block, same-page tap, and failed-option retry re-confirms with same id`, async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		const pageErrors: string[] = [];
		const cloudCalls: string[] = [];
		const chats: Array<Record<string, unknown>> = [];
		let replyCount = 0;
		page.on('pageerror', (e) => pageErrors.push(e.message));
		await stubSignedInAuth(page, cloudCalls);

		const confirmAsk = {
			itemId: `syn-ask-${c.kind}`,
			agentId: 'Sample Builder',
			agentName: 'Sample Builder',
			title: `Approve synthetic ${c.kind} action`,
			question: `Proceed with synthetic ${c.kind} action?`,
			confirm: c.kind,
			since: '2026-12-14T10:12:00.000Z',
			options: [
				{ label: 'Proceed now', effect: `Runs synthetic ${c.kind}`, recommended: true },
				{ label: 'Hold', effect: 'Keeps current state' }
			]
		};

		await linkedComputersFixture(
			page,
			undefined,
			chats,
			(input: { id: string }) => {
				replyCount += 1;
				return { id: input.id, status: replyCount === 1 ? 'unconfirmed' : 'sent' };
			},
			{
				reads: {
					homeOpenAsks: () => ({
						version: homeReadVersion,
						status: 'ready',
						asks: [confirmAsk],
						total: 1,
						readAt: '2026-12-14T10:12:00.000Z'
					})
				}
			}
		);

		await page.goto(livePath(`/preview/needs-you/syn-ask-${c.kind}`), { waitUntil: 'domcontentloaded' });
		await expect(page.getByText(`Proceed with synthetic ${c.kind} action?`)).toBeVisible({ timeout: 20_000 });
		await expect(page.getByText('Please answer this one on your Mac or phone')).toBeVisible();

		// Typed block completes second step -> 0 sends, error visible, draft kept
		await page.getByRole('button', { name: /Other/i }).click();
		const textarea = page.locator('textarea');
		await textarea.fill(`Typed note for ${c.kind}`);
		await page.locator('#pg-submit-answer').click();
		const confirmBtn = page.locator('button.ask-confirm-btn');
		await expect(confirmBtn).toBeVisible({ timeout: 5_000 });
		await confirmBtn.click();
		await expect(page.locator('.ny-status--error[role="alert"]')).toBeVisible({ timeout: 5_000 });
		expect(chats).toHaveLength(0);
		await expect(textarea).toHaveValue(`Typed note for ${c.kind}`);

		// Same-page option tap requires second confirmation step -> sends once (unconfirmed)
		await page.getByRole('radio', { name: /Proceed now/i }).click();
		await page.locator('#pg-submit-answer').click();
		await expect(confirmBtn).toBeVisible({ timeout: 5_000 });
		expect((await page.locator('.ask-confirm').innerText()).trim()).toContain(c.prompt);
		expect(chats).toHaveLength(0);
		await confirmBtn.click();
		await expect.poll(() => chats.length, { timeout: 10_000 }).toBe(1);
		expect(chats[0]).toMatchObject({ itemId: `syn-ask-${c.kind}`, kind: 'answer', option: 1, text: 'Proceed now', confirmed: true });

		// Failed-option retry uses actual failed-phase retry button -> re-confirms via confirmBtn -> reuses exact same id
		const retryBtn = page.locator('button[data-action="submitAnswer"]');
		await expect(retryBtn).toBeVisible({ timeout: 5_000 });
		await retryBtn.click();
		await expect(confirmBtn).toBeVisible({ timeout: 5_000 });
		expect(chats).toHaveLength(1);
		await confirmBtn.click();
		await expect.poll(() => chats.length, { timeout: 10_000 }).toBe(2);
		expect(chats[1]?.id).toBe(chats[0]?.id);
		await assertCleanLiveSurface(page, pageErrors, cloudCalls);
	});
}

test('extra confirm (synthetic .click()): same-page synthetic JS .click() is rejected (0 sends), then real trusted confirm sends once', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	const pageErrors: string[] = [];
	const cloudCalls: string[] = [];
	const chats: Array<Record<string, unknown>> = [];
	page.on('pageerror', (e) => pageErrors.push(e.message));
	await stubSignedInAuth(page, cloudCalls);

	const ask = {
		itemId: 'syn-ask-synth',
		agentId: 'Sample Builder',
		agentName: 'Sample Builder',
		title: 'Approve synthetic secret rotation',
		question: 'Rotate synthetic secret key?',
		confirm: 'secret' as const,
		since: '2026-12-14T10:15:00.000Z',
		options: [
			{ label: 'Rotate now', effect: 'Rotates synthetic key', recommended: true },
			{ label: 'Hold', effect: 'Keeps current key' }
		]
	};
	await linkedComputersFixture(page, undefined, chats, (input: { id: string }) => ({ id: input.id, status: 'sent' }), {
		reads: { homeOpenAsks: () => ({ version: homeReadVersion, status: 'ready', asks: [ask], total: 1, readAt: '2026-12-14T10:15:00.000Z' }) }
	});

	await page.goto(livePath('/preview/needs-you/syn-ask-synth'), { waitUntil: 'domcontentloaded' });
	await expect(page.getByText('Rotate synthetic secret key?')).toBeVisible({ timeout: 20_000 });
	await page.getByRole('radio', { name: /Rotate now/i }).click();
	await page.locator('#pg-submit-answer').click();
	const confirmBtn = page.locator('button.ask-confirm-btn');
	await expect(confirmBtn).toBeVisible({ timeout: 5_000 });

	// Untrusted synthetic DOM .click() -> 0 sends, error visible
	await confirmBtn.evaluate((el) => (el as HTMLButtonElement).click());
	await expect(page.locator('.ny-status--error[role="alert"]')).toBeVisible({ timeout: 5_000 });
	expect(chats).toHaveLength(0);

	// Fresh real trusted confirm via actual failed-phase retry button -> 1 send with confirmed:true
	const retryBtn = page.locator('button[data-action="submitAnswer"]');
	await expect(retryBtn).toBeVisible({ timeout: 5_000 });
	await retryBtn.click();
	await expect(confirmBtn).toBeVisible({ timeout: 5_000 });
	await confirmBtn.click();
	await expect.poll(() => chats.length, { timeout: 10_000 }).toBe(1);
	expect(chats[0]).toMatchObject({ itemId: 'syn-ask-synth', kind: 'answer', option: 1, text: 'Rotate now', confirmed: true });
	await assertCleanLiveSurface(page, pageErrors, cloudCalls);
});


for (const kind of ['deploy', 'money', 'secret'] as const) {
	test('inline ' + kind + ' requires a fresh visible confirmation for the exact option', async ({ page }) => {
		const chats: Array<Record<string, unknown>> = [];
		const errors: string[] = [];
		const cloud: string[] = [];
		page.on('pageerror', (error) => errors.push(error.message));
		await stubSignedInAuth(page, cloud);
		const asks = [{ ...INVENTED_ASKS[0], confirm: kind }, INVENTED_ASKS[1]];
		await linkedComputersFixture(page, undefined, chats, ({ id }) => ({ id, status: 'sent' }), {
			reads: { homeOpenAsks: () => ({
				version: homeReadVersion, status: 'ready', asks, total: asks.length, readAt: asks[0].since
			}) }
		});
		await page.goto(livePath('/preview/needs-you'), { waitUntil: 'domcontentloaded' });
		const card = page.getByRole('listitem').filter({ hasText: asks[0].title });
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
		await expect(card).toContainText(/Answer sent|Sent/i);
		expect(chats).toHaveLength(1);
		expect(chats[0]).toMatchObject({ itemId: asks[0].itemId, kind: 'answer', option: 1, text: 'Keep 15 minutes', confirmed: true });
		await expect(card).toBeHidden({ timeout: 8000 });
		await expect(page.getByText(asks[1].title)).toBeVisible();
		await assertCleanLiveSurface(page, errors, cloud);
	});
}
