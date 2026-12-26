import { expect, test, type Page } from '../../../../test/support/browserTest';
import type { HomeAgent } from '../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';
import { hubHomeFixture } from './hub-home-fixture';
import { homeClock } from './hub-home-fixture-data';
import { chooseTheme } from '../../../../test/support/chooseTheme';

/**
 * The Agents page: one labelled card per agent with its
 * status and an Open chat button. TAKE_SCREENSHOT=true keeps the pictures in SCREENSHOT_DIR.
 */
test.setTimeout(60_000);

const sizes = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
const since = new Date(homeClock - 30 * 60_000).toISOString();

function agent(name: string, task: string, more: Partial<HomeAgent> = {}): HomeAgent {
	const id = name.toLowerCase().replace(' ', '-');
	return {
		id,
		name,
		state: 'idle',
		sessions: 0,
		tasks: [],
		subAgents: { sessions: 0, tasks: [] },
		itemId: `item-${id}`,
		task,
		machine: 'Primary Mac',
		model: null,
		since,
		question: null,
		messages: [],
		...more
	};
}

/** Made-up agents, listed out of order so the section has to sort them. */
const agents = [
	agent('Sample Idle', 'No session running'),
	agent('Sample Offline', 'Last seen yesterday', { state: 'offline' }),
	agent('Sample Builder', 'Building the sample release', { state: 'working', sessions: 1 }),
	agent('Chief of Staff', 'Watching the sample sessions', {
		id: 'cos',
		state: 'working',
		sessions: 1
	}),
	agent('Sample Asker', 'Asked: ship the sample release?', { state: 'needs-you' })
];
const reminder = {
	itemId: 'reminder-0',
	title: 'Water the sample plant',
	at: new Date(homeClock + 3_600_000).toISOString(),
	repeats: null,
	group: 'personal' as const,
	project: null,
	updatedAt: since
};

/** The whole page, or only the viewport when a fixed chat panel is open. */
async function shot(page: Page, name: string, fullPage = true) {
	if (process.env.TAKE_SCREENSHOT !== 'true') return;
	const directory = process.env.SCREENSHOT_DIR ?? 'test-results/agents';
	await page.screenshot({ path: `${directory}/${name}.png`, animations: 'disabled', fullPage });
}

for (const size of ['desktop', 'phone'] as const) {
	for (const scheme of ['dark', 'light'] as const) {
		test(`Agents show scoped activity and open the correct chats (${size}, ${scheme})`, async ({
			page
		}) => {
			await page.setViewportSize(sizes[size]);
			await chooseTheme(page, scheme);
			await page.emulateMedia({ reducedMotion: 'reduce' });
			const fixture = await hubHomeFixture(page, 'default');
			fixture.snapshot.agents = agents;
			// Home lists Chief of Staff and the sessions Daniel added himself.
			for (const entry of agents) if (entry.id !== 'cos') fixture.controlled.add(entry.id);
			// An agent needs Daniel while it has an open question.
			fixture.snapshot.openAsks = [
				{
					itemId: 'item-sample-asker',
					agentId: 'sample-asker',
					agentName: 'Sample Asker',
					title: 'Ship the sample release?',
					question: 'Ship the sample release?',
					options: [
						{ label: 'Ship it', effect: 'The sample release goes out.', recommended: true },
						{ label: 'Hold', effect: 'Nothing changes.' }
					],
					since
				}
			];
			fixture.snapshot.reminders = [reminder];
			await page.goto('/');
			await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeVisible({
				timeout: 30000
			});
			await page
				.getByRole('navigation')
				.getByRole('button', { name: /^Agents( \d+)?$/ })
				.click();
			const section = page.locator('[data-harness-component="agents-page"]');
			await expect(section.getByRole('status')).toHaveText(
				'2 running · 1 ready · 1 offline · 1 needs you'
			);
			const cards = section.getByRole('article');
			await expect(cards).toHaveCount(5);
			await expect(cards.first()).toContainText('Sample Asker');
			for (const [name, status] of [
				['Chief of Staff', 'running'],
				['Sample Asker', 'Needs you'],
				['Sample Builder', 'running'],
				['Sample Idle', 'ready'],
				['Sample Offline', 'offline']
			]) {
				const card = cards.filter({ hasText: name });
				await expect(card.locator('[data-status]')).toHaveAttribute('data-status', status);
				await expect(card.getByRole('button', { name: 'Open chat with ' + name })).toBeVisible();
			}
			await expect(cards.filter({ hasText: 'Sample Builder' })).toContainText(
				'Building the sample release'
			);
			await expect(section.locator('input, textarea, select')).toHaveCount(0);
			const width = await page.evaluate(() => document.documentElement.scrollWidth);
			expect(width).toBeLessThanOrEqual(sizes[size].width);
			await section.scrollIntoViewIfNeeded();
			await shot(page, `${size}-${scheme}-agents`);

			// Chief of Staff opens its chat; every other agent opens the chat dock on that agent.
			await section.getByRole('button', { name: 'Open chat with Chief of Staff' }).click();
			const chief = page.getByRole('dialog', { name: 'Chief of Staff', exact: true });
			await expect(chief.getByRole('textbox', { name: 'Message Chief of Staff' })).toBeVisible();
			await chief.getByRole('button', { name: 'Close' }).click();
			await expect(chief).toHaveCount(0);
			await section.getByRole('button', { name: 'Open chat with Sample Builder' }).click();
			const dock = page.locator('dialog.hd-panel');
			await expect(dock.getByRole('heading', { name: 'Sample Builder' })).toBeVisible();
			await expect(dock.getByRole('textbox', { name: 'Message Sample Builder' })).toBeVisible();
			await shot(page, `${size}-${scheme}-agent-chat`, false);
		});
	}
}

test('Computers distinguishes a service outage from denied access after retry', async ({
	page
}) => {
	await hubHomeFixture(page, 'default');
	let denied = false;
	await page.route(/page=computers&operation=computers$/, (route) =>
		route.fulfill({
			json: denied
				? { ok: false, code: 'UNAUTHORIZED' }
				: { ok: false, error: { code: 'COMPUTER_OFFLINE', message: 'Sample computer offline' } }
		})
	);
	await page.goto('/?page=computers');
	await expect(page.getByText('Could not reach the computers service.')).toBeVisible();
	denied = true;
	await page.getByRole('button', { name: 'Try again' }).click();
	await expect(page.getByText('You do not have access to computers.')).toBeVisible();
});
