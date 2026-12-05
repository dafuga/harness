import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { pngPixels } from '../../../src/commands/development-tooling/build-command/part-tester/pngPixels';
import {
	mockPlan,
	sizeArtboards,
	sizesFolder,
	sizesPage,
	sizesWorkspace
} from './designSizesFixture';

let workspace: Awaited<ReturnType<typeof sizesWorkspace>>;
let planned: Awaited<ReturnType<typeof mockPlan>>;
const picture = (file: string) => pngPixels(readFileSync(join(workspace.root, sizesFolder, file)));
/** The ground a picture is painted on, as its top left pixel has it. */
const ground = (file: string) => [...picture(file).data.slice(0, 3)];
const columns = (['desktop', 'tablet', 'phone'] as const).flatMap((size) =>
	(['light', 'dark'] as const).map((theme) => [size, theme] as const)
);

beforeAll(async () => {
	workspace = await sizesWorkspace();
	planned = await mockPlan(workspace.root);
}, 240_000);
afterAll(() => workspace?.remove());

describe('a MOCK plan of a design in three sizes', () => {
	test('spends nothing on a model', () => {
		const { generation } = planned.result;
		expect(generation.costUsd).toBe(0);
		expect(generation.steps.every((step) => step.routingRow.startsWith('MOCK replay'))).toBe(true);
	});

	test('reports the page at each size in the light and the dark theme', () => {
		const views = planned.result.sizes.views;
		expect(views.map(({ size, theme }) => [size, theme])).toEqual(columns);
		expect(views.map(({ viewport }) => viewport)).toEqual([
			'1280x800',
			'1280x800',
			'834x1194',
			'834x1194',
			'390x844',
			'390x844'
		]);
		expect(views.map(({ artboard }) => artboard)).toEqual(
			['desktop', 'desktop', 'tablet', 'tablet', 'phone', 'phone'].map(
				(size) => sizeArtboards[size as 'desktop'].path
			)
		);
		for (const view of views) {
			expect(view.why).toBeUndefined();
			const [width, height] = view.viewport!.split('x').map(Number);
			expect(picture(view.image!)).toMatchObject({ width, height });
			expect(ground(view.image!)).toEqual(view.theme === 'light' ? [255, 255, 255] : [22, 32, 43]);
		}
	});

	test('cuts every part at each size in both themes, and its tables show them', () => {
		for (const name of [sizesPage, 'Done card']) {
			const part = planned.result.sizes.parts.find((one) => one.part === name)!;
			for (const [size, theme] of columns) expect(part.images[size]?.[theme]).toBeDefined();
		}
		const card = planned.result.sizes.parts.find((one) => one.part === 'Done card')!.images;
		// The card is as wide as each artboard draws it, with the room its crop keeps.
		expect(picture(card.tablet!.dark!).width).toBeGreaterThan(picture(card.phone!.dark!).width);
		expect(ground(card.tablet!.dark!)).toEqual([22, 32, 43]);
		const table = readFileSync(join(workspace.root, sizesFolder, 'plan.md'), 'utf8');
		expect(table).toContain('Sizes and themes');
		for (const [size, theme] of columns) expect(table).toContain(`${size} ${theme}`);
		for (const file of [card.desktop!.dark!, card.tablet!.light!, card.phone!.dark!])
			expect(table).toContain(`(./${file})`);
	});
});
