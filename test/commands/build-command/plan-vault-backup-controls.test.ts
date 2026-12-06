import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { runVaultBackupFixturePlan } from '../../support/build-plan-vault-backup-fixture';
import { withTempRepo } from '../../support/temporary';

interface PlannedSharedRow {
	name: string;
	description: string;
	decision: string;
	designMatch: string | null;
	usedBy?: string[];
	styleVariants?: { label?: string; style: string }[];
}

describe('mg40j8 VaultBackupDialog (run-B09DfO): no cross-role over-merge and close X mapped', () => {
	test('keeps SelectFieldButton separate from ActionButton variants and maps dialog close X to IconOnlyCloseButton', () =>
		withTempRepo(async ({ root, git }) => {
			const run = await runVaultBackupFixturePlan(root, git);
			expect(run.stderr).toContain('MOCK');
			expect(run.exitCode, run.stderr).toBe(0);
			const result = JSON.parse(run.stdout) as {
				imageFolder: string;
				shared: PlannedSharedRow[];
			};
			const selectPart = result.shared.find((p) => p.designMatch === 'SelectFieldButton');
			expect(selectPart).toBeDefined();
			expect(selectPart?.description).not.toMatch(/Cancel|Export backup/i);

			const actionPart = result.shared.find((p) => p.designMatch === 'ActionButton');
			expect(actionPart).toBeDefined();
			expect(actionPart?.decision).toBe('reuse');
			expect(actionPart?.styleVariants?.length ?? 0).toBeGreaterThanOrEqual(1);

			const closePart = result.shared.find(
				(p) => p.designMatch === 'IconOnlyCloseButton' || p.designMatch === 'CloseIconButton'
			);
			expect(closePart).toBeDefined();
			expect(closePart?.decision).toBe('reuse');

			const check = JSON.parse(await readFile(join(root, result.imageFolder, 'check.json'), 'utf8'));
			expect(check.passed).toBe(true);
		}), 90000);
});
