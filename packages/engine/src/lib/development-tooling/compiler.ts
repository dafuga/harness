import { build, transform } from 'esbuild';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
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
