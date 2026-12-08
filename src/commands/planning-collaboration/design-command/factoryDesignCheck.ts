// @harness-uid u_mivrfzcqpq
import {
	validateFactorySpec,
	type FactorySpec,
	type FactorySpecInput,
	type FactoryValidationIssue
} from '../../../../packages/factory-runtime/src';
import type {
	FactoryDesignCheckOptions,
	FactoryDesignExample,
	FactoryDesignSelfCheckResult
} from './factoryDesign.types';
import { renderFactoryDesignDiagrams } from './factoryDesignDiagrams';

function buildStateGraph(spec: FactorySpec) {
	const nodeIds = new Set(spec.states.nodes.map((node) => node.id));
	const terminalIds = new Set(spec.states.terminal);
	const outgoing = new Map<string, string[]>();
	const incoming = new Map<string, string[]>();
	for (const id of nodeIds) {
		outgoing.set(id, []);
		incoming.set(id, []);
	}
	return { nodeIds, terminalIds, outgoing, incoming };
}

function checkStateTransitions(
	spec: FactorySpec,
	graph: ReturnType<typeof buildStateGraph>,
	issues: FactoryValidationIssue[]
): void {
	if (!graph.nodeIds.has(spec.states.initial)) {
		issues.push({
			rule: 'invalid-initial-state',
			path: 'states.initial',
			message: `Initial state "${spec.states.initial}" is not declared in states.nodes.`
		});
	}
	for (const term of spec.states.terminal) {
		if (!graph.nodeIds.has(term)) {
			issues.push({
				rule: 'invalid-terminal-state',
				path: 'states.terminal',
				message: `Terminal state "${term}" is not declared in states.nodes.`
			});
		}
	}
	for (let i = 0; i < spec.states.transitions.length; i += 1) {
		const { from, to } = spec.states.transitions[i];
		if (!graph.nodeIds.has(from) || !graph.nodeIds.has(to)) {
			issues.push({
				rule: 'invalid-transition',
				path: `states.transitions[${i}]`,
				message: `Transition ${from} -> ${to} references an undeclared state.`
			});
			continue;
		}
		graph.outgoing.get(from)!.push(to);
		graph.incoming.get(to)!.push(from);
	}
}

function bfs(starts: Iterable<string>, adjacency: Map<string, string[]>): Set<string> {
	const visited = new Set<string>();
	const queue: string[] = [];
	for (const start of starts) {
		if (!visited.has(start) && adjacency.has(start)) {
			visited.add(start);
			queue.push(start);
		}
	}
	while (queue.length > 0) {
		const current = queue.shift()!;
		for (const next of adjacency.get(current) ?? []) {
			if (!visited.has(next)) {
				visited.add(next);
				queue.push(next);
			}
		}
	}
	return visited;
}

function checkStateReachability(spec: FactorySpec, issues: FactoryValidationIssue[]): void {
	const graph = buildStateGraph(spec);
	checkStateTransitions(spec, graph, issues);
	const reachable = bfs([spec.states.initial], graph.outgoing);
	const canReachTerminal =
		graph.terminalIds.size > 0 ? bfs(graph.terminalIds, graph.incoming) : null;
	for (const node of spec.states.nodes) {
		if (!reachable.has(node.id)) {
			issues.push({
				rule: 'unreachable-state',
				path: 'states.nodes',
				message: `State "${node.id}" is unreachable from initial state "${spec.states.initial}".`
			});
		}
		if (graph.terminalIds.has(node.id)) continue;
		const hasExit =
			(graph.outgoing.get(node.id)?.length ?? 0) > 0 &&
			(canReachTerminal === null || canReachTerminal.has(node.id));
		if (!hasExit) {
			issues.push({
				rule: 'dead-end-state',
				path: 'states.nodes',
				message: `Non-terminal state "${node.id}" has no way out.`
			});
		}
	}
}

function checkOutsideCallsAndFlows(spec: FactorySpec, issues: FactoryValidationIssue[]): void {
	const failureActions = new Set(spec.failures.map((row) => row.action));
	const stepIds = new Set(spec.steps.map((step) => step.id));
	for (let i = 0; i < spec.steps.length; i += 1) {
		for (const action of spec.steps[i].outsideActions ?? []) {
			if (!failureActions.has(action)) {
				issues.push({
					rule: 'outside-call-failure',
					path: `steps[${i}].outsideActions`,
					message: `Outside action "${action}" on step "${spec.steps[i].id}" has no failure row.`
				});
			}
		}
	}
	for (let i = 0; i < spec.flows.length; i += 1) {
		for (const stepId of spec.flows[i].steps) {
			if (!stepIds.has(stepId)) {
				issues.push({
					rule: 'missing-flow-step',
					path: `flows[${i}].steps`,
					message: `Flow "${spec.flows[i].name}" references unknown step "${stepId}".`
				});
			}
		}
	}
}

function checkExampleKeys(
	values: Record<string, unknown>,
	declared: Set<string>,
	ctx: { label: string; index: number; issues: FactoryValidationIssue[] }
): void {
	for (const key of Object.keys(values)) {
		if (!declared.has(key)) {
			ctx.issues.push({
				rule: 'example-interface-mismatch',
				path: `examples[${ctx.index}].${ctx.label}`,
				message: `Example ${ctx.label} field "${key}" is not declared in interface.${ctx.label}.`
			});
		}
	}
}

function checkExamples(
	spec: FactorySpec,
	examples: FactoryDesignExample[],
	issues: FactoryValidationIssue[]
): void {
	const inputs = new Set(spec.interface.inputs.map((field) => field.name));
	const outputs = new Set(spec.interface.outputs.map((field) => field.name));
	const errors = new Set(spec.interface.errors.map((err) => err.code));
	for (let i = 0; i < examples.length; i += 1) {
		const example = examples[i];
		if (example.inputs)
			checkExampleKeys(example.inputs, inputs, { label: 'inputs', index: i, issues });
		if (example.outputs)
			checkExampleKeys(example.outputs, outputs, { label: 'outputs', index: i, issues });
		if (example.error && !errors.has(example.error)) {
			issues.push({
				rule: 'example-interface-mismatch',
				path: `examples[${i}].error`,
				message: `Example error "${example.error}" is not declared in interface.errors.`
			});
		}
	}
}

/** Validate factory.json via #1252 and run design self-checks (states, failures, flows, examples, diagrams). */
export function checkFactoryDesign(
	input: FactorySpecInput,
	options: FactoryDesignCheckOptions = {}
): FactoryDesignSelfCheckResult {
	const base = validateFactorySpec(input);
	if (!base.valid || !base.spec) {
		return { valid: false, issues: base.issues };
	}
	const issues: FactoryValidationIssue[] = [];
	checkStateReachability(base.spec, issues);
	checkOutsideCallsAndFlows(base.spec, issues);
	if (options.examples?.length) checkExamples(base.spec, options.examples, issues);
	try {
		const diagrams = renderFactoryDesignDiagrams(base.spec);
		if (!diagrams.line.trim() || !diagrams.states.trim()) {
			issues.push({
				rule: 'diagram-render',
				path: 'diagrams',
				message: 'Generated diagrams were empty.'
			});
		}
	} catch (error) {
		issues.push({
			rule: 'diagram-render',
			path: 'diagrams',
			message: error instanceof Error ? error.message : String(error)
		});
	}
	return { valid: issues.length === 0, issues, spec: base.spec };
}
