import { test } from 'vitest';
import {
	trackerAttachmentDocumentBytes,
	trackerAttachmentDocumentSchema
} from '../../src/utils/projects-sessions/trackerAttachmentDocumentBytes';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const unitId = 'function.projects-sessions-tracker-attachment-document-bytes';

test('Counts plain and multibyte Markdown', () => {
	const examples = [
		{ name: 'one ASCII character', document: { markdown: 'A' }, expected: 1 },
		{ name: 'accent and emoji', document: { markdown: 'café 🙂' }, expected: 10 }
	];
	const cases = examples.map(({ name, document }) => ({
		name,
		input: document,
		output: trackerAttachmentDocumentBytes(document)
	}));

	expect(cases.map(({ output }) => output)).toEqual(examples.map(({ expected }) => expected));
	recordExampleCases(
		{
			unitId,
			symbol: 'trackerAttachmentDocumentBytes',
			state: 'counts-plain-and-multibyte-markdown',
			evidence: 'examples-cases',
			file: 'counts-plain-and-multibyte-markdown.json'
		},
		cases
	);
});

test('Adds the full image address lengths', () => {
	const firstImage = 'data:image/png;base64,QQ==';
	const secondImage = 'data:image/png;base64,Qg==';
	const examples: {
		name: string;
		document: Parameters<typeof trackerAttachmentDocumentBytes>[0];
		expected: number;
	}[] = [
		{
			name: 'markdown and two image addresses',
			document: { markdown: 'doc', images: { first: firstImage, second: secondImage } },
			expected: 3 + firstImage.length + secondImage.length
		},
		{ name: 'empty images add nothing', document: { markdown: 'doc', images: {} }, expected: 3 }
	];
	const cases = examples.map(({ name, document }) => ({
		name,
		input: document,
		output: trackerAttachmentDocumentBytes(document)
	}));

	expect(cases.map(({ output }) => output)).toEqual(examples.map(({ expected }) => expected));
	recordExampleCases(
		{
			unitId,
			symbol: 'trackerAttachmentDocumentBytes',
			state: 'adds-the-full-image-address-lengths',
			evidence: 'examples-cases',
			file: 'adds-the-full-image-address-lengths.json'
		},
		cases
	);
});

test('Validates the document shape', () => {
	const examples = [
		{
			name: 'plain Markdown and inline image',
			input: { markdown: 'Notes', images: { chart: 'data:image/png;base64,QQ==' } }
		},
		{ name: 'empty Markdown fails', input: { markdown: '' } },
		{
			name: 'remote image URL fails',
			input: { markdown: 'Notes', images: { chart: 'https://example.test/chart.png' } }
		}
	];
	const cases = examples.map(({ name, input }) => {
		const result = trackerAttachmentDocumentSchema.safeParse(input);
		return {
			name,
			input,
			output: {
				success: result.success,
				issues: result.success
					? []
					: result.error.issues.map(({ code, path, message }) => ({ code, path, message }))
			}
		};
	});

	expect(cases.map(({ output }) => output.success)).toEqual([true, false, false]);
	recordExampleCases(
		{
			unitId,
			symbol: 'trackerAttachmentDocumentSchema',
			state: 'validates-the-document-shape',
			evidence: 'examples-cases',
			file: 'validates-the-document-shape.json'
		},
		cases
	);
});
