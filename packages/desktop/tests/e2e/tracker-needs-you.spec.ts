import { expect, test, type Locator, type Page } from '../../../../test/support/browserTest';
import { verifyCommandCopy } from '../../../../test/support/verifyCommandCopy';
import type { HomeOpenAsk } from '../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';
import {
	capturePlanWork,
	verifyBoardPages,
	verifyPlanWork,
	verifyScheduledChat
} from './support/trackerWorkEvidence';
import { openHomeNeeds } from './support/homeNeeds';
import { trackerWorkFixture } from './support/trackerWorkFixture';
import { macSpecPage, phoneSpecPage, specItem, specTracker } from './support/viewSpecInboxFixture';

/**
 * The "N need you" count sits with its items: in the blocked section of the Mac and iPhone inbox,
 * and on the board Home in the "Needs you" number and the column it opens. Headless
 * Chromium. TAKE_SCREENSHOT=true keeps the pictures in SCREENSHOT_DIR.
 */
test.setTimeout(60_000);

const specAsk = {
	itemId: specItem,
	agentId: 'Fixture',
	agentName: 'Fixture',
	title: 'Fixture spec review',
	question: 'Approve the service spec and start the build?',
	options: [
		{ label: 'Approve', effect: 'Starts the build.', recommended: true },
		{ label: 'Request changes', effect: 'The session revises the spec.' }
	],
	ask_command: "  printf '%s\\n' 'fixture build'\n  git status --short  ",
	ask_host: 'primary-mac',
	since: new Date().toISOString()
} satisfies HomeOpenAsk;

const sizes = { mac: { width: 1440, height: 900 }, iphone: { width: 390, height: 844 } };

async function blockedSection(page: Page, name: keyof typeof sizes) {
	await page.goto('/tracker');
	const section = page.getByRole('region', { name: 'Blocked - needs you' });
	await expect(section.getByText('1 needs you', { exact: true })).toBeVisible();
	await expect(
		section.getByRole('list', { name: 'Needs you' }).getByRole('button', { name: /Fixture/ })
	).toHaveCount(1);
	await expect(page.getByText(/\d+ needs? you/)).toHaveCount(1);
	if (process.env.TAKE_SCREENSHOT !== 'true') return;
	const directory = process.env.SCREENSHOT_DIR ?? 'test-results/needs-you';
	await page.screenshot({ path: `${directory}/${name}-needs-you.png`, animations: 'disabled' });
}

for (const name of ['mac', 'iphone'] as const)
	test(`${name}: the needs-you count and its items share the blocked section`, async ({ page }) => {
		const tracker = await specTracker('# Notes service', 'notes-service.md');
		await page.setViewportSize(sizes[name]);
		await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
		const restore = name === 'mac' ? await macSpecPage(page, tracker) : undefined;
		try {
			if (name === 'iphone') await phoneSpecPage(page, tracker, []);
			else await flagMacCommand(tracker.fetcher);
			/** The paired computer reports the question the phone's own inbox holds, until cleared. */
			const waiting: HomeOpenAsk[] = name === 'iphone' ? [specAsk] : [];
			const messages = await trackerWorkFixture(page, name, () => waiting);
			await blockedSection(page, name);
			if (name === 'mac') await verifyMacCommand(page);
			await page.goto('/');
			const home = await openHomeNeeds(page);
			if (name === 'iphone') {
				await expect(home.count).toHaveText('1');
				await expect(home.waiting).toBeVisible();
				await expect(home.waiting).toContainText('Approve the service spec');
				await verifyPhoneCommand(page, home.waiting);
				const cleared = await tracker.fetcher(`http://127.0.0.1:7701/items/${specItem}/unflag`, {
					method: 'POST',
					body: '{}'
				});
				expect(cleared.ok).toBe(true);
				waiting.length = 0;
				await page.reload();
				await openHomeNeeds(page);
			}
			await expect(home.count).toHaveText('0');
			await expect(home.numbers).toContainText('Nothing waiting');
			await expect(home.waiting).toHaveCount(0);
			await capturePlanWork(page, name, 'home-empty');
			if (name === 'iphone') {
				await page.getByRole('button', { name: 'Account', exact: true }).click();
				await page.getByRole('link', { name: 'Plans and schedule', exact: true }).click();
			}
			if (name === 'mac') await verifyBoardPages(page, messages);
			else {
				await verifyPlanWork(page, name);
				await verifyScheduledChat(page, name, messages);
			}
		} finally {
			restore?.();
			tracker.close();
		}
	});

async function flagMacCommand(fetcher: typeof fetch) {
	const { question, options, ask_command, ask_host } = specAsk;
	const flag = await fetcher(`http://127.0.0.1:7701/items/${specItem}/flag`, {
		method: 'POST',
		body: JSON.stringify({ question, options, ask_command, ask_host })
	});
	expect(flag.ok).toBe(true);
}

async function verifyPhoneCommand(page: Page, card: Locator) {
	await verifyCommandCopy(page, card, specAsk.ask_command);
	await capturePlanWork(page, 'iphone', 'home');
	await card.getByRole('button', { name: /^Answer / }).click();
	const detail = page.getByRole('dialog', { name: specAsk.title, exact: true });
	await verifyCommandCopy(page, detail, specAsk.ask_command);
	await capturePlanWork(page, 'iphone', 'command-detail');
}

async function verifyMacCommand(page: Page) {
	const list = page.getByRole('list', { name: 'Needs you' });
	await verifyCommandCopy(page, list, specAsk.ask_command);
	await capturePlanWork(page, 'mac', 'command-card');
	await list.getByRole('button', { name: /Fixture.*waiting/s }).click();
	const detail = page.locator('.flag[data-flag-state="open"]');
	await verifyCommandCopy(page, detail, specAsk.ask_command);
	await capturePlanWork(page, 'mac', 'command-detail');
}
