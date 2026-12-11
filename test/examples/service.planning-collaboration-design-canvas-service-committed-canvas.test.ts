import { beforeEach, test, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	committedCanvas,
	githubRepository
} from '../../src/services/planning-collaboration/design-canvas-service/committedCanvas';

const DEFAULT_REPLIES: Record<string, string> = {
	'status --porcelain -- designs/cards': '',
	'rev-parse HEAD': 'abc123\n',
	'branch -r --contains abc123': '  origin/main\n',
	'remote get-url origin': 'git@github.com:acme/app.git\n',
	'rev-parse --abbrev-ref HEAD': 'main\n'
};

const git: { replies: Record<string, string> } = vi.hoisted(() => ({ replies: {} }));

vi.mock('node:child_process', () => ({
	execFileSync: vi.fn((_cmd: string, args: string[]) => git.replies[args.join(' ')])
}));

const ROOT = '/fake/root';
const FOLDER = 'designs/cards';

function setReplies(overrides: Record<string, string> = {}) {
	git.replies = { ...DEFAULT_REPLIES, ...overrides };
}

function failureOf(action: () => unknown): { name: string; message: string } | undefined {
	try {
		action();
		return undefined;
	} catch (error) {
		const failure = error as Error;
		return { name: failure.name, message: failure.message };
	}
}

beforeEach(() => {
	vi.mocked(execFileSync).mockClear();
	setReplies();
});

test('a clean pushed canvas yields commit, repository and branch', () => {
	const result = committedCanvas(ROOT, FOLDER);
	expect(result).toStrictEqual({
		commit: 'abc123',
		repository: 'https://github.com/acme/app',
		branch: 'main'
	});
	expect(vi.mocked(execFileSync).mock.calls).toStrictEqual(
		[
			['status', '--porcelain', '--', FOLDER],
			['rev-parse', 'HEAD'],
			['branch', '-r', '--contains', 'abc123'],
			['remote', 'get-url', 'origin'],
			['rev-parse', '--abbrev-ref', 'HEAD']
		].map((args) => ['git', args, { cwd: ROOT, encoding: 'utf8' }])
	);
	recordExampleCases(
		{
			unitId: 'service.planning-collaboration-design-canvas-service-committed-canvas',
			symbol: 'committedCanvas',
			state: 'committed-and-pushed',
			evidence: 'examples-cases',
			file: 'committed-and-pushed.json'
		},
		[{ name: 'clean pushed canvas', input: { root: ROOT, folder: FOLDER }, output: result }]
	);
});

test('uncommitted changes in the folder are refused', () => {
	setReplies({ 'status --porcelain -- designs/cards': ' M designs/cards/a.html\n' });
	const failure = failureOf(() => committedCanvas(ROOT, FOLDER));
	expect(failure).toStrictEqual({
		name: 'DesignCanvasError',
		message: 'Commit designs/cards before attaching it.'
	});
	expect(vi.mocked(execFileSync)).toHaveBeenCalledTimes(1);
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
				name: 'modified folder file is refused',
				input: { root: ROOT, folder: FOLDER },
				error: failure?.message
			}
		]
	);
});

test('a commit on no remote branch is refused', () => {
	setReplies({ 'branch -r --contains abc123': '\n' });
	const failure = failureOf(() => committedCanvas(ROOT, FOLDER));
	expect(failure).toStrictEqual({
		name: 'DesignCanvasError',
		message: 'Push this commit before attaching it.'
	});
	const commands = vi.mocked(execFileSync).mock.calls.map(([, args]) => args.join(' '));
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
				name: 'commit missing from every remote branch',
				input: { root: ROOT, folder: FOLDER },
				error: failure?.message
			}
		]
	);
});

test('GitHub remotes become a credential-free web address', () => {
	const remotes = [
		'git@github.com:acme/app.git',
		'https://github.com/acme/app',
		'https://github.com/acme/app.git/',
		'ssh://git@github.com/acme/app.git',
		'https://user:fake-token@github.com/acme/app.git'
	];
	const outputs = remotes.map((remote) => githubRepository(remote));
	expect(outputs).toStrictEqual(Array(remotes.length).fill('https://github.com/acme/app'));
	expect(githubRepository('git@github.com:acme/app.web.git')).toBe(
		'https://github.com/acme/app.web'
	);
	recordExampleCases(
		{
			unitId: 'service.planning-collaboration-design-canvas-service-committed-canvas',
			symbol: 'githubRepository',
			state: 'github-remote-forms',
			evidence: 'examples-cases',
			file: 'github-remote-forms.json'
		},
		[
			...remotes.map((remote, index) => ({
				name: `remote form ${index + 1}`,
				input: { remote },
				output: outputs[index]
			})),
			{
				name: 'dotted repository name is kept',
				input: { remote: 'git@github.com:acme/app.web.git' },
				output: 'https://github.com/acme/app.web'
			}
		]
	);
});

test('a remote that is not a GitHub repository is refused', () => {
	const remotes = [
		'https://gitlab.com/acme/app.git',
		'/local/path',
		'https://github.com/acme',
		'https://github.com/acme/app/extra'
	];
	const errors = remotes.map((remote) => failureOf(() => githubRepository(remote)));
	for (const error of errors) {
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
		remotes.map((remote) => ({
			name: `refused remote ${remote.length}`,
			input: { remote },
			error: 'origin is not a GitHub repository.'
		}))
	);
});
