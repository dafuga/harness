import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { nearestInHue } from '../../../src/commands/development-tooling/build-command/buildColourHue';
import { partColours } from '../../../src/commands/development-tooling/build-command/buildColourTokens';
import type { PartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import type { Rgb } from '../../../src/commands/development-tooling/build-command/part-tester/partPicture.types';

const sheet = 'packages/reports/src/lib/styles/app-theme-light.css';

/** A hex colour as the tester reads it in a part: over white, as `rgb(r,g,b)`. */
function onWhite(hex: string) {
	const alpha = hex.length === 9 ? parseInt(hex.slice(7), 16) / 255 : 1;
	const seen = [1, 3, 5].map((at) =>
		Math.round(parseInt(hex.slice(at, at + 2), 16) * alpha + 255 * (1 - alpha))
	);
	return `rgb(${seen.join(',')})`;
}

const theme = Object.fromEntries(
	[...readFileSync(sheet, 'utf8').matchAll(/(--hx-color-[\w-]+):\s*(#[\da-f]{6}(?:[\da-f]{2})?);/g)]
		// Names and values as the app's own light sheet declares them.
		.map(([, name, value]) => [name, onWhite(value)])
);

const fill = (background: string) =>
	partColours({ part: 'Due badge', rows: [], style: { background } } as unknown as PartRows, theme);

describe('an approximate token for a coloured fill', () => {
	test('keeps the hue of the design: the orange Due now badge is not named gold', () => {
		expect(fill(onWhite('#f3ad4133'))).toEqual([
			expect.objectContaining({ token: '--hx-color-warning-soft' })
		]);
	});

	test('an exact value keeps its token', () => {
		expect(fill(theme['--hx-color-primary-wash'])).toEqual([
			{ use: 'background', colour: theme['--hx-color-primary-wash'], token: expect.any(String) }
		]);
	});

	test('hue shift on hover state keeps the shifted orange fill in warning-soft', () => {
		expect(fill(onWhite('#f39c4133'))).toEqual([
			expect.objectContaining({ token: '--hx-color-warning-soft' })
		]);
	});

	test('chromatic fill with only grey candidates keeps the nearest distance', () => {
		const greyMap: Record<string, Rgb> = {
			'--hx-color-surface': [242, 244, 247],
			'--hx-color-control': [255, 255, 255]
		};
		const close = [
			{ name: '--hx-color-surface', distance: 0.4 },
			{ name: '--hx-color-control', distance: 1.2 }
		];
		expect(nearestInHue(close, [230, 240, 255], (name) => greyMap[name])).toEqual([
			'--hx-color-surface'
		]);
	});

	test('dark theme badge fills resolve to the matching dark semantic token', () => {
		const darkTheme = {
			'--hx-color-surface': 'rgb(16,31,45)',
			'--hx-color-primary-soft': 'rgb(43,51,47)',
			'--hx-color-warning-soft': 'rgb(48,51,48)'
		};
		const darkBadge = partColours(
			{ part: 'Dark badge', rows: [], style: { background: 'rgb(52,54,48)' } } as unknown as PartRows,
			darkTheme
		);
		expect(darkBadge).toEqual([expect.objectContaining({ token: '--hx-color-warning-soft' })]);
	});
});
