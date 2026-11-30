import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { starterArtboard } from '../../src/services/planning-collaboration/design-canvas-service/starterArtboard';

const unitId = 'service.planning-collaboration-design-canvas-service-starter-artboard';
const sizeMeta = '<meta name="artboard-size" content="390x844">';

test('Builds a themed blank page with the size meta and title', () => {
	const output = starterArtboard('Home', sizeMeta);
	expect(
		output.startsWith('<!doctype html>\n<html>\n<head>\n' + sizeMeta + '\n<title>Home</title>\n')
	).toBe(true);
	expect(output).toContain('<h1>Home</h1>');
	expect(output).toContain('<p>Replace this with the screen you are designing.</p>');
	expect(output).toContain(':root { --ground: #ffffff; --ink: #16181d; --muted: #5b616e; }');
	expect(output).toContain(
		":root[data-theme='dark'] { --ground: #101218; --ink: #f2f3f5; --muted: #a2a8b4; }"
	);
	expect(output.endsWith('</html>\n')).toBe(true);
	recordExampleCases(
		{
			unitId,
			symbol: 'starterArtboard',
			state: 'page',
			evidence: 'examples-cases',
			file: 'page.json'
		},
		[
			{
				name: 'starterArtboard Home with size meta',
				input: { title: 'Home', sizeMeta },
				output: {
					startsWithHead: true,
					hasHeading: output.includes('<h1>Home</h1>'),
					endsWithHtml: output.endsWith('</html>\n')
				}
			}
		]
	);
});

test('Escapes the title but not the size meta', () => {
	const title = `<a & "b"> 'c'`;
	const rawMeta = '<meta x>';
	const output = starterArtboard(title, rawMeta);
	const escaped = "&#60;a &#38; &#34;b&#34;&#62; 'c'";
	expect(output).toContain(`<title>${escaped}</title>`);
	expect(output).toContain(`<h1>${escaped}</h1>`);
	expect(output).toContain(rawMeta);
	recordExampleCases(
		{
			unitId,
			symbol: 'starterArtboard',
			state: 'escape',
			evidence: 'examples-cases',
			file: 'escape.json'
		},
		[
			{
				name: 'starterArtboard escapes title only',
				input: { title, sizeMeta: rawMeta },
				output: { title: escaped, rawMetaKept: output.includes(rawMeta) }
			}
		]
	);
});
