import {
	missingTokenBlock,
	withColourTokens
} from '../../../src/commands/development-tooling/build-command/buildColourTokens';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { fixBuildJudge } from '../../../src/commands/development-tooling/build-command/buildJudge';
import type { BuildRows } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { picturePalette } from '../../../src/commands/development-tooling/build-command/part-tester/partPicturePalette';
import { planLookArtboard } from './partLookFixture';
import { partTesterWorkspace, realPlanFolder } from './partTesterFixture';
import { chipSheet, stranger, themeWithTokens, themeWithout } from './partTokenFixture';

let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;
const rows = `${realPlanFolder}/part-rows.json`;
const { PATH, HOME, TMPDIR, LD_LIBRARY_PATH } = process.env;
const fix = async (theme: string, sheet = chipSheet) => {
	workspace = await partTesterWorkspace();
	const plan = await planLookArtboard(workspace.root, { phone: false, theme }, sheet);
	return fixBuildJudge(workspace.root, plan, { PATH, HOME, TMPDIR, LD_LIBRARY_PATH });
};

/*
 * Build #1 (HubScheduledDialog): the design drew the Schedule button #f6e7b4 with a #e2c262 line
 * and #6b4a00 text; the worker was told "yellow: --hx-color-primary" and built it #755200. The
 * contract stage now reads the app's light theme as the tester renders it and names, for each
 * colour a part draws, the token of that value.
 */
describe('the theme token of each colour a part draws', () => {
	afterEach(() => workspace?.remove());

	test('a colour the theme has a token for is told to the worker as that token', async () => {
		expect((await fix(themeWithTokens))?.rows).toBe(rows);
		const fixed = JSON.parse(readFileSync(join(workspace.root, rows), 'utf8')) as {
			parts: { part: string; colours?: object[] }[];
		};
		const chip = fixed.parts.find((part) => part.part === 'Schedule chip')!;
		// Among tokens of one value the role in the name decides: a fill is no line token.
		expect(chip.colours).toEqual([
			{ use: 'background', colour: 'rgb(246,231,180)', token: '--hx-color-primary-soft' },
			{ use: 'border', colour: 'rgb(226,194,98)', token: '--hx-color-primary-line' },
			{ use: 'text', colour: 'rgb(107,74,0)', token: '--hx-color-primary-ink' }
		]);
		const facts = readFileSync(
			join(workspace.root, realPlanFolder, 'part-facts/schedule-chip.md'),
			'utf8'
		);
		expect(facts).toContain(
			[
				'- background: var(--hx-color-primary-soft) = #f6e7b4',
				'- border: var(--hx-color-primary-line) = #e2c262',
				'- text: var(--hx-color-primary-ink) = #6b4a00'
			].join('\n')
		);
		// No hue word stands for a token any more: yellow was read as the dark primary.
		expect(facts).not.toMatch(/yellow: --hx-color-primary/);
		const card = readFileSync(
			join(workspace.root, realPlanFolder, 'part-facts/chip-card.md'),
			'utf8'
		);
		expect(card).toContain('- text: var(--hx-color-text) = #0d1a26');
	}, 120_000);

	test('a colour with no nearby token of its role stops the build before any part work', async () => {
		// The fill and text may use nearby tokens. The line is far from every token of the theme.
		const token = '--hx-[\\w-]+ = #[0-9a-f]{6}';
		const missing = (use: string, value: string, name: string) =>
			`${use} ${value} \\(the design draws it with ${name}; the nearest theme token is ${token}\\)`;
		const refusal = new RegExp(
			"^The design of HubListDetailPage draws 1 colour no token of the app's light theme has: " +
				missing('border', stranger.line, '--hx-color-primary-line') +
				'\\. A worker may not write a literal colour, so no part can match them and no part work was started\\. ' +
				'Give theme tokens these values, or draw the design in theme values, then build again\\. ' +
				'A colour the approved design draws gets a named token, never the nearest one: send each hex with its part and use to the colours list owner \\(harness info build-rules, Colours\\)\\.$'
		);
		await expect(fix(themeWithout, stranger.sheet)).rejects.toThrow(refusal);
		expect(existsSync(join(workspace.root, rows))).toBe(false);
	}, 120_000);
});

test('the reported board colours map to shared tokens of the same role', () => {
	const theme = {
		'--hx-color-info-ink': 'rgb(27,90,153)',
		'--hx-color-badge-slate': 'rgb(93,111,140)',
		'--hx-color-added': 'rgb(169,200,183)',
		'--hx-color-success': 'rgb(12,102,69)',
		'--hx-color-border-strong': 'rgb(178,184,191)',
		'--hx-color-text-muted': 'rgb(86,96,106)',
		'--hx-color-info-soft': 'rgb(233,243,255)'
	};
	const box = { x: 0, y: 0, width: 20, height: 20 };
	const edge = { width: 1, line: 'solid', colour: 'rgb(169,177,187)' };
	const rows = [
		{
			id: 'e1',
			kind: 'text' as const,
			value: 'Scope',
			box,
			look: { style: { colour: 'rgb(72,117,164)' } }
		},
		{
			id: 'e2',
			kind: 'text' as const,
			value: 'Detail',
			box,
			look: { style: { colour: 'rgb(90,102,116)' } }
		}
	];
	const input = {
		page: [],
		parts: [
			{
				part: 'Example',
				style: { id: 'e0', background: 'rgb(215,231,248)', border: edge },
				rows: [
					...rows,
					{ ...rows[1], id: 'e3', look: { style: { background: 'rgb(158,194,181)' } } },
					{ ...rows[1], id: 'e4', look: { style: { background: 'rgb(34,128,101)' } } }
				]
			}
		]
	};
	const fixed = withColourTokens<BuildRows>(input, theme);
	expect(missingTokenBlock(fixed, 'Example')).toBeUndefined();
	expect(fixed.parts[0].colours?.map(({ token }) => token)).toEqual([
		'--hx-color-info-soft',
		'--hx-color-border-strong',
		'--hx-color-info-ink',
		'--hx-color-text-muted',
		'--hx-color-added',
		'--hx-color-success'
	]);
	expect(fixed.parts[0].rows[0].look?.style?.colour).toBe('rgb(27,90,153)');
	expect(rows[0].look.style.colour).toBe('rgb(72,117,164)');
});

describe('the palette in a saved build plan', () => {
	afterEach(() => workspace?.remove());

	test('a real plan names a nearby token and preserves the approved board value', async () => {
		const theme = themeWithTokens.replace(
			'#f6e7b4; --hx-color-primary-soft: #f6e7b4',
			'#f6e7b9; --hx-color-primary-soft: #f2e5b4'
		);
		expect((await fix(theme))?.rows).toBe(rows);
		const facts = readFileSync(
			join(workspace.root, realPlanFolder, 'part-facts/schedule-chip.md'),
			'utf8'
		);
		expect(facts).toContain('- background: var(--hx-color-primary-soft) = #f2e5b4 (board #f6e7b4)');
	}, 120_000);
});

test('the comparison substitutes approved pixels inside the box and preserves the original crop', () => {
	const source = [72, 117, 164, 255];
	const target = [27, 90, 153, 255];
	const other = [72, 115, 164, 255];
	const picture = {
		width: 3,
		height: 1,
		box: { x: 1, y: 0, width: 2, height: 1 },
		data: Uint8Array.from([...source, ...source, ...other])
	};
	const mapping = {
		use: 'text' as const,
		colour: 'rgb(72,117,164)',
		token: '--hx-color-info-ink',
		replacement: 'rgb(27,90,153)'
	};
	expect(picturePalette(picture, [mapping]).data).toEqual(
		Uint8Array.from([...source, ...target, ...other])
	);
	expect(picture.data).toEqual(Uint8Array.from([...source, ...source, ...other]));
	expect(
		picturePalette(picture, [mapping, { use: 'border', colour: mapping.colour }]).data
	).toEqual(picture.data);
});

test('a nearby token of another role and a distant token of the same role are refused', () => {
	const input = {
		page: [],
		parts: [{ part: 'Example', rows: [], style: { id: 'e1', colour: 'rgb(72,117,164)' } }]
	};
	const fixed = withColourTokens(input, {
		'--hx-color-info-soft': 'rgb(73,117,164)',
		'--hx-color-info-ink': 'rgb(255,0,0)'
	});
	expect(missingTokenBlock(fixed, 'Example')).toContain('text #4875a4');
});

describe('remapping split fill tokens in row paint', () => {
	test('a row paint token whose board shade moved to a -fill token in the app theme is remapped', () => {
		const theme = {
			'--hx-color-primary': 'rgb(117,82,0)',
			'--hx-color-primary-fill': 'rgb(243,195,59)',
			'--hx-color-error': 'rgb(173,67,75)'
		};
		const design = {
			'--hx-color-primary': 'rgb(243,195,59)',
			'--hx-color-error': 'rgb(173,67,75)'
		};
		const box = { x: 0, y: 0, width: 16, height: 16 };
		const input = {
			page: [],
			parts: [
				{
					part: 'Phone tab bar',
					rows: [
						{
							...{ id: 'e98', kind: 'text' as const, value: '2', box },
							look: { paint: ['--hx-color-primary'], style: { background: 'rgb(243,195,59)' } }
						},
						{
							...{ id: 'e95', kind: 'text' as const, value: '3', box },
							look: { paint: ['--hx-color-error'], style: { background: 'rgb(173,67,75)' } }
						}
					]
				}
			]
		};
		const out = withColourTokens(input, theme, design);
		expect(out.parts[0].rows[0].look?.paint).toEqual(['--hx-color-primary-fill']);
		expect(out.parts[0].rows[1].look?.paint).toEqual(['--hx-color-error']);
	});
});
