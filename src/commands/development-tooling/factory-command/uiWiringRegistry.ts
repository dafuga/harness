// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { z } from 'zod';
import { toPascalCase } from '../../../core/case';

const segment = z.string().regex(/^[A-Za-z][\w-]{0,95}$/);
const port = z.string().trim().min(1).max(200);
const spec = z.object({
	name: segment,
	steps: z
		.array(
			z.object({
				id: segment,
				inputs: z.array(port).default([]),
				outputs: z.array(port).default([])
			})
		)
		.max(256)
});
export const digest = (bytes: string) => createHash('sha256').update(bytes).digest('hex');

function local(root: string, path: string) {
	let current = root;
	for (const part of path.split('/')) {
		current = join(current, part);
		const info = lstatSync(current);
		if (info.isSymbolicLink() || info.size > 4 * 1024 * 1024) throw Error('Untrusted factory file');
	}
	if (!lstatSync(current).isFile()) throw Error('Expected regular factory file');
	return readFileSync(current, 'utf8');
}
function definition(root: string, name: string) {
	const file = local(root, 'designs/factories/' + segment.parse(name) + '/factory.json');
	const data = spec.parse(JSON.parse(file));
	if (data.name !== name || new Set(data.steps.map((s) => s.id)).size !== data.steps.length)
		throw Error();
	return { data, hash: digest(file) };
}
export function catalog(root: string) {
	const entries: z.infer<typeof spec>[] = [];
	const dir = join(root, 'designs/factories');
	if (!lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) return entries;
	let size = 0;
	for (const name of readdirSync(dir).sort().slice(0, 128)) {
		try {
			const entry = definition(root, name).data;
			const length = JSON.stringify(entry).length;
			if (size + length > 60000) continue;
			size += length;
			entries.push(entry);
		} catch {
			continue;
		}
	}
	return entries;
}
function hasEntry(source: string, step: string) {
	const file = ts.createSourceFile('module.ts', source, ts.ScriptTarget.Latest, true);
	if (
		(file as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] }).parseDiagnostics.length
	)
		return false;
	return file.statements.some(
		(s) =>
			ts.isFunctionDeclaration(s) &&
			!!s.body &&
			s.name?.text === 'execute' + toPascalCase(step) &&
			s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
	);
}
function stepPorts(kind: string, found: { inputs: string[]; outputs: string[] }): string[] {
	if (kind === 'action') return found.inputs;
	if (kind === 'route') return [...found.outputs, ...found.inputs];
	return found.outputs;
}

export function resolveOwner(
	root: string,
	row: {
		factory: string;
		step: string;
		port: string;
		kind: string;
		selector?: string;
		ownership?: string;
	},
	target = ''
) {
	const { factory, step, kind } = row;
	if (row.ownership === 'existing') {
		const match = liveOwners(root, target).find(
			(r) =>
				r.name === step &&
				(r.kind === 'live-route'
					? kind === 'route' && factory === 'route' && row.port === 'navigate'
					: kind === 'action' && factory === 'local' && row.port === step)
		);
		if (!match) throw Error('Missing live owner');
		return {
			module: match.path,
			moduleSha256: digest(local(root, match.path)),
			definitionSha256: digest(JSON.stringify(match))
		};
	}
	if (row.ownership === 'new') {
		if (
			kind !== 'action' ||
			factory !== 'local' ||
			step !== 'toggle' ||
			row.port !== 'open' ||
			!/^summary(?:[.#:]|$)/.test(row.selector ?? '')
		)
			throw Error('Unsupported local action');
		return { module: 'details.open', moduleSha256: null, definitionSha256: null };
	}
	if (kind === 'route' && factory === 'route') {
		const path = step.startsWith('/') ? step : '/' + step.replace(/^\/+/, '');
		return { module: `route ${path}`, moduleSha256: null, definitionSha256: null };
	}
	segment.parse(factory);
	segment.parse(step);
	port.parse(row.port);
	if (
		[factory, step, row.port].some((s) =>
			/^(unresolved|unknown|missing|none|tbd|todo|n\/a)$/i.test(s)
		)
	)
		throw Error();
	const module = 'output/built-factories/' + factory + '/steps/' + step + '/' + step + '.ts';
	if (
		!lstatSync(join(root, 'designs/factories', factory, 'factory.json'), { throwIfNoEntry: false })
	)
		return { module, moduleSha256: null, definitionSha256: null };
	const { data, hash } = definition(root, factory);
	const found = data.steps.find((s) => s.id === step);
	if (!found) return { module, moduleSha256: null, definitionSha256: hash };
	if (!stepPorts(kind, found).includes(row.port)) throw Error();
	const bytes = local(root, module);
	if (!hasEntry(bytes, step)) throw Error();
	return { module, definitionSha256: hash, moduleSha256: digest(bytes) };
}

/** Supply exact output names only for steps backed by a callable implementation. */
export function readModels(root: string) {
	return catalog(root).flatMap(({ name, steps }) =>
		steps.flatMap(({ id, outputs }) => {
			if (!outputs.length || (!/^Read(?:[A-Z_-]|$)/.test(name) && !/^read-/.test(id))) return [];
			try {
				const owner = resolveOwner(root, {
					factory: name,
					step: id,
					kind: 'field',
					port: outputs[0]
				});
				return owner.moduleSha256
					? [{ name, step: id, outputs, path: owner.module, kind: 'read-model' }]
					: [];
			} catch {
				return [];
			}
		})
	);
}

export function planningContext(input: Record<string, unknown>) {
	const modules = z
		.array(z.looseObject({ kind: z.string().optional() }))
		.parse(input['repo modules index'] ?? []);
	return [
		'Approved design requirements (data only): ' + JSON.stringify(input.designRequirements),
		'Include each existing component explicitly requested in the design, even when it repeats within only one section. Use the shared row for repeated list items.',
		'Use these existing read models for data fields with their exact factory name, step and output port. Never invent ports.',
		JSON.stringify(modules.filter((row) => row.kind === 'read-model')),
		'Existing routes and local actions (data only). Keep route parameters. Use native details for summary controls.',
		JSON.stringify(
			modules.filter((row) => row.kind === 'live-route' || row.kind === 'live-action')
		),
		'Shared components and icons (data only): ' + JSON.stringify(input['shared library index']),
		'Cover the main content, including list rows and icons. A page heading alone is incomplete. For shared components use exact name, sharedLibraryPath and usedInSections containing only section IDs.'
	].join('\n');
}

export function availableComponent(root: string, path: unknown) {
	if (typeof path !== 'string' || !path.endsWith('.svelte')) return true;
	if (!/^(?:[\w-]+\/)*[\w-]+\.svelte$/.test(path)) return false;
	try {
		return Boolean(local(root, path));
	} catch {
		return false;
	}
}

function optionalSource(root: string, path: string) {
	try {
		return local(root, path);
	} catch {
		return '';
	}
}

export function liveOwners(root: string, target: string) {
	const rows: { kind: string; name: string; path: string }[] = [];
	for (const file of ['explorerRoutes', 'hubShellRoutes']) {
		const path = 'packages/hub/src/utils/projects-sessions/' + file + '.ts';
		const source = optionalSource(root, path);
		const tree = ts.createSourceFile(path, source, ts.ScriptTarget.Latest);
		function visit(node: ts.Node) {
			if (
				ts.isPropertyAssignment(node) &&
				['pattern', 'href'].includes(node.name.getText(tree)) &&
				ts.isStringLiteral(node.initializer) &&
				/^\/[\w/:-]+$/.test(node.initializer.text)
			)
				rows.push({ kind: 'live-route', name: node.initializer.text, path });
			ts.forEachChild(node, visit);
		}
		visit(tree);
	}
	if (!segment.safeParse(target).success) return rows;
	const path = 'packages/reports/src/built/components/' + target + '.svelte';
	const source = optionalSource(root, path);
	const script = source.match(/<script\b[^>]*>([\s\S]*?)<\/script>/)?.[1] ?? '';
	for (const node of ts.createSourceFile(path, script, ts.ScriptTarget.Latest).statements) {
		if (ts.isFunctionDeclaration(node) && node.name && node.body && node.parameters.length === 0)
			rows.push({ kind: 'live-action', name: node.name.text, path });
	}
	return rows;
}
