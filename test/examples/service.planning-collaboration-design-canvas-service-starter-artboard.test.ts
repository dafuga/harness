import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { starterArtboard } from '../../src/services/planning-collaboration/design-canvas-service/starterArtboard';

const unitId = 'service.planning-collaboration-design-canvas-service-starter-artboard';
const symbol = 'starterArtboard';

test('Escapes the title and inserts the size meta verbatim', () => {
	const title = 'Tom & "Jerry" <1>';
	const sizeMeta = '<meta name="artboard-size" content="390x844">';
	const result = starterArtboard(title, sizeMeta);

	expect(result).toMatch(/^<!doctype html>/);
	expect(result).toContain('<title>Tom &#38; &#34;Jerry&#34; &#60;1&#62;</title>');
	expect(result).toContain('<h1>Tom &#38; &#34;Jerry&#34; &#60;1&#62;</h1>');
	expect(result).toContain(sizeMeta);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'escapes-title-and-inserts-size-meta',
			evidence: 'examples-cases',
			file: 'escapes-title-and-inserts-size-meta.json'
		},
		[
			{
				name: 'a title with ampersand, quotes and angle brackets is escaped and the size meta is kept as given',
				input: { title, sizeMeta },
				output: result
			}
		]
	);
});

test('Includes the light and dark theme tokens', () => {
	const title = 'Home';
	const sizeMeta = '';
	const result = starterArtboard(title, sizeMeta);

	expect(result).toContain(":root[data-theme='dark']");
	expect(result).toContain('--ground: #ffffff');
	expect(result).toContain('--ground: #101218');
	expect(result).toContain('<p>Replace this with the screen you are designing.</p>');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'includes-light-and-dark-tokens',
			evidence: 'examples-cases',
			file: 'includes-light-and-dark-tokens.json'
		},
		[
			{
				name: 'a plain title with an empty size meta yields the light ground, the dark theme block and the placeholder paragraph',
				input: { title, sizeMeta },
				output: result
			}
		]
	);
});
