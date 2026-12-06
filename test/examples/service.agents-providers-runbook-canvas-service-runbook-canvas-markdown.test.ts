import type { RunbookSource } from '../../src/core/agents-providers/runbookCanvas.types';
import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { runbookCanvasMarkdown } from '../../src/services/agents-providers/runbook-canvas-service/runbookCanvasMarkdown';

const unitId = 'service.agents-providers-runbook-canvas-service-runbook-canvas-markdown';
const symbol = 'runbookCanvasMarkdown';
const evidence = 'examples-cases';
const header = 'Read-only copy of the project QA runbooks. Edits happen in the repository.';

test('Lists contents then each runbook with videos, secrets and foreign links removed', () => {
	const runbooks: RunbookSource[] = [
		{
			path: 'docs/a.md',
			markdown:
				'# Login\nSee [ok](https://example.com/x) and [bad](https://evil.test/y)\n```qa-video\nclip\n```\n'
		},
		{ path: 'docs/b.md', markdown: 'no heading token=abcdefgh1234' }
	];
	const allowed = ['https://example.com'];
	const output = runbookCanvasMarkdown('QA', runbooks, allowed);

	expect(output).toBe(
		[
			'# QA',
			'',
			header,
			'',
			'- Login',
			'- docs/b.md',
			'',
			'# Login\nSee [ok](https://example.com/x) and bad',
			'',
			'no heading [redacted]',
			''
		].join('\n')
	);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'contents-then-cleaned-sections',
			evidence,
			file: 'contents-then-cleaned-sections.json'
		},
		[
			{
				name: 'two runbooks: a qa-video block, a foreign link and a token are removed; the headingless runbook is listed by path',
				input: { title: 'QA', runbooks, allowedOrigins: allowed },
				output
			}
		]
	);
});

test('Renders only the header when there are no runbooks', () => {
	const output = runbookCanvasMarkdown('QA', [], []);

	expect(output).toBe(`# QA\n\n${header}\n\n`);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'no-runbooks-gives-header-only',
			evidence,
			file: 'no-runbooks-gives-header-only.json'
		},
		[
			{
				name: 'an empty runbook list and no allowed origins give the header with no contents or sections',
				input: { title: 'QA', runbooks: [], allowedOrigins: [] },
				output
			}
		]
	);
});
