import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import {
	missingTokenBlock,
	withColourTokens
} from '../../../src/commands/development-tooling/build-command/buildColourTokens';
import { colourBrief } from '../../../src/commands/development-tooling/build-command/buildStyleBrief';
import type { BuildRows } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';

const sheet = 'packages/reports/src/lib/styles/app-theme-light.css';

/** A hex colour as the tester reads it in a part: over white, as `rgb(r,g,b)`. */
function onWhite(hex: string) {
	const alpha = hex.length === 9 ? parseInt(hex.slice(7), 16) / 255 : 1;
	const seen = [1, 3, 5].map((at) =>
		Math.round(parseInt(hex.slice(at, at + 2), 16) * alpha + 255 * (1 - alpha))
	);
	return `rgb(${seen.join(',')})`;
}

/** The app's light theme from its own style sheet: every colour token it gives a hex value. */
function lightTheme(): Record<string, string> {
	const declared = readFileSync(sheet, 'utf8').matchAll(
		/(--hx-color-[\w-]+):\s*(#[\da-f]{6}(?:[\da-f]{2})?);/g
	);
	return Object.fromEntries([...declared].map(([, name, value]) => [name, onWhite(value)]));
}

const gold = onWhite('#e2c262');
/** The Approve button of the approved Review dialog as the contract stage reads its style. */
const approve = {
	part: 'Approve button',
	rows: [],
	style: {
		background: onWhite('#755200'),
		border: { width: 1, line: 'solid', colour: gold },
		colour: onWhite('#ffffff')
	}
};
/** The artboard draws that line with the name the app gives a see-through line. */
const design = { '--hx-color-primary-line': gold };
const fixed = () =>
	withColourTokens({ parts: [approve], page: [] } as unknown as BuildRows, lightTheme(), design);

describe('the approved gold line #e2c262 in the light theme', () => {
	test('has a theme token, so a design that draws it is not refused before any part work', () => {
		expect(missingTokenBlock(fixed(), 'VaultRequestReviewDialog')).toBeUndefined();
	});

	test('is named to the worker as the strong primary line, in rows and in the brief', () => {
		const [part] = fixed().parts;
		expect(part.colours).toContainEqual({
			...{ use: 'border', colour: gold },
			token: '--hx-color-primary-line-strong'
		});
		expect(colourBrief(part.colours).join('\n')).toContain(
			'- border: var(--hx-color-primary-line-strong) = #e2c262'
		);
	});

	test('stands beside the see-through primary line, which keeps its value', () => {
		const theme = lightTheme();
		expect(theme['--hx-color-primary-line']).toBe(onWhite('#6e612f73'));
		expect(theme['--hx-color-primary-line-strong']).toBe(gold);
	});
});
