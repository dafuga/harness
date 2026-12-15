// @harness-uid u_kw7hf3onif

import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { z } from 'zod';
import { toKebabCase } from '../../../core/case';

const record = z.record(z.string(), z.unknown());
const httpMethods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);

export type DiscoveredEndpoint = { path: string; methods: string[] };

export function safeRead(file: string): string | undefined {
	try {
		const info = lstatSync(file);
		if (info.isSymbolicLink() || !info.isFile() || info.size > 2 * 1024 * 1024) return undefined;
		return readFileSync(file, 'utf8');
	} catch {
		return undefined;
	}
}

export function safeDirs(dir: string): string[] {
	try {
		return lstatSync(dir).isDirectory() ? readdirSync(dir).sort().slice(0, 128) : [];
	} catch {
		return [];
	}
}

function statementMethods(stmt: ts.Statement): string[] {
	const isExport =
		ts.canHaveModifiers(stmt) &&
		stmt.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
	if (!isExport) return [];
	if (ts.isFunctionDeclaration(stmt) && stmt.name && httpMethods.has(stmt.name.text))
		return [stmt.name.text];
	if (!ts.isVariableStatement(stmt)) return [];
	return stmt.declarationList.declarations
		.map((d) => (ts.isIdentifier(d.name) ? d.name.text : ''))
		.filter((name) => httpMethods.has(name));
}

function exportedMethods(source: string): string[] {
	const file = ts.createSourceFile('route.ts', source, ts.ScriptTarget.Latest, true);
	const found = new Set<string>();
	for (const stmt of file.statements) {
		for (const m of statementMethods(stmt)) found.add(m);
	}
	return [...found];
}

function walkRoutes(base: string, dir: string, out: DiscoveredEndpoint[], depth: number): void {
	if (depth > 6 || out.length >= 64) return;
	for (const entry of safeDirs(dir)) {
		const full = join(dir, entry);
		try {
			const info = lstatSync(full);
			if (info.isSymbolicLink()) continue;
			if (info.isDirectory()) {
				walkRoutes(base, full, out, depth + 1);
				continue;
			}
			if (!/^(\+server|route)\.(ts|js)$/.test(entry)) continue;
			const src = safeRead(full);
			if (!src) continue;
			const methods = exportedMethods(src);
			const route = ('/api/' + relative(base, dir).replaceAll('\\', '/')).replace(/\/$/, '');
			out.push({ path: route, methods: methods.length ? methods : ['GET'] });
		} catch {
			continue;
		}
	}
}

function parseEndpointMethods(parsed: Record<string, unknown>): string[] {
	if (Array.isArray(parsed.methods))
		return parsed.methods.filter((m): m is string => typeof m === 'string');
	if (typeof parsed.method === 'string') return [parsed.method.toUpperCase()];
	return ['GET'];
}

function parseInputEndpoints(raw: unknown, out: DiscoveredEndpoint[]): void {
	if (!Array.isArray(raw)) return;
	for (const item of raw.slice(0, 64)) {
		if (typeof item === 'string' && item.trim()) {
			out.push({ path: item.trim(), methods: ['GET', 'POST'] });
			continue;
		}
		const parsed = record.safeParse(item).data;
		if (typeof parsed?.path === 'string' && parsed.path.trim())
			out.push({ path: parsed.path.trim(), methods: parseEndpointMethods(parsed) });
	}
}

export function discoverEndpoints(
	root: string,
	input?: Record<string, unknown>
): DiscoveredEndpoint[] {
	const out: DiscoveredEndpoint[] = [];
	const apiRoots = [join(root, 'src/routes/api'), join(root, 'app/api')];
	for (const pkg of safeDirs(join(root, 'packages')))
		apiRoots.push(join(root, 'packages', pkg, 'src/routes/api'));
	for (const apiRoot of apiRoots) walkRoutes(apiRoot, apiRoot, out, 0);
	const scope = record.safeParse(input?.applicationScope).data;
	parseInputEndpoints(input?.endpoints ?? scope?.endpoints, out);
	return out;
}

export function endpointToFactoryStep(
	endpoint: DiscoveredEndpoint,
	kind: 'action' | 'field',
	portName: string
) {
	const parts = endpoint.path
		.replace(/^\/api\/?/, '')
		.split('/')
		.filter((p) => p && !p.startsWith('[') && !p.startsWith(':'));
	const domain = parts[0] ? parts[0].replace(/[^A-Za-z0-9]+/g, '') : 'App';
	const factory = domain.charAt(0).toUpperCase() + domain.slice(1) + 'Factory';
	let verb = 'submit';
	if (kind === 'field') verb = 'load';
	else if (endpoint.methods.includes('DELETE')) verb = 'delete';
	const resource = parts.slice(-1)[0] ? toKebabCase(parts.slice(-1)[0]) : 'data';
	return { factory, step: `${verb}-${resource}`, port: portName };
}

function optionalSource(root: string, path: string) {
	try {
		return readLocal(root, path);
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
	if (!/^[A-Za-z][\w-]{0,95}$/.test(target)) return rows;
	const path = 'packages/reports/src/built/components/' + target + '.svelte';
	const source = optionalSource(root, path);
	const script = source.match(/<script\b[^>]*>([\s\S]*?)<\/script>/)?.[1] ?? '';
	for (const node of ts.createSourceFile(path, script, ts.ScriptTarget.Latest).statements) {
		if (ts.isFunctionDeclaration(node) && node.name && node.body && node.parameters.length === 0)
			rows.push({ kind: 'live-action', name: node.name.text, path });
	}
	return rows;
}

export function readLocal(root: string, path: string) {
	let current = root;
	for (const part of path.split('/')) {
		current = join(current, part);
		const info = lstatSync(current);
		if (info.isSymbolicLink() || info.size > 4 * 1024 * 1024) throw Error('Untrusted factory file');
	}
	if (!lstatSync(current).isFile()) throw Error('Expected regular factory file');
	return readFileSync(current, 'utf8');
}
