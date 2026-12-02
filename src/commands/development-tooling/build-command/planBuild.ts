// @harness-uid u_kw7hf3onif
import { dirname } from 'node:path';
import { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import { ExpectedCliError } from '../../../core/errors';
import type { ComponentManifest } from '../../../core/development-tooling/unitTypes';
import { unitsDirectory } from '../../../core/development-tooling/unitsConfig';
import { toKebabCase } from '../../../helpers/strings/case';
import { UnitRegistryRepository } from '../../../repositories/verification-evidence/UnitRegistryRepository';
import { mapContracts } from '../contracts-command/mapContracts';
import type { ContractEntry } from '../contracts-command/contracts.types';
import { buildDataModules } from './buildDataModules';
import { buildEstimate } from './buildStages';
import { buildInventory } from './buildInventory';
import { pageComposition } from './pageComposition';
import { buildPlanDetails, validatePictures } from './buildPlanDetails';
import { buildPlanInput } from './buildPlanInput';
import type { BuildKind } from './buildStages.types';

function entry(manifest: ComponentManifest): ContractEntry {
	return {
		id: manifest.id,
		kind: manifest.kind,
		title: manifest.title,
		manifest,
		states: [],
		path: manifest.owns.source[0] ?? manifest.runtime.entry,
		responsibility: manifest.responsibility,
		contractPath: unitsDirectory + '/' + manifest.id + '.json'
	};
}

/** Map the declared source revision for a reviewed request, or use the current commit. */
export async function planBuild(kind: BuildKind, name: string, root = process.cwd(), budget = 5) {
	const base = await CommitTreeAdapter.open(root, 'HEAD');
	if (kind === 'page') {
		const { generateDesignPlan } = await import('./generateDesignPlan');
		return generateDesignPlan(name, root, base, budget);
	}
	return inventoryPlan(kind, name, root, base);
}

async function inventoryPlan(kind: BuildKind, name: string, root: string, base: CommitTreeAdapter) {
	const input = await buildPlanInput(base, kind, name);
	const selection = { kind, name: input?.buildTargetUnit ?? name, root };
	const { source, target } = await planSource(selection, base, input?.sourceRevision);
	const details = await buildPlanDetails(base, source, input?.path, root);
	const entries = await activeEntries(root, source);
	const id = target ?? kind + '.' + toKebabCase(name);
	const { declared, scope } = planScope(id, entries, input, details);
	return renderPlan({
		kind,
		name,
		base: base.revision,
		source: source.revision,
		input: input?.path,
		details,
		approvedInput: Boolean(input?.approvalItem),
		target: id,
		declared,
		scope,
		entries
	});
}

interface PlanScope {
	kind: BuildKind;
	name: string;
	base: string;
	source: string;
	input?: string;
	details?: Awaited<ReturnType<typeof buildPlanDetails>>;
	approvedInput: boolean;
	target: string;
	declared: string[];
	scope: Set<string>;
	entries: ContractEntry[];
}

export function renderPlan(plan: PlanScope) {
	const byId = new Map(plan.entries.map((unit) => [unit.id, unit]));
	const bindings = plan.details?.parts ?? {};
	const composition = pageComposition(plan.target, plan.entries, bindings);
	const scoped = new Set([...plan.scope, ...composition.scope]);
	const ids = [plan.target, ...[...scoped].filter((id) => id !== plan.target).sort()];
	const modules = ids.map((id) => {
		const unit = byId.get(id);
		const binding = bindings[id];
		const callers = moduleCallers(id, plan, composition);
		const visible = Boolean(binding && plan.details?.visiblePictures.has(binding.image));
		return {
			...moduleRecord(id, unit, plan),
			...composition.placement(id),
			callers,
			visualCallers: Object.entries(bindings)
				.filter(([, part]) => part.uses.includes(id))
				.map(([key]) => key),
			image: visible ? binding.image : undefined,
			visible,
			fromPlan: binding?.fromPlan,
			externalCaller: binding?.caller,
			change: binding?.change ?? unit?.responsibility ?? 'Create the requested part.'
		};
	});
	return {
		mode: 'plan' as const,
		dataModules: buildDataModules(
			plan.entries,
			modules.filter(
				(p) => p.id === plan.target || (plan.details?.artboard ? p.visible : p.kind === 'component')
			),
			plan.details?.data ?? {},
			plan.declared
		),
		kind: plan.kind,
		name: plan.name,
		target: plan.target,
		responsibility: byId.get(plan.target)?.responsibility,
		buildRevision: plan.base,
		sourceRevision: plan.source,
		input: plan.input,
		imageBase: plan.details?.imageBase,
		imageFolder: plan.details?.folder,
		artboard: plan.details?.artboard,
		openedFrom: plan.details?.openedFrom,
		approvedInput: plan.approvedInput,
		estimatedUsd: buildEstimate(plan.kind),
		costUsd: 0,
		modules
	};
}

function moduleRecord(id: string, unit: ContractEntry | undefined, plan: PlanScope) {
	const identity = unit
		? {
				title: unit.title,
				kind: unit.kind,
				source: unit.path,
				parent: dirname(unit.path),
				status: 'existing'
			}
		: proposedIdentity(id, plan);
	return {
		...identity,
		id,
		title: plan.details?.parts[id]?.name ?? identity.title,
		contract: unitsDirectory + '/' + id + '.json',
		builder: plan.declared.includes(id) ? 'Haiku' : null,
		tester: 'shared contract tester'
	};
}

function proposedIdentity(id: string, plan: PlanScope) {
	const title = id === plan.target ? plan.name : id.split('.').at(-1)!;
	const kind = plan.details?.parts[id]?.pattern ? 'component' : plan.kind;
	return { title, kind, source: undefined, parent: undefined, status: 'new' };
}

function moduleCallers(
	id: string,
	plan: PlanScope,
	composition: ReturnType<typeof pageComposition>
) {
	const registered = plan.entries.filter(
		(caller) =>
			(plan.declared.includes(id) || plan.scope.has(caller.id)) &&
			caller.manifest.dependencies.some((edge) => edge.unit === id)
	);
	const callers = new Map(registered.map(({ id, title, kind }) => [id, { id, title, kind }]));
	for (const callerId of composition.uses.get(id) ?? []) {
		if (callers.has(callerId)) continue;
		const entry = plan.entries.find((unit) => unit.id === callerId);
		const title = plan.details?.parts[callerId]?.name ?? entry?.title ?? callerId;
		callers.set(callerId, { id: callerId, title, kind: 'component' });
	}
	return [...callers.values()];
}

async function planSource(
	request: { kind: BuildKind; name: string; root: string },
	base: CommitTreeAdapter,
	sourceRevision?: string
) {
	const { kind, name, root } = request;
	const source = sourceRevision ? await CommitTreeAdapter.open(root, sourceRevision) : base;
	const inventory = await buildInventory(kind, name, root, source.revision);
	if (sourceRevision && !inventory.target)
		throw new ExpectedCliError(
			'The existing target was not found in the specified source revision.'
		);
	return { source, target: inventory.target?.id };
}

export async function activeEntries(root: string, source: CommitTreeAdapter) {
	const registry = await new UnitRegistryRepository(root).read(source);
	if (registry.errors.length) throw new ExpectedCliError(registry.errors[0]);
	return registry.manifests.filter((unit) => unit.status === 'active').map(entry);
}

function planScope(
	target: string,
	entries: ContractEntry[],
	input: Awaited<ReturnType<typeof buildPlanInput>>,
	details: Awaited<ReturnType<typeof buildPlanDetails>>
) {
	const changes = Object.entries(details?.parts ?? {})
		.filter(([, part]) => part.change)
		.map(([id]) => id);
	const declared = [...new Set([target, ...(input?.buildUnits ?? []), ...changes])];
	validatePictures(details, declared);
	const reuse = input?.reuseUnits ?? [];
	validateReuse(reuse, declared, entries);
	const map = mapContracts(
		entries,
		entries.filter((unit) => declared.includes(unit.id)),
		target,
		1
	);
	if (map.unresolved.length)
		throw new ExpectedCliError('Missing recorded contracts: ' + map.unresolved.join(', '));
	return {
		declared,
		scope: new Set([...declared, ...reuse, ...map.dependencies.map((unit) => unit.id)])
	};
}

function validateReuse(reuse: string[], declared: string[], entries: ContractEntry[]) {
	for (const id of reuse) {
		if (declared.includes(id))
			throw new ExpectedCliError('Module declared for both build and unchanged reuse: ' + id);
		if (!entries.some((unit) => unit.id === id))
			throw new ExpectedCliError('Unknown unchanged module: ' + id);
	}
}
