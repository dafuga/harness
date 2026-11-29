/** These states show how document text names images and how repository paths resolve them. */
import { test } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import {
	trackerMarkdownImages,
	trackerRepositoryImage
} from '../../src/utils/projects-sessions/trackerMarkdownImages';

const recorded = {
	unitId: 'function.projects-sessions-tracker-markdown-images',
	symbol: 'trackerMarkdownImages',
	evidence: 'examples-cases'
};

test('Finds unique Markdown and HTML images outside fences', () => {
	const markdown =
		'![figure](figure.png) <img src="other.webp"> ![repeat](figure.png)\n' +
		'```md\n![hidden](hidden.png) <img src="also-hidden.jpg">\n```';
	const output = trackerMarkdownImages(markdown);
	expect(output).toEqual(['figure.png', 'other.webp']);
	recordExampleCases(
		{
			...recorded,
			state: 'finds-unique-markdown-and-html-images-outside-fences',
			file: 'finds-unique-markdown-and-html-images-outside-fences.json'
		},
		[{ name: 'Markdown and HTML images', input: { markdown }, output }]
	);
});

test('Resolves an image relative to the document', () => {
	const documentPath = 'docs/review.md';
	const encodedSource = '../assets/theme%20large.SVG?download=1#view';
	const encodedOutput = trackerRepositoryImage(documentPath, encodedSource);
	expect(encodedOutput).toEqual({ path: 'assets/theme large.SVG', type: 'image/svg+xml' });
	const jpegSource = 'badge.JPEG';
	const jpegOutput = trackerRepositoryImage(documentPath, jpegSource);
	expect(jpegOutput).toEqual({ path: 'docs/badge.JPEG', type: 'image/jpeg' });
	recordExampleCases(
		{
			...recorded,
			state: 'resolves-an-image-relative-to-the-document',
			file: 'resolves-an-image-relative-to-the-document.json'
		},
		[
			{
				name: 'Decoded SVG beside repository assets',
				input: { documentPath, source: encodedSource },
				output: encodedOutput
			},
			{
				name: 'JPEG beside the document',
				input: { documentPath, source: jpegSource },
				output: jpegOutput
			}
		]
	);
});

test('Rejects external escaping and non-image references', () => {
	const documentPath = 'docs/review.md';
	const externalSource = 'https://example.invalid/a.png';
	const externalOutput = trackerRepositoryImage(documentPath, externalSource);
	expect(externalOutput).toBeNull();
	const protocolRelativeSource = '//example.invalid/a.png';
	const protocolRelativeOutput = trackerRepositoryImage(documentPath, protocolRelativeSource);
	expect(protocolRelativeOutput).toBeNull();
	const fragmentSource = '#a.png';
	const fragmentOutput = trackerRepositoryImage(documentPath, fragmentSource);
	expect(fragmentOutput).toBeNull();
	const escapingSource = '../../outside.png';
	const escapingOutput = trackerRepositoryImage(documentPath, escapingSource);
	expect(escapingOutput).toBeNull();
	const textSource = 'note.txt';
	const textOutput = trackerRepositoryImage(documentPath, textSource);
	expect(textOutput).toBeNull();
	const malformedSource = 'broken%ZZ.png';
	const malformedOutput = trackerRepositoryImage(documentPath, malformedSource);
	expect(malformedOutput).toBeNull();
	recordExampleCases(
		{
			...recorded,
			state: 'rejects-external-escaping-and-non-image-references',
			file: 'rejects-external-escaping-and-non-image-references.json'
		},
		[
			{
				name: 'Absolute web address',
				input: { documentPath, source: externalSource },
				output: externalOutput
			},
			{
				name: 'Protocol relative address',
				input: { documentPath, source: protocolRelativeSource },
				output: protocolRelativeOutput
			},
			{
				name: 'Fragment only',
				input: { documentPath, source: fragmentSource },
				output: fragmentOutput
			},
			{
				name: 'Path escaping repository',
				input: { documentPath, source: escapingSource },
				output: escapingOutput
			},
			{ name: 'Non-image file', input: { documentPath, source: textSource }, output: textOutput },
			{
				name: 'Malformed URL escape',
				input: { documentPath, source: malformedSource },
				output: malformedOutput
			}
		]
	);
});
