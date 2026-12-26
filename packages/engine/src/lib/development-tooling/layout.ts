import { existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Candidate, Intent, Part, View } from './contracts';
import { boundPorts } from './pageViews';
import { checkPorts } from './compose';
const words = (s: string) =>
	s
		.replace(/([a-z])([A-Z])/g, '$1 $2')
		.toLowerCase()
		.split(/[^a-z0-9]+/)
		.filter(Boolean);
const regions = ['header', 'feedback', 'body', 'footer'];
export function design(items: Candidate[], brief: Intent[], prefix: string) {
	const catalog: Record<string, Part> = {};
	const decisions: {
		role: string;
		action: string;
		options: string[];
		inputs: string[];
		slots: string[];
	}[] = [];
	function layout(nodes: Intent[]): View[] {
		const rank = (i: Intent) => regions.indexOf(i.region ?? 'body');
		return [...nodes]
			.sort((a, b) => rank(a) - rank(b))
			.flatMap(({ role, region, slots, ...node }) => {
				const inputs = [
						...Object.keys(node.props ?? {}),
						...boundPorts({ component: role, ...node }).flatMap((b) => [b.prop, b.event])
					],
					names = Object.keys(slots ?? {});
				const { action, options, related } = matchComponents(items, role, inputs, names);
				decisions.push({
					role,
					action,
					inputs,
					slots: names,
					options: (options.length ? options : related).map((c) => c.source)
				});
				if (action !== 'reuse') return [];
				const choice = options[0]!;
				const source = prefix + choice.source;
				if (Object.hasOwn(catalog, choice.name) && catalog[choice.name]!.source !== source)
					throw Error('Name collision');
				catalog[choice.name] = {
					source,
					props: choice.props,
					slots: choice.slots,
					required: choice.required
				};
				return [
					{
						component: choice.name,
						...node,
						slots: Object.fromEntries(Object.entries(slots ?? {}).map(([k, v]) => [k, layout(v)]))
					}
				];
			});
	}
	const views = layout(brief);
	return { catalog, decisions, views: decisions.every((d) => d.action === 'reuse') ? views : null };
}

// Resolve the layout before choosing page components. Creation is deferred until rendering succeeds.
export function resolveLayout<T extends { name: string; pattern: string }>(
	directory: string,
	defaults: T,
	validate: (raw: unknown) => T,
	pattern?: string
) {
	if (!/^[A-Za-z][A-Za-z0-9-]{0,60}$/.test(defaults.name)) throw Error('Invalid layout name');
	const path = resolve(directory, defaults.name.toLowerCase() + '.json');
	const exists = existsSync(path);
	const config = validate(exists ? JSON.parse(readFileSync(path, 'utf8')) : defaults);
	if (config.name.toLowerCase() !== defaults.name.toLowerCase()) throw Error('Wrong layout name');
	if (pattern && config.pattern !== pattern)
		throw Error('Layout already exists with a different pattern. Choose another name.');
	return {
		path,
		config,
		created: !exists,
		save() {
			if (exists) return;
			mkdirSync(directory, { recursive: true });
			writeFileSync(path, JSON.stringify(config, null, 2), { flag: 'wx' });
		}
	};
}

function matchComponents(items: Candidate[], role: string, inputs: string[], names: string[]) {
	const terms = words(role);
	if (!terms.length) throw Error('Missing design role');
	const namesOf = (c: Candidate) => [c.name, ...(c.aliases ?? [])].map(words);
	const related = items.filter((c) =>
		namesOf(c).some((name) => terms.every((t) => name.includes(t)))
	);
	const compatible = related.filter((c) => supports(c, inputs, names));
	const exact = compatible.filter((c) =>
		namesOf(c).some((name) => name.length === terms.length && terms.every((t) => name.includes(t)))
	);
	const options = exact.length ? exact : compatible;
	const action = options.length === 1 ? 'reuse' : related.length ? 'review' : 'propose';
	return { action, options, related };
}
function supports(c: Candidate, inputs: string[], names: string[]) {
	if (c.unsupported) return false;
	try {
		checkPorts(inputs, c.props, []);
		checkPorts(names, c.slots ?? [], []);
		checkPorts([...inputs, ...names], [...c.props, ...(c.slots ?? [])], c.required ?? []);
		return true;
	} catch {
		return false;
	}
}
