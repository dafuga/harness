import { expect, type Locator, type Page } from '@playwright/test';

/** Replace the platform API before hydration. The app has no production switch for this fixture. */
export async function mockDictation(page: Page, starting = false) {
	await page.addInitScript((starting) => {
		const { document, window } = globalThis;
		let active: EventTarget | null = null;
		class Recognition extends EventTarget {
			processLocally = false;
			static async available() {
				return 'available';
			}
			start() {
				if (!this.processLocally) throw new Error('Mock expected on-device recognition');
				active = this;
				console.info('MOCK dictation started');
				if (!starting) this.dispatchEvent(new Event('start'));
				const badge = document.createElement('span');
				badge.id = 'dictation-mock-badge';
				badge.textContent = ' · MOCK';
				const field = document.activeElement?.closest('.dictation-field');
				field?.querySelector('[role="status"]')?.append(badge);
			}
			abort() {
				active = null;
				document.getElementById('dictation-mock-badge')?.remove();
			}
		}

		Object.defineProperty(window, 'SpeechRecognition', { value: Recognition });
		document.addEventListener('mock-dictation-denied', () => {
			active?.dispatchEvent(Object.assign(new Event('error'), { error: 'not-allowed' }));
		});
		document.addEventListener('mock-dictation', (event) => {
			const transcript = (event as CustomEvent<string>).detail;
			active?.dispatchEvent(Object.assign(new Event('result'), { results: [[{ transcript }]] }));
		});
	}, starting);
}

export async function dictate(page: Page, transcript: string) {
	await page.evaluate((text) => {
		globalThis.document.dispatchEvent(new CustomEvent('mock-dictation', { detail: text }));
	}, transcript);
}

export async function denyDictation(page: Page) {
	await page.evaluate(() => globalThis.document.dispatchEvent(new Event('mock-dictation-denied')));
}

export async function startMockDictation(scope: Locator) {
	await scope.getByRole('button', { name: 'Start dictation' }).click();
	await expect(scope.getByText(/^Listening…/)).toBeVisible();
}

export async function expectDictatedText(field: Locator, ...transcripts: string[]) {
	for (const transcript of transcripts) {
		await dictate(field.page(), transcript);
		await expect(field).toHaveValue(transcript);
	}
}

export async function captureDictation(scope: Locator, path: string) {
	if (process.env.TAKE_SCREENSHOT !== 'true') return;
	await scope.page().evaluate(() => globalThis.document.fonts.ready);
	await scope.screenshot({ path });
}
