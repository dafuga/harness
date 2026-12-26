import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { wiring } from '../uiWiringPlan';
import { toCamelCase } from '../../../../core/case';
import type { DiscoveredFactory } from '../uiWiringDiscovery';
import type { PrototypeBundle } from '../../../planning-collaboration/design-command/prototypeSchema';
import type { PrototypeWiringRequest } from './prototypeUiWiring.types';

export function bundlePageInventory(
	bundle: PrototypeBundle,
	pageName: string
): Record<string, unknown>[] {
	const page = bundle.design.pages.find(
		(p) => p.id.charAt(0).toUpperCase() + p.id.slice(1) + 'Page' === pageName
	);
	if (!page) return [];
	const rows: Record<string, unknown>[] = [
		{
			tag: 'p',
			selector: `[data-part="${pageName}"] .summary`,
			field: page.subtitle || page.title,
			label: page.subtitle || page.title
		}
	];
	page.sections.forEach((section, index) => {
		const itemFields = section.records.length ? ['title', 'project', 'meta', 'detail'] : [];
		rows.push({
			tag: 'div',
			selector: `[data-part="${pageName}"] .section-${index}`,
			field: section.title,
			label: section.title,
			...(itemFields.length ? { list: { itemFields } } : {})
		});
		const action = section.records.find((r) => r.action)?.action;
		if (action)
			rows.push({
				tag: 'button',
				selector: `[data-part="${pageName}"] .section-${index} button`,
				action,
				label: action
			});
	});
	return rows;
}

export function factoryDerivedInventory(pageName: string, specs: readonly DiscoveredFactory[]) {
	const primary = specs.find((fac) => fac.steps.some((step) => step.built));
	if (!primary) return [];
	const rows: Record<string, unknown>[] = [];
	const seen = new Set<string>();
	for (const step of primary.steps.filter((s) => s.built)) {
		for (const port of step.outputs) {
			if (seen.has(port)) continue;
			seen.add(port);
			rows.push({
				tag: 'div',
				selector: `[data-part="${pageName}"] [data-field="${toCamelCase(port)}"]`,
				field: port,
				label: port.replace(/-/g, ' ')
			});
		}
	}
	const entry = primary.steps.find((step) => step.built && step.inputs.length > 0);
	if (entry) {
		const port = entry.inputs[0];
		rows.push({
			tag: 'button',
			selector: `[data-part="${pageName}"] [data-action="${toCamelCase(port)}"]`,
			action: port,
			label: port.replace(/-/g, ' ')
		});
	}
	return rows;
}

export function resolveRawInventory(
	req: PrototypeWiringRequest,
	specs: readonly DiscoveredFactory[]
) {
	if (req.inventory) return req.inventory;
	if (req.source?.kind === 'bundle' && req.source.bundle)
		return bundlePageInventory(req.source.bundle, req.pageName);
	return factoryDerivedInventory(req.pageName, specs);
}

function singlePart(parts: unknown) {
	if (!Array.isArray(parts) || parts.length !== 1) return undefined;
	const [row] = parts;
	return typeof row === 'string' ? row : (row?.part ?? row?.componentName ?? row?.name);
}

export function prototypeWiringPath(
	input: Record<string, unknown>,
	approved?: { uiWiring?: unknown }
) {
	if (input.wiringPath || approved?.uiWiring !== undefined) return input.wiringPath;
	const part = singlePart(input['prepared-targets'] ?? input.parts);
	if (
		typeof input.planPath !== 'string' ||
		typeof part !== 'string' ||
		!/^[A-Za-z][\w-]{0,95}$/.test(part)
	)
		return undefined;
	return input.planPath.replace(/plan\.json$/, part + '/ui-wiring.json');
}

// Rebind the approved page's controls when only the layout or factory versions change.
export function storedInventory(dir: string, page: string) {
	const path = join(dir, page, 'ui-wiring.json');
	if (!existsSync(path)) return undefined;
	const plan = wiring.parse(JSON.parse(readFileSync(path, 'utf8')));
	return plan.inventory.map(({ kind, label, selector, list }) => {
		const row = { label, selector, list };
		if (kind === 'field') return { ...row, field: label };
		if (kind === 'action') return { ...row, action: label };
		const route = plan.bindings.find((b) => b.kind === 'route' && b.selector === selector)?.route;
		return { ...row, tag: 'a', route };
	});
}
