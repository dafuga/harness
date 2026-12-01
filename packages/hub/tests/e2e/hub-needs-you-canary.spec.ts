import { expect, test } from '../../../../test/support/browserTest';
import {
	pressOptionScript,
	rowLabelsScript
} from '../../../../scripts/needs-you-canary/hubRowScripts';
import { boardHome, sizes } from './hub-home-board-page';
import { column } from './hub-home-click-through';

/**
 * The release canary's own page expressions against the Hub as built, from the address it opens.
 * A change to the Tasks board or the card panel that the canary cannot follow fails here.
 */
test.setTimeout(60000);

const question = 'Which layout should the catalogue open with?';

for (const size of Object.keys(sizes) as (keyof typeof sizes)[])
	test(`the release canary finds and answers a Tracker ask (${size})`, async ({ page }) => {
		const chats = await boardHome(page, size);
		await page.goto('/');
		await expect(page.locator('.hs-shell')).toHaveAttribute('data-page', 'home');
		let labels: string[] | null = null;
		await expect
			.poll(async () => (labels = await page.evaluate(rowLabelsScript(question))), {
				timeout: 15_000
			})
			.toEqual(expect.arrayContaining([expect.any(String), 'Other…']));
		await expect(column(page, 'Needs you')).toHaveCount(1);
		expect(await page.evaluate(rowLabelsScript('[canary-absent-web]'))).toBeNull();
		const label = labels![0]!;
		expect(await page.evaluate(pressOptionScript(question, 'No such option'))).toBe(false);
		expect(await page.evaluate(pressOptionScript(question, label))).toBe(true);
		await expect.poll(() => chats.length).toBe(1);
		expect(chats[0]).toMatchObject({ kind: 'answer', text: label, option: 1 });
	});
