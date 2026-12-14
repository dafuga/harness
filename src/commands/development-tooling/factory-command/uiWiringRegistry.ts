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
	if (kind === 'action') return found.inputs.length ? found.inputs : found.outputs;
	if (kind === 'route') return [...found.outputs, ...found.inputs];
	return found.outputs;
}

function projectReadPort(root: string, factory: string, step: string, portName: string) {
	const client = local(
		root,
		'packages/hub/src/components/projects-sessions/projectOperationsClient.ts'
	);
	if (factory === 'ReadProject' && step === 'read-project' && portName === 'project')
		return client.includes('return browserProjects(api).get(validatedId);');
	if (factory === 'ListProjects' && step === 'list-projects' && portName === 'projects')
		return client.includes('return browserProjects(api).list();');
	return false;
}
export function resolveOwner(
	root: string,
	row: { factory: string; step: string; port: string; kind: string }
) {
	const { factory, step, kind } = row;
	if (kind === 'route' && factory === 'route') {
		const path = step.startsWith('/') ? step : '/' + step.replace(/^\/+/, '');
		return { module: `route ${path}`, moduleSha256: null, definitionSha256: null };
	}
	if (kind === 'field' && factory === 'route' && step === 'route-param') {
		return { module: 'route-param', moduleSha256: null, definitionSha256: null };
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
	if (!stepPorts(kind, found).includes(row.port)) {
		if (
			kind !== 'field' ||
			!found.outputs.includes('request') ||
			!projectReadPort(root, factory, step, row.port)
		)
			throw Error();
	}
	const bytes = local(root, module);
	if (!hasEntry(bytes, step)) throw Error();
	return { module, definitionSha256: hash, moduleSha256: digest(bytes) };
}
