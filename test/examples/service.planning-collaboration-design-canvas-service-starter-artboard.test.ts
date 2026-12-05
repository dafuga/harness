import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { starterArtboard } from '../../src/services/planning-collaboration/design-canvas-service/starterArtboard';

const unitId = 'service.planning-collaboration-design-canvas-service-starter-artboard';
const symbol = 'starterArtboard';

test('page builds a themed blank page with the size meta and title', () => {
	const sizeMeta = '<meta name="artboard-size" content="390x844">';
	const out = starterArtboard('Home', sizeMeta);
	expect(
		out.startsWith(`<!doctype html>\n<html>\n<head>\n${sizeMeta}\n<title>Home</title>\n`)
	).toBe(true);
	expect(out).toContain('<h1>Home</h1>');
	expect(out).toContain('<p>Replace this with the screen you are designing.</p>');
	expect(out).toContain(':root { --ground: #ffffff; --ink: #16181d; --muted: #5b616e; }');
	expect(out).toContain(
		":root[data-theme='dark'] { --ground: #101218; --ink: #f2f3f5; --muted: #a2a8b4; }"
	);
	expect(out.endsWith('</html>\n')).toBe(true);
	recordExampleCases(
		{ unitId, symbol, state: 'page', evidence: 'examples-cases', file: 'page.json' },
		[
			{
				name: 'blank page with size meta and title',
				input: { title: 'Home', sizeMeta },
				output: out
			}
		]
	);
});

test('escape escapes the title but not the size meta', () => {
	const title = `<a & "b"> 'c'`;
	const sizeMeta = '<meta x>';
	const out = starterArtboard(title, sizeMeta);
	const escapedTitle = "&#60;a &#38; &#34;b&#34;&#62; 'c'";
	expect(out).toContain(`<title>${escapedTitle}</title>`);
	expect(out).toContain(`<h1>${escapedTitle}</h1>`);
	expect(out).toContain(sizeMeta);
	recordExampleCases(
		{ unitId, symbol, state: 'escape', evidence: 'examples-cases', file: 'escape.json' },
		[
			{
				name: 'title escaped and size meta left raw',
				input: { title, sizeMeta },
				output: out
			}
		]
	);
});
