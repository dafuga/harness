import * as home from './hub-home-board-page';
import { expect, test, type Locator, type Page } from '../../../../test/support/browserTest';
import { hubHomeFixture, unavailableHome } from './hub-home-fixture';
import type { CapturePosition, HomeFixture } from './hub-home-fixture.types';
import { capture, fullDialog } from './hub-home-capture';
import { widget } from './hub-home-click-through';
import manifest from '../../../../specification/scenarios/hub-home.json' with { type: 'json' };
import { openTasks } from './hub-workspace-fixture';
import { chooseTheme } from '../../../../test/support/chooseTheme';
test.setTimeout(90000);
for (const viewport of manifest.viewports) {
	for (const scheme of ['dark', 'light'] as const) {
		for (const mode of ['default', 'busy', 'empty', 'loading', 'unavailable'] as const) {
			test(`Hub home ${viewport.id} ${scheme} ${mode}`, async ({
				page,
				baseURL,
				browserErrors
			}) => {
				await page.setViewportSize({ width: viewport.width, height: viewport.height });
				await chooseTheme(page, scheme);
				await page.emulateMedia({ reducedMotion: 'reduce' });
				const fixture = await hubHomeFixture(page, mode);
				await scopedChat(page, fixture);
				const phoneChat = mode === 'default' && viewport.id === 'phone';
				if (phoneChat) fixture.snapshot.plans[0].project = 'Chief of Staff';
				const path = [viewport.id, scheme, mode] as const;
				if (mode === 'unavailable')
					return unavailableHome({ page, baseURL, browserErrors }, fixture, (screen) =>
						capture(page, path, screen)
					);
				await page.goto('/');
				await expect(page).toHaveTitle('Harness · Home', { timeout: 25000 });
				await expect(
					page.getByRole('heading', { level: 1, name: 'Home', exact: true })
				).toBeVisible();
				await capture(page, path, 'root');
				await openTasks(page);
				await homeState(page, mode);
				await home.noSidewaysScroll(page, viewport.width);
				await expect(home.visibleColumns(page)).toHaveCount(viewport.id === 'phone' ? 1 : 6);
				await capture(page, path, 'tasks');
				const fullMatrix = showDetails(path);
				if (fullMatrix) await dialogs(page, path, fixture);
				if (phoneChat) {
					// The chat checks below count their own messages, not the scheduled run's.
					fixture.sent.length = 0;
					await agentChat(page, path, fixture);
					await home.navigate(page, 'Home');
					await page.getByRole('button', { name: 'Answer', exact: true }).click();
					await optionTap(widget(page), fixture);
					await page.keyboard.press('Escape');
					await expect(widget(page)).toHaveCount(0);
				}
				if (mode === 'loading') {
					fixture.release();
					if (fullMatrix) await openTasks(page);
					await expect(asking(page)).toHaveCount(0);
					await expect(page.getByRole('region', { name: 'Needs you' })).toBeVisible();
					await expect(home.choices(page)).toHaveCount(1);
				}
			});
		}
	}
}

const showDetails = ([size, scheme, mode]: CapturePosition) =>
	mode === 'default' || (scheme === 'dark' && ['phone', 'laptop'].includes(size));

const asking = (page: Page) => page.getByText('Asking your linked Mac for its tasks…');

/** What the board says while it loads, with nothing to show, and with a question waiting. */
async function homeState(page: Page, mode: 'default' | 'busy' | 'empty' | 'loading') {
	if (mode === 'loading') return expect(asking(page)).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Tasks', exact: true })).toBeVisible();
	if (mode === 'empty') {
		await expect(home.choices(page)).toHaveCount(0);
		await expect(page.locator('[data-harness-component="task-board"] .empty')).toHaveCount(6);
		return;
	}
	await expect(page.getByRole('region', { name: 'Needs you' })).toBeVisible();
	await expect(home.choices(page)).toHaveCount(mode === 'busy' ? 2 : 1);
	await page.getByRole('button', { name: /^Agents,/ }).click();
	const dock = page.locator('dialog.hd-panel');
	await expect(dock.locator('.hd-row').filter({ hasText: 'Chief of Staff' })).toHaveCount(1);
	await dock.getByRole('button', { name: 'Close agents' }).click();
	await expect(dock).toHaveCount(0);
}

async function dialogs(page: Page, position: CapturePosition, fixture: HomeFixture) {
	const quota = page.getByRole('button', { name: /^Quota,/ });
	await quota.click();
	const dialog = page.getByRole('dialog', { name: 'Quota', exact: true });
	await home.checkFit(page, dialog);
	await expect(dialog).toContainText('Week');
	await expect(dialog).toContainText('Session');
	await capture(page, position, 'quota');
	await page.keyboard.press('Escape');
	await expect(quota).toBeFocused();
	await home.navigate(page, 'Settings');
	await quotaHistory(page, position[2]);
	await home.navigate(page, 'Plans');
	const plans = page.getByRole('region', { name: 'Plans' });
	await home.checkFit(page, plans);
	await capture(page, position, 'plans');
	if (position[2] === 'default') await home.planDetail(page, position, fixture);
	await home.navigate(page, 'Projects');
	const overview = page.getByRole('button', { name: 'Overview', exact: true });
	await overview.click();
	const projects = page.getByRole('dialog', { name: 'Projects' });
	await home.checkFit(page, projects);
	if (position[2] === 'default' || position[2] === 'busy')
		await expect(projects.getByText('Change history')).toBeVisible();
	await capture(page, position, 'projects');
	await fullDialog(page, position, 'projects');
	await page.keyboard.press('Escape');
	await expect(overview).toBeFocused();
	const opener = await home.scheduledDialog(page);
	const scheduled = page.getByRole('dialog', { name: 'Scheduled' });
	await home.checkFit(page, scheduled);
	await capture(page, position, 'scheduled');
	await fullDialog(page, position, 'scheduled');
	if (position[2] === 'default') return home.sendRun(page, position, fixture);
	if (position[2] === 'busy') {
		const routine = fixture.snapshot.scheduled.find((run) => run.source === 'claude')!;
		const tracker = fixture.snapshot.scheduled.find((run) => run.source === 'tracker')!;
		await expect(scheduled.getByText(/routine dates are unknown/)).toHaveCount(0);
		await expect(scheduled.getByText(routine.title, { exact: true })).toHaveCount(0);
		await expect(scheduled.getByText(tracker.title, { exact: true })).toBeVisible();
	}
	await page.keyboard.press('Escape');
	await expect(opener).toBeFocused();
}

async function quotaHistory(page: Page, mode: CapturePosition[2]) {
	if (mode === 'default' || mode === 'busy') {
		const history = page.locator('.hh-q-chart').first();
		await expect.soft(history.locator('.hh-q-history-col > span').first()).toBeVisible();
		await expect(history.getByText('0%', { exact: true })).toBeVisible();
		await expect(history.getByText('Today', { exact: true })).toBeVisible();
	}

	if (mode === 'busy') {
		const stale = page.locator('.hh-q-plan').last();
		await expect(stale.getByText('Unknown', { exact: true })).toBeVisible();
		await expect(stale.getByRole('meter')).toHaveCount(0);
		await expect(page.getByText('Almost out', { exact: true }).first()).toBeVisible();
	}
	if (mode === 'empty')
		await expect(page.getByText('Connect subscriptions in the Harness Mac app.')).toBeVisible();
}

async function agentChat(page: Page, position: CapturePosition, fixture: HomeFixture) {
	await home.navigate(page, 'Agents');
	const details = page.getByRole('button', { name: 'Details for Chief of Staff' });
	await details.click();
	const dialog = page.getByRole('dialog'); // titled by the agent once the phone chat opens
	const chat = dialog.getByRole('region', { name: 'Chat with Chief of Staff' });
	await expect(chat.getByText('Yes, voicemail and carrier-busy passed.')).toBeVisible();
	await capture(page, position, 'agent-chat');
	const opener = chat.getByRole('button', { name: 'Open chat', exact: true });
	await opener.click();
	const input = page.getByRole('textbox', { name: 'Message Chief of Staff' });
	const composer = widget(page).filter({ has: input });
	await input.fill('Synthetic Hub message');
	await composer.getByRole('button', { name: 'Send', exact: true }).click();
	await expect(composer.getByRole('status')).toHaveText('Queued for Tracker');
	await page.keyboard.press('Escape');
	await expect(opener).toBeFocused();
	expect(fixture.sent).toMatchObject([{ scope: home.chiefScope, text: 'Synthetic Hub message' }]);
	await dialog.getByRole('button', { name: 'Back to agents' }).click();
	await expect.soft(chat).toBeHidden();
	if (fixture.snapshot.overview.status === 'ready')
		await expect(dialog.getByText(/live sessions? across Tracker/)).toContainText(
			String(fixture.snapshot.overview.liveSessions)
		);
	await page.keyboard.press('Escape');
	await expect(details).toBeFocused();
}

/** Option buttons list the recommended choice first; a deploy ask needs its confirm step. */
async function optionTap(chat: Locator, fixture: HomeFixture) {
	const choices = chat.getByRole('group', { name: 'Choose an answer' });
	const buttons = choices.getByRole('button');
	await expect(buttons).toHaveCount(3);
	await expect(buttons.last()).toContainText('Other');
	await expect(buttons.first()).toContainText('Approve Saturday 09:00');
	await expect(buttons.first()).toContainText('Recommended');
	await buttons.first().click();
	const confirm = chat.getByRole('group', { name: 'Confirm this deploy answer' });
	await expect(confirm).toBeVisible();
	expect(fixture.sent).toHaveLength(1);
	await confirm.getByRole('button', { name: 'Cancel' }).click();
	await expect(confirm).toBeHidden();
	await buttons.first().click();
	await confirm.getByRole('button', { name: 'Confirm answer' }).click();
	await expect(
		chat.getByRole('status').filter({ hasText: /^Chief of Staff: Answer/ })
	).toBeVisible();
	await expect(confirm).toBeHidden();
	expect(fixture.sent[1]).toMatchObject({
		itemId: 'item-0',
		kind: 'answer',
		text: 'Approve Saturday 09:00',
		option: 1,
		confirmed: true
	});
}

async function scopedChat(page: Page, fixture: HomeFixture) {
	await page.route('**/api/hub-home/chat', async (route) => {
		const mode = await route.request().headerValue('x-hub-chat');
		if (mode !== 'scoped' && mode !== 'receipt') return route.fallback();
		const intent = route.request().postDataJSON();
		if (mode === 'scoped') fixture.sent.push(intent);
		const { id, scope } = intent;
		const status = mode === 'scoped' ? 'queued' : 'sent';
		await route.fulfill({ status: mode === 'scoped' ? 202 : 200, json: { id, scope, status } });
	});
}
