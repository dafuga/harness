import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	artboardDocument,
	artboardPolicy
} from '../../packages/reports/src/utils/planning-collaboration/artboardDocument';

const unitId = 'reports.function.planning-collaboration-artboard-document';

test('Wraps the artboard with its policy and theme', () => {
	const html = '<p>Hi</p>';
	const theme = 'dark';
	const output = artboardDocument(html, theme);

	expect(output.startsWith('<!doctype html><html data-theme="dark"><meta charset="utf-8">')).toBe(
		true
	);
	expect(output).toContain(
		'<meta http-equiv="Content-Security-Policy" content="' + artboardPolicy + '">'
	);
	expect(output).toContain('<meta name="color-scheme" content="dark">');
	expect(output.endsWith('<p>Hi</p>')).toBe(true);
	recordExampleCases(
		{
			unitId,
			symbol: 'artboardDocument',
			state: 'wraps-artboard-with-policy-and-theme',
			evidence: 'examples-cases',
			file: 'wraps-artboard-with-policy-and-theme.json'
		},
		[{ name: 'dark themed artboard with policy', input: { html, theme }, output }]
	);
});

test("Drops the artboard's own doctype", () => {
	const html = '<!DOCTYPE html><p>A</p>';
	const theme = 'light';
	const output = artboardDocument(html, theme);

	expect(output.match(/<!doctype/gi)).toHaveLength(1);
	expect(output.endsWith('<p>A</p>')).toBe(true);
	recordExampleCases(
		{
			unitId,
			symbol: 'artboardDocument',
			state: 'drops-the-artboards-own-doctype',
			evidence: 'examples-cases',
			file: 'drops-the-artboards-own-doctype.json'
		},
		[{ name: 'doctype is replaced by the wrapper doctype', input: { html, theme }, output }]
	);
});

test('Strips link and refresh hints including nested ones', () => {
	const html =
		'<lin<link>k rel="preconnect" href="https://x.test"><meta http-equiv="refresh" content="0;url=https://x.test"><p>B</p>';
	const theme = 'light';
	const output = artboardDocument(html, theme);

	expect(output).not.toContain('<link');
	expect(output).not.toMatch(/http-equiv="refresh"/i);
	expect(output.endsWith('<p>B</p>')).toBe(true);
	recordExampleCases(
		{
			unitId,
			symbol: 'artboardDocument',
			state: 'strips-link-and-refresh-hints-including-nested-ones',
			evidence: 'examples-cases',
			file: 'strips-link-and-refresh-hints-including-nested-ones.json'
		},
		[{ name: 'nested link and refresh hints removed', input: { html, theme }, output }]
	);
});
