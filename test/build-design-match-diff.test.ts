import { PNG } from 'pngjs';
import { expect, test } from 'vitest';
import { compareDesignCrop } from '../src/commands/development-tooling/factory-command/factoryRunUiDesignDiff';
import { factoryCommandModel } from '../src/commands/development-tooling/factory-command/registerFactoryRun';
import { sha256Hex } from '../src/commands/planning-collaboration/design-command/prototypeReferenceCropsSchema';

function solidPng(width: number, height: number, rgb: [number, number, number]): Buffer {
	const png = new PNG({ width, height });
	for (let i = 0; i < png.data.length; i += 4) {
		png.data[i] = rgb[0];
		png.data[i + 1] = rgb[1];
		png.data[i + 2] = rgb[2];
		png.data[i + 3] = 255;
	}
	return PNG.sync.write(png);
}

function paintBox(
	source: Buffer,
	box: { x: number; y: number; w: number; h: number },
	rgb: [number, number, number]
): Buffer {
	const png = PNG.sync.read(source);
	for (let y = box.y; y < Math.min(png.height, box.y + box.h); y++) {
		for (let x = box.x; x < Math.min(png.width, box.x + box.w); x++) {
			const idx = (y * png.width + x) * 4;
			png.data[idx] = rgb[0];
			png.data[idx + 1] = rgb[1];
			png.data[idx + 2] = rgb[2];
		}
	}
	return PNG.sync.write(png);
}

function makeLink(ref: Buffer, width: number, height: number) {
	return {
		id: 'component-Demo-default-phone',
		state: 'default',
		viewport: 'phone' as const,
		file: 'reference-crops/component-Demo-default-phone.png',
		sha256: sha256Hex(ref),
		width,
		height,
		crop: {
			x: 0,
			y: 0,
			width,
			height,
			selector: '[data-part="Demo"]',
			method: 'data-part' as const
		}
	};
}

test('computes match %, writes diff PNG, and summarizes size, missing and extra differences', () => {
	const ref = paintBox(
		solidPng(120, 160, [20, 20, 24]),
		{ x: 10, y: 10, w: 30, h: 30 },
		[230, 230, 240]
	);
	const actual = paintBox(
		solidPng(120, 160, [20, 20, 24]),
		{ x: 80, y: 120, w: 30, h: 30 },
		[230, 230, 240]
	);
	const link = makeLink(ref, 120, 160);
	const result = compareDesignCrop({
		link,
		referencePng: ref,
		actualPng: actual,
		targetPercent: 98
	});
	expect(result.passed).toBe(false);
	expect(result.matchPercent).toBeLessThan(80);
	expect(result.exactMatchPercent).toBeGreaterThan(80);
	expect(result.exactMatchPercent).toBeLessThan(98);
	expect(result.diffPngBase64).toBeTruthy();
	expect(result.summary).toMatch(/Missing element|Extra element/);

	const shifted = paintBox(
		solidPng(120, 160, [26, 26, 30]),
		{ x: 10, y: 11, w: 30, h: 30 },
		[230, 230, 240]
	);
	const aligned = compareDesignCrop({
		link,
		referencePng: ref,
		actualPng: shifted,
		targetPercent: 90
	});
	expect(aligned.passed).toBe(true);
	expect(aligned.matchPercent).toBeGreaterThanOrEqual(90);
	expect(aligned.offsetY).toBe(1);

	const resized = compareDesignCrop({
		link,
		referencePng: ref,
		actualPng: solidPng(120, 200, [20, 20, 24]),
		targetPercent: 98
	});
	expect(resized.summary).toContain('Size mismatch');
});

test('honors Daniel-approved tolerances as matches and rejects non-Daniel approvers', () => {
	const ref = solidPng(80, 80, [20, 20, 24]);
	const actual = paintBox(ref, { x: 0, y: 0, w: 80, h: 4 }, [120, 120, 120]);
	const link = makeLink(ref, 80, 80);
	const base = {
		cropId: link.id,
		cropSha256: link.sha256,
		approvedAt: '2026-12-21T09:00:00.000Z',
		approvalItem: 'j4c5rt',
		reason: 'Approved anti-aliasing tolerance',
		maxChannelDiff: 10,
		maxDiffPixelRatio: 0.1
	};
	const approved = compareDesignCrop({
		link,
		referencePng: ref,
		actualPng: actual,
		targetPercent: 98,
		toleranceApproval: { ...base, approvedBy: 'Daniel' }
	});
	expect(approved.passed).toBe(true);
	expect(approved.toleranceApproved).toBe(true);
	expect(approved.matchPercent).toBe(100);
	expect(() =>
		compareDesignCrop({
			link,
			referencePng: ref,
			actualPng: actual,
			targetPercent: 98,
			toleranceApproval: { ...base, approvedBy: 'someone-else' }
		})
	).toThrow(/manual approval by Daniel/i);
});

test('accepts Ember, Helium, Neon, and Opus in factoryCommandModel', () => {
	expect(factoryCommandModel({ model: 'muse-ember-1.1' })).toBe('muse-ember-1.1:medium');
	expect(factoryCommandModel({ model: 'gemini-helium-high' })).toBe('gemini-helium:high');
	expect(factoryCommandModel({ model: 'gemini-4-neon:high' })).toBe('gemini-4-neon:high');
	expect(factoryCommandModel({ model: 'claude-opus-5-5' })).toBe('claude-opus-5-5:medium');
	expect(factoryCommandModel({ model: 'claude-opus-5-5:high' })).toBe('claude-opus-5-5:high');
});
