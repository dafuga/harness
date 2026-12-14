// @harness-uid u_aer3gdg2g2
import { posix } from 'node:path';
import {
	atomicSyntax,
	walkAtomicMarkup
} from '../../../templates/development-tooling/atomicSyntax.js';
import type { AuditFinding } from '../types';
import type { WireTarget, WireMarkupNode, WireReport } from './auditWireOnly.types';
import { dependencyLoads, wireImports } from './wireImports';
import { wireStyles } from './wireStyles';

const nativeMarkup = new Set([
	'RegularElement',
	'SvelteElement',
	'HtmlTag',
	'SvelteBody',
	'SvelteHead',
	'SvelteWindow',
	'SvelteDocument'
]);
const dynamicComponents = new Set(['SvelteComponent', 'SvelteSelf']);

/** Audit a part against the ready modules available from its target package. */
export function auditWireOnly(target: WireTarget): AuditFinding[] {
	const findings: AuditFinding[] = [];
	const report: WireReport = (rule, message) => {
		findings.push({ path: target.target, rule, message });
	};
	let syntax;
	try {
		syntax = atomicSyntax(target.source);
	} catch {
		report('wire-syntax', 'The wired part could not be parsed as Svelte.');
		return findings;
	}
	const { tree, directory } = syntax;
	const instance = wireImports(target, tree.instance);
	const module = wireImports(target, tree.module);
	for (const name of [...instance.rejected, ...module.rejected, ...dependencyLoads(tree.fragment)])
		report('wire-catalog-import', `Import only catalog components. Refused ${name}.`);
	const names = new Set([...instance.names, ...module.names]);
	const atoms = catalogAtoms(target, directory);
	walkAtomicMarkup(tree.fragment, (node) => auditMarkup(node, { atoms, names, report }));
	for (const style of wireStyles(tree.css))
		report('wire-style', `Use scoped layout and shared tokens. Refused ${style}.`);
	return findings;
}

function catalogAtoms(target: WireTarget, directory: string | undefined): ReadonlySet<string> {
	if (!directory) return new Set();
	const library = posix.join(posix.dirname(target.target), directory);
	return new Set(
		target.catalog.flatMap((unit) =>
			unit.atom && posix.dirname(unit.source) === library ? [unit.atom] : []
		)
	);
}

function auditMarkup(
	node: WireMarkupNode,
	context: {
		atoms: ReadonlySet<string>;
		names: ReadonlySet<string>;
		report: WireReport;
	}
) {
	const { atoms, names, report } = context;
	const name = typeof node.name === 'string' ? node.name : node.type;
	auditNativeMarkup(node.type, name, atoms, report);
	if (dynamicComponents.has(node.type) || (node.type === 'Component' && !names.has(name)))
		report('wire-catalog-component', `Component ${name} must be a static catalog import.`);
	if (Array.isArray(node.attributes) && node.attributes.some(rewritesStyle))
		report('wire-inline-style', 'Use scoped layout rules for wired parts.');
}

function auditNativeMarkup(
	type: string,
	name: string,
	atoms: ReadonlySet<string>,
	report: WireReport
) {
	if (type === 'RegularElement' && name.startsWith('hx-') && name !== 'hx-element') {
		if (!atoms.has(name))
			report('wire-catalog-atom', `Atom ${name} is absent from the catalog library.`);
	} else if (nativeMarkup.has(type)) {
		report('wire-native-element', `Use a catalog component or atom for ${name}.`);
	}
}

function rewritesStyle(attribute: { type: string; name?: string }): boolean {
	return (
		attribute.type === 'StyleDirective' ||
		attribute.type === 'SpreadAttribute' ||
		(attribute.type === 'Attribute' &&
			(attribute.name?.toLowerCase() === 'style' || attribute.name?.startsWith('--') === true))
	);
}
