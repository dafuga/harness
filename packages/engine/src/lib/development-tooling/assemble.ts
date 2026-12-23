// Bind a closed catalog of trusted operations. The recipe cannot supply code, URLs or capabilities.
import { planWaves } from '@dafuga01/factory-runtime/modules/planWaves';
import { checkPorts, identifier } from './compose';
import type { Operation, Step } from './contracts';

export function assemble(catalog: Record<string, Operation>, steps: Step[], result: string) {
	const graph = executionGraph(steps);
	const nodes = boundNodes(catalog, steps);
	const used = new Set<string>();
	function visit(id: string) {
		if (used.has(id)) return;
		const node = nodes.get(id);
		if (!node) throw Error('Missing output: ' + id);
		used.add(id);
		for (const [name, source] of node.links) {
			if (nodes.get(source)?.op.produces !== node.op.needs[name])
				throw Error('Wrong source for ' + id + '.' + name);
			visit(source);
		}
	}
	visit(result);
	if (used.size !== nodes.size) throw Error('Disconnected operation');
	return {
		waves: graph.waves,
		async run() {
			const values = new Map<string, unknown>();
			for (const wave of graph.waves) {
				const outputs = await Promise.all(
					wave.map(async (id) => {
						const { op, links } = nodes.get(id)!;
						const args = Object.fromEntries(links.map(([k, v]) => [k, values.get(v)]));
						const value = await op.run(args);
						if (value === undefined || value === null) throw Error('No output: ' + id);
						return [id, value] as const;
					})
				);
				for (const [id, value] of outputs) values.set(id, value);
			}
			return values.get(result);
		}
	};
}

function boundNodes(catalog: Record<string, Operation>, steps: Step[]) {
	return new Map(
		steps.map((step) => {
			if (!Object.hasOwn(catalog, step.use)) throw Error('Unknown operation: ' + step.use);
			const op = catalog[step.use]!;
			checkPorts(Object.keys(step.bind), Object.keys(op.needs), Object.keys(op.needs));
			return [step.id, { op, links: Object.entries(step.bind) }] as const;
		})
	);
}

function executionGraph(steps: Step[]) {
	const graph = planWaves({ outside: 'refuse', maxItems: 64 })(
		steps.map((step) => ({
			id: identifier(step.id),
			dependsOn: Object.values(step.bind).map(identifier)
		}))
	);
	if (!graph.ok) throw Error(graph.reason);
	return graph;
}
