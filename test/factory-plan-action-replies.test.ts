import { describe, expect, it } from 'vitest';
import { rowInput } from '../src/commands/development-tooling/factory-command/factoryBuildRowSamples';
import { partContractReply } from '../src/commands/development-tooling/factory-command/factoryPlanContracts';
import { parsePartContractReply } from '../src/commands/development-tooling/factory-command/factoryPlanNormalize';
import type { FactoryPlannedPart } from '../src/commands/development-tooling/factory-command/factoryPlan.types';

function makeDataPart(
	name: string,
	stepId: string,
	action: 'd1:read' | 'd1:write',
	outputs: string[]
): FactoryPlannedPart {
	return {
		name,
		stepId,
		unitId: `adapter.${name.toLowerCase()}-${stepId}`,
		unitKind: 'adapter',
		reuseMark: 'factory-specific',
		contract: {
			responsibility: `Execute ${name} via ${action}.`,
			inputs: [],
			outputs,
			errors: ['UNAUTHENTICATED', 'D1_READ_FAILED']
		},
		dependsOn: [],
		designRowsCovered: [`step:${stepId}`, `permission:${action}`, `failure:${action}`],
		judgeRows: [
			{
				id: `${stepId}:call`,
				lane: 'call',
				description: `Return [${outputs.join(', ')}]`,
				scenario: 'success',
				checkMode: 'contract',
				expectedOutputFields: [...outputs]
			},
			{
				id: `${stepId}:failure`,
				lane: 'failure',
				description: 'Throw declared error on failure',
				scenario: 'failure',
				checkMode: 'contract'
			},
			{
				id: `${stepId}:transition`,
				lane: 'transition',
				description: 'Reach terminal states',
				scenario: 'transition',
				checkMode: 'contract'
			},
			{
				id: `${stepId}:flow-replay`,
				lane: 'flow-replay',
				description: 'Replay flow',
				scenario: 'success',
				checkMode: 'contract'
			}
		],
		proof: 'call, failure, transition, flow-replay'
	};
}

describe('write-contracts-judge-rows data actionReplies derivation and validation', () => {
	it('derives actionReplies from declared outputs on non-failure rows of d1:read parts', () => {
		const quotaPart = makeDataPart('ReadQuota', 'read-quota', 'd1:read', [
			'quota',
			'quotaUsage',
			'syncedAt'
		]);
		const draft = partContractReply(quotaPart);

		const callRow = draft.testRows.find((r) => r.id === 'read-quota:call');
		const flowRow = draft.testRows.find((r) => r.id === 'read-quota:flow-replay');
		const failRow = draft.testRows.find((r) => r.id === 'read-quota:failure');

		expect(Object.keys(callRow?.actionReplies?.['d1:read'] ?? {}).sort()).toEqual([
			'quota',
			'quotaUsage',
			'syncedAt'
		]);
		expect(Object.keys(flowRow?.actionReplies?.['d1:read'] ?? {}).sort()).toEqual([
			'quota',
			'quotaUsage',
			'syncedAt'
		]);
		expect(failRow?.actionReplies).toBeUndefined();
	});

	it('refuses a plan row missing actionReplies for a d1:read part', () => {
		const overviewPart = makeDataPart('ReadOverviewStatus', 'read-overview-status', 'd1:read', [
			'overview'
		]);
		const bad = partContractReply(overviewPart);
		delete bad.testRows[0].actionReplies;

		expect(() => parsePartContractReply(overviewPart, bad)).toThrow(
			/bad-row:.*actionReplies\["d1:read"\]/
		);
	});

	it('refuses missing output keys in actionReplies["d1:read"] at plan time (ReadQuota missing syncedAt)', () => {
		const quotaPart = makeDataPart('ReadQuota', 'read-quota', 'd1:read', [
			'quota',
			'quotaUsage',
			'syncedAt'
		]);
		const bad = partContractReply(quotaPart);
		bad.testRows[0].actionReplies = {
			'd1:read': { quota: [], quotaUsage: [] }
		};

		expect(() => parsePartContractReply(quotaPart, bad)).toThrow(
			/bad-row:.*missing declared output keys \[syncedAt\]/
		);
	});

	it('refuses wrong/extra keys in actionReplies["d1:read"] at plan time (ReadOverviewStatus status vs overview)', () => {
		const overviewPart = makeDataPart('ReadOverviewStatus', 'read-overview-status', 'd1:read', [
			'overview'
		]);
		const bad = partContractReply(overviewPart);
		bad.testRows[0].actionReplies = {
			'd1:read': { status: { syncedAt: 1700000000000 } }
		};

		expect(() => parsePartContractReply(overviewPart, bad)).toThrow(
			/bad-row:.*missing declared output keys \[overview\]/
		);

		const extra = partContractReply(overviewPart);
		extra.testRows[0].actionReplies = {
			'd1:read': { overview: { syncedAt: 1700000000000 }, status: {} }
		};
		expect(() => parsePartContractReply(overviewPart, extra)).toThrow(
			/bad-row:.*wrong keys \[status\]/
		);
	});

	it('accepts valid actionReplies for d1:read and d1:write parts', () => {
		const syncPart = makeDataPart('SyncD1Tables', 'sync-d1-tables', 'd1:write', ['syncResult']);
		const reply = partContractReply(syncPart);
		const parsed = parsePartContractReply(syncPart, reply);
		expect(Object.keys(parsed.testRows[0].actionReplies?.['d1:write'] ?? {})).toEqual([
			'syncResult'
		]);
	});

	it('seeds $actions from row.actionReplies in rowInput when the build sample omits them', () => {
		const quotaPart = makeDataPart('ReadQuota', 'read-quota', 'd1:read', [
			'quota',
			'quotaUsage',
			'syncedAt'
		]);
		const row = partContractReply(quotaPart).testRows[0];
		const seeded = rowInput(row, [], { 'read-quota:call': {} });
		expect(seeded.$actions).toEqual({
			'd1:read': { reply: row.actionReplies!['d1:read'] }
		});

		const explicit = { 'd1:read': { reply: { quota: [], quotaUsage: [], syncedAt: 1 } } };
		const preserved = rowInput(row, [], { 'read-quota:call': { $actions: explicit } });
		expect(preserved.$actions).toEqual(explicit);
	});
});
