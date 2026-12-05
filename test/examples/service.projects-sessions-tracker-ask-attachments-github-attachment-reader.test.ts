import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';

const execFile = vi.hoisted(() => vi.fn());

vi.mock('node:child_process', () => ({ execFile }));

import { githubAttachmentReader } from '../../src/services/projects-sessions/tracker-ask-attachments/githubAttachmentReader';

const unitId = 'service.projects-sessions-tracker-ask-attachments-github-attachment-reader';
const symbol = 'githubAttachmentReader';
const ghOptions = { encoding: 'buffer', maxBuffer: 4194304, timeout: 30000 };

/** Makes the mocked `gh` call succeed with `value` or fail with `error`. promisify hands back the single value. */
function respond(error: Error | null, value?: unknown): void {
	execFile.mockImplementation(
		(
			_cmd: string,
			_args: string[],
			_opts: object,
			cb: (err: Error | null, value?: unknown) => void
		) => cb(error, value)
	);
}

test('head reads the trimmed head SHA of a pull request', async () => {
	execFile.mockReset();
	respond(null, { stdout: Buffer.from('abc123\n'), stderr: Buffer.alloc(0) });
	const sha = await githubAttachmentReader.head('o/r', 7);
	expect(sha).toBe('abc123');
	expect(execFile).toHaveBeenCalledWith(
		'gh',
		['api', 'repos/o/r/pulls/7', '--jq', '.head.sha'],
		ghOptions,
		expect.any(Function)
	);
	recordExampleCases(
		{ unitId, symbol, state: 'head', evidence: 'examples-cases', file: 'head.json' },
		[
			{
				name: 'pull request head sha is trimmed',
				input: { repo: 'o/r', pr: 7 },
				output: 'abc123'
			}
		]
	);
});

test('file fetches raw bytes with an encoded path and ref', async () => {
	execFile.mockReset();
	respond(null, { stdout: Buffer.from([0, 1, 2]), stderr: Buffer.alloc(0) });
	const bytes = await githubAttachmentReader.file('o/r', 'docs/my file#1.png', 'feat/x');
	expect(bytes).toEqual(Buffer.from([0, 1, 2]));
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
		{ unitId, symbol, state: 'file', evidence: 'examples-cases', file: 'file.json' },
		[
			{
				name: 'raw bytes are returned with encoded path and ref',
				input: { repo: 'o/r', path: 'docs/my file#1.png', ref: 'feat/x' },
				output: Array.from(bytes)
			}
		]
	);
});

test('a gh failure rejects head and file with its error', async () => {
	execFile.mockReset();
	respond(new Error('gh failed'));
	await expect(githubAttachmentReader.head('o/r', 1)).rejects.toThrow('gh failed');
	await expect(githubAttachmentReader.file('o/r', 'a', 'b')).rejects.toThrow('gh failed');
	recordExampleCases(
		{ unitId, symbol, state: 'failure', evidence: 'examples-cases', file: 'failure.json' },
		[
			{ name: 'head rejects with the gh error', input: { repo: 'o/r', pr: 1 }, error: 'gh failed' },
			{
				name: 'file rejects with the gh error',
				input: { repo: 'o/r', path: 'a', ref: 'b' },
				error: 'gh failed'
			}
		]
	);
});
