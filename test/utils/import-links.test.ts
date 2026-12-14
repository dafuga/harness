import { expect, test } from 'vitest';
import { resolveImport } from '../../src/utils/development-tooling/resolveImport';
import { scanImports } from '../../src/services/source-index-service/scanImports';

// Dropping these hid real file links, so a change to the named file stopped selecting its tests.
test('a file path next to import.meta stays a file link and directory paths stay out', () => {
	const code = [
		"const signing = resolve(import.meta.dirname, '../scripts/package-mac.ts');",
		"const output = join(import.meta.dirname, '../../.cache/evidence');",
		"const root = resolve(import.meta.dirname, '..');",
		"const packages = resolve(import.meta.dirname, '../..');",
		"const repositoryRoot = fileURLToPath(new URL('.', import.meta.url));",
		"const assets = join(import.meta.dirname, './assets/');",
		"const entitlements = join(import.meta.dirname, 'entitlements.plist');",
		"const mode = import.meta.env.MODE ?? 'development';",
		"const icon = new URL('./icon.svg', import.meta.url);"
	].join('\n');
	expect(scanImports(code, 'ts')).toEqual([
		{ specifier: '../scripts/package-mac.ts', via: 'url', typeOnly: false },
		{ specifier: '../../.cache/evidence', via: 'url', typeOnly: false },
		{ specifier: './icon.svg', via: 'url', typeOnly: false }
	]);
});

// The missing-import landing guard must not refuse imports that the build resolves.
test('bundler queries and declaration files resolve to their tracked file', () => {
	const context = {
		workspaceRoot: '',
		files: new Set(['src/styles/base.css', 'src/app.d.ts', 'src/lib/icon.svg'])
	};
	const resolved = ['../styles/base.css?inline', '../app', '$lib/icon.svg?raw', './gone?url'].map(
		(specifier) =>
			resolveImport('src/page/a.ts', { specifier, via: 'import', typeOnly: false }, context)
	);
	expect(resolved.map((entry) => entry.path ?? entry.uncertain?.detail)).toEqual([
		'src/styles/base.css',
		'src/app.d.ts',
		'src/lib/icon.svg',
		'./gone?url'
	]);
	const configs = [
		['eslint.config.js', './eslint.harness-rules.js', 'eslint.harness-rules.js'],
		['eslint.harness-rules.js', './eslint.reuse-rules.js', 'eslint.reuse-rules.js'],
		[
			'packages/desktop/eslint.harness-rules.js',
			'../../eslint.reuse-rules.js',
			'eslint.reuse-rules.js'
		],
		[
			'packages/desktop/scripts/package-mac.ts',
			'./brand-assets',
			'packages/desktop/scripts/brand-assets.ts'
		]
	];
	const files = new Set(configs.map(([, , target]) => target));
	const imports = configs.map(([from, specifier]) => {
		const [reference] = scanImports(`import '${specifier}';`, 'ts');
		return resolveImport(from, reference, { ...context, files }).path;
	});
	expect(imports).toEqual(configs.map(([, , target]) => target));
});
