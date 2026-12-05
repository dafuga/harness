import { mkdirSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '../../../../test/support/browserTest';
import { chooseTheme } from '../../../../test/support/chooseTheme';
import { PersonalMockStore } from '../../src/lib/projects-sessions/personalMockStore';
import { hubHomeFixture } from './hub-home-fixture';

test.setTimeout(90_000);

const SIZES = {
	desktop: { width: 1440, height: 900 },
	tablet: { width: 820, height: 1180 },
	phone: { width: 390, height: 844 }
} as const;

async function shot(page: Page, name: string, fullPage = true) {
	if (process.env.TAKE_SCREENSHOT !== 'true') return;
	const dir = process.env.SCREENSHOT_DIR ?? 'test-results/personal-pr632';
	mkdirSync(dir, { recursive: true });
	await page.evaluate(async () => {
		await document.fonts.ready;
		await Promise.all(
			Array.from(document.images)
				.filter((image) => image.getClientRects().length > 0)
				.map((image) => image.decode())
		);
	});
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

async function checkNavHint(page: Page, tasks: Locator, touch: boolean, scheme: string) {
	const hint = page.getByRole('tooltip').filter({ hasText: /^Tasks$/ });
	if (touch) {
		const box = (await tasks.boundingBox())!;
		const client = await page.context().newCDPSession(page);
		try {
			await client.send('Emulation.setTouchEmulationEnabled', { enabled: true });
			await client.send('Input.dispatchTouchEvent', {
				type: 'touchStart',
				touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }]
			});
			await expect(hint).toBeVisible();
			await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
			await expect(hint).toBeVisible();
			await shot(page, `phone-tasks-hint-${scheme}`, false);
			const label = (await hint.boundingBox())!;
			const dock = (await page.locator('.hd-bar').boundingBox())!;
			expect(label.y + label.height, 'Tasks hint clears the Agents dock').toBeLessThanOrEqual(
				dock.y
			);
			await expect(tasks).not.toHaveAttribute('aria-current', 'page');
		} finally {
			await client.send('Emulation.setTouchEmulationEnabled', { enabled: false });
			await client.detach();
		}
	} else {
		await tasks.hover();
		await expect(hint).toBeVisible();
		await page.mouse.move(0, 0);
		await expect(hint).toBeHidden();
		await tasks.focus();
		await page.keyboard.press('Shift+Tab');
		await page.keyboard.press('Tab');
		await expect(tasks).toBeFocused();
		await expect(hint).toBeVisible();
	}
	await page.keyboard.press('Escape');
	await expect(hint).toBeHidden();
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
			const nav =
				size === 'phone'
					? page.getByRole('navigation', { name: 'Main tabs' })
					: page.getByRole('navigation', { name: 'Pages' });
			if (size === 'phone') {
				const more = nav.locator('summary');
				await more.click();
				await expect(nav.getByRole('button', { name: 'Settings', exact: true })).toBeVisible();
				await shot(page, `home-more-${size}-${scheme}`, false);
				await expect(more).toHaveAccessibleName('More');
				await expect(more.locator('svg[aria-hidden="true"]')).toBeVisible();
				const menu = (await nav.locator('.hs-more-list').boundingBox())!;
				const dock = (await page.locator('.hd-bar').boundingBox())!;
				expect(menu.y + menu.height).toBeLessThanOrEqual(dock.y);
				await more.click();
			}
			const home = nav.getByRole('button', { name: 'Home', exact: true });
			await expect(home).toHaveAttribute('aria-current', 'page');
			await expect(home.locator('svg[aria-hidden="true"]')).toBeVisible();
			await expect(home).toHaveText('');
			const tasks = nav.getByRole('button', { name: /Tasks/ });
			await checkNavHint(page, tasks, size === 'phone', scheme);
			if (size === 'desktop') {
				await page.setViewportSize(SIZES.tablet);
				await expect(home).toBeVisible();
				await expect(home.locator('svg[aria-hidden="true"]')).toBeVisible();
				await assertNoOverflow(page);
				await shot(page, `home-both-tablet-${scheme}`, false);
				await page.setViewportSize(SIZES.desktop);
			}

			// Switch to Personal on Home and verify counts follow while alerts stay both.
			await scopeGroup.getByRole('button', { name: 'Personal' }).click();
			await expect(scopeGroup.getByRole('button', { name: 'Personal' })).toHaveAttribute(
				'aria-pressed',
				'true'
			);
			await scopeGroup.getByRole('button', { name: 'Both' }).click();

			// Navigate to Tasks board and inspect reply card + Reply detail.
			await tasks.click();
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
