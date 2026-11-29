import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { artboardViolations } from '../../packages/reports/src/utils/planning-collaboration/artboardViolations';

const unitId = 'reports.function.planning-collaboration-artboard-violations';

test('Accepts a sized self-contained artboard', () => {
	const html =
		'<meta name="artboard-size" content="1440x900"><div style="color:red">Hi</div><img src="data:image/png;base64,AAAA">';
	const output = artboardViolations(html);
	expect(output).toEqual([]);
	recordExampleCases(
		{
			unitId,
			symbol: 'artboardViolations',
			state: 'accepts-a-sized-self-contained-artboard',
			evidence: 'examples-cases',
			file: 'accepts-a-sized-self-contained-artboard.json'
		},
		[{ name: 'sized self-contained markup', input: { html }, output }]
	);
});

test('Reports a missing size and a script', () => {
	const html = '<div>x</div><script>alert(1)</script>';
	const output = artboardViolations(html);
	expect(output).toEqual([
		'needs <meta name="artboard-size" content="WIDTHxHEIGHT"> (100-4096 by 100-8192)',
		'has a script; artboards are static markup and styles'
	]);
	recordExampleCases(
		{
			unitId,
			symbol: 'artboardViolations',
			state: 'reports-missing-size-and-a-script',
			evidence: 'examples-cases',
			file: 'reports-missing-size-and-a-script.json'
		},
		[{ name: 'missing size and script', input: { html }, output }]
	);
});

test('Refuses an external image source', () => {
	const html =
		'<meta name="artboard-size" content="1440x900"><img src="https://example.com/a.png">';
	const output = artboardViolations(html);
	expect(output).toEqual(['loads a file; embed it as a data: URL']);
	recordExampleCases(
		{
			unitId,
			symbol: 'artboardViolations',
			state: 'refuses-an-external-image-source',
			evidence: 'examples-cases',
			file: 'refuses-an-external-image-source.json'
		},
		[{ name: 'external image source', input: { html }, output }]
	);
});

test('Refuses an inline event handler and a stylesheet import', () => {
	const html =
		'<meta name="artboard-size" content="800x600"><div onclick="x()">a</div><style>@import "https://e.com/a.css";</style>';
	const output = artboardViolations(html);
	expect(output).toContain('has an inline event handler');
	expect(output).toContain('styles load a file; embed it as a data: URL');
	expect(output).toHaveLength(2);
	recordExampleCases(
		{
			unitId,
			symbol: 'artboardViolations',
			state: 'refuses-an-inline-event-handler-and-a-css-import',
			evidence: 'examples-cases',
			file: 'refuses-an-inline-event-handler-and-a-css-import.json'
		},
		[{ name: 'inline handler and stylesheet import', input: { html }, output }]
	);
});
