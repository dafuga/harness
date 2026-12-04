import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { hasWebLink, linkSegments } from '../../packages/reports/src/utils/strings/linkSegments';

test('Keeps prose as a single unlinked segment', () => {
	const empty = linkSegments('');
	const prose = linkSegments('See the drawing');
	const hasLink = hasWebLink('See the drawing');
	expect(empty).toEqual([]);
	expect(prose).toEqual([{ text: 'See the drawing' }]);
	expect(hasLink).toBe(false);
	recordExampleCases(
		{
			unitId: 'reports.function.strings-link-segments',
			symbol: 'linkSegments',
			state: 'keeps-prose-as-a-single-unlinked-segment',
			evidence: 'examples-cases',
			file: 'keeps-prose-as-a-single-unlinked-segment.json'
		},
		[
			{ name: 'empty text', input: { text: '' }, output: empty },
			{ name: 'plain prose', input: { text: 'See the drawing' }, output: prose }
		]
	);
	recordExampleCases(
		{
			unitId: 'reports.function.strings-link-segments',
			symbol: 'hasWebLink',
			state: 'keeps-prose-as-a-single-unlinked-segment',
			evidence: 'examples-cases',
			file: 'keeps-prose-as-a-single-unlinked-segment.json'
		},
		[{ name: 'plain prose', input: { text: 'See the drawing' }, output: hasLink }]
	);
});

test('Keeps spaces and sentence punctuation around links', () => {
	const text = 'See https://example.invalid/plan, then http://example.invalid/next.';
	const segments = linkSegments(text);
	expect(segments).toEqual([
		{ text: 'See ' },
		{ text: 'https://example.invalid/plan', href: 'https://example.invalid/plan' },
		{ text: ', then ' },
		{ text: 'http://example.invalid/next', href: 'http://example.invalid/next' },
		{ text: '.' }
	]);
	recordExampleCases(
		{
			unitId: 'reports.function.strings-link-segments',
			symbol: 'linkSegments',
			state: 'keeps-spaces-and-sentence-punctuation-around-links',
			evidence: 'examples-cases',
			file: 'keeps-spaces-and-sentence-punctuation-around-links.json'
		},
		[{ name: 'two links with adjacent prose and punctuation', input: { text }, output: segments }]
	);
});

test('Retains paired URL delimiters and trims surrounding prose', () => {
	const text = '(https://example.invalid/A_(B)).';
	const segments = linkSegments(text);
	expect(segments).toEqual([
		{ text: '(' },
		{ text: 'https://example.invalid/A_(B)', href: 'https://example.invalid/A_(B)' },
		{ text: ').' }
	]);
	recordExampleCases(
		{
			unitId: 'reports.function.strings-link-segments',
			symbol: 'linkSegments',
			state: 'retains-paired-url-delimiters-and-trims-surrounding-prose',
			evidence: 'examples-cases',
			file: 'retains-paired-url-delimiters-and-trims-surrounding-prose.json'
		},
		[
			{
				name: 'balanced URL suffix wrapped in prose punctuation',
				input: { text },
				output: segments
			}
		]
	);
});

test('Leaves unsupported schemes and incomplete addresses as text', () => {
	const relative = linkSegments('/plans/current');
	const ftp = linkSegments('ftp://example.invalid/file');
	const incomplete = linkSegments('https://');
	const relativeHasLink = hasWebLink('/plans/current');
	const ftpHasLink = hasWebLink('ftp://example.invalid/file');
	const incompleteHasLink = hasWebLink('https://');
	expect(relative).toEqual([{ text: '/plans/current' }]);
	expect(ftp).toEqual([{ text: 'ftp://example.invalid/file' }]);
	expect(incomplete).toEqual([{ text: 'https://' }]);
	expect(relativeHasLink).toBe(false);
	expect(ftpHasLink).toBe(false);
	expect(incompleteHasLink).toBe(false);
	recordExampleCases(
		{
			unitId: 'reports.function.strings-link-segments',
			symbol: 'linkSegments',
			state: 'leaves-unsupported-schemes-and-incomplete-addresses-as-text',
			evidence: 'examples-cases',
			file: 'leaves-unsupported-schemes-and-incomplete-addresses-as-text.json'
		},
		[
			{ name: 'relative path', input: { text: '/plans/current' }, output: relative },
			{ name: 'FTP address', input: { text: 'ftp://example.invalid/file' }, output: ftp },
			{ name: 'incomplete HTTPS address', input: { text: 'https://' }, output: incomplete }
		]
	);
	recordExampleCases(
		{
			unitId: 'reports.function.strings-link-segments',
			symbol: 'hasWebLink',
			state: 'leaves-unsupported-schemes-and-incomplete-addresses-as-text',
			evidence: 'examples-cases',
			file: 'leaves-unsupported-schemes-and-incomplete-addresses-as-text.json'
		},
		[
			{ name: 'relative path', input: { text: '/plans/current' }, output: relativeHasLink },
			{ name: 'FTP address', input: { text: 'ftp://example.invalid/file' }, output: ftpHasLink },
			{ name: 'incomplete HTTPS address', input: { text: 'https://' }, output: incompleteHasLink }
		]
	);
});
