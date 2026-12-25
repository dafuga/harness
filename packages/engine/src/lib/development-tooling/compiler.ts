import { build, transform } from 'esbuild';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { compile, compileModule, preprocess, type PreprocessorGroup } from 'svelte/compiler';
export async function compilePage(
	generate: 'client' | 'server',
	options: {
		parts: string;
		entry: string;
		out: string;
		virtual: Record<string, string>;
		alias: Record<string, string>;
		preprocessors?: PreprocessorGroup;
	}
) {
	const { parts, entry, virtual, out, alias, preprocessors } = options;
	const server = generate === 'server';
	const result = await build({
		platform: server ? 'node' : 'browser',
		format: server ? 'cjs' : 'iife',
		stdin: { resolveDir: parts, contents: entry },
		bundle: true,
		write: false,
		minify: true,
		outdir: out,
		tsconfigRaw: { compilerOptions: { target: 'ES2022' } },
		conditions: ['svelte', server ? 'node' : 'browser'],
		alias,
		plugins: [
			{
				name: 'compose',
				setup(b) {
					b.onResolve({ filter: /\.svelte$/ }, (args) => {
						const name = basename(args.path);
						return Object.hasOwn(virtual, name) ? { path: parts + '/' + name } : undefined;
					});
					b.onLoad({ filter: /\.svelte\.ts$/ }, async ({ path }) => {
						const src = await transform(readFileSync(path, 'utf8'), {
							loader: 'ts',
							target: 'esnext'
						});
						return { contents: compileModule(src.code, { filename: path, generate }).js.code };
					});
					b.onLoad({ filter: /\.svelte$/ }, async ({ path }) => {
						const input = virtual[basename(path)] ?? readFileSync(path, 'utf8');
						const { code } = await preprocess(input, preprocessors ?? {}, { filename: path });
						return {
							contents: compile(code, { filename: path, generate, css: 'injected' }).js.code
						};
					});
				}
			}
		]
	});
	const asset = (ext: string) => result.outputFiles.find((f) => f.path.endsWith(ext))!.text;
	return {
		js: asset('.js'),
		css: result.outputFiles.find((f) => f.path.endsWith('.css'))?.text ?? ''
	};
}

// Give Vite the same Svelte sources for both targets. No generated files in the checkout.
export function viewPlugin(
	directory: string,
	inputs: string[],
	generate: () => { id: string; source: string }[]
) {
	const entry = 'virtual:harness-views';
	const files = new Map<string, string>();
	return {
		name: 'harness-page-views',
		enforce: 'pre' as const,
		resolveId(id: string) {
			if (id === entry) return '\0' + entry;
			if (files.has(id)) return id;
		},
		load(this: { addWatchFile(file: string): void }, id: string) {
			if (id !== '\0' + entry) return files.get(id);
			// Vite resolves watched files as client imports. Optional design rules may be absent.
			for (const file of inputs) if (existsSync(file)) this.addWatchFile(file);
			const views = generate();
			const imports = views.map(({ id, source }, i) => {
				const path = join(directory, 'HarnessView_' + id + '.svelte');
				files.set(path, source);
				return 'import View' + i + ' from ' + JSON.stringify(path) + ';';
			});
			return (
				imports.join('\n') +
				'\nexport default {' +
				views.map(({ id }, i) => JSON.stringify(id) + ':View' + i).join(',') +
				'};'
			);
		}
	};
}
