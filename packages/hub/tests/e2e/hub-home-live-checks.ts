import { expect, test, type Page } from '../../../../test/support/browserTest';
import { openTasks } from './hub-workspace-fixture';
import { expectNoSidewaysScroll, productionHome } from './hub-home-live-fixture';
import { liveNeedsYouHome, recordAnswerMotion } from './hub-home-answer-motion';
import { cardPanel, expectAnswerDialogs, openAsk, widget } from './hub-home-click-through';

export async function expectOfflineLinkedMac(page: Page) {
	await productionHome(page);
	await page.route(/\/api\/remote\/hosts\?linked=1$/, (route) =>
		route.fulfill({
			json: { computers: [{ hostId: 'a'.repeat(40), name: 'Desk Mac', online: false }] }
		})
	);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/');
	await openTasks(page);
	await expect(page.getByRole('status', { name: 'System alerts' })).toContainText(
		'No linked computer answered'
	);
	await expect(page.locator('.hb-card')).toHaveCount(0);
	await expectNoSidewaysScroll(page, 390);
	if (process.env.TAKE_SCREENSHOT)
		await page.screenshot({ path: test.info().outputPath('live-overview-offline.png') });
}

export async function expectChoiceDuringLiveChange(
	page: Page,
	size: 'desktop' | 'tablet' | 'phone'
) {
	const fixture = await liveNeedsYouHome(page, size);
	const panel = await openAsk(page, 'harbor');
	await recordAnswerMotion(page, panel, size, fixture.refresh);
	await expect.poll(() => fixture.sent.length).toBe(1);
	expect(fixture.sent[0]).toMatchObject({
		itemId: 'item-harbor',
		kind: 'answer',
		question: 'Ship harbor?',
		text: 'Hold harbor',
		option: 2
	});
	await expect(widget(page)).toHaveCount(0);
	await page.keyboard.press('Escape');
	await expect(cardPanel(page)).toHaveCount(0);
	await expectAnswerDialogs(page, await openAsk(page, 'Chief of Staff'), {
		confirm: `hub-motion-confirm-${size}`,
		other: `hub-motion-other-${size}`
	});
	expect(fixture.sent).toHaveLength(1);
}
