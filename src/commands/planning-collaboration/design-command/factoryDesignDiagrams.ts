// @harness-uid u_mivrfzcqpq
import { renderFactoryDiagram, type FactorySpec } from '../../../../packages/factory-runtime/src';
import type { FactoryDesignDiagrams } from './factoryDesign.types';

function safeId(value: string): string {
	return value.replace(/[^A-Za-z0-9_]/g, '_');
}

function cleanLabel(value: string): string {
	return value.replace(/[\r\n:]+/g, ' ').trim();
}

function renderStateDiagram(spec: FactorySpec): string {
	const lines: string[] = ['stateDiagram-v2', `  [*] --> ${safeId(spec.states.initial)}`];
	for (const node of spec.states.nodes) {
		lines.push(`  state "${cleanLabel(node.description)}" as ${safeId(node.id)}`);
	}
	for (const edge of spec.states.transitions) {
		lines.push(`  ${safeId(edge.from)} --> ${safeId(edge.to)}: ${cleanLabel(edge.on)}`);
	}
	for (const terminal of spec.states.terminal) {
		lines.push(`  ${safeId(terminal)} --> [*]`);
	}
	return `${lines.join('\n')}\n`;
}

function renderFlowDiagram(spec: FactorySpec): string {
	const lines: string[] = ['sequenceDiagram', '  participant Caller'];
	for (const step of spec.steps) {
		lines.push(`  participant ${safeId(step.id)} as ${cleanLabel(step.id)}`);
	}
	for (const flow of spec.flows) {
		lines.push(`  Note over Caller: ${cleanLabel(flow.name)}`);
		let prev = 'Caller';
		for (const stepId of flow.steps) {
			const next = safeId(stepId);
			lines.push(`  ${prev}->>${next}: ${cleanLabel(flow.name)}`);
			prev = next;
		}
		if (prev !== 'Caller') lines.push(`  ${prev}-->>Caller: result`);
	}
	return `${lines.join('\n')}\n`;
}

function renderDataDiagram(spec: FactorySpec): string {
	const lines: string[] = ['erDiagram'];
	for (const entity of spec.data) {
		lines.push(`  ${safeId(entity.name)} {`);
		for (const field of entity.fields) {
			lines.push(`    string ${safeId(field)}`);
		}
		lines.push('  }');
	}
	return `${lines.join('\n')}\n`;
}

/** Generate all Mermaid diagrams purely from a validated factory.json spec. */
export function renderFactoryDesignDiagrams(spec: FactorySpec): FactoryDesignDiagrams {
	return {
		line: renderFactoryDiagram(spec),
		states: renderStateDiagram(spec),
		flows: renderFlowDiagram(spec),
		data: renderDataDiagram(spec)
	};
}
