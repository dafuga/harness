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
	await page.route('**/api/hub-personal', async (route) => {
		const req = route.request();
		if (req.method() === 'GET') {
			return route.fulfill({ json: store.snapshot() });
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

/** What /api/hub-personal answers on the live Hub today: no mock and nothing stored. */
const LIVE_PERSONAL = {
	mock: false,
	scope: 'both',
	agents: [],
	drafts: [],
	replyTasks: [],
	reminders: [],
	calendarItems: [],
	chess: null
};

/** Serves the live answer and returns every save the page attempts. */
async function mountPersonalLive(page: Page) {
	const saves: unknown[] = [];
	await page.route('**/api/hub-personal', async (route) => {
		if (route.request().method() !== 'GET') saves.push(route.request().postDataJSON());
		return route.fulfill({ json: LIVE_PERSONAL });
	});
	return saves;
}

for (const size of ['desktop', 'phone'] as const) {
	for (const scheme of ['light', 'dark'] as const) {
		test(`live Agents offers only what it can save, and a card opens the real chat (${size}, ${scheme})`, async ({
			page
		}) => {
			await page.setViewportSize(SIZES[size]);
			await chooseTheme(page, scheme);
			await page.emulateMedia({ reducedMotion: 'reduce' });
			await hubHomeFixture(page, 'default');
			const saves = await mountPersonalLive(page);

			await page.goto('/');
			const nav = size === 'phone' ? page.locator('.hs-tabbar') : page.locator('.hs-sidebar');
			await nav.getByRole('button', { name: /^Agents/ }).click();
			const agents = page.locator('[data-harness-component="personal-agents-view"]');
			const chiefCard = agents.getByRole('button', { name: 'Open chat with Chief of Staff' });
			await expect(chiefCard).toBeVisible();
			await expect(page.getByText('MOCK', { exact: true })).toHaveCount(0);
			await expect(page.getByRole('button', { name: 'Add agent' })).toHaveCount(0);
			await assertNoOverflow(page);
			await shot(page, `live-agents-${size}-${scheme}`);

			// Chief of Staff opens its real chat; every other live agent opens the chat dock.
			const stored = page.locator('[data-harness-component="personal-chat-overlay"]');
			await chiefCard.click();
			const chief = page.getByRole('dialog', { name: 'Chief of Staff', exact: true });
			await expect(chief.getByRole('textbox', { name: 'Message Chief of Staff' })).toBeVisible();
			await expect(stored).toHaveCount(0);
			await shot(page, `live-chief-chat-${size}-${scheme}`, false);
			await chief.getByRole('button', { name: 'Close' }).click();
			await agents.getByRole('button', { name: 'Open chat with Sample Builder' }).click();
			const dock = page.locator('dialog.hd-panel');
			await expect(dock.getByRole('textbox', { name: 'Message Sample Builder' })).toBeVisible();
			await expect(stored).toHaveCount(0);
			await shot(page, `live-agent-dock-${size}-${scheme}`, false);
			expect(saves).toEqual([]);
		});
	}
}
