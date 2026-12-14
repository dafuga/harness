import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';

const FORBIDDEN_LINKED_IMPORT = /built-factories\/[A-Za-z0-9]+Linked\b/;
const SVELTE_VIRTUAL_PREFIXES = ['$env/', '$app/', '$service-worker'];

function walkFiles(dir: string, predicate: (path: string) => boolean): string[] {
	if (!existsSync(dir)) return [];
	const out: string[] = [];
	for (const entry of readdirSync(dir)) {
		const full = join(dir, entry);
		const stat = statSync(full);
		if (stat.isDirectory()) out.push(...walkFiles(full, predicate));
		else if (predicate(full)) out.push(full);
	}
	return out;
}

/** Extracts static imports, multi-line re-exports, dynamic import(), import() types, and non-literal dynamic imports via TS AST. */
export function extractModuleRefs(filePath: string, source: string): { specifiers: string[]; dynamicImports: string[] } {
	const sf = ts.createSourceFile(filePath, source, ts.ScriptTarget.ES2022, true);
	const specifiers: string[] = [];
	const dynamicImports: string[] = [];
	const visit = (node: ts.Node) => {
		if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
			specifiers.push(node.moduleSpecifier.text);
		} else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
			const arg = node.arguments[0];
			if (arg && (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg))) {
				specifiers.push(arg.text);
			} else {
				dynamicImports.push(node.getText(sf));
			}
		} else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) {
			specifiers.push(node.argument.literal.text);
		}
		ts.forEachChild(node, visit);
	};
	visit(sf);
	return { specifiers, dynamicImports };
}

/** Reads real SvelteKit kit.alias from packages/hub/svelte.config.js plus $lib and workspace packages. */
export function loadRealAliasMap(repoRoot: string): Map<string, string> {
	const aliases = new Map<string, string>();
	const hubRoot = join(repoRoot, 'packages/hub');
	if (existsSync(join(hubRoot, 'src/lib'))) aliases.set('$lib', join(hubRoot, 'src/lib'));
	const svelteConfig = join(hubRoot, 'svelte.config.js');
	if (existsSync(svelteConfig)) {
		const sf = ts.createSourceFile(svelteConfig, readFileSync(svelteConfig, 'utf8'), ts.ScriptTarget.ES2022, true);
		const visit = (node: ts.Node) => {
			if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name) && node.name.text === 'alias' && ts.isObjectLiteralExpression(node.initializer)) {
				for (const prop of node.initializer.properties) {
					if (ts.isPropertyAssignment(prop) && ts.isStringLiteral(prop.initializer)) {
						const key = ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name) ? prop.name.text : '';
						if (key) aliases.set(key, resolve(hubRoot, prop.initializer.text));
					}
				}
			}
			ts.forEachChild(node, visit);
		};
		visit(sf);
	}
	const packagesDir = join(repoRoot, 'packages');
	if (existsSync(packagesDir)) {
		for (const entry of readdirSync(packagesDir)) {
			const pkgJson = join(packagesDir, entry, 'package.json');
			if (!existsSync(pkgJson)) continue;
			const pkg = JSON.parse(readFileSync(pkgJson, 'utf8')) as { name?: string };
			const srcIndex = join(packagesDir, entry, 'src/index.ts');
			if (pkg.name && existsSync(srcIndex)) aliases.set(pkg.name, srcIndex);
		}
	}
	return aliases;
}

function resolveFileCandidate(base: string): string | null {
	const candidates = [base, `${base}.ts`, `${base}.mts`, `${base}.js`, join(base, 'index.ts'), join(base, 'index.js')];
	if (base.endsWith('.js')) candidates.push(`${base.slice(0, -3)}.ts`);
	for (const candidate of candidates) {
		if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
	}
	return null;
}

function resolveSpecifier(
	fromFile: string,
	specifier: string,
	aliases: Map<string, string>
): { file: string | null; unresolvedAlias?: string } {
	if (specifier.startsWith('.')) return { file: resolveFileCandidate(resolve(dirname(fromFile), specifier)) };
	if (specifier === '$types' || SVELTE_VIRTUAL_PREFIXES.some((p) => specifier.startsWith(p))) {
		return { file: null };
	}
	for (const [alias, target] of aliases.entries()) {
		if (specifier === alias) {
			const file = resolveFileCandidate(target);
			return file ? { file } : { file: null, unresolvedAlias: specifier };
		}
		if (specifier.startsWith(`${alias}/`)) {
			const file = resolveFileCandidate(join(target, specifier.slice(alias.length + 1)));
			return file ? { file } : { file: null, unresolvedAlias: specifier };
		}
	}
	if (specifier.startsWith('$')) return { file: null, unresolvedAlias: specifier };
	return { file: null };
}

/** Walks server/Relay entrypoints via TS AST + real aliases; flags *Linked reachability or unresolvable $ aliases. */
export function findServerLinkedReachability(repoRoot: string): string[] {
	const aliases = loadRealAliasMap(repoRoot);
	const entrypoints = [
		...walkFiles(join(repoRoot, 'packages/hub/src/routes'), (p) => /\+(?:server|page\.server|layout\.server)\.ts$/.test(p)),
		...walkFiles(join(repoRoot, 'packages/hub/src'), (p) => /hooks(\.server)?\.ts$/.test(p)),
		...walkFiles(join(repoRoot, 'packages/relay/src'), (p) => p.endsWith('.ts'))
	];
	const offenders: string[] = [];
	const seen = new Set<string>();
	const visit = (file: string, chain: string[]) => {
		if (seen.has(file)) return;
		seen.add(file);
		const source = readFileSync(file, 'utf8');
		const { specifiers, dynamicImports } = extractModuleRefs(file, source);
		for (const expr of dynamicImports) {
			offenders.push(`non-literal-dynamic-import ${expr} in ${file}`);
		}
		for (const spec of specifiers) {
			if (FORBIDDEN_LINKED_IMPORT.test(spec)) {
				offenders.push(`${chain.join(' -> ')} -> ${spec}`);
				continue;
			}
			const resolved = resolveSpecifier(file, spec, aliases);
			if (resolved.unresolvedAlias) {
				offenders.push(`unresolved-alias ${resolved.unresolvedAlias} in ${file}`);
			} else if (resolved.file) {
				visit(resolved.file, [...chain, resolved.file]);
			}
		}
	};
	for (const entry of entrypoints) visit(entry, [entry]);
	return offenders;
}

export function findDesignBoundaryViolations(factoriesDir: string): string[] {
	const violations: string[] = [];
	for (const name of readdirSync(factoriesDir).filter((n) => n.endsWith('Linked'))) {
		const raw = readFileSync(join(factoriesDir, name, 'factory.json'), 'utf8');
		const parsed = JSON.parse(raw) as { steps?: Array<{ id?: string; placement?: string }> };
		for (const step of parsed.steps ?? []) {
			if (step.placement !== 'host:mac') {
				violations.push(`${name}.${step.id}: placement must be "host:mac", got "${step.placement}"`);
			}
		}
		if (!/NEVER see plaintext/i.test(raw)) violations.push(`${name}: missing zero-plaintext server rule`);
		if (!/full hidden-item guard/i.test(raw) || !/total is counted after it/i.test(raw) || !/same reply as an unknown/i.test(raw)) {
			violations.push(`${name}: missing full hidden-item guard rule (post-guard total + hidden-as-unknown reply)`);
		}
	}
	return violations;
}

export function findPlaintextLeaks(httpPayloads: string[], secrets: string[]): string[] {
	const combined = httpPayloads.join('\n');
	return secrets.filter((secret) => combined.includes(secret));
}
