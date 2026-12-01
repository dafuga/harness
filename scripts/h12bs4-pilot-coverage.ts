import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';

type SourceCoverage = {
	lines: Map<number, number>;
	branches: Map<number, number[]>;
	functions?: Map<number, number>;
};
type FunctionSpan = { start: number; end: number; name: string };

export function verifyOwnedCoverage(root: string, base: string, paths: string[], report: string) {
	const coverage = readCoverage(root, report);
	const evidence: { path: string; changed: boolean; functions: string[]; lines: number[] }[] = [];
	for (const path of paths) {
		const hits = coverage.get(path) ?? { lines: new Map(), branches: new Map() };
		const lines = [...hits.lines].filter(([, count]) => count > 0).map(([line]) => line);
		const changed = changedLines(root, base, path);
		if (!changed.length && !lines.length) continue;
		const functions = changed.length ? verifyChanged(path, root, changed, hits, lines) : [];
		evidence.push({ path, changed: changed.length > 0, functions, lines: lines.slice(0, 48) });
	}
	if (!evidence.length)
		throw new Error('Unchanged checkpoint has no executed owned source evidence.');
	return evidence;
}

function verifyChanged(
	path: string,
	root: string,
	changed: number[],
	hits: SourceCoverage,
	lines: number[]
) {
	const spans = sourceFunctions(path, readFileSync(resolve(root, path), 'utf8'));
	const matching = new Set<FunctionSpan>();
	for (const line of changed) {
		const owners = spans.filter((span) => span.start <= line && line <= span.end);
		const span = owners.sort((a, b) => a.end - a.start - (b.end - b.start))[0];
		if (span) matching.add(span);
		if (hits.lines.has(line) && !hits.lines.get(line))
			throw new Error(`Verification missed changed executable line ${path}:${line}.`);
		const branches = hits.branches.get(line);
		if (branches?.length && !branches.some((count) => count > 0))
			throw new Error(`Verification missed the changed decision at ${path}:${line}.`);
	}
	for (const fn of matching) {
		const functionCount = hits.functions?.get(fn.start);
		if (
			functionCount === 0 ||
			(functionCount === undefined && !lines.some((line) => fn.start <= line && line <= fn.end))
		)
			throw new Error(
				`Verification did not execute changed function ${path}:${fn.start} (${fn.name}).`
			);
	}
	if (!lines.length)
		throw new Error(`Changed source ${path} has no executed verification evidence.`);
	return [...matching].map(({ name, start }) => `${name}:${start}`);
}

function changedLines(root: string, base: string, path: string): number[] {
	const diff = spawnSync(
		'git',
		['diff', '--no-ext-diff', '--no-textconv', '--unified=0', base, '--', path],
		{ cwd: root, encoding: 'utf8' }
	);
	if (diff.status !== 0)
		throw new Error('Could not compare owned source with its pinned baseline.');
	const ranges = diff.stdout.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm);
	return [...ranges].flatMap(([, end, count]) =>
		Array.from({ length: Math.max(1, Number(count ?? 1)) }, (_, index) =>
			Math.max(1, Number(end) + index)
		)
	);
}

function sourceFunctions(path: string, text: string): FunctionSpan[] {
	const spans: FunctionSpan[] = [];
	const scripts = path.endsWith('.svelte')
		? [...text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(
				(match) =>
					'\n'.repeat(text.slice(0, match.index + match[0].indexOf('>')).split('\n').length - 1) +
					match[1]
			)
		: [text];
	for (const script of scripts) {
		const file = ts.createSourceFile(path + '.ts', script, ts.ScriptTarget.Latest, true);
		const line = (offset: number) => file.getLineAndCharacterOfPosition(offset).line + 1;
		const visit = (node: ts.Node) => {
			if (ts.isFunctionLike(node) && 'body' in node && node.body) {
				const parent = node.parent;
				const name =
					node.name?.getText(file) ??
					(ts.isVariableDeclaration(parent) ? parent.name.getText(file) : '(callback)');
				spans.push({ name, start: line(node.getStart(file)), end: line(node.getEnd()) });
			}
			ts.forEachChild(node, visit);
		};
		visit(file);
	}
	return spans;
}

function readCoverage(root: string, report: string) {
	const files = new Map<string, SourceCoverage>();
	for (const record of readFileSync(report, 'utf8').split(/^end_of_record\r?$/m)) {
		const file = record.match(/^SF:(.+)$/m)?.[1]?.trim();
		if (!file) continue;
		const path = resolve(root, file);
		if (!path.startsWith(resolve(root) + '/')) continue;
		const lines = new Map<number, number>();
		const branches = new Map<number, number[]>();
		for (const [, line, count] of record.matchAll(/^DA:(\d+),(\d+)/gm))
			lines.set(Number(line), Number(count));
		for (const [, line, count] of record.matchAll(/^BRDA:(\d+),\d+,\d+,([\d-]+)$/gm)) {
			const counts = branches.get(Number(line)) ?? [];
			counts.push(Number(count) || 0);
			branches.set(Number(line), counts);
		}
		const starts = new Map(
			[...record.matchAll(/^FN:(\d+),(?:\d+,)?(.+)$/gm)].map(([, line, name]) => [
				name,
				Number(line)
			])
		);
		const functions = new Map<number, number>();
		for (const [, count, name] of record.matchAll(/^FNDA:(\d+),(.+)$/gm)) {
			const pos = starts.get(name);
			if (pos !== undefined) functions.set(pos, (functions.get(pos) ?? 0) + Number(count));
		}
		files.set(path.slice(resolve(root).length + 1), { lines, branches, functions });
	}
	return files;
}
