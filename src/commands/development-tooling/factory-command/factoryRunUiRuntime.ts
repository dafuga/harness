import { createHash } from 'node:crypto';
import {
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { uiStage } from './factoryRunUiStage';

export const UI_RUNTIME_PACKAGES = [
	'svelte',
	'svelte/internal/client',
	'svelte/internal/disclose-version',
	'svelte/internal/flags/legacy',
	'svelte/store',
	'svelte/transition',
	'svelte/easing',
	'svelte-i18n'
] as const;
const names = UI_RUNTIME_PACKAGES;

export const APP_STATE_STUB_PATH = '/__harness_app_state.js';
export const APP_STATE_STUB_JS = [
	'export const page = {',
	'  get url() {',
	'    const p = globalThis.__harnessAppStatePathname;',
	'    if (typeof p !== "string") throw new Error("SvelteKit $app/state unavailable outside request");',
	'    return new URL(p, "https://candidate.invalid");',
	'  }',
	'};',
	''
].join('\n');

type RuntimeBundle = { files: Map<string, string>; imports: string };

const sha256 = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');

function readPackageVersion(resolve: NodeRequire['resolve'], pkgJson: string): string {
	try {
		const parsed = JSON.parse(readFileSync(resolve(pkgJson), 'utf8')) as { version?: unknown };
		return typeof parsed.version === 'string' ? parsed.version : 'unknown';
	} catch {
		return 'none';
	}
}

export function uiRuntimeCacheKey(): string {
	const resolve = createRequire(import.meta.url).resolve;
	const svelteDir = dirname(resolve('svelte/package.json'));
	const client = join(svelteDir, 'src/index-client.js');
	const storeClient = join(svelteDir, 'src/store/index-client.js');
	const resolveEntry = (name: string) =>
		name === 'svelte' ? client : name === 'svelte/store' ? storeClient : resolve(name);
	const entryHashes = names.map((name) => {
		const p = resolveEntry(name);
		return { name, sha256: sha256(readFileSync(p)) };
	});
	const keyMaterial = {
		version: 1,
		svelte: readPackageVersion(resolve, 'svelte/package.json'),
		svelteI18n: readPackageVersion(resolve, 'svelte-i18n/package.json'),
		esbuild: readPackageVersion(resolve, 'esbuild/package.json'),
		runtime: typeof Bun !== 'undefined' ? `bun:${Bun.version}` : `node:${process.version}`,
		buildOptions: {
			target: 'browser',
			format: 'esm',
			splitting: true,
			naming: '[name].[ext]',
			packages: names
		},
		entryHashes
	};
	return sha256(JSON.stringify(keyMaterial));
}

function readCachedRuntime(cacheDir: string, expectedKey: string): RuntimeBundle | undefined {
	const dataPath = join(cacheDir, 'bundle.json');
	const hashPath = join(cacheDir, 'bundle.sha256');
	try {
		const dataStat = lstatSync(dataPath, { throwIfNoEntry: false });
		const hashStat = lstatSync(hashPath, { throwIfNoEntry: false });
		if (!dataStat?.isFile() || dataStat.isSymbolicLink() || !hashStat?.isFile() || hashStat.isSymbolicLink()) {
			return undefined;
		}
		const expectedHash = readFileSync(hashPath, 'utf8').trim();
		if (!/^[a-f0-9]{64}$/.test(expectedHash)) return undefined;
		const raw = readFileSync(dataPath);
		if (sha256(raw) !== expectedHash) return undefined;
		const parsed = JSON.parse(raw.toString('utf8')) as {
			key?: unknown;
			imports?: unknown;
			files?: unknown;
		};
		if (parsed.key !== expectedKey || typeof parsed.imports !== 'string' || !Array.isArray(parsed.files)) {
			return undefined;
		}
		const files = new Map<string, string>();
		for (const entry of parsed.files) {
			if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== 'string' || typeof entry[1] !== 'string') {
				return undefined;
			}
			files.set(entry[0], entry[1]);
		}
		const expectedPaths = names.map((_, i) => '/lib' + i + '.js');
		if (!expectedPaths.every((p) => files.has(p))) return undefined;
		return { files, imports: parsed.imports };
	} catch {
		return undefined;
	}
}

function writeCachedRuntime(cacheDir: string, key: string, built: RuntimeBundle): void {
	try {
		mkdirSync(cacheDir, { recursive: true });
		const payload = Buffer.from(
			JSON.stringify({ key, imports: built.imports, files: [...built.files.entries()] }),
			'utf8'
		);
		const digest = sha256(payload);
		const tmpSuffix = `.${process.pid}.${Date.now()}.tmp`;
		const tmpData = join(cacheDir, `bundle.json${tmpSuffix}`);
		const tmpHash = join(cacheDir, `bundle.sha256${tmpSuffix}`);
		writeFileSync(tmpData, payload, { mode: 0o600 });
		writeFileSync(tmpHash, digest + '\n', { mode: 0o600 });
		renameSync(tmpData, join(cacheDir, 'bundle.json'));
		renameSync(tmpHash, join(cacheDir, 'bundle.sha256'));
	} catch {
		/* cache write is best-effort; never fail a valid render */
	}
}

// Only the trusted Svelte runtime is bundled. Candidate imports never reach Bun or the filesystem.
async function bundle(cacheRoot?: string): Promise<RuntimeBundle> {
	const key = uiRuntimeCacheKey();
	const effectiveRoot = cacheRoot ?? join(homedir(), '.cache', 'harness-ui-runtime');
	const cacheDir = join(effectiveRoot, key);
	const cached = readCachedRuntime(cacheDir, key);
	if (cached) return cached;

	const dir = mkdtempSync(join(tmpdir(), 'ui-runtime-'));
	try {
		const resolve = createRequire(import.meta.url).resolve;
		const svelteDir = dirname(resolve('svelte/package.json'));
		const client = join(svelteDir, 'src/index-client.js');
		const storeClient = join(svelteDir, 'src/store/index-client.js');
		const resolveEntry = (name: string) =>
			name === 'svelte' ? client : name === 'svelte/store' ? storeClient : resolve(name);
		const entrypoints = names.map((name, i) => {
			const path = join(dir, 'lib' + i + '.js');
			writeFileSync(path, 'export * from ' + JSON.stringify(resolveEntry(name)));
			return path;
		});
		const built = await uiStage('runtime-build', async () => {
			const result = await Bun.build({
				entrypoints,
				target: 'browser',
				format: 'esm',
				splitting: true,
				naming: '[name].[ext]'
			});
			if (!result.success) throw Error();
			return result;
		});
		const output = await uiStage('runtime-read', async () => {
			const files = new Map<string, string>();
			for (const out of built.outputs) {
				const path = new URL(out.path, 'https://candidate.invalid').pathname;
				files.set(path, await out.text());
			}
			const imports = Object.fromEntries(names.map((name, i) => [name, '/lib' + i + '.js']));
			if (!Object.values(imports).every((path) => files.get(path))) throw Error();
			return { files, imports: JSON.stringify({ imports }) };
		});
		writeCachedRuntime(cacheDir, key, output);
		return output;
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

export async function loadOrBuildUiRuntime(cacheRoot?: string): Promise<{
	key: string;
	cacheHit: boolean;
	bundle: RuntimeBundle;
}> {
	const key = uiRuntimeCacheKey();
	const effectiveRoot = cacheRoot ?? join(homedir(), '.cache', 'harness-ui-runtime');
	const cacheDir = join(effectiveRoot, key);
	const cached = readCachedRuntime(cacheDir, key);
	if (cached) return { key, cacheHit: true, bundle: cached };
	return { key, cacheHit: false, bundle: await bundle(effectiveRoot) };
}

// Bound retention to one run. Never retain a candidate map, target, page or screenshot.
let current: { run: string; bytes: ReturnType<typeof bundle> } | undefined;
export async function uiRuntime(run: string, modules: Map<string, string>) {
	if (current?.run !== run) current = { run, bytes: bundle() };
	const { files, imports } = await current.bytes;
	for (const [path, body] of files) modules.set(path, body);
	modules.set(APP_STATE_STUB_PATH, APP_STATE_STUB_JS);
	const parsed = JSON.parse(imports) as { imports: Record<string, string> };
	parsed.imports['$app/state'] = APP_STATE_STUB_PATH;
	return JSON.stringify(parsed);
}

export function forgetUiRuntime(run: string | undefined) {
	if (current?.run === run) current = undefined;
}
