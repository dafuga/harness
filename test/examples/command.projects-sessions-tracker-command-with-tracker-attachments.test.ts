import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { test, vi } from 'vitest';
import { collectTrackerAttachments } from '../../src/services/projects-sessions/tracker-ask-attachments/collectTrackerAttachments';
import { withTrackerAttachments } from '../../src/commands/projects-sessions/tracker-command/withTrackerAttachments';
import type { nativeTrackerArgs } from '../../src/commands/projects-sessions/tracker-command/nativeTrackerRequest';

vi.mock(
	'../../src/services/projects-sessions/tracker-ask-attachments/collectTrackerAttachments',
	() => ({
		collectTrackerAttachments: vi.fn()
	})
);

const unitId = 'command.projects-sessions-tracker-command-with-tracker-attachments';
const symbol = 'withTrackerAttachments';

function record(state: string, input: unknown, output: unknown) {
	recordExampleCases({ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` }, [
		{ name: state, input, output }
	]);
}

test('A command other than flag or release is returned as is without reading documents', async () => {
	const input = {
		command: 'note',
		values: { doc: ['notes.md'] },
		words: [],
		request: { method: 'POST', path: '/items/abc/note', body: { text: 'hi' } }
	} as ReturnType<typeof nativeTrackerArgs>;
	const output = await withTrackerAttachments(input);
	expect(output).toBe(input);
	expect(collectTrackerAttachments).not.toHaveBeenCalled();
	record('non-flag-command-passes-through-untouched', input, output);
});

test('A flag with no --spec, --doc or --design is returned as is', async () => {
	const inputs = [
		{
			command: 'flag',
			values: {},
			words: ['abc', 'question'],
			request: { method: 'POST', path: '/items/abc/flag', body: { text: 'question' } }
		},
		{
			command: 'flag',
			values: { spec: undefined, doc: undefined, design: undefined },
			words: ['abc', 'question'],
			request: { method: 'POST', path: '/items/abc/flag', body: { text: 'question' } }
		}
	] as ReturnType<typeof nativeTrackerArgs>[];
	const outputs: ReturnType<typeof nativeTrackerArgs>[] = [];
	for (const input of inputs) {
		const output = await withTrackerAttachments(input);
		expect(output).toBe(input);
		outputs.push(output);
	}
	expect(collectTrackerAttachments).not.toHaveBeenCalled();
	record('flag-without-attachment-words-passes-through', inputs, outputs);
});

test('A flag with --spec sends the collected attachments in the request body', async () => {
	const attachments: Awaited<ReturnType<typeof collectTrackerAttachments>> = [
		{ kind: 'spec', title: 'a.md', markdown: '# A' }
	];
	vi.mocked(collectTrackerAttachments).mockResolvedValue(attachments);
	const input = {
		command: 'flag',
		values: { spec: ['acme/repo#1:docs/a.md'] },
		words: ['abc', 'q'],
		request: { method: 'POST', path: '/items/abc/flag', body: { text: 'q', owner: 'me' } }
	} as ReturnType<typeof nativeTrackerArgs>;
	const originalBody = input.request.body;
	const output = await withTrackerAttachments(input);
	expect(collectTrackerAttachments).toHaveBeenCalledWith({
		spec: ['acme/repo#1:docs/a.md'],
		doc: undefined,
		design: undefined
	});
	expect(output.request).toEqual({
		method: 'POST',
		path: '/items/abc/flag',
		body: { text: 'q', owner: 'me', attachments }
	});
	expect(output.command).toBe('flag');
	expect(output.values).toBe(input.values);
	expect(output.words).toBe(input.words);
	expect(input.request.body).toBe(originalBody);
	expect(input.request.body).not.toHaveProperty('attachments');
	record('flag-with-spec-adds-attachments-to-body', input, output);
});

test('A release command with --doc and --design also collects attachments', async () => {
	const attachments: Awaited<ReturnType<typeof collectTrackerAttachments>> = [
		{ kind: 'doc', title: 'n.md', markdown: 'x' },
		{ kind: 'design', title: 'Design canvas', url: 'https://canvas.example.com/1' }
	];
	vi.mocked(collectTrackerAttachments).mockResolvedValue(attachments);
	const input = {
		command: 'release',
		values: { doc: ['n.md'], design: ['https://canvas.example.com/1'] },
		words: ['abc'],
		request: { method: 'POST', path: '/items/abc/release', body: { note: 'ship' } }
	} as ReturnType<typeof nativeTrackerArgs>;
	const output = await withTrackerAttachments(input);
	expect(collectTrackerAttachments).toHaveBeenCalledWith({
		spec: undefined,
		doc: ['n.md'],
		design: ['https://canvas.example.com/1']
	});
	expect(output.request.body).toEqual({ note: 'ship', attachments });
	record('release-with-doc-and-design-collects-both', input, output);
});

test('An attachment read failure rejects instead of sending the flag', async () => {
	vi.mocked(collectTrackerAttachments).mockRejectedValue(
		new TypeError('--doc takes a .md or .txt file, or owner/repo#PR:path')
	);
	const input = {
		command: 'flag',
		values: { doc: ['x.pdf'] },
		words: ['abc'],
		request: { method: 'POST', path: '/items/abc/flag', body: {} }
	} as ReturnType<typeof nativeTrackerArgs>;
	const pending = withTrackerAttachments(input);
	const result = expect(pending).rejects.toThrow(
		'--doc takes a .md or .txt file, or owner/repo#PR:path'
	);
	let error: unknown;
	try {
		await pending;
	} catch (caught) {
		error = caught;
	}
	await result;
	expect(error).toBeInstanceOf(TypeError);
	if (!(error instanceof TypeError)) throw new TypeError('Expected attachment collection to fail');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'collection-failure-propagates',
			evidence: 'examples-cases',
			file: 'collection-failure-propagates.json'
		},
		[
			{
				name: 'collection failure',
				input,
				error: { name: error.name, message: error.message }
			}
		]
	);
});
