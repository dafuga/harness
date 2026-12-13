import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { compile, preprocess } from 'svelte/compiler';
import { render } from 'svelte/server';
import ts from 'typescript';

const stripTypes = {
	name: 'component-sheet-strip-types',
	script({ content, attributes }: { content: string; attributes?: { lang?: string } }) {
		if (attributes?.lang !== 'ts') return { code: content };
		const out = ts.transpileModule(content, {
			compilerOptions: {
				module: ts.ModuleKind.ESNext,
				target: ts.ScriptTarget.ESNext,
				// Template-only component imports look unused to a script-only
				// transpile; verbatim keeps value imports and drops type-only ones.
				verbatimModuleSyntax: true
			},
			fileName: 'inline.ts'
		});
		return { code: out.outputText };
	}
};

const tokenCache = new Map<string, string>();

/** The app token stylesheets, verbatim; missing files contribute nothing. */
export function appTokenCss(root: string): string {
	const cached = tokenCache.get(root);
	if (cached !== undefined) return cached;
	const parts: string[] = [];
	for (const file of ['app-tokens.css', 'app-theme-light.css']) {
		const path = join(root, 'packages/reports/src/lib/styles', file);
		if (existsSync(path)) parts.push(readFileSync(path, 'utf8'));
	}
	const css = parts.join('\n');
	tokenCache.set(root, css);
	return css;
}

async function compileMirror(
	root: string,
	mirror: string,
	seen: Map<string, string>,
	absPath: string
) {
	const key = resolve(absPath);
	if (seen.has(key)) return seen.get(key) as string;
	const outPath = join(mirror, relative(root, key).replace(/\.svelte$/, '.js'));
	seen.set(key, outPath);
	const source = readFileSync(key, 'utf8');
	const { code } = await preprocess(source, [stripTypes], { filename: key });
	const specifiers = [...code.matchAll(/from\s+['"](\.[^'"]+\.svelte)['"]/g)].map(
		(match) => match[1]
	);
	for (const specifier of specifiers) {
		await compileMirror(root, mirror, seen, resolve(dirname(key), specifier));
	}
	const rewritten = code.replace(
		/from\s+['"](\.[^'"]+\.svelte)['"]/g,
		(_all, specifier: string) => {
			const depOut = seen.get(resolve(dirname(key), specifier)) as string;
			let rel = relative(dirname(outPath), depOut).split(/[\\/]/).join('/');
			if (!rel.startsWith('.')) rel = './' + rel;
			return `from '${rel}'`;
		}
	);
	const { js } = compile(rewritten, { filename: key, generate: 'server', css: 'injected' });
	mkdirSync(dirname(outPath), { recursive: true });
	writeFileSync(outPath, js.code);
	return outPath;
}

/**
 * Server-render one component with the given props. Relative .svelte imports
 * are compiled into a fresh mirror under cacheBase; no browser is involved.
 */
export async function renderComponentToHtml(
	root: string,
	absPath: string,
	props: Record<string, unknown>,
	cacheBase: string
): Promise<{ head: string; body: string }> {
	mkdirSync(cacheBase, { recursive: true });
	const mirror = mkdtempSync(join(cacheBase, 'mirror-'));
	const outPath = await compileMirror(root, mirror, new Map(), absPath);
	const loaded = (await import(pathToFileURL(outPath).href)) as { default: import('svelte').Component<Record<string, unknown>> };
	const rendered = render(loaded.default, { props });
	return { head: rendered.head, body: rendered.body };
}

/**
 * Token variables the rendered styles read but the embedded token stylesheets
 * never define. Those previews paint degraded; the sheet names them instead
 * of silently presenting the fallback paint as the design.
 */
export function unresolvedTokenNames(heads: string[], tokensCss: string): string[] {
	const defined = new Set([...tokensCss.matchAll(/(--[\w-]+)\s*:/g)].map((match) => match[1]));
	const referenced = new Set<string>();
	for (const head of heads) {
		for (const match of head.matchAll(/var\(\s*(--[\w-]+)/g)) referenced.add(match[1]);
	}
	return [...referenced].filter((name) => !defined.has(name)).sort();
}

function escapeHtml(text: string): string {
	return text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

/** One self-contained artboard document at a fixed size, tokens first, component styles after. */
export function buildArtboardHtml(options: {
	title: string;
	width: number;
	height: number;
	head: string;
	body: string;
	tokens: string;
}): string {
	const { title, width, height, head, body, tokens } = options;
	return `<!doctype html>
<html>
<head>
<meta name="artboard-size" content="${width}x${height}">
<title>${escapeHtml(title)}</title>
<style>
${tokens}
</style>
<style>
html,body{margin:0}
body{background:var(--hx-color-background);color:var(--hx-color-text);font-family:var(--hx-font-family-body,system-ui,sans-serif)}
.sheet-stage{box-sizing:border-box;padding:24px;min-height:100%}
</style>
${head}
</head>
<body>
<main class="sheet-stage">
${body}
</main>
</body>
</html>`;
}
