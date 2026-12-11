import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { GitHubAppAdapter } from '../../src/adapters/agents-providers/GitHubAppAdapter';
import { ProjectAssistantError } from '../../src/core/agents-providers/ProjectAssistantError';
import { githubIssueTools } from '../../src/services/agents-providers/project-assistant-service/githubIssueTools';

const unitId = 'service.agents-providers-project-assistant-service-github-issue-tools';
function record(state: string, input: unknown, output: unknown): void {
	recordExampleCases(
		{
			unitId,
			symbol: 'githubIssueTools',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		[{ name: state, input, output }]
	);
}
function github(read: GitHubAppAdapter['read']): GitHubAppAdapter {
	const adapter = new GitHubAppAdapter({
		appId: 'test-app',
		installationId: 'test-installation',
		owner: 'acme',
		repo: 'app',
		key: {
			async withKey() {
				throw new Error('The GitHub fixture must never sign a request');
			}
		}
	});
	adapter.read = read;
	return adapter;
}
function tool(adapter: GitHubAppAdapter, name: string) {
	const definition = githubIssueTools(adapter).find((item) => item.name === name);
	if (!definition) throw new Error(`Missing tool ${name}`);
	return definition;
}

test('Returns the three GitHub read tools with their input schemas', () => {
	const read = vi.fn();
	const definitions = githubIssueTools(github(read));
	expect(definitions.map(({ name }) => name)).toEqual([
		'github_search_issues',
		'github_get_issue',
		'github_get_pull'
	]);
	expect(definitions.every(({ write }) => write === false)).toBe(true);
	expect(definitions[0]?.input).toEqual({
		type: 'object',
		properties: {
			query: { type: 'string' },
			kind: { type: 'string', enum: ['issue', 'pr'] },
			state: { type: 'string', enum: ['open', 'closed'] },
			label: { type: 'string' }
		},
		required: []
	});
	const numbered = {
		type: 'object',
		properties: { number: { type: 'integer' } },
		required: ['number']
	};
	expect(definitions[1]?.input).toEqual(numbered);
	expect(definitions[2]?.input).toEqual(numbered);
	expect(read).not.toHaveBeenCalled();
	record(
		'exposes-three-read-only-tool-definitions',
		{},
		definitions.map(({ name, input, write }) => ({ name, input, write }))
	);
});

test('Search sends a repo-scoped query and returns the count, lines and sources', async () => {
	const read = vi.fn(async () => ({
		total_count: 2,
		items: [
			{
				number: 7,
				state: 'open',
				title: 'Login bug',
				labels: [{ name: 'bug' }, { name: 'QA' }],
				html_url: 'https://github.com/acme/app/issues/7'
			},
			{
				number: 8,
				state: 'closed',
				title: 'Fix login',
				pull_request: {},
				labels: [],
				html_url: 'https://evil.example.com/8'
			}
		]
	}));
	const adapter = github(read);
	const result = await tool(adapter, 'github_search_issues').run({
		query: 'login',
		kind: 'issue',
		state: 'open',
		label: 'say "hi"'
	});
	expect(read).toHaveBeenCalledTimes(1);
	expect(read).toHaveBeenCalledWith('/search/issues', {
		q: 'repo:acme/app login is:issue state:open label:"say hi"',
		per_page: '10'
	});
	expect(result).toEqual({
		text: 'total_count=2\nIssue #7 [open] Login bug (labels: bug,QA)\nPR #8 [closed] Fix login',
		sources: [{ label: '#7', url: 'https://github.com/acme/app/issues/7' }]
	});
	record(
		'search-builds-scoped-query-and-formats-results',
		{ query: 'login', kind: 'issue', state: 'open', label: 'say "hi"' },
		result
	);
});

test('Search leaves out kind and state filters it does not recognise', async () => {
	const read = vi.fn(async () => ({ total_count: 0, items: [] }));
	const input = { query: 'x', kind: 'epic', state: 'all' };
	const result = await tool(github(read), 'github_search_issues').run(input);
	expect(read).toHaveBeenCalledWith('/search/issues', { q: 'repo:acme/app x', per_page: '10' });
	expect(result).toEqual({ text: 'total_count=0\n', sources: [] });
	record('search-ignores-unknown-kind-and-state', input, result);
});

test('Get issue combines the issue, its body and recent comments', async () => {
	const read = vi.fn(async (path: string) =>
		path.endsWith('/comments')
			? [{ body: 'first' }, { body: 'second' }]
			: {
					number: 7,
					state: 'open',
					title: 'Login bug',
					body: 'Steps to reproduce',
					labels: [],
					html_url: 'https://github.com/acme/app/issues/7'
				}
	);
	const result = await tool(github(read), 'github_get_issue').run({ number: '7' });
	expect(read).toHaveBeenNthCalledWith(1, '/repos/acme/app/issues/7');
	expect(read.mock.calls[0]).toHaveLength(1);
	expect(read).toHaveBeenNthCalledWith(2, '/repos/acme/app/issues/7/comments', { per_page: '5' });
	expect(result).toEqual({
		text: 'Issue #7 [open] Login bug\nSteps to reproduce\nRecent comments:\n- first\n- second',
		sources: [{ label: '#7', url: 'https://github.com/acme/app/issues/7' }]
	});
	record('get-issue-reads-issue-and-five-comments', { number: '7' }, result);
});

test('Get issue refuses a number that is not a positive integer', async () => {
	const read = vi.fn();
	const adapter = github(read);
	const errors: Array<{ tool: string; number: unknown; name: string; message: string }> = [];
	for (const name of ['github_get_issue', 'github_get_pull']) {
		for (const number of [0, -1, 1.5, 'abc']) {
			const rejection = tool(adapter, name).run({ number });
			await expect(rejection).rejects.toThrow(ProjectAssistantError);
			await expect(rejection).rejects.toThrow('A positive number is required.');
			try {
				await rejection;
			} catch (error) {
				if (!(error instanceof ProjectAssistantError)) throw error;
				expect(error.message).toBe('A positive number is required.');
				errors.push({ tool: name, number, name: error.name, message: error.message });
			}
		}
	}
	expect(read).not.toHaveBeenCalled();
	record(
		'get-issue-rejects-a-non-positive-number',
		{ numbers: [0, -1, 1.5, 'abc'], tools: ['github_get_issue', 'github_get_pull'] },
		errors
	);
});

test('Get pull request returns title, state, merge flag, base and merge commit', async () => {
	const read = vi.fn(async () => ({
		title: 'Add login',
		state: 'closed',
		merged: true,
		base: { ref: 'main' },
		merge_commit_sha: 'abc123',
		body: 'Body text',
		html_url: 'https://github.com/acme/app/pull/9'
	}));
	const result = await tool(github(read), 'github_get_pull').run({ number: 9 });
	expect(read).toHaveBeenCalledOnce();
	expect(read).toHaveBeenCalledWith('/repos/acme/app/pulls/9');
	expect(result).toEqual({
		text: 'PR #9 Add login state=closed merged=true base=main merge_commit=abc123\nBody text',
		sources: [{ label: 'PR #9', url: 'https://github.com/acme/app/pull/9' }]
	});
	record('get-pull-summarises-merge-state', { number: 9 }, result);
});
