import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	mockupHtml,
	mockupMarker,
	mockupSource
} from '../../packages/desktop/src/utils/planning-collaboration/mockupSource';

const source = {
	sources: [],
	stylesheets: [],
	before: null,
	options: [{ html: '<p>A</p>', css: '', direction: 'Calm' }],
	projectCss: '',
	widths: [390],
	states: [],
	author: 'claude',
	enhancer: null
};

test('Parses notes with the mockup marker', () => {
	const notes = mockupMarker + JSON.stringify(source);
	const result = mockupSource(notes);

	expect(result).toEqual(source);
	recordExampleCases(
		{
			unitId: 'desktop.function.planning-collaboration-mockup-source',
			symbol: 'mockupSource',
			state: 'parses-notes-with-the-mockup-marker',
			evidence: 'examples-cases',
			file: 'parses-notes-with-the-mockup-marker.json'
		},
		[{ name: 'marked mockup source', input: notes, output: result }]
	);
});

test('Returns null without the marker', () => {
	const missing = mockupSource(undefined);
	const plain = mockupSource('plain notes');

	expect(missing).toBeNull();
	expect(plain).toBeNull();
	recordExampleCases(
		{
			unitId: 'desktop.function.planning-collaboration-mockup-source',
			symbol: 'mockupSource',
			state: 'returns-null-without-the-marker',
			evidence: 'examples-cases',
			file: 'returns-null-without-the-marker.json'
		},
		[
			{ name: 'undefined notes', input: undefined, output: missing },
			{ name: 'plain notes', input: 'plain notes', output: plain }
		]
	);
});

test('Rejects a source with script markup', () => {
	const invalid = {
		...source,
		options: [{ ...source.options[0], html: '<script>x</script>' }]
	};
	const notes = mockupMarker + JSON.stringify(invalid);
	let errorName = '';
	try {
		mockupSource(notes);
	} catch (error) {
		errorName = error instanceof Error ? error.name : '';
	}

	expect(errorName).toBe('ZodError');
	recordExampleCases(
		{
			unitId: 'desktop.function.planning-collaboration-mockup-source',
			symbol: 'mockupSource',
			state: 'rejects-a-source-with-script-markup',
			evidence: 'examples-cases',
			file: 'rejects-a-source-with-script-markup.json'
		},
		[{ name: 'script markup in option HTML', input: notes, output: { errorName } }]
	);
});

test('Builds a page from project and document css', () => {
	const document = { html: '<p>x</p>', css: '.a{}' };
	const projectCss = 'body{}';
	const result = mockupHtml(document, projectCss);

	expect(result.startsWith('<!doctype html><html><head><meta charset="utf-8">')).toBe(true);
	expect(result.endsWith('<style>body{}\n.a{}</style></head><body><p>x</p></body></html>')).toBe(
		true
	);
	recordExampleCases(
		{
			unitId: 'desktop.function.planning-collaboration-mockup-source',
			symbol: 'mockupHtml',
			state: 'builds-a-page-from-project-and-document-css',
			evidence: 'examples-cases',
			file: 'builds-a-page-from-project-and-document-css.json'
		},
		[{ name: 'project and document styles', input: { document, projectCss }, output: result }]
	);
});
