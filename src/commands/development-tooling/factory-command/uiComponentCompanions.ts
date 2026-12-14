import { basename, dirname, posix } from 'node:path';
import ts from 'typescript';

const COMPANION_CSS_SUFFIX_RE = /^[a-z0-9-]+$/i;

/**
 * Return the owning `.svelte` path when `filePath` is a sibling companion file
 * (`<Base>.css`, `<Base>.<suffix>.css`, or `<Base>.types.ts`) of a prepared/planned
 * `.svelte` component in `sveltePaths`.
 */
export function companionOwnerSveltePath(
	filePath: string,
	sveltePaths: ReadonlySet<string>
): string | undefined {
	const dir = dirname(filePath);
	const file = basename(filePath);
	if (file.endsWith('.types.ts')) {
		const base = file.slice(0, -'.types.ts'.length);
		if (!base) return undefined;
		const owner = dir === '.' ? `${base}.svelte` : posix.join(dir, `${base}.svelte`);
		return sveltePaths.has(owner) ? owner : undefined;
	}
	if (file.endsWith('.css')) {
		const stem = file.slice(0, -'.css'.length);
		const dot = stem.indexOf('.');
		if (dot < 0) {
			const owner = dir === '.' ? `${stem}.svelte` : posix.join(dir, `${stem}.svelte`);
			return sveltePaths.has(owner) ? owner : undefined;
		}
		const base = stem.slice(0, dot);
		const suffix = stem.slice(dot + 1);
		if (!base || !COMPANION_CSS_SUFFIX_RE.test(suffix)) return undefined;
		const owner = dir === '.' ? `${base}.svelte` : posix.join(dir, `${base}.svelte`);
		return sveltePaths.has(owner) ? owner : undefined;
	}
	return undefined;
}

/**
 * If `specifier` (without quotes) is a relative side-effect import of a sibling
 * companion stylesheet for `sveltePath` (e.g. `./HubPagesShell.css` or
 * `./HubPagesShell.layout.css`), return its canonical path.
 */
export function resolveCompanionCssImport(
	specifier: string,
	sveltePath: string
): string | undefined {
	if (!specifier.startsWith('./') || specifier.includes('..') || !specifier.endsWith('.css')) {
		return undefined;
	}
	const rel = specifier.slice(2);
	if (rel.includes('/')) return undefined;
	const dir = dirname(sveltePath);
	const full = dir === '.' ? rel : posix.join(dir, rel);
	return companionOwnerSveltePath(full, new Set([sveltePath])) ? full : undefined;
}

/** Validate a companion `.css` or `.types.ts` file (fail-closed: no runtime code in `.types.ts`, no external URLs in `.css`). */
export function companionFileIssues(filePath: string, content: string): string[] {
	const issues: string[] = [];
	if (filePath.endsWith('.types.ts')) {
		const sf = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
		for (const stmt of sf.statements) {
			if (ts.isInterfaceDeclaration(stmt) || ts.isTypeAliasDeclaration(stmt)) continue;
			if (ts.isImportDeclaration(stmt) && stmt.importClause?.isTypeOnly) continue;
			if (ts.isExportDeclaration(stmt) && stmt.isTypeOnly) continue;
			const line = sf.getLineAndCharacterOfPosition(stmt.getStart(sf)).line + 1;
			issues.push(`${filePath} — Line ${line}: companion .types.ts may contain only type/interface declarations and type-only imports/exports`);
		}
		return issues;
	}
	if (filePath.endsWith('.css')) {
		if (/<\/style\b/i.test(content)) {
			issues.push(`${filePath} — CSS must not contain </style> tag breakout`);
		}
		if (/@import\b/i.test(content)) {
			issues.push(`${filePath} — companion CSS must not use @import; emit each sibling stylesheet directly`);
		}
		if (/url\(\s*['"]?(?:https?:|\/\/|javascript:)/i.test(content)) {
			issues.push(`${filePath} — companion CSS must not reference external or javascript: URLs`);
		}
		return issues;
	}
	return [`${filePath} — Unsupported companion file type`];
}

/** Wrap a companion stylesheet as an ES module that injects a `<style>` tag in the isolated harness. */
export function cssToModuleJs(css: string): string {
	return `const s = document.createElement('style'); s.textContent = ${JSON.stringify(css)}; document.head.append(s); export {};\n`;
}
