import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { syncFactoryRegistryFromReceipts } from '../src/commands/development-tooling/factory-command/factoryRegistrySync';

function sha(text: string): string {
	return createHash('sha256').update(text).digest('hex');
}

describe('syncFactoryRegistryFromReceipts (harness build sync-registry)', () => {
	it('marks built only when passed receipt matches code hash, marks retired without deleting, and separates codeOnly/noReceipt', () => {
		const root = mkdtempSync(join(tmpdir(), 'harness-reg-sync-'));
		try {
			// Seed existing registry with a retired page factory (AgentsFactory) to verify it is marked retired, not deleted
			writeFileSync(
				join(root, 'harness.build.registry.json'),
				JSON.stringify({
					schemaVersion: 1,
					parts: {
						'adapter.agentsfactory-open': {
							unitId: 'adapter.agentsfactory-open',
							unitKind: 'adapter',
							status: 'built',
							firstWriter: 'AgentsFactory',
							owners: ['AgentsFactory'],
							reuseMark: 'factory-specific',
							contract: { responsibility: 'Legacy agents', inputs: [], outputs: [], errors: [] }
						}
					}
				})
			);

			// 1. ReadQuota: complete receipt + matching codeSha256 -> BUILT
			const quotaCode = 'export function executeReadQuota() { return { ok: true }; }\n';
			const quotaDir = join(root, 'output/built-factories/ReadQuota');
			mkdirSync(join(quotaDir, 'steps/read-quota'), { recursive: true });
			writeFileSync(join(quotaDir, 'steps/read-quota/read-quota.ts'), quotaCode);
			writeFileSync(
				join(quotaDir, 'receipt.json'),
				JSON.stringify({
					status: 'complete',
					steps: [
						{
							stepId: 'read-quota',
							unitId: 'adapter.readquota-read-quota',
							name: 'ReadQuota',
							status: 'passed',
							codeSha256: sha(quotaCode),
							modulePath: join(quotaDir, 'steps/read-quota/read-quota.ts')
						}
					]
				})
			);

			// 2. ReadAgents: complete receipt BUT file modified (codeSha256 mismatch) -> CODE ONLY (NOT built!)
			const agentsDir = join(root, 'output/built-factories/ReadAgents');
			mkdirSync(join(agentsDir, 'steps/read-agents'), { recursive: true });
			writeFileSync(join(agentsDir, 'steps/read-agents/read-agents.ts'), 'export const tampered = true;\n');
			writeFileSync(
				join(agentsDir, 'receipt.json'),
				JSON.stringify({
					status: 'complete',
					steps: [
						{
							stepId: 'read-agents',
							unitId: 'adapter.readagents-read-agents',
							name: 'ReadAgents',
							status: 'passed',
							codeSha256: sha('export const original = true;\n'),
							modulePath: join(agentsDir, 'steps/read-agents/read-agents.ts')
						}
					]
				})
			);

			// 3. ControlTask: code on disk without receipt -> CODE ONLY
			const ctrlDir = join(root, 'output/built-factories/ControlTask/steps/control-task');
			mkdirSync(ctrlDir, { recursive: true });
			writeFileSync(join(ctrlDir, 'control-task.ts'), 'export function executeControlTask() {}\n');

			// 4. DesignOnlyOp: designed in designs/factories, no code, no receipt -> NO RECEIPT
			mkdirSync(join(root, 'designs/factories/DesignOnlyOp'), { recursive: true });
			mkdirSync(join(root, 'designs/factories/AgentsFactory'), { recursive: true });

			const summary = syncFactoryRegistryFromReceipts(root);
			expect(summary.built).toEqual(['ReadQuota']);
			expect(summary.retired).toEqual(['AgentsFactory']);
			expect(summary.codeOnly.map((c) => c.name)).toEqual(['ControlTask', 'ReadAgents']);
			expect(summary.codeOnly.find((c) => c.name === 'ReadAgents')?.reason).toMatch(/code hash mismatch/);
			expect(summary.noReceipt).toEqual(['DesignOnlyOp']);

			const reg = JSON.parse(readFileSync(join(root, 'harness.build.registry.json'), 'utf8'));
			expect(reg.parts['adapter.readquota-read-quota'].status).toBe('built');
			expect(reg.parts['adapter.readagents-read-agents'].status).toBe('planned');
			expect(reg.parts['adapter.controltask-control-task'].status).toBe('planned');
			expect(reg.parts['adapter.designonlyop'].status).toBe('planned');
			// Retired page factory preserved, NOT deleted
			expect(reg.parts['adapter.agentsfactory-open'].status).toBe('retired');

			const status = JSON.parse(readFileSync(join(root, 'output/built-factories/status.json'), 'utf8'));
			expect(status.factoriesBuilt).toEqual(['ReadQuota']);
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
	});
});
