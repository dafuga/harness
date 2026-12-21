import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { runAffectedUnits, selectUnits } from '../scripts/shared-checks/checkUnitRun';
import { branchState, recordBranch } from '../scripts/shared-checks/checkUnitHistory';

test('a passed branch with no changes returns a pinned receipt without starting a pool', async () => {
	const root = mkdtempSync(join(tmpdir(), 'units-'));
	const git = (...args: string[]) =>
		execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
	try {
		git('init', '-q', '-b', 'topic');
		git(
			'-c',
			'user.name=test',
			'-c',
			'user.email=test@example.invalid',
			'commit',
			'--allow-empty',
			'-m',
			'initial'
		);
		const commit = git('rev-parse', 'HEAD');
		await expect(runAffectedUnits(root, { commit, base: commit })).resolves.toMatchObject({
			passed: true,
			total: 0
		});
		expect(branchState(root).last).toBeUndefined();
		recordBranch(branchState(root));
		await expect(runAffectedUnits(root, { commit })).resolves.toMatchObject({
			head: commit,
			tree: git('rev-parse', 'HEAD^{tree}'),
			passed: true,
			base: commit,
			total: 0,
			rows: []
		});
		await expect(runAffectedUnits(root, { commit: 'a'.repeat(40) })).rejects.toThrow('mismatch');
		expect(() => selectUnits(root, { base: 'HEAD' })).toThrow('full base');
		expect(() => selectUnits(root, { only: 'one', full: true })).toThrow('filtered');
		writeFileSync(join(root, 'dirty'), 'change');
		await expect(runAffectedUnits(root, { commit })).rejects.toThrow('clean checkout');
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
