import { beforeEach, test, vi } from 'vitest';
import { githubAttachmentReader } from '../../src/services/projects-sessions/tracker-ask-attachments/githubAttachmentReader';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const { execFile } = vi.hoisted(() => ({ execFile: vi.fn() }));

vi.mock('node:child_process', () => ({ execFile }));

const unitId = 'service.projects-sessions-tracker-ask-attachments-github-attachment-reader';
const symbol = 'githubAttachmentReader';
const ghOptions = { encoding: 'buffer', maxBuffer: 4194304, timeout: 30000 };

function succeedWith(stdout: Buffer) {
	execFile.mockImplementation(
		(_cmd: string, _args: string[], _opts: unknown, cb: (...values: unknown[]) => void) =>
			cb(null, { stdout, stderr: Buffer.alloc(0) })
	);
}

function failWith(message: string) {
	execFile.mockImplementation(
		(_cmd: string, _args: string[], _opts: unknown, cb: (...values: unknown[]) => void) =>
			cb(new Error(message))
	);
}

function rejectionOf(promise: Promise<unknown>): Promise<string> {
	return promise.then(
		() => 'resolved',
		(error: unknown) => (error instanceof Error ? error.message : 'not an Error')
	);
}

beforeEach(() => {
	execFile.mockReset();
});

test('Reads the trimmed head SHA of a pull request', async () => {
	succeedWith(Buffer.from('abc123\n'));

	const sha = await githubAttachmentReader.head('o/r', 7);

	expect(sha).toBe('abc123');
	expect(execFile).toHaveBeenCalledWith(
		'gh',
		['api', 'repos/o/r/pulls/7', '--jq', '.head.sha'],
		ghOptions,
		expect.any(Function)
	);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'head',
			evidence: 'examples-cases',
			file: 'head.json'
		},
		[
			{
				name: 'the head SHA of PR 7 is read and trimmed',
				input: { repo: 'o/r', pr: 7 },
				output: sha
			}
		]
	);
});

test('Fetches raw file bytes with encoded path and ref', async () => {
	const bytes = Buffer.from([0, 1, 2]);
	succeedWith(bytes);

	const output = await githubAttachmentReader.file('o/r', 'docs/my file#1.png', 'feat/x');

	expect(output).toEqual(bytes);
	expect(execFile).toHaveBeenCalledWith(
		'gh',
		[
			'api',
			'-H',
			'Accept: application/vnd.github.raw+json',
			'repos/o/r/contents/docs/my%20file%231.png?ref=feat%2Fx'
		],
		ghOptions,
		expect.any(Function)
	);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'file',
			evidence: 'examples-cases',
			file: 'file.json'
		},
		[
			{
				name: 'a path with spaces and # and a branch ref are encoded',
				input: { repo: 'o/r', path: 'docs/my file#1.png', ref: 'feat/x' },
				output: [0, 1, 2]
			}
		]
	);
});

test('A gh failure rejects with its error', async () => {
	failWith('gh failed');

	const headMessage = await rejectionOf(githubAttachmentReader.head('o/r', 1));
	const fileMessage = await rejectionOf(githubAttachmentReader.file('o/r', 'a', 'b'));

	expect(headMessage).toBe('gh failed');
	expect(fileMessage).toBe('gh failed');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'failure',
			evidence: 'examples-cases',
			file: 'failure.json'
		},
		[
			{
				name: 'head rejects with the gh error',
				input: { repo: 'o/r', pr: 1 },
				error: headMessage
			},
			{
				name: 'file rejects with the gh error',
				input: { repo: 'o/r', path: 'a', ref: 'b' },
				error: fileMessage
			}
		]
	);
});
