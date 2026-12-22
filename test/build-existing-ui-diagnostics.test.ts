import { expect, test, vi } from 'vitest';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PNG } from 'pngjs';
import {
	museExecArgs,
	prepareMuseImages
} from '../src/commands/development-tooling/factory-command/factoryRunMuse';
import { collectRefineDiagnostics } from '../src/commands/development-tooling/factory-command/UIRefineFactory/existingUiDiagnostics';
import {
	applyStyles,
	editableSelectors,
	proposeStyles
} from '../src/commands/development-tooling/build-command/existingUiStyles';

function makePng(
	width: number,
	height: number,
	rect: { x: number; y: number; w: number; h: number }
) {
	const png = new PNG({ width, height });
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const o = (y * width + x) * 4;
			const inside = x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h;
			png.data[o] = inside ? 220 : 18;
			png.data[o + 1] = inside ? 220 : 18;
			png.data[o + 2] = inside ? 220 : 18;
			png.data[o + 3] = 255;
		}
	}
	return PNG.sync.write(png);
}

test('museExecArgs attaches repeatable --image flags and prepareMuseImages handles files and base64', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'muse-img-'));
	try {
		const localPng = join(dir, 'diff.png');
		const bytes = makePng(20, 20, { x: 2, y: 2, w: 8, h: 8 });
		writeFileSync(localPng, bytes);
		const prepared = await prepareMuseImages(dir, [localPng, bytes.toString('base64')]);
		expect(prepared).toHaveLength(2);
		expect(prepared[0]).toBe(localPng);
		expect(existsSync(prepared[1])).toBe(true);
		const args = museExecArgs('muse-ember-1.1', 'high', '/tmp/p.txt', prepared);
		expect(args).toContain('--image');
		expect(args.filter((a) => a === '--image')).toHaveLength(2);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('collectRefineDiagnostics attaches worst crop diff/ref images and computes measured box deltas', () => {
	const dir = mkdtempSync(join(tmpdir(), 'refine-diag-'));
	try {
		const refPath = join(dir, 'ref.png');
		const actPath = join(dir, 'act.png');
		const diffPath = join(dir, 'diff.png');
		writeFileSync(refPath, makePng(100, 100, { x: 10, y: 10, w: 40, h: 30 }));
		writeFileSync(actPath, makePng(100, 100, { x: 10, y: 24, w: 52, h: 30 }));
		writeFileSync(diffPath, makePng(100, 100, { x: 10, y: 10, w: 52, h: 44 }));
		const result = collectRefineDiagnostics(dir, join(dir, 'plan.json'), new Map(), [
			{
				part: 'AgentsPage',
				state: 'default',
				viewport: 'desktop',
				match: 71.4,
				expected: [100, 100],
				actual: [100, 100],
				diffImage: diffPath,
				referenceImage: refPath,
				actualImage: actPath
			}
		]);
		expect(result.images).toEqual([diffPath, refPath]);
		expect(result.worstCrops).toHaveLength(1);
		const delta = result.worstCrops[0].boxDeltas.find((d) => d.label === 'content-bounds');
		expect(delta).toMatchObject({ dx: 0, dy: 14, dw: 12, dh: 0 });
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('applyStyles allows adding safe visual declarations to existing selectors and forwards images', async () => {
	const css = '.card { padding: 16px; }\n';
	const files = new Map([['card.css', css]]);
	expect(editableSelectors('card.css', css)).toEqual([{ file: 'card.css', selector: '.card' }]);
	const updated = applyStyles(files, [
		{ file: 'card.css', selector: '.card', property: 'border-bottom', before: '', after: 'none' },
		{
			file: 'card.css',
			selector: '.card',
			property: 'grid-template-columns',
			before: '',
			after: 'repeat(3, minmax(0, 1fr))'
		}
	]).get('card.css');
	expect(updated).toContain('border-bottom: none');
	expect(updated).toContain('grid-template-columns: repeat(3, minmax(0, 1fr))');
	expect(() =>
		applyStyles(files, [
			{ file: 'card.css', selector: '.missing', property: 'gap', before: '', after: '8px' }
		])
	).toThrow(/Unknown/);
	const call = vi
		.fn()
		.mockResolvedValue({ model: 'muse-ember-1.1', costUsd: 0, data: { edits: [] } });
	await proposeStyles(call, 'facts', 'muse-ember-1.1', { images: ['/tmp/a.png'] });
	expect(call.mock.calls[0]?.[0]?.images).toEqual(['/tmp/a.png']);
});
