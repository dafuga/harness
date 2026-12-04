import { test } from 'vitest';
import {
	artboardSize,
	parseArtboardSize
} from '../../packages/reports/src/utils/planning-collaboration/artboardSize';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

test('Resolves a preset name', () => {
	const input = { presetNames: ['mobile', 'desktop'] };
	const mobile = parseArtboardSize('mobile');
	const desktop = parseArtboardSize('desktop');

	expect(mobile).toEqual({ width: 390, height: 844 });
	expect(desktop).toEqual({ width: 1440, height: 900 });
	recordExampleCases(
		{
			unitId: 'reports.function.planning-collaboration-artboard-size',
			symbol: 'parseArtboardSize',
			state: 'resolves-a-preset-name',
			evidence: 'examples-cases',
			file: 'resolves-a-preset-name.json'
		},
		[{ name: 'mobile and desktop presets', input, output: { mobile, desktop } }]
	);
});

test('Parses an in-range width by height', () => {
	const input = { text: '800x600' };
	const output = parseArtboardSize(input.text);

	expect(output).toEqual({ width: 800, height: 600 });
	recordExampleCases(
		{
			unitId: 'reports.function.planning-collaboration-artboard-size',
			symbol: 'parseArtboardSize',
			state: 'parses-an-in-range-width-by-height',
			evidence: 'examples-cases',
			file: 'parses-an-in-range-width-by-height.json'
		},
		[{ name: 'an in-range size', input, output }]
	);
});

test('Returns null for out-of-range or unknown text', () => {
	const input = { texts: ['50x50', '5000x900', 'huge'] };
	const output = input.texts.map((text) => parseArtboardSize(text));

	expect(output).toEqual([null, null, null]);
	recordExampleCases(
		{
			unitId: 'reports.function.planning-collaboration-artboard-size',
			symbol: 'parseArtboardSize',
			state: 'returns-null-for-out-of-range-or-unknown-text',
			evidence: 'examples-cases',
			file: 'returns-null-for-out-of-range-or-unknown-text.json'
		},
		[
			{
				name: 'below minimum, above maximum width, and unknown text',
				input,
				output
			}
		]
	);
});

test('Reads the size meta from artboard html', () => {
	const input = {
		declared: '<meta name="artboard-size" content="1440x900"><p>a</p>',
		missing: '<p>no meta</p>'
	};
	const declared = artboardSize(input.declared);
	const missing = artboardSize(input.missing);

	expect(declared).toEqual({ width: 1440, height: 900 });
	expect(missing).toBeNull();
	recordExampleCases(
		{
			unitId: 'reports.function.planning-collaboration-artboard-size',
			symbol: 'parseArtboardSize',
			state: 'reads-the-size-meta-from-artboard-html',
			evidence: 'examples-cases',
			file: 'reads-the-size-meta-from-artboard-html.json'
		},
		[{ name: 'declared and missing size metadata', input, output: { declared, missing } }]
	);
});
