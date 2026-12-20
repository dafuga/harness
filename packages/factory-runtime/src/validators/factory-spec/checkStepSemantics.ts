// @harness-uid u_r6tcqpqwek
import type {
	FactorySpec,
	FactoryStep,
	FactoryValidationIssue,
	SemanticCheckContext
} from './FactorySpec.types';

function checkUniqueIds(
	spec: FactorySpec,
	issues: FactoryValidationIssue[]
): Map<string, FactoryStep> {
	const stepById = new Map<string, FactoryStep>();
	for (let i = 0; i < spec.steps.length; i += 1) {
		const step = spec.steps[i];
		if (stepById.has(step.id)) {
			issues.push({
				rule: 'duplicate-id',
				path: `steps[${i}].id`,
				message: `Duplicate step id "${step.id}".`
			});
		} else {
			stepById.set(step.id, step);
		}
	}
	return stepById;
}

function checkParallelGroups(
	spec: FactorySpec,
	stepById: Map<string, FactoryStep>,
	issues: FactoryValidationIssue[]
): Set<string> {
	const groupIds = new Set<string>();
	for (let i = 0; i < (spec.parallelGroups ?? []).length; i += 1) {
		const group = spec.parallelGroups![i];
		if (groupIds.has(group.id)) {
			issues.push({
				rule: 'duplicate-id',
				path: `parallelGroups[${i}].id`,
				message: `Duplicate parallel group id "${group.id}".`
			});
		}
		groupIds.add(group.id);
		if (!stepById.has(group.joinStep)) {
			issues.push({
				rule: 'missing-step-reference',
				path: `parallelGroups[${i}].joinStep`,
				message: `Parallel group "${group.id}" joinStep "${group.joinStep}" does not match any declared step.`
			});
		}
	}
	return groupIds;
}

function checkStepRefs(step: FactoryStep, index: number, ctx: SemanticCheckContext): void {
	for (const ref of step.after ?? []) {
		if (!ctx.stepById.has(ref)) {
			ctx.issues.push({
				rule: 'missing-step-reference',
				path: `steps[${index}].after`,
				message: `Step "${step.id}" after references missing step "${ref}".`
			});
		}
	}
	for (const ref of step.join ?? []) {
		if (!ctx.stepById.has(ref)) {
			ctx.issues.push({
				rule: 'missing-step-reference',
				path: `steps[${index}].join`,
				message: `Step "${step.id}" join references missing step "${ref}".`
			});
		}
	}
	if (step.parallelGroup && !ctx.groupIds.has(step.parallelGroup)) {
		ctx.issues.push({
			rule: 'missing-parallel-group',
			path: `steps[${index}].parallelGroup`,
			message: `Step "${step.id}" references unknown parallelGroup "${step.parallelGroup}".`
		});
	}
}

function checkStepLadderBudgets(
	step: Extract<FactoryStep, { kind: 'ai' }>,
	index: number,
	ctx: SemanticCheckContext
): void {
	const ladder = step.ai.modelLadder ?? [];
	for (let r = 0; r < ladder.length; r += 1) {
		const rung = ladder[r];
		if (rung.maxBudgetUsd !== undefined && rung.maxBudgetUsd > step.ai.spendCap.perRunUsd) {
			ctx.issues.push({
				rule: 'ladder-rung-budget',
				path: `steps[${index}].ai.modelLadder[${r}].maxBudgetUsd`,
				message: `AI step "${step.id}" ladder rung "${rung.model}" maxBudgetUsd cannot exceed spendCap.perRunUsd.`
			});
		}
	}
}

function checkStepOutsideActions(step: FactoryStep, index: number, ctx: SemanticCheckContext) {
	for (const action of step.outsideActions ?? []) {
		if (!ctx.permittedActions.has(action)) {
			ctx.issues.push({
				rule: 'missing-permission',
				path: `steps[${index}].outsideActions`,
				message: `Step "${step.id}" outside action "${action}" has no declared permission.`
			});
		}
	}
}

function checkStepToolsAndPermissions(
	step: FactoryStep,
	index: number,
	ctx: SemanticCheckContext
): void {
	if (step.kind === 'ai') {
		for (const toolId of step.ai.tools) {
			const target = ctx.stepById.get(toolId);
			if (!target || target.kind !== 'code') {
				ctx.issues.push({
					rule: 'ai-tool-not-code-step',
					path: `steps[${index}].ai.tools`,
					message: `AI step "${step.id}" tool "${toolId}" must reference a declared code step.`
				});
			}
		}
		checkStepLadderBudgets(step, index, ctx);
	}
	if (step.kind === 'call-factory' && (step.callFactory.budgetUsd ?? 0) > ctx.maxRunUsd) {
		ctx.issues.push({
			rule: 'call-factory-budget',
			path: `steps[${index}].callFactory.budgetUsd`,
			message: `Call-factory step "${step.id}" budgetUsd cannot exceed budget.maxRunUsd.`
		});
	}
	checkStepOutsideActions(step, index, ctx);
}

function addGroupJoinEdges(spec: FactorySpec, adj: Map<string, Set<string>>): void {
	const groupJoin = new Map((spec.parallelGroups ?? []).map((g) => [g.id, g.joinStep]));
	for (const step of spec.steps) {
		const joinStep = step.parallelGroup ? groupJoin.get(step.parallelGroup) : undefined;
		if (joinStep) adj.get(step.id)?.add(joinStep);
	}
}

function buildDependencyGraph(spec: FactorySpec): Map<string, Set<string>> {
	const adj = new Map<string, Set<string>>();
	for (const step of spec.steps) adj.set(step.id, new Set());
	for (const step of spec.steps) {
		for (const dep of [...(step.after ?? []), ...(step.join ?? [])]) {
			adj.get(dep)?.add(step.id);
		}
	}
	addGroupJoinEdges(spec, adj);
	return adj;
}

function checkCycles(spec: FactorySpec, issues: FactoryValidationIssue[]): void {
	const adj = buildDependencyGraph(spec);
	const state = new Map<string, 0 | 1 | 2>();
	const visit = (node: string, stack: string[]): boolean => {
		state.set(node, 1);
		stack.push(node);
		for (const next of adj.get(node) ?? []) {
			const nextState = state.get(next) ?? 0;
			if (nextState === 1) {
				const cycle = [...stack.slice(stack.indexOf(next)), next].join(' -> ');
				issues.push({
					rule: 'cycle',
					path: 'steps',
					message: `Cycle detected in step order: ${cycle}.`
				});
				return true;
			}
			if (nextState === 0 && visit(next, stack)) return true;
		}
		stack.pop();
		state.set(node, 2);
		return false;
	};
	for (const step of spec.steps) {
		if ((state.get(step.id) ?? 0) === 0 && visit(step.id, [])) return;
	}
}

export function checkStepSemantics(spec: FactorySpec): FactoryValidationIssue[] {
	const issues: FactoryValidationIssue[] = [];
	if (spec.budget.reserveBeforeCallUsd > spec.budget.maxRunUsd) {
		issues.push({
			rule: 'budget-reserve',
			path: 'budget.reserveBeforeCallUsd',
			message: 'budget.reserveBeforeCallUsd cannot exceed budget.maxRunUsd.'
		});
	}
	const stepById = checkUniqueIds(spec, issues);
	const groupIds = checkParallelGroups(spec, stepById, issues);
	const ctx: SemanticCheckContext = {
		stepById,
		groupIds,
		permittedActions: new Set(spec.permissions.map((p) => p.action)),
		maxRunUsd: spec.budget.maxRunUsd,
		issues
	};
	for (let i = 0; i < spec.steps.length; i += 1) {
		checkStepRefs(spec.steps[i], i, ctx);
		checkStepToolsAndPermissions(spec.steps[i], i, ctx);
	}
	checkCycles(spec, issues);
	return issues;
}
