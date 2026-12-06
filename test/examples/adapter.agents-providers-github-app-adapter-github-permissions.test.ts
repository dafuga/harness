import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	githubPermissions,
	validRepoPart
} from '../../src/adapters/agents-providers/github-app-adapter/githubPermissions';

const unitId = 'adapter.agents-providers-github-app-adapter-github-permissions';

test('Grants only read permissions to the read scope', () => {
	const readScope = githubPermissions.read;
	const issuesScope = githubPermissions.issues;
	expect(githubPermissions.read).toEqual({
		metadata: 'read',
		issues: 'read',
		contents: 'read',
		pull_requests: 'read',
		actions: 'read',
		checks: 'read'
	});
	expect(githubPermissions.issues).toEqual({ metadata: 'read', issues: 'write' });
	expect(Object.values(githubPermissions).some((scope) => scope.contents === 'write')).toBe(false);
	recordExampleCases(
		{
			unitId,
			symbol: 'validRepoPart',
			state: 'read-scope-is-read-only',
			evidence: 'examples-cases',
			file: 'read-scope-is-read-only.json'
		},
		[
			{ name: 'read scope permissions', input: 'read', output: readScope },
			{ name: 'issues scope permissions', input: 'issues', output: issuesScope }
		]
	);
});

test('Accepts owner and repository names made of safe characters', () => {
	const plain = 'harness';
	const dotted = 'my.repo_1-x';
	const longest = 'a'.repeat(100);
	expect(validRepoPart(plain)).toBe(true);
	expect(validRepoPart(dotted)).toBe(true);
	expect(validRepoPart(longest)).toBe(true);
	recordExampleCases(
		{
			unitId,
			symbol: 'validRepoPart',
			state: 'accepts-plain-repo-names',
			evidence: 'examples-cases',
			file: 'accepts-plain-repo-names.json'
		},
		[
			{ name: 'plain name', input: plain, output: validRepoPart(plain) },
			{ name: 'dots, underscore and hyphen', input: dotted, output: validRepoPart(dotted) },
			{ name: 'maximum length name', input: longest, output: validRepoPart(longest) }
		]
	);
});

test('Rejects dot paths, slashes, empty and overlong names', () => {
	const single = '.';
	const parent = '..';
	const slash = 'a/b';
	const empty = '';
	const space = 'a b';
	const overlong = 'a'.repeat(101);
	expect(validRepoPart(single)).toBe(false);
	expect(validRepoPart(parent)).toBe(false);
	expect(validRepoPart(slash)).toBe(false);
	expect(validRepoPart(empty)).toBe(false);
	expect(validRepoPart(space)).toBe(false);
	expect(validRepoPart(overlong)).toBe(false);
	recordExampleCases(
		{
			unitId,
			symbol: 'validRepoPart',
			state: 'rejects-dots-slashes-and-overlong',
			evidence: 'examples-cases',
			file: 'rejects-dots-slashes-and-overlong.json'
		},
		[
			{ name: 'current directory', input: single, output: validRepoPart(single) },
			{ name: 'parent directory', input: parent, output: validRepoPart(parent) },
			{ name: 'contains slash', input: slash, output: validRepoPart(slash) },
			{ name: 'empty string', input: empty, output: validRepoPart(empty) },
			{ name: 'contains space', input: space, output: validRepoPart(space) },
			{ name: 'longer than 100 characters', input: overlong, output: validRepoPart(overlong) }
		]
	);
});
