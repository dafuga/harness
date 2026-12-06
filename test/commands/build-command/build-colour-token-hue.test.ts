import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { partColours } from '../../../src/commands/development-tooling/build-command/buildColourTokens';
import type { PartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';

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
});
