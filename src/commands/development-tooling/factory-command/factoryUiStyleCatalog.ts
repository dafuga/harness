import { execFileSync, type ExecFileSyncOptions } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, isAbsolute, join } from 'node:path';
import ts from 'typescript';

const stylesheet = 'packages/reports/src/lib/styles/app-tokens.css';
const config = 'packages/reports/src/configs/shared-primitives/appStyleTokensConfig.ts';

function requireCatalog(condition: unknown): asserts condition {
	if (!condition) throw new Error('Invalid factory UI style catalog');
}

function catalogGit(root: string) {
	const flags = ['--no-lazy-fetch', '--no-replace-objects', '--git-dir=.git'];
	const options = {
		cwd: root,
		env: {
			PATH: process.env.PATH,
			GIT_CONFIG_NOSYSTEM: '1',
			GIT_CONFIG_GLOBAL: '/dev/null',
			GIT_ALLOW_PROTOCOL: ''
		},
		stdio: ['ignore', 'pipe', 'ignore'],
		maxBuffer: 256 * 1024
	} satisfies ExecFileSyncOptions;
	// Probe once per read. Never retry a repository error with another executable.
	for (const directory of new Set(process.env.PATH?.split(delimiter))) {
		if (!isAbsolute(directory)) continue;
		const executable = join(directory, 'git');
		if (!existsSync(executable)) continue;
		try {
			const version = execFileSync(executable, [...flags, '--version'], options);
			if (!version.toString().startsWith('git version ')) continue;
		} catch {
			continue;
		}
		return (...args: string[]) => {
			const bytes = execFileSync(executable, [...flags, ...args], options);
			return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
		};
	}
	throw new Error('Factory UI style catalog requires Git with --no-lazy-fetch support');
}

function regularBlob(git: ReturnType<typeof catalogGit>, commit: string, path: string) {
	const entry = git('ls-tree', '-z', commit, '--', path);
	const match = /^100(?:644|755) blob ([a-f0-9]+)\t/.exec(entry);
	requireCatalog(match && entry === match[0] + path + '\0');
	const contents = git('cat-file', 'blob', match[1]);
	requireCatalog(contents.trim() && !contents.includes('\0'));
	return contents;
}

function staticProperties(object: ts.ObjectLiteralExpression) {
	const properties = new Map<string, ts.Expression>();
	for (const member of object.properties) {
		if (ts.isShorthandPropertyAssignment(member) && member.getText() === 'groupPrefixes') {
			requireCatalog(!properties.has('groupPrefixes'));
			properties.set('groupPrefixes', member.name);
			continue;
		}
		requireCatalog(ts.isPropertyAssignment(member));
		requireCatalog(ts.isIdentifier(member.name) || ts.isStringLiteral(member.name));
		const name = member.name.text;
		requireCatalog(name !== '__proto__' && !properties.has(name));
		checkStaticValue(member.initializer);
		properties.set(name, member.initializer);
	}
	return properties;
}

function checkStaticValue(expression: ts.Expression) {
	if (ts.isStringLiteral(expression) || ts.isRegularExpressionLiteral(expression)) return;
	if (ts.isArrayLiteralExpression(expression)) {
		expression.elements.forEach(checkStaticValue);
		return;
	}
	if (ts.isObjectLiteralExpression(expression)) {
		staticProperties(expression);
		return;
	}
	requireCatalog(
		expression.getText() === 'Object.keys(groupPrefixes) as (keyof typeof groupPrefixes)[]'
	);
}

function configObject(statement: ts.Statement, name: string) {
	requireCatalog(ts.isVariableStatement(statement));
	const exported = statement.modifiers?.some(
		(modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword
	);
	requireCatalog(Boolean(exported) === (name === 'appStyleTokensConfig'));
	const list = statement.declarationList;
	requireCatalog(list.flags & ts.NodeFlags.Const && list.declarations.length === 1);
	const declaration = list.declarations[0];
	requireCatalog(declaration.name.getText() === name);
	const initial = declaration.initializer;
	requireCatalog(initial && ts.isAsExpression(initial) && initial.type.getText() === 'const');
	requireCatalog(ts.isObjectLiteralExpression(initial.expression));
	return staticProperties(initial.expression);
}

// Read literal metadata only. No module resolution, evaluation or user-supplied regex execution.
function validateConfig(source: string) {
	const file = ts.createSourceFile(config, source, ts.ScriptTarget.Latest, true);
	requireCatalog(
		'parseDiagnostics' in file &&
			Array.isArray(file.parseDiagnostics) &&
			!file.parseDiagnostics.length
	);
	requireCatalog(file.statements.length === 2);
	const groups = configObject(file.statements[0], 'groupPrefixes');
	const settings = configObject(file.statements[1], 'appStyleTokensConfig');
	requireCatalog(groups.get('Responsive breakpoints')?.getText() === '/^--hx-breakpoint-/');
	requireCatalog(settings.get('groupPrefixes')?.getText() === 'groupPrefixes');
	const path = settings.get('tokenFile');
	requireCatalog(path && ts.isStringLiteral(path) && path.text === stylesheet);
}

const functions = new Set([
	'blur',
	'brightness',
	'calc',
	'clamp',
	'color-mix',
	'max',
	'min',
	'opacity',
	'rgba',
	'var'
]);

function checkValue(value: string) {
	requireCatalog(value && !/[^\w\s#.,%()+/'-]/.test(value));
	const plain = value.replace(/'[\w -]+'/g, 'text');
	requireCatalog(!plain.includes("'") && !plain.includes('//'));
	requireCatalog(!/\(\s*\)|\bvar\((?!\s*--[\w-]+\s*\))/.test(plain));
	let depth = 0;
	for (const [token] of plain.matchAll(/[\w-]*\(|\)/g)) {
		if (token === ')') requireCatalog(--depth >= 0);
		else {
			requireCatalog(functions.has(token.slice(0, -1)));
			depth++;
		}
	}
	requireCatalog(depth === 0);
}

function parseCatalog(css: string) {
	// Reject unsupported strings before comments can change declaration boundaries.
	const source = css.replace(/\/\*[\s\S]*?(?:\*\/|$)|'[\w -]+'|['"\\]/g, (part) => {
		if (part.length > 1 && part.startsWith("'")) return part;
		requireCatalog(part.startsWith('/*') && part.endsWith('*/') && part.length >= 4);
		return ' ';
	});
	const rule = /^\s*:root\s*\{([^{}]*)\}\s*$/.exec(source);
	requireCatalog(rule);
	const names = new Set<string>();
	const widths = new Set<number>();
	const declarations = rule[1].trim().replace(/;$/, '').split(';');
	for (const declaration of declarations) {
		const match = /^\s*(--[\w-]+)\s*:([\s\S]*)$/.exec(declaration);
		requireCatalog(match);
		const name = match[1];
		const value = match[2].trim();
		checkValue(value);
		if (!name.startsWith('--hx-')) continue;
		requireCatalog(/^--hx-[\w-]+$/.test(name) && !names.has(name));
		names.add(name);
		if (name.startsWith('--hx-breakpoint-')) {
			requireCatalog(name !== '--hx-breakpoint-' && /^[1-9]\d*px$/.test(value));
			const width = Number(value.slice(0, -2));
			requireCatalog(Number.isSafeInteger(width));
			widths.add(width);
		}
	}
	requireCatalog(names.size && widths.size);
	return { tokens: [...names].sort(), breakpoints: [...widths].sort((a, b) => a - b) };
}

export function readUiStyleCatalog(root: string, commit: string) {
	const git = catalogGit(root);
	const format = git('rev-parse', '--show-object-format').trim();
	requireCatalog(format === 'sha1' || format === 'sha256');
	requireCatalog(commit.length === (format === 'sha1' ? 40 : 64) && /^[a-f0-9]+$/.test(commit));
	requireCatalog(git('cat-file', '-t', commit).trim() === 'commit');
	validateConfig(regularBlob(git, commit, config));
	return parseCatalog(regularBlob(git, commit, stylesheet));
}
