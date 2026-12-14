// @harness-uid u_kw7hf3onif
import type { FactorySpec, FactoryStep } from '../../../../packages/factory-runtime/src';
import { FACTORY_SHARED_CATALOG } from './factorySharedCatalog';
import type {
	FactorySharedCatalogEntry,
	FactorySharedModule,
	FactorySharedStatus
} from './factoryPlanShared.types';

const STATUS_ORDER: Record<FactorySharedStatus, number> = { exists: 0, move: 1, new: 2 };

function matchedActions(entry: FactorySharedCatalogEntry, step: FactoryStep): string[] {
	const prefixes = entry.actions ?? [];
	return (step.outsideActions ?? []).filter((action) =>
		prefixes.some((prefix) => action === prefix || action.startsWith(prefix))
	);
}

function stepNeeds(entry: FactorySharedCatalogEntry, step: FactoryStep, actions: string[]) {
	if (actions.length > 0) return true;
	if (entry.aiSteps && step.kind === 'ai') return true;
	if (entry.stepIdPattern?.test(step.id)) return true;
	return entry.stepInput !== undefined && step.inputs.includes(entry.stepInput);
}

function fromCatalog(spec: FactorySpec, entry: FactorySharedCatalogEntry, handled: Set<string>) {
	const covers: string[] = [];
	const usedBy: string[] = [];
	for (const step of spec.steps) {
		const actions = matchedActions(entry, step);
		for (const action of actions) handled.add(action);
		covers.push(...actions);
		if (stepNeeds(entry, step, actions)) usedBy.push(step.id);
	}
	if (!entry.wholeFactory && usedBy.length === 0) return null;
	const { id, name, does, status, where } = entry;
	return {
		id,
		name,
		does,
		status,
		where,
		covers: [...new Set(covers)],
		usedBy: entry.wholeFactory ? [] : usedBy
	};
}

function unhandled(spec: FactorySpec, handled: Set<string>): FactorySharedModule[] {
	const byAction = new Map<string, string[]>();
	for (const step of spec.steps) {
		for (const action of step.outsideActions ?? []) {
			if (handled.has(action)) continue;
			byAction.set(action, [...(byAction.get(action) ?? []), step.id]);
		}
	}
	return [...byAction].map(([action, usedBy]) => ({
		id: action,
		name: action,
		does: `Handles the outside action ${action}; no shared module does yet`,
		status: 'new',
		where: null,
		covers: [action],
		usedBy
	}));
}

/** Shared modules the factory needs: catalog matches by outside action, AI step and step name, then one new module per uncovered action. */
export function planSharedModules(spec: FactorySpec): FactorySharedModule[] {
	const handled = new Set<string>();
	const known = FACTORY_SHARED_CATALOG.map((entry) => fromCatalog(spec, entry, handled)).filter(
		(mod): mod is FactorySharedModule => mod !== null
	);
	return [...known, ...unhandled(spec, handled)].sort(
		(a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]
	);
}
