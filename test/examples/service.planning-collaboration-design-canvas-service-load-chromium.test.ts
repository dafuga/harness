import { afterAll, beforeAll, beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium } from '../../src/services/planning-collaboration/design-canvas-service/loadChromium';
import { DesignCanvasError } from '../../packages/reports/src/models/planning-collaboration/DesignCanvasError';

const { createRequire } = vi.hoisted(() => ({
	createRequire: vi.fn((_from: string) => ({ resolve: vi.fn((_name: string): string => '') }))
}));
vi.mock('node:module', () => ({ createRequire }));

const unitId = 'service.planning-collaboration-design-canvas-service-load-chromium';
const symbol = 'loadChromium';
const bunMessage =
	'render needs Playwright: bun add -d @playwright/test && bunx playwright install chromium';

let dir: string;

beforeAll(() => {
	dir = mkdtempSync(join(tmpdir(), 'design-canvas-chromium-'));
});

afterAll(() => {
	rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
	createRequire.mockClear();
});

function moduleFile(name: string, source: string): string {
	const path = join(dir, name);
	writeFileSync(path, source);
	return path;
}

/** Installs a fake createRequire whose resolve calls are recorded as [from, name]. */
function installRequire(pick: (from: string, name: string) => string): Array<[string, string]> {
	const calls: Array<[string, string]> = [];
	createRequire.mockImplementation((from: string) => ({
		resolve: vi.fn((name: string) => {
			calls.push([from, name]);
			return pick(from, name);
		})
	}));
	return calls;
}

function missing(name: string): never {
	throw new Error(`Cannot find module '${name}'`);
}

test('Uses Playwright resolved from the project root', async () => {
	const project = moduleFile('p.mjs', "export const chromium = { id: 'project' };\n");
	const calls = installRequire(() => project);
	const output = await loadChromium('/proj');
	expect(output).toEqual({ id: 'project' });
	expect(createRequire.mock.calls[0]?.[0]).toBe('/proj/package.json');
	expect(calls[0]).toEqual(['/proj/package.json', 'playwright']);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'project-first',
			evidence: 'examples-cases',
			file: 'project-first.json'
		},
		[{ name: 'project Playwright is used first', input: { root: '/proj' }, output }]
	);
});

test('Falls through unresolvable names and reads default.chromium', async () => {
	const core = moduleFile('core.mjs', "export default { chromium: { id: 'core' } };\n");
	const calls = installRequire((_from, name) =>
		name === 'playwright-core' ? core : missing(name)
	);
	const output = await loadChromium('/proj');
	expect(output).toEqual({ id: 'core' });
	expect(calls.map(([, name]) => name)).toEqual([
		'playwright',
		'@playwright/test',
		'playwright-core'
	]);
	expect(calls.every(([from]) => from === '/proj/package.json')).toBe(true);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'name-order-default-export',
			evidence: 'examples-cases',
			file: 'name-order-default-export.json'
		},
		[
			{
				name: 'playwright-core default export supplies chromium',
				input: { root: '/proj', names: calls.map(([, name]) => name) },
				output
			}
		]
	);
});

test('Falls back to the install beside the CLI', async () => {
	const cli = moduleFile('cli.mjs', "export const chromium = { id: 'cli' };\n");
	const calls = installRequire((from) =>
		from === '/proj/package.json' ? missing('playwright') : cli
	);
	const output = await loadChromium('/proj');
	expect(output).toEqual({ id: 'cli' });
	expect(calls[3]?.[0]).toMatch(/^file:.*loadChromium/);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'cli-fallback',
			evidence: 'examples-cases',
			file: 'cli-fallback.json'
		},
		[
			{
				name: 'CLI-side install is used after project misses',
				input: { root: '/proj', fourthFrom: calls[3]?.[0] },
				output
			}
		]
	);
});

test('Ignores Bun download-cache hits and fails when nothing else exists', async () => {
	const cached = '/home/fake/.bun/install/cache/playwright/index.js';
	const calls = installRequire(() => cached);
	let error: unknown;
	try {
		await loadChromium('/proj');
	} catch (caught) {
		error = caught;
	}
	expect(error).toBeInstanceOf(DesignCanvasError);
	expect((error as Error).message).toBe(bunMessage);
	expect(calls).toHaveLength(6);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'cache-skipped-and-error',
			evidence: 'examples-cases',
			file: 'cache-skipped-and-error.json'
		},
		[
			{
				name: 'cache-only resolutions raise the install hint',
				input: { root: '/proj', resolveCalls: calls.length },
				error: (error as Error).message
			}
		]
	);
});
