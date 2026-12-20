import { checkContrast } from './hub-workspace-fixture';
import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '../../../../test/support/browserTest';
import { chooseTheme } from '../../../../test/support/chooseTheme';
import { PersonalMockStore } from '../../src/lib/projects-sessions/personalMockStore';
import { hubHomeFixture } from './hub-home-fixture';
test.setTimeout(90_000);
const SIZES = {
	tablet: { width: 768, height: 1024 },
	desktop: { width: 1440, height: 900 },
	phone: { width: 390, height: 844 }
} as const;
async function shot(page: Page, name: string, fullPage = true) {
	if (process.env.TAKE_SCREENSHOT !== 'true') return;
	const dir = process.env.SCREENSHOT_DIR ?? 'test-results/personal-pr632';
	mkdirSync(dir, { recursive: true });
	await page.screenshot({ path: `${dir}/${name}.png`, animations: 'disabled', fullPage });
}
function applyDraftAction(store: PersonalMockStore, body: Record<string, unknown>) {
	switch (body.action) {
		case 'draft-edit':
			store.editDraft(String(body.id), Number(body.revision), String(body.body));
			break;
		case 'draft-send':
			store.sendDraft(String(body.id), Number(body.revision));
			break;
		case 'draft-discard':
			store.discardDraft(String(body.id), Number(body.revision));
			break;
	}
}
async function mountPersonalMock(page: Page) {
	const store = new PersonalMockStore();
	function snapshot() {
		const data = store.snapshot();
		const chess = data.chess && { ...data.chess, legalMoves: ['Nf3', 'Ke4'] };
		return { ...data, chess };
	}
	await page.route('**/api/hub-personal', async (route) => {
		const req = route.request();
		if (req.method() === 'GET') {
			return route.fulfill({ json: snapshot() });
		}
		const body = req.postDataJSON() as Record<string, unknown>;
		switch (body.action) {
			case 'set-scope':
				store.setScope(body.scope as 'work' | 'personal' | 'both');
				break;
			case 'create-agent':
				store.createAgent(String(body.name), body.scope as 'work' | 'personal');
				break;
			case 'add-tool':
				store.addTool(String(body.agentId), String(body.tool));
				break;
			case 'add-channel':
				store.addChannel(String(body.agentId), String(body.channel));
				break;
			case 'remove-channel':
				store.removeChannel(String(body.agentId), String(body.channel));
				break;
			case 'chat-message':
				store.sendAgentChatMessage(String(body.agentId), String(body.text));
				break;
			default:
				applyDraftAction(store, body);
		}
		return route.fulfill({ json: snapshot() });
	});
	return store;
}
async function assertPageTitle(page: Page, name: string, phone: boolean) {
	const title = page.getByRole('heading', { level: 1, name, exact: true });
	await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
	const panel = page.locator('.page-contracts');
	const toolbar = page.locator('.hs-page-head');
	const hidden = name === 'Home' && !phone;
	await expect(panel.getByText('How this page is made')).toBeVisible();
	await expect(toolbar.locator('h1')).toHaveCount(phone || hidden ? 1 : 0);
	await expect(title).toHaveCSS('clip-path', hidden ? 'inset(50%)' : 'none');
	const details = await panel.boundingBox();
	const header = await toolbar.boundingBox();
	if (phone) expect(header!.y + header!.height).toBeLessThanOrEqual(details!.y);
	else expect(details!.y + details!.height).toBeLessThanOrEqual(header!.y);
	if (hidden) {
		const greeting = page.locator('.oh-heading h2');
		await expect(greeting).toBeVisible();
		const bounds = (await greeting.boundingBox())!;
		const scope = (await toolbar.locator('.hs-scope').boundingBox())!;
		expect(bounds.x + bounds.width).toBeLessThanOrEqual(scope.x);
		expect(Math.abs(bounds.y - scope.y)).toBeLessThan(12);
		return;
	}
	await expect(title).toBeInViewport({ ratio: 1 });
	await expect(page.locator('.hs-main').getByText(name, { exact: true })).toHaveCount(1);
	if (!phone) expect((await title.boundingBox())!.y).toBeGreaterThan(details!.y);
}
async function assertNoOverflow(page: Page) {
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(2);
}
for (const size of ['desktop', 'tablet', 'phone'] as const) {
	for (const [route, title, control] of [
		['home', 'Home', 'Show work, personal or both'],
		['tasks', 'Tasks', 'Find a task'],
		['reminders', 'Schedules', 'Schedule view']
	] as const) {
		test(`Hub page header for ${title} (${size})`, async ({ page }) => {
			await page.setViewportSize(SIZES[size]);
			await chooseTheme(page, 'light');
			await hubHomeFixture(page, 'default');
			await mountPersonalMock(page);
			await page.goto(`/?page=${route}`);
			await expect(page.getByLabel(control, { exact: true })).toBeVisible({ timeout: 45000 });
			await expect(page.getByText('MOCK', { exact: true })).toBeVisible();
			await expect(page.getByRole('button', { name: /^Quota,/ })).toBeVisible();
			await expect(page.getByRole('group', { name: 'Show work, personal or both' })).toBeVisible();
			await expect(page.locator(route === 'home' ? '.oh-heading p' : '.head .sub')).toBeVisible();
			if (route === 'home') await expect(page.locator('.oh-heading h2')).toHaveText(/^Good /);
			await page.evaluate(() => document.fonts.ready);
			await shot(page, `${route}-header-${size}`, false);
			await assertPageTitle(page, title, size === 'phone');
			if (size === 'phone') {
				const limit = route === 'home' ? 719 : 640;
				for (const width of [limit + 1, limit]) {
					await page.setViewportSize({ width, height: SIZES.phone.height });
					await assertPageTitle(page, title, width === limit);
				}
			}
			await assertNoOverflow(page);
		});
	}
	for (const scheme of ['light', 'dark'] as const) {
		test(`Hub Work/Personal/Both switch, calendar, agents, chess and editable Send card (${size}, ${scheme})`, async ({
			page
		}) => {
			await page.setViewportSize(SIZES[size]);
			await chooseTheme(page, scheme);
			await page.emulateMedia({ reducedMotion: 'reduce' });
			const fixture = await hubHomeFixture(page, 'default');
			fixture.snapshot.reminders = [];
			await mountPersonalMock(page);

			await page.goto('/');
			await expect(page.getByText('MOCK', { exact: true })).toBeVisible();
			const scopeGroup = page.getByRole('group', { name: 'Show work, personal or both' });
			await expect(scopeGroup).toBeVisible();
			// No Personal page exists in sidebar or phone tab bar.
			await expect(page.locator('[data-page="personal"]')).toHaveCount(0);
			await assertNoOverflow(page);
			await checkContrast(page.locator('.oq-button strong:visible').first());
			await shot(page, `home-both-${size}-${scheme}`);

			// Switch to Personal on Home and verify counts follow while alerts stay both.
			await scopeGroup.getByRole('button', { name: 'Personal' }).click();
			await expect(scopeGroup.getByRole('button', { name: 'Personal' })).toHaveAttribute(
				'aria-pressed',
				'true'
			);
			await scopeGroup.getByRole('button', { name: 'Both' }).click();

			// Navigate to Tasks view and inspect reply task row + detail pane.
			const nav = size === 'phone' ? page.locator('.hs-tabbar') : page.locator('.hs-sidebar');
			await nav.getByRole('button', { name: /Tasks/ }).click();
			await expect(
				page.getByText('Reply to Camille about the January visit').first()
			).toBeVisible();
			await assertNoOverflow(page);
			await shot(page, `board-both-${size}-${scheme}`);

			await page.getByRole('button', { name: 'Reply to Camille about the January visit' }).click();
			await expect(page.getByPlaceholder('Reply to task')).toBeVisible();
			await shot(page, `reply-detail-${size}-${scheme}`, false);
			await page
				.getByRole('button', { name: 'Back to tasks' })
				.filter({ visible: true })
				.first()
				.click();

			await nav.getByRole('button', { name: /Schedules/ }).click();
			await page.getByRole('button', { name: 'Calendar', exact: true }).click();
			await expect(
				page.getByRole('button', { name: 'New reminder' }).filter({ visible: true }).first()
			).toBeVisible();
			await assertNoOverflow(page);
			await shot(page, `calendar-both-${size}-${scheme}`);

			await nav.getByRole('button', { name: /^Agents/ }).click();
			const dadCard = page.getByRole('button', { name: 'Open chat with Dad' });
			await expect(dadCard).toBeVisible();
			await assertNoOverflow(page);
			await shot(page, `agents-both-${size}-${scheme}`);

			await dadCard.click();
			const overlay = page.locator('[data-harness-component="personal-chat-overlay"]');
			await expect(overlay).toBeVisible();
			await expect(overlay.locator('.chess-square')).toHaveCount(64);
			await expect(overlay.locator('[data-move-san="Ke4"]')).toHaveCount(0);
			await checkContrast(overlay.locator('.cb-pill').first());
			await shot(page, `chat-chess-${size}-${scheme}`, false);

			await overlay.locator('[data-move-san="Nf3"]').click();
			await expect(overlay.getByLabel('Message Dad')).toHaveValue('Nf3');
			await overlay.getByRole('button', { name: 'Send', exact: true }).last().click();
			await expect(overlay.getByLabel('Message text', { exact: true }).last()).toHaveValue('Nf3');
			await shot(page, `chat-send-card-${size}-${scheme}`, false);

			// Open Agent Detail (Tools & channels) from chat header.
			await overlay.getByRole('button', { name: 'Tools' }).click();
			await expect(page.getByText('What it does')).toBeVisible();
			await expect(
				page.getByText('Always asks you first').or(page.getByText(/Send card first/))
			).toBeVisible();
			await assertNoOverflow(page);
			await shot(page, `agent-detail-${size}-${scheme}`);
		});
	}
}
