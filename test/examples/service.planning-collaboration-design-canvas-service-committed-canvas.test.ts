import { beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	committedCanvas,
	githubRepository
} from '../../src/services/planning-collaboration/design-canvas-service/committedCanvas';

const { replies, pushedReplies, execFileSync } = vi.hoisted(() => {
	const pushedReplies: Record<string, string> = {
		'status --porcelain -- designs/cards': '',
		'rev-parse HEAD': 'abc123\n',
		'branch -r --contains abc123': '  origin/main\n',
		'remote get-url origin': 'git@github.com:acme/app.git\n',
		'rev-parse --abbrev-ref HEAD': 'main\n'
	};
	const replies: Record<string, string> = {};
	const execFileSync = vi.fn(
		(_cmd: string, args: string[], _options?: unknown) => replies[args.join(' ')] ?? ''
	);
	return { replies, pushedReplies, execFileSync };
});

vi.mock('node:child_process', () => ({ execFileSync }));

const folder = 'designs/cards';
const root = '/fake/root';

/** Runs the canvas check and returns the thrown error's name and message, if any. */
function failure(run: () => unknown): { name: string; message: string } | undefined {
	try {
		run();
	} catch (caught) {
		const error = caught as Error;
		return { name: error.name, message: error.message };
	}
	return undefined;
}

beforeEach(() => {
	execFileSync.mockClear();
	for (const key of Object.keys(replies)) delete replies[key];
	Object.assign(replies, pushedReplies);
});

test('committed and pushed canvas yields commit, repository and branch', () => {
	const result = committedCanvas(root, folder);
	expect(result).toStrictEqual({
		commit: 'abc123',
		repository: 'https://github.com/acme/app',
		branch: 'main'
	});
	for (const [cmd, args, options] of execFileSync.mock.calls) {
		expect(cmd).toBe('git');
		expect(Array.isArray(args)).toBe(true);
		expect(options).toStrictEqual({ cwd: root, encoding: 'utf8' });
	}
	recordExampleCases(
		{
			unitId: 'service.planning-collaboration-design-canvas-service-committed-canvas',
			symbol: 'committedCanvas',
			state: 'committed-and-pushed',
			evidence: 'examples-cases',
			file: 'committed-and-pushed.json'
		},
		[
			{
				name: 'clean pushed canvas yields commit, repository and branch',
				input: { root, folder },
				output: result
			}
		]
	);
});

test('uncommitted canvas changes are refused', () => {
	replies['status --porcelain -- designs/cards'] = ' M designs/cards/a.html\n';
	const error = failure(() => committedCanvas(root, folder));
	expect(error).toStrictEqual({
		name: 'DesignCanvasError',
		message: 'Commit designs/cards before attaching it.'
	});
	expect(execFileSync).toHaveBeenCalledTimes(1);
	recordExampleCases(
		{
			unitId: 'service.planning-collaboration-design-canvas-service-committed-canvas',
			symbol: 'committedCanvas',
			state: 'uncommitted-rejected',
			evidence: 'examples-cases',
			file: 'uncommitted-rejected.json'
		},
		[
			{
				name: 'uncommitted changes in the folder are refused',
				input: { root, folder },
				error
			}
		]
	);
});

test('a commit on no remote branch is refused', () => {
	replies['branch -r --contains abc123'] = '\n';
	const error = failure(() => committedCanvas(root, folder));
	expect(error).toStrictEqual({
		name: 'DesignCanvasError',
		message: 'Push this commit before attaching it.'
	});
	const commands = execFileSync.mock.calls.map(([, args]) => args.join(' '));
	expect(commands).not.toContain('remote get-url origin');
	recordExampleCases(
		{
			unitId: 'service.planning-collaboration-design-canvas-service-committed-canvas',
			symbol: 'committedCanvas',
			state: 'unpushed-rejected',
			evidence: 'examples-cases',
			file: 'unpushed-rejected.json'
		},
		[
			{
				name: 'commit on no remote branch is refused',
				input: { root, folder },
				error
			}
		]
	);
});

test('GitHub remotes become credential-free web addresses', () => {
	const cases = [
		['git@github.com:acme/app.git', 'https://github.com/acme/app'],
		['https://github.com/acme/app', 'https://github.com/acme/app'],
		['https://github.com/acme/app.git/', 'https://github.com/acme/app'],
		['ssh://git@github.com/acme/app.git', 'https://github.com/acme/app'],
		['https://user:fake-token@github.com/acme/app.git', 'https://github.com/acme/app'],
		['git@github.com:acme/app.web.git', 'https://github.com/acme/app.web']
	] as const;
	for (const [remote, expected] of cases) expect(githubRepository(remote)).toBe(expected);
	recordExampleCases(
		{
			unitId: 'service.planning-collaboration-design-canvas-service-committed-canvas',
			symbol: 'githubRepository',
			state: 'github-remote-forms',
			evidence: 'examples-cases',
			file: 'github-remote-forms.json'
		},
		cases.map(([remote, expected]) => ({
			name: `remote ${remote} becomes a web address`,
			input: remote,
			output: expected
		}))
	);
});

test('a remote that is not a GitHub repository is refused', () => {
	const remotes = [
		'https://gitlab.com/acme/app.git',
		'/local/path',
		'https://github.com/acme',
		'https://github.com/acme/app/extra'
	];
	const errors = remotes.map((remote) => ({
		remote,
		error: failure(() => githubRepository(remote))
	}));
	for (const { error } of errors) {
		expect(error).toStrictEqual({
			name: 'DesignCanvasError',
			message: 'origin is not a GitHub repository.'
		});
	}
	recordExampleCases(
		{
			unitId: 'service.planning-collaboration-design-canvas-service-committed-canvas',
			symbol: 'githubRepository',
			state: 'non-github-rejected',
			evidence: 'examples-cases',
			file: 'non-github-rejected.json'
		},
		errors.map(({ remote, error }) => ({
			name: `remote ${remote} is refused`,
			input: remote,
			error
		}))
	);
});
