import type { DesignCanvasData } from '../../../reports/src/utils/planning-collaboration/designCanvas.types';
import { expect, type Page } from '../../../../test/support/browserTest';

const ref = '65ebc94c2d56906177f6b4c71222786a62ba75a3';
export const design = {
	id: 'b'.repeat(64),
	kind: 'design' as const,
	title: 'Design canvas',
	url: `https://github.com/dafuga/harness/tree/${ref}/designs/personal`,
	bytes: 0
};

export async function mockAskDesign(page: Page, canvas?: DesignCanvasData) {
	const requests: string[] = [];
	await page.route('**/api/hub-home/design?**', (route) => {
		requests.push(new URL(route.request().url()).searchParams.get('id') ?? '');
		return route.fulfill({
			json: canvas ?? {
				name: 'personal',
				title: 'Personal canvas',
				boards: ['Personal desktop', 'Personal phone'].map((title, index) => ({
					title,
					file: `Screen${index}.html`,
					width: index ? 390 : 1080,
					height: 768,
					x: 1100 * index,
					y: 0,
					html: `<!doctype html><html><body><h1>${title}</h1></body></html>`,
					problem: null
				}))
			}
		});
	});
	return requests;
}

export async function openAskDesign(page: Page) {
	await page.getByRole('button', { name: /View design/ }).click();
	const modal = page.getByRole('dialog', { name: 'Design canvas', exact: true });
	const board = modal.frameLocator('iframe');
	await expect(board.getByRole('heading', { name: 'Personal desktop' })).toBeVisible();
	await expect(modal.locator('iframe')).toHaveAttribute('sandbox', '');
	await modal.getByRole('button', { name: 'Zoom in' }).click();
	await expect(modal.getByRole('button', { name: 'Fit screen' })).toBeEnabled();
	await modal.getByRole('button', { name: 'Next screen' }).click();
	await expect(board.getByRole('heading', { name: 'Personal phone' })).toBeVisible();
	await expect(modal.getByRole('button', { name: /Approve and start/ })).toBeVisible();
	await modal.getByRole('region', { name: 'Artboard' }).evaluate((element) => {
		for (const [type, clientX] of [
			['touchstart', 30],
			['touchend', 140]
		] as const) {
			const touch = new Touch({ identifier: 1, target: element, clientX, clientY: 80 });
			element.dispatchEvent(
				new TouchEvent(type, {
					touches: type === 'touchstart' ? [touch] : [],
					changedTouches: [touch]
				})
			);
		}
	});
	await expect(board.getByRole('heading', { name: 'Personal desktop' })).toBeVisible();
	return modal;
}
