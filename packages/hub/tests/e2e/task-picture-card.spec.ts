import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { compile } from 'svelte/compiler';
import { expect, test, type Page } from '../../../../test/support/browserTest';

const root = resolve(import.meta.dirname, '../../../..');
const styles = ['app-tokens', 'app-theme-light']
	.map((name) =>
		readFileSync(resolve(root, 'packages/reports/src/lib/styles/' + name + '.css'), 'utf8')
	)
	.join('\n');

async function fixture() {
	const result = await build({
		stdin: {
			resolveDir: root,
			contents: `
  import {mount} from 'svelte';
  import Tasks from './output/HubTasksPage/HubTasksPage.svelte';
  import {preview} from './designs/hub-tasks-board/preview';
  const {asks,columns}=preview.board;
  const card=columns[0].cards[0];
  card.title=asks[0].title='Choose a tile pattern';
  asks[0].question='Which finish should we use for the new set?';
  asks[0].confirm='money';
  const samples=window.samples;
  card.pictures={count:samples.length,read:i=>samples[i]==='slow'?new Promise(done=>window.finish=done):Promise.resolve(samples[i])};
  let draft;
  preview.answers.submit=async (ask,index)=>{draft={phase:'pending',option:index+1}};
  preview.answers.get=()=>draft;
  preview.answers.confirm=async()=>{draft.phase='sent';window.confirmed=true};
  mount(Tasks,{target:document.body,props:{live:preview}});
  `
		},
		bundle: true,
		write: false,
		conditions: ['browser'],
		plugins: [
			{
				name: 'svelte',
				setup(builder) {
					builder.onLoad({ filter: /\.svelte$/ }, ({ path }) => ({
						contents: compile(readFileSync(path, 'utf8'), {
							filename: path,
							generate: 'client',
							css: 'injected'
						}).js.code,
						loader: 'ts'
					}));
				}
			}
		]
	});
	return result.outputFiles[0].text;
}

async function show(page: Page, shapes: string[]) {
	await page.setContent(
		'<html data-theme="light"><style>' +
			styles +
			'body{margin:0;background:var(--hx-color-background);font-family:var(--hx-font-family-body)}header{padding:8px 16px}</style><body><header>MOCK · Pattern studio</header></body></html>'
	);
	await page.evaluate((values) => {
		const samples = values.map((shape) => {
			if (shape === 'missing') return null;
			if (shape === 'slow') return shape;
			const canvas = document.createElement('canvas');
			const [width, height] = shape.split('x').map(Number);
			canvas.width = width;
			canvas.height = height;
			const ctx = canvas.getContext('2d')!;
			for (let y = 0; y < 8; y++)
				for (let x = 0; x < 8; x++) {
					ctx.fillStyle = (x + y) % 2 ? '#315756' : '#f5dfbc';
					ctx.fillRect((x * width) / 8, (y * height) / 8, width / 8, height / 8);
					if ((x + y) % 2 && (y < 2 || y > 5)) {
						ctx.fillStyle = y < 2 ? '#d47b54' : '#fbf7e9';
						ctx.beginPath();
						ctx.arc(
							((x + 0.5) * width) / 8,
							((y + 0.5) * height) / 8,
							Math.min(width, height) / 23,
							0,
							Math.PI * 2
						);
						ctx.fill();
					}
				}
			return canvas.toDataURL('image/png');
		});
		Object.assign(window, { samples });
	}, shapes);
	await page.addScriptTag({ content: await fixture() });
}

async function ready(page: Page, selector: string) {
	const image = page.locator(selector);
	await expect(image).toBeVisible();
	return image.evaluate(async (el: HTMLImageElement) => {
		await document.fonts.ready;
		await el.decode();
		await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
		if (!el.complete || !el.naturalWidth || !el.naturalHeight) throw Error('Missing pixels');
		const rect = el.getBoundingClientRect();
		return { width: rect.width, height: rect.height, fit: getComputedStyle(el).objectFit };
	});
}

for (const [name, width, height] of [
	['desktop', 1440, 900],
	['tablet', 768, 1024],
	['phone', 390, 844]
] as const) {
	test('MOCK square picture, large view and confirmation on ' + name, async ({ page }, info) => {
		await page.setViewportSize({ width, height });
		await show(page, ['800x800']);
		const card = page.locator('article').first();
		const box = await ready(page, 'article button img');
		expect(box.fit).toBe('contain');
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
			width
		);
		await expect(card).not.toContainText('1 of 1');
		await expect(card.getByRole('button', { name: /next|previous/i })).toHaveCount(0);
		await expect(page.locator('article').nth(1).locator('img')).toHaveCount(0);
		await page.screenshot({ path: info.outputPath(name + '.png') });
		const button = card.getByRole('button', { name: /enlarge|expand|view picture/i });
		await button.click();
		const large = await ready(page, 'dialog[open] img');
		expect(large.width).toBeGreaterThan(width * 0.85);
		expect(large.fit).toBe('contain');
		await page.screenshot({ path: info.outputPath(name + '-large.png') });
		await page.keyboard.press('Escape');
		await expect(button).toBeFocused();
		await card.getByRole('button', { name: /Matte/ }).click();
		await expect(card.getByRole('button', { name: 'Confirm', exact: true })).toBeVisible();
		expect(await page.evaluate(() => Reflect.get(window, 'confirmed'))).toBeFalsy();
		await card.getByRole('button', { name: 'Confirm', exact: true }).click();
		await expect.poll(() => page.evaluate(() => Reflect.get(window, 'confirmed'))).toBe(true);
	});
}

test('MOCK slow, missing, portrait, landscape and small pictures', async ({ page }) => {
	await show(page, ['slow', 'missing', '240x640', '640x240', '16x16']);
	const card = page.locator('article').first();
	await expect(card).toContainText(/loading/i);
	await page.evaluate(() => Reflect.get(window, 'finish')(null));
	await expect(card).toContainText(/unavailable/i);
	for (let i = 1; i <= 4; i++) {
		await card.getByRole('button', { name: /next/i }).click();
		if (i === 1) await expect(card).toContainText(/unavailable/i);
		else expect((await ready(page, 'article button img')).fit).toBe('contain');
	}
	await card.getByRole('button', { name: /previous/i }).click();
	await expect(card).toContainText('4 of 5');
});
