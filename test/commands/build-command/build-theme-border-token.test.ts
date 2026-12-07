import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import {
	missingTokenBlock,
	withColourTokens
} from '../../../src/commands/development-tooling/build-command/buildColourTokens';
import { colourBrief } from '../../../src/commands/development-tooling/build-command/buildStyleBrief';
import type { BuildRows } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';

const sheet = 'packages/reports/src/lib/styles/app-theme-light.css';
const darkSheet = 'packages/reports/src/lib/styles/app-tokens.css';

/** A hex colour as the tester reads it in a part: over white, as `rgb(r,g,b)`. */
function onWhite(hex: string) {
	const alpha = hex.length === 9 ? parseInt(hex.slice(7), 16) / 255 : 1;
	const seen = [1, 3, 5].map((at) =>
		Math.round(parseInt(hex.slice(at, at + 2), 16) * alpha + 255 * (1 - alpha))
	);
	return `rgb(${seen.join(',')})`;
}

/** Colour tokens from a style sheet: every `--hx-color-*` given a hex value. */
function hexTokens(path: string): Record<string, string> {
	const declared = readFileSync(path, 'utf8').matchAll(
		/(--hx-color-[\w-]+):\s*(#[\da-f]{6}(?:[\da-f]{2})?);/g
	);
	return Object.fromEntries([...declared].map(([, name, value]) => [name, onWhite(value)]));
}

const lightTheme = () => hexTokens(sheet);
const darkTheme = () => hexTokens(darkSheet);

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

/** Computer health in HubComputerDetailDialog: warning reasons text + pressure banner fill/border. */
const healthDark = {
	part: 'Computer health',
	rows: [],
	style: {
		colour: onWhite('#f2a0a5'),
		background: onWhite('#2a2a24'),
		border: { width: 1, line: 'solid', colour: onWhite('#6b5a22') }
	}
};
const healthDarkDesign = {
	'--pinkt': onWhite('#f2a0a5'),
	'--ask': onWhite('#2a2a24'),
	'--askline': onWhite('#6b5a22')
};
const healthLight = {
	part: 'Computer health',
	rows: [],
	style: {
		colour: onWhite('#a3222e'),
		background: onWhite('#f1e9cf'),
		border: { width: 1, line: 'solid', colour: onWhite('#d6c48a') }
	}
};
const healthLightDesign = {
	'--pinkt': onWhite('#a3222e'),
	'--ask': onWhite('#f1e9cf'),
	'--askline': onWhite('#d6c48a')
};

function resolvedHealth(
	part: typeof healthDark,
	theme: Record<string, string>,
	designMap: Record<string, string>
) {
	return withColourTokens({ parts: [part], page: [] } as unknown as BuildRows, theme, designMap);
}

describe('HubComputerDetailDialog Computer health warning tokens (dark and light)', () => {
	test('dark health warning colours resolve to named warning tokens without refusal', () => {
		const fixed = resolvedHealth(healthDark, darkTheme(), healthDarkDesign);
		expect(missingTokenBlock(fixed, 'HubComputerDetailDialog')).toBeUndefined();
		const [part] = fixed.parts;
		expect(part.colours).toEqual(
			expect.arrayContaining([
				{ use: 'text', colour: onWhite('#f2a0a5'), token: '--hx-color-warning-text' },
				{ use: 'background', colour: onWhite('#2a2a24'), token: '--hx-color-warning-surface' },
				{ use: 'border', colour: onWhite('#6b5a22'), token: '--hx-color-warning-border' }
			])
		);
		const brief = colourBrief(part.colours).join('\n');
		expect(brief).toContain('- text: var(--hx-color-warning-text) = #f2a0a5');
		expect(brief).toContain('- background: var(--hx-color-warning-surface) = #2a2a24');
		expect(brief).toContain('- border: var(--hx-color-warning-border) = #6b5a22');
	});

	test('light health warning colours resolve to the same named warning tokens', () => {
		const fixed = resolvedHealth(healthLight, lightTheme(), healthLightDesign);
		expect(missingTokenBlock(fixed, 'HubComputerDetailDialog')).toBeUndefined();
		expect(fixed.parts[0].colours).toEqual(
			expect.arrayContaining([
				{ use: 'text', colour: onWhite('#a3222e'), token: '--hx-color-warning-text' },
				{ use: 'background', colour: onWhite('#f1e9cf'), token: '--hx-color-warning-surface' },
				{ use: 'border', colour: onWhite('#d6c48a'), token: '--hx-color-warning-border' }
			])
		);
	});

	test('existing warning tokens keep their values in both themes', () => {
		expect(darkTheme()['--hx-color-warning']).toBe(onWhite('#f3ad41'));
		const light = lightTheme();
		expect(light['--hx-color-warning']).toBe(onWhite('#8f4300'));
		expect(light['--hx-color-warning-soft']).toBe(onWhite('#f3ad4124'));
		expect(light['--hx-color-warning-line']).toBe(onWhite('#f3ad4166'));
		expect(light['--hx-color-warning-line-strong']).toBe(onWhite('#e89a2c'));
		expect(light['--hx-color-warning-ink']).toBe(onWhite('#6e4c12'));
	});
});

const needChipDark = {
	part: 'Need chip',
	rows: [],
	style: { colour: onWhite('#f6c9d0') }
};
const needChipLight = {
	part: 'Need chip',
	rows: [],
	style: { colour: onWhite('#2a1a20') }
};

describe('HubAgentsDialog need chip error text token (dark #f6c9d0 and light #2a1a20)', () => {
	test('dark need chip text #f6c9d0 resolves to --hx-color-error-text without refusal', () => {
		const fixed = withColourTokens(
			{ parts: [needChipDark], page: [] } as unknown as BuildRows,
			darkTheme(),
			{ '--hx-color-chip-need-text': onWhite('#f6c9d0') }
		);
		expect(missingTokenBlock(fixed, 'HubAgentsDialog')).toBeUndefined();
		const [part] = fixed.parts;
		expect(part.colours).toContainEqual({
			use: 'text',
			colour: onWhite('#f6c9d0'),
			token: '--hx-color-error-text'
		});
		expect(colourBrief(part.colours).join('\n')).toContain(
			'- text: var(--hx-color-error-text) = #f6c9d0'
		);
	});

	test('light need chip text #2a1a20 resolves to --hx-color-error-text and keeps chip-need-text', () => {
		const fixed = withColourTokens(
			{ parts: [needChipLight], page: [] } as unknown as BuildRows,
			lightTheme(),
			{ '--hx-color-chip-need-text': onWhite('#2a1a20') }
		);
		expect(missingTokenBlock(fixed, 'HubAgentsDialog')).toBeUndefined();
		expect(fixed.parts[0].colours).toContainEqual({
			use: 'text',
			colour: onWhite('#2a1a20'),
			token: '--hx-color-error-text'
		});
		expect(lightTheme()['--hx-color-chip-need-text']).toBe(onWhite('#2a1a20'));
	});
});
