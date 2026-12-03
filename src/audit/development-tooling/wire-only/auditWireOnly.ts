import { posix } from 'node:path';
import {
	atomicSyntax,
	walkAtomicMarkup
} from '../../../templates/development-tooling/atomicSyntax.js';
import type { AuditFinding } from '../types';
import type { WireTarget } from './auditWireOnly.types';
import { templateLoads, wireImports } from './wireImports';
import { wireStyles } from './wireStyles';

/** Audit a part against the ready modules available from its target package. */
export function auditWireOnly(target: WireTarget): AuditFinding[] {
	const findings: AuditFinding[] = [];
	const report = (rule: string, message: string) =>
		findings.push({ path: target.target, rule, message });
	let syntax;
	try {
		syntax = atomicSyntax(target.source);
	} catch {
		report('wire-syntax', 'The wired part could not be parsed as Svelte.');
		return findings;
	}
	const { tree, directory } = syntax;
	const instance = wireImports(target, tree.instance ?? undefined);
	const module = wireImports(target, tree.module ?? undefined);
	for (const name of [...instance.rejected, ...module.rejected, ...templateLoads(tree.fragment)])
		report('wire-catalog-import', `Import only catalog components. Refused ${name}.`);
	const atoms = new Set(
		target.catalog
			.filter(
				(unit) =>
					directory &&
					posix.dirname(unit.source) === posix.join(posix.dirname(target.target), directory)
			)
			.map((unit) => unit.atom)
	);
	walkAtomicMarkup(tree.fragment, (node) => {
		const name = node.name ?? node.type;
		if (node.type === 'RegularElement' && name.startsWith('hx-') && name !== 'hx-element') {
			if (!atoms.has(name))
				report('wire-catalog-atom', `Atom ${name} is absent from the catalog library.`);
		} else if (
			[
				'RegularElement',
				'SvelteElement',
				'HtmlTag',
				'SvelteBody',
				'SvelteHead',
				'SvelteWindow',
				'SvelteDocument'
			].includes(node.type)
		) {
			report('wire-native-element', `Use a catalog component or atom for ${name}.`);
		}
		if (
			['SvelteComponent', 'SvelteSelf'].includes(node.type) ||
			(node.type === 'Component' && !instance.names.has(name) && !module.names.has(name))
		)
			report('wire-catalog-component', `Component ${name} must be a static catalog import.`);
		if (
			'attributes' in node &&
			Array.isArray(node.attributes) &&
			node.attributes.some(rewritesStyle)
		)
			report('wire-inline-style', 'Use scoped layout rules for wired parts.');
	});
	for (const style of wireStyles(tree.css))
		report('wire-style', `Use scoped layout and shared tokens. Refused ${style}.`);
	return findings;
}

function rewritesStyle(attribute: { type: string; name?: string }): boolean {
	return (
		attribute.type === 'StyleDirective' ||
		attribute.type === 'SpreadAttribute' ||
		(attribute.type === 'Attribute' &&
			(attribute.name?.toLowerCase() === 'style' || attribute.name?.startsWith('--') === true))
	);
}
