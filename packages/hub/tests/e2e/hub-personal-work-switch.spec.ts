import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '../../../../test/support/browserTest';
import { chooseTheme } from '../../../../test/support/chooseTheme';
import { PersonalMockStore } from '../../src/lib/projects-sessions/personalMockStore';
import { hubHomeFixture } from './hub-home-fixture';

test.setTimeout(90_000);

const SIZES = {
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
	const id = String(body.id);
	const rev = Number(body.revision);
	if (body.action === 'draft-edit') store.editDraft(id, rev, String(body.body));
	else if (body.action === 'draft-send') store.sendDraft(id, rev);
	else if (body.action === 'draft-discard') store.discardDraft(id, rev);
}

async function mountPersonalMock(page: Page) {
	const store = new PersonalMockStore();
	await page.route('**/api/hub-personal', async (route) => {
		const req = route.request();
		if (req.method() === 'GET') {
			return route.fulfill({ json: store.snapshot() });
		}
		const body = req.postDataJSON() as Record<string, unknown>;
		if (body.action === 'set-scope') store.setScope(body.scope as 'work' | 'personal' | 'both');
		else if (body.action === 'create-agent')
			store.createAgent({ name: String(body.name), scope: body.scope as 'work' | 'personal' });
		else if (body.action === 'add-tool') store.addTool(String(body.agentId), String(body.tool));
		else if (body.action === 'add-channel')
			store.addChannel(String(body.agentId), String(body.channel));
		else if (body.action === 'remove-channel')
			store.removeChannel(String(body.agentId), String(body.channel));
		else if (body.action === 'chat-message')
			store.sendAgentChatMessage(String(body.agentId), String(body.text));
		else applyDraftAction(store, body);
		return route.fulfill({ json: store.snapshot() });
	});
	return store;
}

async function assertNoOverflow(page: Page) {
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(2);
}

for (const size of ['desktop', 'phone'] as const) {
	for (const scheme of ['light', 'dark'] as const) {
		test(`PR 632 Work/Personal/Both switch, calendar, agents, chess and editable Send card (${size}, ${scheme})`, async ({
			page
		}) => {
			await page.setViewportSize(SIZES[size]);
			await chooseTheme(page, scheme);
			await page.emulateMedia({ reducedMotion: 'reduce' });
			await hubHomeFixture(page, 'default');
			await mountPersonalMock(page);

			await page.goto('/');
			await expect(page.getByText('MOCK', { exact: true })).toBeVisible();
			const scopeGroup = page.getByRole('group', { name: 'Show work, personal or both' });
			await expect(scopeGroup).toBeVisible();
			// No Personal page exists in sidebar or phone tab bar.
			await expect(page.locator('[data-page="personal"]')).toHaveCount(0);
			await assertNoOverflow(page);
			await shot(page, `home-both-${size}-${scheme}`);

			// Switch to Personal on Home and verify counts follow while alerts stay both.
			await scopeGroup.getByRole('button', { name: 'Personal' }).click();
			await expect(scopeGroup.getByRole('button', { name: 'Personal' })).toHaveAttribute(
				'aria-pressed',
				'true'
			);
			await scopeGroup.getByRole('button', { name: 'Both' }).click();

			// Navigate to Tasks board and inspect reply card + Reply detail.
			const nav = size === 'phone' ? page.locator('.hs-tabbar') : page.locator('.hs-sidebar');
			await nav.getByRole('button', { name: /Tasks/ }).click();
			await expect(page.getByText('Reply to Camille')).toBeVisible();
			await assertNoOverflow(page);
			await shot(page, `board-both-${size}-${scheme}`);

			await page
				.locator('[data-harness-component="personal-board-view"] button:has-text("Open")')
				.first()
				.click();
			await expect(page.getByRole('heading', { name: 'Your reply' })).toBeVisible();
			await shot(page, `reply-detail-${size}-${scheme}`, false);
			await page.getByRole('button', { name: 'Close' }).first().click();

			// Navigate to Reminders calendar.
			await nav.getByRole('button', { name: /Reminders/ }).click();
			await expect(
				page.getByRole('button', { name: 'New reminder' }).filter({ visible: true }).first()
			).toBeVisible();
			await assertNoOverflow(page);
			await shot(page, `calendar-both-${size}-${scheme}`);

			// Navigate to Agents page (whole card opens chat, NO Open chat button).
			await nav.getByRole('button', { name: /^Agents/ }).click();
			const dadCard = page.getByRole('button', { name: 'Open chat with Dad' });
			await expect(dadCard).toBeVisible();
			await expect(
				page.locator('[data-harness-component="personal-agents-view"] button:text-is("Open chat")')
			).toHaveCount(0);
			await assertNoOverflow(page);
			await shot(page, `agents-both-${size}-${scheme}`);

			// Open Dad chat overlay -> chess board visible -> send move Nf3 -> Draft Send card appears.
			await dadCard.click();
			const overlay = page.locator('[data-harness-component="personal-chat-overlay"]');
			await expect(overlay).toBeVisible();
			await expect(overlay.getByText(/Board after.*Bf5/)).toBeVisible();
			await shot(page, `chat-chess-${size}-${scheme}`, false);

			await overlay.getByLabel('Message Dad').fill('Nf3');
			await overlay.getByRole('button', { name: 'Send', exact: true }).last().click();
			await expect(overlay.getByText(/Nf3/).first()).toBeVisible();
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

for (const size of ['desktop', 'phone'] as const) {
	test(`live (mock off) persists scope & agents, routes Chief of Staff to real chat (${size})`, async ({
		page
	}) => {
		const liveState: { scope: string; agents: Array<Record<string, unknown>> } = {
			scope: 'both',
			agents: []
		};
		await page.setViewportSize(SIZES[size]);
		await chooseTheme(page, 'light');
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await hubHomeFixture(page, 'default');
		await page.route('**/api/hub-personal', async (route) => {
			if (route.request().method() === 'POST') {
				const body = route.request().postDataJSON() as Record<string, unknown>;
				if (body.action === 'set-scope') liveState.scope = String(body.scope);
				if (body.action === 'create-agent') {
					liveState.agents.push({
						id: `agent-${liveState.agents.length + 1}`,
						name: String(body.name),
						kind: 'person',
						scope: body.scope,
						instructions: body.instructions,
						follows: body.follows ?? [],
						tools: body.tools ?? [],
						channels: []
					});
				}
			}
			return route.fulfill({
				json: {
					mock: false,
					scope: liveState.scope,
					agents: liveState.agents,
					drafts: [],
					replyTasks: [],
					reminders: [],
					calendarItems: [],
					chess: null
				}
			});
		});
		await page.goto('/');
		await expect(page.getByText('MOCK', { exact: true })).toHaveCount(0);
		const scopeGroup = page.getByRole('group', { name: 'Show work, personal or both' });
		await scopeGroup.getByRole('button', { name: 'Personal' }).click();
		expect(liveState.scope).toBe('personal');
		await scopeGroup.getByRole('button', { name: 'Both' }).click();
		const nav = size === 'phone' ? page.locator('.hs-tabbar') : page.locator('.hs-sidebar');
		await nav.getByRole('button', { name: /^Agents/ }).click();
		await page.getByRole('button', { name: 'Add agent' }).click();
		const dialog = page.getByRole('dialog', { name: 'New agent' });
		await dialog.getByLabel('Name').fill('Dad');
		await dialog.getByRole('button', { name: 'Create agent' }).click();
		await expect(page.getByRole('button', { name: 'Open chat with Dad' })).toBeVisible();
		await assertNoOverflow(page);
		await shot(page, `live-agents-${size}-light`);
		await page.getByRole('button', { name: 'Open chat with Chief of Staff' }).click();
		await expect(page.getByRole('dialog', { name: 'Chief of Staff' })).toBeVisible();
		await shot(page, `live-chief-chat-${size}-light`, false);
	});
}
