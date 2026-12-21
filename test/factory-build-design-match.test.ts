import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { expect, test } from 'vitest';
import {
	compareCropPercent,
	comparePartTesterReferenceCrops,
	normalizeCropMatch,
	resolveDesignMaxRounds,
	resolveDesignTarget,
	verifyPartTesterReferenceCrops
} from '../src/commands/development-tooling/factory-command/factoryRunUiReferenceCompare';
import { resolveDesignMatchInputs } from '../src/commands/development-tooling/factory-command/uiCommandFactory';
import { readAndVerifyReferenceCrops } from '../src/commands/planning-collaboration/design-command/prototypeReferenceCropsSchema';
import { resolvePartReferenceCrops } from '../src/commands/planning-collaboration/design-command/prototypeReferenceCropsSchema';

function solidPng(width: number, height: number, value: number): Buffer {
	const img = new PNG({ width, height });
	for (let i = 0; i < img.data.length; i += 4) {
		img.data[i] = value;
		img.data[i + 1] = value;
		img.data[i + 2] = value;
		img.data[i + 3] = 255;
	}
	return PNG.sync.write(img);
}

const HUB_PLAN_DIR = join(process.cwd(), 'output/build-plans/prototypes/harness-hub');

function invertedPng(source: Buffer): Buffer {
	const img = PNG.sync.read(source);
	for (let i = 0; i < img.data.length; i += 4) {
		img.data[i] = 255 - img.data[i];
		img.data[i + 1] = 255 - img.data[i + 1];
		img.data[i + 2] = 255 - img.data[i + 2];
	}
	return PNG.sync.write(img);
}

test('percent compare: identical PNGs match 100%, drift and dimension mismatch fall below target', () => {
	const reference = solidPng(40, 30, 30);
	const identical = compareCropPercent(reference, reference, {
		cropId: 'component-TaskCard-default-phone',
		designTarget: 90
	});
	expect(identical).toMatchObject({ matchPercent: 100, exactMatch: true, passed: true });

	const drifted = compareCropPercent(invertedPng(reference), reference, {
		cropId: 'component-TaskCard-default-phone',
		designTarget: 90
	});
	expect(drifted.exactMatch).toBe(false);
	expect(drifted.passed).toBe(false);
	expect(drifted.matchPercent).toBeLessThan(90);

	const wrongSize = compareCropPercent(solidPng(20, 30, 30), reference, {
		cropId: 'component-TaskCard-default-phone',
		designTarget: 90
	});
	expect(wrongSize.passed).toBe(false);
	expect(wrongSize.matchPercent).toBeLessThan(90);
	expect(wrongSize.reason).toContain('Dimensions differ');
});

test('normalizeCropMatch reads landed comparator percent shapes', () => {
	expect(
		normalizeCropMatch(
			{
				match: 93,
				exactMatch: 93,
				perceptualMatch: 93,
				offsetX: 3,
				offsetY: -2,
				passed: true
			},
			90
		)
	).toMatchObject({
		matchPercent: 93,
		exactMatch: false,
		perceptualMatchPercent: 93,
		offsetX: 3,
		offsetY: -2,
		passed: true
	});
	expect(normalizeCropMatch({ match: 100, exactMatch: 100, passed: true }, 90)).toMatchObject({
		matchPercent: 100,
		exactMatch: true,
		passed: true
	});
	expect(normalizeCropMatch({ match: 90, passed: false }, 90)).toMatchObject({
		matchPercent: 90,
		passed: true
	});
	expect(normalizeCropMatch({ match: 0.5, passed: true }, 90)).toMatchObject({
		matchPercent: 0.5,
		passed: false
	});
	expect(
		normalizeCropMatch({ diffPixelRatio: 0.25, diffPixels: 10, passed: false }, 90)
	).toMatchObject({
		matchPercent: 75,
		exactMatch: false,
		passed: false
	});
});

test('design target and rounds resolve defaults and reject invalid values', () => {
	expect(resolveDesignTarget(undefined)).toBe(90);
	expect(resolveDesignTarget(75)).toBe(75);
	expect(resolveDesignTarget('80')).toBe(80);
	for (const bad of [0, -1, 101, Number.NaN, 'abc']) {
		expect(() => resolveDesignTarget(bad)).toThrow(/design target/i);
	}
	expect(resolveDesignMaxRounds(undefined)).toBe(3);
	expect(resolveDesignMaxRounds(2)).toBe(2);
	for (const bad of [0, -1, 2.5, 'x']) {
		expect(() => resolveDesignMaxRounds(bad)).toThrow(/design max rounds/i);
	}
});

test('CLI design-match inputs default to 90% and 3 rounds with validated overrides', () => {
	expect(resolveDesignMatchInputs({}, {})).toEqual({ designTarget: 90, designMaxRounds: 3 });
	expect(resolveDesignMatchInputs({ designTarget: '75' }, { designMaxRounds: '2' })).toEqual({
		designTarget: 75,
		designTargetOverride: 75,
		designMaxRounds: 2
	});
	expect(resolveDesignMatchInputs({}, { designTarget: 80 })).toEqual({
		designTarget: 80,
		designTargetOverride: 80,
		designMaxRounds: 3
	});
	expect(() => resolveDesignMatchInputs({ designTarget: '101' }, {})).toThrow(/design-target/i);
	expect(() => resolveDesignMatchInputs({ designMaxRounds: '0' }, {})).toThrow(
		/design-max-rounds/i
	);
});

test('part tester percent mode returns comparisons without throwing below target; strict mode still fails', () => {
	const manifest = readAndVerifyReferenceCrops(HUB_PLAN_DIR, {
		requireApproved: true,
		verifyFiles: true
	});
	const link = resolvePartReferenceCrops(manifest, 'TaskCard').find((c) => c.viewport === 'phone');
	expect(link).toBeDefined();
	const cropPng = readFileSync(join(HUB_PLAN_DIR, link!.file));
	const shots = (bytes: Buffer) => [{ width: 390, height: 844, bytes }];
	const request = { referenceCropsDir: HUB_PLAN_DIR, planPath: 'plan.json' };

	const identical = comparePartTesterReferenceCrops(
		process.cwd(),
		{ ...request, designTarget: 90 },
		shots(cropPng),
		[link!]
	);
	expect(identical.designMatch).toMatchObject({
		targetPercent: 90,
		passed: true,
		minMatchPercent: 100
	});
	expect(identical.referenceComparisons[0]).toMatchObject({
		cropId: link!.id,
		targetPercent: 90,
		matchPercent: 100,
		passed: true
	});

	const drifted = comparePartTesterReferenceCrops(
		process.cwd(),
		{ ...request, designTarget: 90 },
		shots(invertedPng(cropPng)),
		[link!]
	);
	expect(drifted.designMatch.passed).toBe(false);
	expect(drifted.designMatch.minMatchPercent).toBeLessThan(90);
	expect(drifted.referenceComparisons[0]?.cropId).toBe(link!.id);

	// Strict mode (no designTarget) keeps the #2889 zero-tolerance gate.
	expect(() =>
		verifyPartTesterReferenceCrops(process.cwd(), request, shots(invertedPng(cropPng)), [link!])
	).toThrow(/Reference crop mismatch/);

	// Percent mode still fails closed when a crop screenshot is missing.
	expect(() =>
		comparePartTesterReferenceCrops(process.cwd(), { ...request, designTarget: 90 }, [], [link!])
	).toThrow(/Missing rendered screenshot/);
});
