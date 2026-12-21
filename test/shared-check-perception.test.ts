import { test, expect } from 'vitest';
import { PNG } from 'pngjs';
import { perception } from '../scripts/shared-checks/checkUnitPerception';
import { designTarget } from '../src/commands/planning-collaboration/design-command/prototypeDesignTarget';
import { comparePngStrict } from '../src/commands/planning-collaboration/design-command/prototypeStrictCompare';
function icon(base: number, offset = 0, width = 52, empty = false) {
	const png = new PNG({ width, height: 52 });
	for (let i = 0; i < width * 52; i++) {
		const x = i % width,
			y = Math.floor(i / width) - offset;
		const active =
			!empty && x >= 14 && x <= 36 && (y === 32 || (y > 15 && y < 32 && (x === 14 || x === 36)));
		const value = active ? 244 : base;
		png.data.set([value, value, value, 255], i * 4);
	}
	return png;
}
test('small translations and neutral surface drift do not destroy shape similarity', () => {
	const ref = icon(48),
		built = icon(33, 1);
	const result = perception(ref, built);
	expect(result.offsetY).toBe(1);
	expect(result.backgroundShift).toBe(15);
	expect(result.perceptualMatch).toBeGreaterThan(90);
	expect(result.exactMatch).toBeLessThan(5);
	const args = [PNG.sync.write(built), PNG.sync.write(ref)] as const;
	const cropId = 'component-Notifications-default-phone';
	expect(comparePngStrict(...args, { cropId }).passed).toBe(false);
	expect(comparePngStrict(...args, { cropId, designTarget: 90 }).passed).toBe(true);
	expect(comparePngStrict(...args, { cropId, designTarget: 100 }).passed).toBe(false);
});
test('missing details or area cannot hide behind a matching background', () => {
	const ref = icon(40);
	expect(perception(ref, ref)).toMatchObject({
		exactMatch: 100,
		perceptualMatch: 100,
		offsetX: 0,
		offsetY: 0
	});
	expect(perception(ref, icon(40, 0, 52, true)).perceptualMatch).toBeLessThan(90);
	expect(perception(ref, icon(40, 0, 104)).perceptualMatch).toBeLessThanOrEqual(50);
	expect(designTarget('TaskCard')).toBe(90);
	expect(designTarget('TaskCard', { TaskCard: 97 })).toBe(97);
	expect(() => designTarget('TaskCard', { TaskCard: 101 })).toThrow();
});
