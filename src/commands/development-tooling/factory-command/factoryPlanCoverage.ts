// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import type { FactorySpec } from '../../../../packages/factory-runtime/src';
import type {
	FactoryPlanApprovalDiff,
	FactoryPlanCoverage,
	FactoryPlanReceipt,
	FactoryPlannedPart
} from './factoryPlan.types';

/** Enumerate every design row in factory.json that the plan must cover. */
export function requiredDesignRows(spec: FactorySpec): string[] {
	const rows: string[] = [];
	for (const step of spec.steps) rows.push(`step:${step.id}`);
	for (const tr of spec.states.transitions) rows.push(`transition:${tr.from}->${tr.to}`);
	for (const flow of spec.flows) rows.push(`flow:${flow.name}`);
	for (const failure of spec.failures) rows.push(`failure:${failure.action}`);
	for (const perm of spec.permissions) rows.push(`permission:${perm.action}`);
	return [...new Set(rows)];
}

/** Verify that every required design row is covered by at least one planned part. */
export function checkPlanCoverage(
	spec: FactorySpec,
	parts: FactoryPlannedPart[]
): FactoryPlanCoverage {
	const requiredRows = requiredDesignRows(spec);
	const coveredSet = new Set<string>();
	for (const part of parts) {
		for (const row of part.designRowsCovered) coveredSet.add(row);
	}
	const uncoveredRows = requiredRows.filter((row) => !coveredSet.has(row));
	const coveredRows = requiredRows.filter((row) => coveredSet.has(row));
	return {
		complete: uncoveredRows.length === 0,
		requiredRows,
		coveredRows,
		uncoveredRows
	};
}

/** Hash contract summaries, reuse marks, dependencies, and covered design rows (triggers re-approval). */
export function computeApprovalHash(parts: FactoryPlannedPart[]): string {
	const canonical = parts.map((part) => ({
		name: part.name,
		unitId: part.unitId,
		unitKind: part.unitKind,
		reuseMark: part.reuseMark,
		contract: part.contract,
		dependsOn: [...part.dependsOn].sort(),
		designRowsCovered: [...part.designRowsCovered].sort()
	}));
	return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

/** 12-hex version tag for the plan review question. */
export function planApprovalVersion(hash: string): string {
	return hash.substring(0, 12);
}

/** Hash judge-row wording and examples separately (changes here do not force re-approval). */
export function computeJudgeContentHash(parts: FactoryPlannedPart[]): string {
	const canonical = parts.map((part) => ({
		unitId: part.unitId,
		judgeRows: part.judgeRows
	}));
	return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

/** Compare a rerun against a previously approved plan (round 2, Q9). */
export function compareFactoryPlanApproval(
	previous: FactoryPlanReceipt,
	current: FactoryPlanReceipt
): FactoryPlanApprovalDiff {
	const previousApprovalHash = computeApprovalHash(previous.parts);
	const currentApprovalHash = computeApprovalHash(current.parts);
	if (previousApprovalHash !== currentApprovalHash) {
		return {
			needsReapproval: true,
			previousApprovalHash,
			currentApprovalHash,
			judgeOnlyChanges: []
		};
	}
	const prevByUnit = new Map(previous.parts.map((part) => [part.unitId, part]));
	const judgeOnlyChanges: Array<{ unitId: string; name: string; reason: string }> = [];
	for (const part of current.parts) {
		const before = prevByUnit.get(part.unitId);
		if (!before) continue;
		if (JSON.stringify(before.judgeRows) !== JSON.stringify(part.judgeRows)) {
			judgeOnlyChanges.push({
				unitId: part.unitId,
				name: part.name,
				reason: 'Judge-row wording or examples updated under unchanged contract.'
			});
		}
	}
	return {
		needsReapproval: false,
		previousApprovalHash,
		currentApprovalHash,
		judgeOnlyChanges
	};
}
