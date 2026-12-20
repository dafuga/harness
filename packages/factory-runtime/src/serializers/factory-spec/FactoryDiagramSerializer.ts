// @harness-uid u_642goeos6h
import type {
	FactoryParallelGroup,
	FactorySpec,
	FactoryStep
} from '../../validators/factory-spec/FactorySpec.types';

function sanitizeId(id: string): string {
	return id.replace(/[^A-Za-z0-9_]/g, '_');
}

function escapeLabel(text: string): string {
	return text.replace(/"/g, "'");
}

function stepKindLabel(step: FactoryStep): string {
	if (step.kind === 'ai') return `ai: ${step.ai.model}`;
	if (step.kind === 'call-factory') return `factory: ${step.callFactory.factory}`;
	return 'code';
}

function renderStepNode(step: FactoryStep): string {
	const nodeId = sanitizeId(step.id);
	const label = escapeLabel(`${step.id} (${stepKindLabel(step)}) · ${step.placement}`);
	if (step.kind === 'ai') return `${nodeId}(["${label}"])`;
	if (step.kind === 'call-factory') return `${nodeId}[["${label}"]]`;
	return `${nodeId}["${label}"]`;
}

function renderParallelGroup(group: FactoryParallelGroup, members: FactoryStep[]): string[] {
	const groupId = sanitizeId(`group_${group.id}`);
	const header = escapeLabel(
		`Parallel: ${group.id} (${group.fanOut}, max ${group.concurrencyLimit})`
	);
	const lines = [`  subgraph ${groupId}["${header}"]`];
	for (const step of members) {
		lines.push(`    ${renderStepNode(step)}`);
	}
	lines.push('  end');
	return lines;
}

function addGroupJoinEdges(spec: FactorySpec, pushEdge: (line: string) => void): void {
	const groupJoin = new Map((spec.parallelGroups ?? []).map((g) => [g.id, g.joinStep]));
	for (const step of spec.steps) {
		const joinStep = step.parallelGroup ? groupJoin.get(step.parallelGroup) : undefined;
		if (joinStep) {
			pushEdge(`  ${sanitizeId(step.id)} -->|join| ${sanitizeId(joinStep)}`);
		}
	}
}

function collectEdges(spec: FactorySpec): string[] {
	const seen = new Set<string>();
	const edges: string[] = [];
	const pushEdge = (line: string) => {
		if (!seen.has(line)) {
			seen.add(line);
			edges.push(line);
		}
	};
	for (const step of spec.steps) {
		const toId = sanitizeId(step.id);
		for (const dep of step.after ?? []) {
			pushEdge(`  ${sanitizeId(dep)} --> ${toId}`);
		}
		for (const dep of step.join ?? []) {
			pushEdge(`  ${sanitizeId(dep)} -->|join| ${toId}`);
		}
	}
	addGroupJoinEdges(spec, pushEdge);
	return edges;
}

export class FactoryDiagramSerializer {
	serialize(spec: FactorySpec): string {
		const lines: string[] = ['flowchart LR'];
		const grouped = new Map<string, FactoryStep[]>();
		for (const group of spec.parallelGroups ?? []) {
			grouped.set(group.id, []);
		}
		for (const step of spec.steps) {
			if (step.parallelGroup && grouped.has(step.parallelGroup)) {
				grouped.get(step.parallelGroup)!.push(step);
			} else {
				lines.push(`  ${renderStepNode(step)}`);
			}
		}
		for (const group of spec.parallelGroups ?? []) {
			lines.push(...renderParallelGroup(group, grouped.get(group.id) ?? []));
		}
		lines.push(...collectEdges(spec));
		return `${lines.join('\n')}\n`;
	}
}

export function renderFactoryDiagram(spec: FactorySpec): string {
	return new FactoryDiagramSerializer().serialize(spec);
}
