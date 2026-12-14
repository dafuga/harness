// @harness-uid u_kw7hf3onif
import { toKebabCase } from '../../../core/case';
import { resolveStepApiRequest } from './uiWiringApi';
import { discoverCatalog } from './uiWiringDiscovery';
import { feedbackWidgetStates, isFeedbackWidgetTarget } from './uiWiringFeedbackStates';
import { collectComponents, STATE_TEMPLATES, toSveltePath } from './uiWiringGuard';
import { inventoryItems, planningInventory, rebindComponentPath } from './uiWiringInventory';
import { uiStates } from './uiWiringPlan';
import { fallbackOwner, matchEndpoint, matchFactory, SHELL_TYPED_OWNERS } from './uiWiringProposeMatch';
import { assignComponent, matchDeclaredProp, tokens, uniqueProp } from './uiWiringProposeProps';
import { componentPropTypes, matchTypedEndpoint, typedCatalogue } from './uiWiringTypedBind';

export { semanticPropBase } from './uiWiringProposeProps';

const DIRECT_API_FACTORIES_RE =
	/^(?:ReadPartsOverview|ReadPartsList|ReadPartDetail|ReadSession|ReadDevices|ReadComputers|ReadQuota|ReadOverviewStatus|SignOut)$/;

function proposeStates(target: string, kind: 'page' | 'component') {
	const subject = `${target || 'UI'} ${kind}`;
	return uiStates.map((name) => {
		const [when, shows] = STATE_TEMPLATES[name];
		return { name, when: when.replace('%s', subject), shows };
	});
}

export function proposeUiWiring(root: string, input: Record<string, unknown>) {
	const target = String(input['validated target name'] ?? input['target name'] ?? input.name ?? 'UI');
	const kind: 'page' | 'component' = input.kind === 'component' ? 'component' : 'page';
	const explicit = typeof input.componentPath === 'string' ? input.componentPath : '';
	const defaultComp = toSveltePath(explicit || target, kind);
	const candidates = kind === 'page' ? collectComponents(input) : [];
	const discovered = discoverCatalog(root, input);
	const typed = typedCatalogue(root);
	const usedProps = new Set<string>();
	const bindings = inventoryItems(planningInventory(input)).map((item) => {
		const rawComponent = assignComponent(item, defaultComp, candidates, kind);
		const component = rebindComponentPath(root, rawComponent, true) ?? rawComponent;
		const declared = item.kind === 'route' ? null : componentPropTypes(root, component);
		const matchedProp =
			item.kind === 'route'
				? undefined
				: matchDeclaredProp(declared, usedProps, component, item.label || item.selector, item.kind);
		const prop = matchedProp
			? (usedProps.add(component + ' ' + matchedProp), matchedProp)
			: uniqueProp(usedProps, component, item.label || item.selector, item.kind);
		const compName = component.split('/').at(-1)?.replace(/\.svelte$/, '') ?? '';
		if (item.kind === 'route') {
			const route = item.route ?? '/' + toKebabCase(item.label || prop);
			return { ...item, component, prop, factory: 'route', step: route, port: 'navigate', apiRequest: 'local only' };
		}
		const elementText = `${item.label} ${item.selector} ${prop}`;
		const own = new Set(tokens(`${item.label} ${item.selector}`));
		const ctx = new Set([...own, ...tokens(`${compName} ${target}`)]);
		const shellTyped =
			typed && !('error' in typed) && compName === 'HubPagesShell'
				? SHELL_TYPED_OWNERS[`${item.kind} ${prop}`]
				: undefined;
		const factoryOwner = shellTyped ?? matchFactory(discovered.factories, own, ctx, { kind: item.kind, elementText, target });
		let owner =
			factoryOwner ??
			(typed ? undefined : matchEndpoint(discovered.endpoints, own, { kind: item.kind, prop, elementText, target })) ??
			(typed && /^(?:Hub|Project)/.test(target)
				? { factory: 'unresolved', step: 'unresolved', port: 'unresolved' }
				: fallbackOwner(target, item.kind, prop));
		let apiRequest: string;
		if ((typed && 'error' in typed) || owner.factory === 'unresolved') {
			owner = { factory: 'unresolved', step: 'unresolved', port: 'unresolved' };
			apiRequest = 'unresolved';
		} else if (DIRECT_API_FACTORIES_RE.test(owner.factory)) {
			apiRequest = resolveStepApiRequest(
				{ kind: item.kind, label: item.label, component, factory: owner.factory, step: owner.step },
				discovered
			);
		} else if (typed) {
			const hit = matchTypedEndpoint(typed.catalogue, item.kind, [owner.port, prop]);
			if (hit === 'ambiguous') {
				owner = { factory: 'unresolved', step: 'unresolved', port: 'unresolved' };
				apiRequest = 'unresolved';
			} else apiRequest = hit ? `${hit.method} ${hit.path}` : 'local only';
		} else {
			apiRequest = resolveStepApiRequest(
				{ kind: item.kind, label: item.label, component, factory: owner.factory, step: owner.step },
				discovered
			);
		}
		return { ...item, component, prop, ...owner, apiRequest };
	});
	return { bindings, states: isFeedbackWidgetTarget(target) ? feedbackWidgetStates() : proposeStates(target, kind) };
}
