import { expect, test, type Locator, type Page } from '../../../../test/support/browserTest';
import { chooseTheme } from '../../../../test/support/chooseTheme';
import { hostedFixture } from './hosted-fixture';
import { hubHomeFixture } from './hub-home-fixture';

const capture = process.env.HARNESS_DICTATION_CAPTURE === '1';

async function mockSpeech(page: Page) {
	await page.addInitScript(() => {
		let receive: ((value: unknown) => void) | undefined;
		Object.assign(window, {
			harnessDictation: {
				start(_: string, emit: (value: unknown) => void) {
					console.info('MOCK dictation');
					receive = emit;
					emit({ kind: 'listening' });
					return {
						stop() {
							emit({ kind: 'text', text: 'send the report' });
							emit({ kind: 'end' });
						},
						cancel() {
							receive = undefined;
						}
					};
				}
			},
			dictationFixture(event: unknown) {
				receive?.(event);
			}
		});
	});
}

async function markMock(dialog: Locator) {
	await dialog.evaluate((element) => {
		const badge = document.createElement('output');
		badge.textContent = 'MOCK';
		badge.style.cssText =
			'position:fixed;top:8px;left:8px;z-index:1;background:#231751;color:#fff;padding:4px 8px';
		element.append(badge);
	});
	await expect(dialog.getByText('MOCK', { exact: true })).toBeVisible();
}

async function openChat(page: Page) {
	await page.goto('/');
	await page.locator('.hd-launch').click();
	const dock = page.locator('dialog.hd-panel');
	await dock.locator('.hd-row').filter({ hasText: 'Chief of Staff' }).click();
	await markMock(dock);
	return dock;
}

function emitSpeech(
	page: Page,
	event: { kind: 'text'; text: string } | { kind: 'error'; message: string }
) {
	return page.evaluate((value) => {
		(window as unknown as { dictationFixture(event: unknown): void }).dictationFixture(value);
	}, event);
}

for (const width of [390, 834, 1440]) {
	test.describe(`dictation at ${width}px`, () => {
		test.use({
			viewport: { width, height: 900 },
			video: capture && width === 390 ? { mode: 'on', size: { width, height: 900 } } : 'off'
		});
		test(`chat dictation preserves the draft and never submits at ${width}px`, async ({
			page
		}, info) => {
			if (capture) test.setTimeout(60_000);
			const holdFrame = () =>
				capture && width === 390 ? page.waitForTimeout(5_000) : Promise.resolve();
			await chooseTheme(page, width === 834 ? 'light' : 'dark');
			await mockSpeech(page);
			const paidCalls: string[] = [];
			await page.route('**/api/dictation', (route) => {
				paidCalls.push(route.request().method());
				return route.abort();
			});
			const fixture = await hubHomeFixture(page, 'default');
			const dock = await openChat(page);
			const draft = dock.getByRole('textbox', { name: /Message Chief of Staff/ });
			const mic = dock.getByRole('button', { name: 'Start dictation' });
			await expect(mic).toBeVisible();
			await page.screenshot({ path: info.outputPath('dictation-idle.png') });
			await holdFrame();
			await draft.fill('Please replace today');
			await draft.evaluate((field: HTMLInputElement) => field.setSelectionRange(7, 14));
			await holdFrame();
			await mic.focus();
			await mic.press('Enter');
			await expect(dock.getByText('Listening…')).toBeVisible();
			await emitSpeech(page, { kind: 'text', text: 'send' });
			await expect(draft).toHaveValue('Please send today');
			await page.screenshot({ path: info.outputPath('dictation-listening.png') });
			await holdFrame();
			await dock.getByRole('button', { name: 'Stop dictation' }).press('Space');
			await expect(draft).toHaveValue('Please send the report today');
			await page.screenshot({ path: info.outputPath('dictation-final.png') });
			await holdFrame();
			expect(fixture.sent).toHaveLength(0);
			expect(paidCalls).toHaveLength(0);
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
				width
			);
		});
	});
}

test('Other answer stays unsent on permission denial and Escape', async ({ page }) => {
	await mockSpeech(page);
	const fixture = await hubHomeFixture(page, 'default');
	const dock = await openChat(page);
	await dock.getByRole('button', { name: /Other/ }).click();
	const answer = page.getByRole('dialog', { name: 'Other answer' });
	await markMock(answer);
	const draft = answer.getByRole('textbox', { name: 'Your answer' });
	await draft.fill('Original');
	const mic = answer.getByRole('button', { name: 'Start dictation' });
	await mic.click();
	await emitSpeech(page, { kind: 'error', message: 'Allow microphone access to dictate.' });
	await expect(answer.getByText('Allow microphone access to dictate.')).toBeVisible();
	await expect(draft).toHaveValue('Original');
	await mic.click();
	await expect(answer.getByText('Listening…')).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(mic).toBeVisible();
	await emitSpeech(page, { kind: 'text', text: 'Stale result' });
	await expect(draft).toHaveValue('Original');
	expect(fixture.sent).toHaveLength(0);
});

test('dictation fills a new project name without creating a project', async ({ page }) => {
	await mockSpeech(page);
	const state = await hostedFixture(page);
	await page.goto('/projects');
	await page.getByRole('button', { name: 'New project', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'New project' });
	await markMock(dialog);
	await dialog.getByLabel('Repository', { exact: true }).selectOption('42');
	await dialog.getByRole('button', { name: 'Start dictation' }).click();
	await emitSpeech(page, { kind: 'text', text: 'Atlas docs' });
	await expect(dialog.getByRole('textbox', { name: 'Project name', exact: true })).toHaveValue(
		'Atlas docs'
	);
	await expect(dialog.getByRole('button', { name: 'Create project' })).toBeEnabled();
	expect(state.calls.some((call) => call.method === 'POST' && call.path === '/api/projects')).toBe(
		false
	);
});
