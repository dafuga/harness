import { execFileSync } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	unlinkSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import {
	checkTypeConfig,
	ensureSvelteKitSync,
	needsSvelteKitSync
} from '../scripts/shared-checks/checkScheduling';

function withTempWorkspace(run: (root: string) => void): void {
	const dir = mkdtempSync(join(tmpdir(), 'harness-type-config-'));
	try {
		run(dir);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

function readGeneratedConfig(configPath: string): {
	extends: string;
	files: string[];
	include: string[];
	exclude: string[];
} {
	return JSON.parse(readFileSync(configPath, 'utf8'));
}

function runTsc(cwd: string, configPath: string): void {
	const tsc = resolve('node_modules', '.bin', 'tsc');
	execFileSync(tsc, ['--noEmit', '-p', configPath], { cwd, encoding: 'utf8' });
}

function writeSvelteKitFixture(root: string): string {
	const pkg = join(root, 'packages', 'app');
	mkdirSync(join(pkg, '.svelte-kit'), { recursive: true });
	mkdirSync(join(pkg, 'src'), { recursive: true });
	writeFileSync(
		join(pkg, '.svelte-kit', 'tsconfig.json'),
		JSON.stringify({
			compilerOptions: {
				strict: true,
				moduleResolution: 'bundler',
				module: 'esnext',
				target: 'esnext'
			}
		})
	);
	writeFileSync(
		join(pkg, '.svelte-kit', 'ambient.d.ts'),
		"declare module '$env/dynamic/private' { export const env: Record<string, string | undefined>; }\n"
	);
	writeFileSync(
		join(pkg, '.svelte-kit', 'non-ambient.d.ts'),
		'declare module "*.txt" { const v: string; export default v; }\n'
	);
	writeFileSync(
		join(pkg, 'tsconfig.json'),
		JSON.stringify({
			extends: './.svelte-kit/tsconfig.json',
			include: ['.svelte-kit/ambient.d.ts', '.svelte-kit/non-ambient.d.ts', 'src/**/*.ts']
		})
	);
	writeFileSync(
		join(pkg, 'src', 'app.d.ts'),
		'declare global { namespace App { interface Platform { env: { TOKEN?: string } } } }\nexport {};\n'
	);
	writeFileSync(
		join(pkg, 'src', 'feature.ts'),
		"import { env } from '$env/dynamic/private';\nexport const read = (p: App.Platform) => p.env.TOKEN ?? env.FALLBACK;\n"
	);
	writeFileSync(join(pkg, 'src', 'unrelated.ts'), 'export const broken: number = "nope";\n');
	return pkg;
}

test('checkTypeConfig preserves ambient .d.ts files while excluding unrelated .ts files', () => {
	withTempWorkspace((root) => {
		const pkg = writeSvelteKitFixture(root);
		const configPath = checkTypeConfig(root, pkg, ['src/feature.ts']);
		try {
			const config = readGeneratedConfig(configPath);
			expect(config.extends).toBe('./tsconfig.json');
			expect(config.include).toEqual([]);
			expect(config.exclude).toEqual([]);
			expect(config.files).toContain('src/feature.ts');
			expect(config.files).toContain('.svelte-kit/ambient.d.ts');
			expect(config.files).toContain('.svelte-kit/non-ambient.d.ts');
			expect(config.files).toContain('src/app.d.ts');
			expect(config.files).not.toContain('src/unrelated.ts');
			runTsc(pkg, configPath);
		} finally {
			unlinkSync(configPath);
		}
	});
});

test('checkTypeConfig deduplicates ambient .d.ts files passed explicitly and handles missing tsconfig', () => {
	withTempWorkspace((root) => {
		const missingCfg = checkTypeConfig(root, root, ['src/index.ts']);
		try {
			const config = readGeneratedConfig(missingCfg);
			expect(config.files).toEqual(['src/index.ts']);
			expect(config.include).toEqual([]);
		} finally {
			unlinkSync(missingCfg);
		}

		writeFileSync(
			join(root, 'tsconfig.json'),
			JSON.stringify({ include: ['src/**/*.ts', 'env.d.ts'] })
		);
		mkdirSync(join(root, 'src'), { recursive: true });
		writeFileSync(join(root, 'env.d.ts'), 'declare const FLAG: boolean;\n');
		writeFileSync(join(root, 'src', 'ok.ts'), 'export const ok = FLAG;\n');

		const cfg = checkTypeConfig(root, root, ['env.d.ts', 'src/ok.ts']);
		try {
			const config = readGeneratedConfig(cfg);
			expect(config.files.filter((file) => file === 'env.d.ts')).toHaveLength(1);
			expect(config.files).toContain('src/ok.ts');
			runTsc(root, cfg);
		} finally {
			unlinkSync(cfg);
		}
	});
});

test('checkTypeConfig type-checks Hub hubApiFactoryDispatch.ts with ambient .d.ts files when synced', () => {
	const root = resolve('.');
	const hub = resolve('packages/hub');
	if (!existsSync(join(hub, '.svelte-kit', 'ambient.d.ts'))) return;
	const configPath = checkTypeConfig(root, hub, ['src/lib/factories/hubApiFactoryDispatch.ts']);
	try {
		const config = readGeneratedConfig(configPath);
		expect(config.files).toContain('.svelte-kit/ambient.d.ts');
		expect(config.files).toContain('src/app.d.ts');
		runTsc(hub, configPath);
	} finally {
		unlinkSync(configPath);
	}
}, 30_000);

test('needsSvelteKitSync detects missing generated SvelteKit configs and ambient types', () => {
	withTempWorkspace((root) => {
		const pkg = join(root, 'packages', 'app');
		mkdirSync(pkg, { recursive: true });
		writeFileSync(join(pkg, 'package.json'), JSON.stringify({ name: 'app' }));
		writeFileSync(
			join(pkg, 'tsconfig.json'),
			JSON.stringify({ extends: './.svelte-kit/tsconfig.json' })
		);
		expect(needsSvelteKitSync(pkg)).toBe(true);

		mkdirSync(join(pkg, '.svelte-kit'), { recursive: true });
		writeFileSync(join(pkg, '.svelte-kit', 'tsconfig.json'), '{}');
		expect(needsSvelteKitSync(pkg)).toBe(true);

		writeFileSync(join(pkg, '.svelte-kit', 'ambient.d.ts'), '');
		expect(needsSvelteKitSync(pkg)).toBe(false);

		rmSync(join(pkg, '.svelte-kit', 'tsconfig.json'));
		expect(needsSvelteKitSync(pkg)).toBe(true);

		writeFileSync(join(pkg, 'tsconfig.json'), JSON.stringify({ compilerOptions: {} }));
		expect(needsSvelteKitSync(pkg)).toBe(false);
	});
});

test('ensureSvelteKitSync runs only when needed and throws on sync failure', () => {
	withTempWorkspace((root) => {
		const pkg = join(root, 'packages', 'app');
		mkdirSync(pkg, { recursive: true });
		writeFileSync(join(pkg, 'package.json'), JSON.stringify({ name: 'app' }));
		writeFileSync(
			join(pkg, 'tsconfig.json'),
			JSON.stringify({ extends: './.svelte-kit/tsconfig.json' })
		);

		let calls = 0;
		ensureSvelteKitSync(pkg, (dir) => {
			calls += 1;
			expect(dir).toBe(pkg);
			mkdirSync(join(dir, '.svelte-kit'), { recursive: true });
			writeFileSync(join(dir, '.svelte-kit', 'tsconfig.json'), '{}');
			writeFileSync(join(dir, '.svelte-kit', 'ambient.d.ts'), '');
			return { status: 0 };
		});
		expect(calls).toBe(1);

		ensureSvelteKitSync(pkg, () => {
			calls += 1;
			return { status: 0 };
		});
		expect(calls).toBe(1);

		rmSync(join(pkg, '.svelte-kit', 'ambient.d.ts'));
		expect(() => ensureSvelteKitSync(pkg, () => ({ status: 1, stderr: 'sync exploded' }))).toThrow(
			'svelte-kit sync failed in'
		);
	});
});
