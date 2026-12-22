import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import {
	checkApproval,
	recordApproval
} from '../src/services/planning-collaboration/factory-review-service/recordApproval';
import { factoryRepos, git } from './support/factories/factoryDesignRepo';

const repos = factoryRepos();
afterEach(() => repos.cleanup());

function repo() {
	const root = repos.make('factory-approval-');
	writeFileSync(join(root, 'plan.json'), '{}\n');
	git(root, 'add', 'plan.json');
	git(root, 'commit', '--quiet', '-m', 'chore: plan');
	return { root, target: { root, path: 'plan.json', approvalPath: 'approved.json' } };
}

it('commits only the approval record and leaves other staged files staged', () => {
	const { root, target } = repo();
	writeFileSync(join(root, 'other.txt'), 'staged\n');
	git(root, 'add', 'other.txt');
	recordApproval(target, 'HEAD');
	expect(git(root, 'show', '--name-only', '--format=', 'HEAD')).toBe('approved.json');
	expect(git(root, 'diff', '--cached', '--name-only')).toBe('other.txt');
	expect(checkApproval(target).state).toBe('current');
});

it.each(['main', 'master', 'hub-finish-batch'])('refuses on %s before writing', (branch) => {
	const { root, target } = repo();
	git(root, 'switch', '--quiet', '-c', branch);
	const head = git(root, 'rev-parse', 'HEAD');
	expect(() => recordApproval(target, 'HEAD')).toThrow(/approve-on-branch/);
	expect(git(root, 'status', '--porcelain')).toBe('');
	expect(git(root, 'rev-parse', 'HEAD')).toBe(head);
});
