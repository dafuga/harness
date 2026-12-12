import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { expect, test } from 'vitest';
import { hostOutsideAdapter } from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { factoryRunDeps } from '../src/commands/development-tooling/factory-command/factoryRunDeps';
import { withTempDir } from './support/temporary';

const path = 'output/build-plans/fixture/run-1/parts-sheet.png';
const family = 'filesystem.write-plan';

function board(id: string, marker: number) {
	const image = new PNG({ width: 6, height: 4 });
	for (let y = 0; y < 4; y++) {
		for (let x = 0; x < 6; x++) image.data.set([marker, x, y, 255], (y * 6 + x) * 4);
	}
	return { id, png: PNG.sync.write(image).toString('base64'), format: 'png' };
}

const hero = { artboardId: 'desktop', x: 2, y: 1, width: 3, height: 2 };
const icon = { artboardId: 'phone', x: 1, y: 0, width: 2, height: 1 };
const captures = [board('phone', 203), board('desktop', 207)];
const crops = { hero, 'shared components': { Icon: icon } };
const sheet = { parts: ['hero', 'Icon'], captures, crops };

function depsFor(root: string, step = 'save-plan') {
	return factoryRunDeps({
		step: { id: step, outsideActions: [family] },
		mock: true,
		testActions: new Set([family + ':write-plan']),
		tally: { paidCalls: 0, modelCalls: 0, costUsd: 0, actions: [] },
		actions: {},
		outsideAdapter: hostOutsideAdapter(root, root),
		paidModel: async () => {
			throw Error('unexpected model call');
		}
	});
}

function writer(root: string) {
	const write = depsFor(root)[family] as (
		action: string,
		request: Record<string, unknown>
	) => Promise<unknown>;
	return async (content: unknown) => {
		await write('write-plan', { path, encoding: 'parts-sheet', content });
		return readFileSync(join(root, 'files', path));
	};
}

function pixels(bytes: Buffer) {
	expect(bytes.subarray(1, 4).toString(), 'write-plan must render PNG bytes').toBe('PNG');
	const { data } = PNG.sync.read(bytes, { checkCRC: true });
	const found: number[][] = [];
	for (let i = 0; i < data.length; i += 4) {
		if (data[i + 1] < 6 && data[i + 2] < 4) found.push([...data.subarray(i, i + 4)]);
	}
	return found;
}

test('declared save-plan write renders only matched pixels in plan order, deterministically', () =>
	withTempDir('plan-sheet-', async (root) => {
		const write = writer(root);
		const bytes = await write(sheet);
		expect(pixels(bytes)).toEqual([
			[207, 2, 1, 255],
			[207, 3, 1, 255],
			[207, 4, 1, 255],
			[207, 2, 2, 255],
			[207, 3, 2, 255],
			[207, 4, 2, 255],
			[203, 1, 0, 255],
			[203, 2, 0, 255]
		]);
		expect(await write({ ...sheet, captures: [...captures].reverse() })).toEqual(bytes);
		const renamed = await write({
			...sheet,
			parts: ['title', 'Icon'],
			crops: { ...crops, title: hero }
		});
		expect(pixels(renamed)).toEqual(pixels(bytes));
		expect(renamed).not.toEqual(bytes);
	}));

test('a sole capture resolves an unqualified crop', () =>
	withTempDir('plan-sheet-', async (root) => {
		const content = {
			parts: ['icon'],
			captures: [captures[0]],
			crops: { icon: { x: 1, y: 0, width: 2, height: 1 } }
		};
		expect(pixels(await writer(root)(content))).toEqual([
			[203, 1, 0, 255],
			[203, 2, 0, 255]
		]);
	}));

test.each([
	['unknown part', { parts: ['typo'] }],
	['duplicate part', { parts: ['hero', 'hero'] }],
	['missing capture', { captures: [] }],
	['ambiguous capture', { captures: [...captures, captures[0]] }],
	['corrupt capture', { captures: [captures[0], { id: 'desktop', png: 'invalid' }] }],
	['missing crop', { crops: { hero } }],
	['ambiguous part', { crops: { ...crops, Icon: hero } }],
	...Object.entries({
		whole: { x: 0, y: 0, width: 6, height: 4 },
		overflow: { y: 3 },
		negative: { x: -1 },
		empty: { height: 0 },
		unqualified: { artboardId: undefined },
		unknown: { artboardId: 'not-there' }
	}).map(([name, delta]) => [name, { crops: { ...crops, hero: { ...hero, ...delta } } }] as const)
] as const)('refuses %s before creating any file', (_name, patch) =>
	withTempDir('plan-sheet-', async (root) => {
		await expect(writer(root)({ ...sheet, ...patch })).rejects.toThrow();
		expect(existsSync(join(root, 'files', path))).toBe(false);
	})
);

test('only the declared save-plan writer advertises parts sheet support', () =>
	withTempDir('plan-sheet-', (root) => {
		expect(depsFor(root)[family], 'save-plan needs a capable writer').toHaveProperty(
			'supportsPartsSheet',
			true
		);
		expect(depsFor(root, 'other')[family]).not.toHaveProperty('supportsPartsSheet');
		expect(depsFor(root).fs).not.toHaveProperty('supportsPartsSheet');
	}));

test('a one-pixel mock capture can never stand in for production crops', () =>
	withTempDir('plan-sheet-', async (root) => {
		const png = PNG.sync.write(new PNG({ width: 1, height: 1 })).toString('base64');
		const content = {
			parts: ['logo'],
			captures: [{ id: 'placeholder', png }],
			crops: { logo: { x: 0, y: 0, width: 1, height: 1 } }
		};
		await expect(writer(root)(content)).rejects.toThrow('whole artboard');
		expect(existsSync(join(root, 'files', path))).toBe(false);
	}));
