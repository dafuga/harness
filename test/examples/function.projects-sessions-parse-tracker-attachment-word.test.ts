/**
 * Examples for parseTrackerAttachmentWord. Each state calls the unit with `{ word }`, asserts the
 * returned value (an object or null) and records that same returned value as an example case.
 */
import { test } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import { parseTrackerAttachmentWord } from '../../src/utils/projects-sessions/parseTrackerAttachmentWord';

const recorded = {
	unitId: 'function.projects-sessions-parse-tracker-attachment-word',
	symbol: 'parseTrackerAttachmentWord',
	evidence: 'examples-cases'
};
const repo = 'sample-org/demo-app';

function parseCases(entries: [string, string][]) {
	return entries.map(([name, word]) => ({
		name,
		input: { word },
		output: parseTrackerAttachmentWord(word)
	}));
}

function expectNulls(cases: ReturnType<typeof parseCases>) {
	for (const item of cases) expect(item.output).toBeNull();
}

test('Reads a file named by a pull request', () => {
	const cases = parseCases([
		['pull request 42 on demo app', repo + '#42:docs/spec.md'],
		['dots, underscores and spaces kept', 'sample.org/demo_app.v2#3:a b/c.md'],
		['eight-digit pull request', repo + '#12345678:docs/spec.md']
	]);
	expect(cases.map((item) => item.output)).toEqual([
		{ repo, path: 'docs/spec.md', pr: 42 },
		{ repo: 'sample.org/demo_app.v2', path: 'a b/c.md', pr: 3 },
		{ repo, path: 'docs/spec.md', pr: 12345678 }
	]);
	expect(cases.some((item) => item.output !== null && 'ref' in item.output)).toBe(false);
	recordExampleCases(
		{
			...recorded,
			state: 'reads-a-file-named-by-a-pull-request',
			file: 'reads-a-file-named-by-a-pull-request.json'
		},
		cases
	);
});

test('Reads a file named by a commit, or by both', () => {
	const cases = parseCases([
		['commit only, no pull request', repo + ':docs/spec.md@abc1234'],
		['pull request and 40-character commit', repo + '#42:docs/spec.md@' + 'a'.repeat(40)]
	]);
	expect(cases.map((item) => item.output)).toEqual([
		{ repo, path: 'docs/spec.md', ref: 'abc1234' },
		{ repo, path: 'docs/spec.md', pr: 42, ref: 'a'.repeat(40) }
	]);
	expect(cases[0].output).not.toHaveProperty('pr');
	recordExampleCases(
		{
			...recorded,
			state: 'reads-a-file-named-by-a-commit-or-by-both',
			file: 'reads-a-file-named-by-a-commit-or-by-both.json'
		},
		cases
	);
});

test('Trims surrounding space and leading slashes from the path', () => {
	const cases = parseCases([
		['surrounding space and leading slash', '  ' + repo + '#7:/docs/plan.md  '],
		['inner double slash stays', repo + '#42://docs//spec.md'],
		['later colon stays in the path', repo + '#42:docs/spec.md:v2'],
		['all-slash path becomes empty', repo + '#42:///']
	]);
	expect(cases.map((item) => item.output)).toEqual([
		{ repo, path: 'docs/plan.md', pr: 7 },
		{ repo, path: 'docs//spec.md', pr: 42 },
		{ repo, path: 'docs/spec.md:v2', pr: 42 },
		{ repo, path: '', pr: 42 }
	]);
	recordExampleCases(
		{
			...recorded,
			state: 'trims-surrounding-space-and-leading-slashes-from-the-path',
			file: 'trims-surrounding-space-and-leading-slashes-from-the-path.json'
		},
		cases
	);
});

test('Returns null without a pull request or commit', () => {
	const cases = parseCases([
		['no pull request or commit', repo + ':docs/spec.md'],
		['empty word', ''],
		['no repository', 'docs/spec.md'],
		['no path', repo + '#42:']
	]);
	expectNulls(cases);
	recordExampleCases(
		{
			...recorded,
			state: 'returns-null-without-a-pull-request-or-commit',
			file: 'returns-null-without-a-pull-request-or-commit.json'
		},
		cases
	);
});

test('Returns null for a path that leaves the repository', () => {
	const blocked = parseCases([
		['parent segment at the root', repo + '#42:../secret.md'],
		['parent segment in the middle', repo + '#42:docs/../../x.md'],
		['trailing parent segment', repo + '#42:docs/..']
	]);
	const kept = parseCases([
		['segment that starts with dots is kept', repo + '#42:docs/..notes.md'],
		['single-dot segment is kept as written', repo + '#42:./docs/spec.md']
	]);
	expectNulls(blocked);
	expect(kept.map((item) => item.output)).toEqual([
		{ repo, path: 'docs/..notes.md', pr: 42 },
		{ repo, path: './docs/spec.md', pr: 42 }
	]);
	recordExampleCases(
		{
			...recorded,
			state: 'returns-null-for-a-path-that-leaves-the-repository',
			file: 'returns-null-for-a-path-that-leaves-the-repository.json'
		},
		[...blocked, ...kept]
	);
});

test('Returns null for a malformed pull request or commit', () => {
	const cases = parseCases([
		['zero pull request', repo + '#0:docs/spec.md'],
		['leading zero in pull request', repo + '#042:docs/spec.md'],
		['nine-digit pull request', repo + '#123456789:docs/spec.md'],
		['six-character commit', repo + '#42:docs/spec.md@abc12'],
		['upper-case commit', repo + '#42:docs/spec.md@ABC1234'],
		['branch name instead of commit', repo + '#42:docs/spec.md@main'],
		['41-character commit', repo + '#42:docs/spec.md@' + 'a'.repeat(41)]
	]);
	expectNulls(cases);
	recordExampleCases(
		{
			...recorded,
			state: 'returns-null-for-a-malformed-pull-request-or-commit',
			file: 'returns-null-for-a-malformed-pull-request-or-commit.json'
		},
		cases
	);
});

test('Returns null for a repository that is not owner and name', () => {
	const cases = parseCases([
		['repository without an owner', 'demo-app#42:docs/spec.md'],
		['repository with a third segment', repo + '/extra#42:docs/spec.md'],
		['space in the owner', 'sample org/demo-app#42:docs/spec.md']
	]);
	expectNulls(cases);
	recordExampleCases(
		{
			...recorded,
			state: 'returns-null-for-a-repository-that-is-not-owner-and-name',
			file: 'returns-null-for-a-repository-that-is-not-owner-and-name.json'
		},
		cases
	);
});
