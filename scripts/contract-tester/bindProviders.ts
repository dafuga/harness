// @harness-uid u_p56ijokywc
import type { ComponentManifest } from '../../src/core/development-tooling/unitTypes.types';
import type { Interaction, Provider } from './caseSchema.types';

export function providersFor(
	unit: ComponentManifest,
	interactions: Interaction[],
	catalog: Map<string, ComponentManifest>
): Provider[] {
	const uses = new Set([
		...unit.dependencies.map(({ unit }) => unit),
		...(unit.composition?.uses ?? [])
	]);
	const providers = new Map<string, Provider>();
	for (const { provider: id, operation } of interactions) {
		if (!uses.has(id)) throw new Error(`${unit.id} does not use ${id}.`);
		const manifest = catalog.get(id);
		const provided = manifest?.contract.operations?.find(({ name }) => name === operation);
		if (manifest?.status !== 'active' || !provided)
			throw new Error(`${id} does not provide ${operation}.`);
		const member = operation.split('.').at(-1)!;
		if (member === 'then' || member === 'constructor')
			throw new Error(`Unsupported fake member: ${member}`);
		const provider = providers.get(id) ?? {
			id,
			members: Object.create(null) as Provider['members']
		};
		const prior = provider.members[member];
		if (prior && prior.operation !== operation) throw new Error(`Ambiguous fake member: ${member}`);
		provider.members[member] = {
			operation,
			async: provided.outputs.some(({ type }) => /^Promise\s*</.test(type))
		};
		providers.set(id, provider);
	}
	return [...providers.values()];
}
