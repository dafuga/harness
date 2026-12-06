import { afterAll, afterEach, beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { loadChromium } from '../../src/services/planning-collaboration/design-canvas-service/loadChromium';
import { DesignCanvasError } from '../../packages/reports/src/models/planning-collaboration/DesignCanvasError';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTempDirectorySync } from '../support/temporary';

const { createRequire, attempts } = vi.hoisted(() => ({
	createRequire: vi.fn(),
	attempts: [] as Array<{ from: string; name: string }>
}));

vi.mock('node:module', () => ({ createRequire }));

const dirs: string[] = [];

function fakeModule(source: string): string {
	const dir = createTempDirectorySync('design-canvas-chromium-');
	dirs.push(dir);
	const file = join(dir, 'p.mjs');
	writeFileSync(file, source);
	return file;
}

/** Each resolver call is recorded; `pick` returns a path or throws, like require.resolve. */
function installResolver(pick: (from: string, name: string) => string) {
	createRequire.mockImplementation((from: string) => ({
		resolve: (name: string) => {
			attempts.push({ from, name });
			return pick(from, name);
		}
	}));
}

function missing(): never {
	throw new Error('Cannot find module');
}

async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
	try {
		await promise;
	} catch (caught) {
		return caught;
	}
	return undefined;
}

beforeEach(() => {
	createRequire.mockReset();
	attempts.length = 0;
});

afterEach(() => {
	vi.clearAllMocks();
});

afterAll(() => {
	for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

test('loadChromium uses Playwright resolved from the project root', async () => {
	const project = fakeModule("export const chromium = { id: 'project' };");
	installResolver((from, name) => {
		if (from === '/proj/package.json' && name === 'playwright') return project;
		return missing();
	});
	const chromium = await loadChromium('/proj');
	expect(chromium).toEqual({ id: 'project' });
	expect(createRequire.mock.calls[0]?.[0]).toBe('/proj/package.json');
	expect(attempts[0]?.name).toBe('playwright');
	recordExampleCases(
		{
			unitId: 'service.planning-collaboration-design-canvas-service-load-chromium',
			symbol: 'loadChromium',
			state: 'project-first',
			evidence: 'examples-cases',
			file: 'project-first.json'
		},
		[{ name: 'project playwright wins', input: { root: '/proj' }, output: { id: 'project' } }]
	);
});

test('loadChromium falls through unresolvable names to default.chromium', async () => {
	const core = fakeModule("export default { chromium: { id: 'core' } };");
	installResolver((_from, name) => (name === 'playwright-core' ? core : missing()));
	const chromium = await loadChromium('/proj');
	expect(chromium).toEqual({ id: 'core' });
	expect(attempts.map((attempt) => attempt.name)).toEqual([
		'playwright',
		'@playwright/test',
		'playwright-core'
	]);
	expect(attempts.every((attempt) => attempt.from === '/proj/package.json')).toBe(true);
	recordExampleCases(
		{
			unitId: 'service.planning-collaboration-design-canvas-service-load-chromium',
			symbol: 'loadChromium',
			state: 'name-order-default-export',
			evidence: 'examples-cases',
			file: 'name-order-default-export.json'
		},
		[{ name: 'default export chromium used', input: { root: '/proj' }, output: { id: 'core' } }]
	);
});

test('loadChromium falls back to the install beside the CLI', async () => {
	const cli = fakeModule("export const chromium = { id: 'cli' };");
	installResolver((from) => (from === '/proj/package.json' ? missing() : cli));
	const chromium = await loadChromium('/proj');
	expect(chromium).toEqual({ id: 'cli' });
	const fourth = attempts[3];
	expect(fourth?.from.startsWith('file:')).toBe(true);
	expect(fourth?.from.includes('loadChromium')).toBe(true);
	recordExampleCases(
		{
			unitId: 'service.planning-collaboration-design-canvas-service-load-chromium',
			symbol: 'loadChromium',
			state: 'cli-fallback',
			evidence: 'examples-cases',
			file: 'cli-fallback.json'
		},
		[
			{
				name: 'cli install used after project miss',
				input: { root: '/proj' },
				output: { id: 'cli' }
			}
		]
	);
});

test('loadChromium ignores Bun download-cache hits and fails when nothing else exists', async () => {
	const cachePath = '/home/fake/.bun/install/cache/playwright/index.js';
	installResolver(() => cachePath);
	const error = await rejectionOf(loadChromium('/proj'));
	expect(error).toBeInstanceOf(DesignCanvasError);
	expect((error as Error).message).toBe(
		'render needs Playwright: bun add -d @playwright/test && bunx playwright install chromium'
	);
	expect(attempts.length).toBe(6);
	recordExampleCases(
		{
			unitId: 'service.planning-collaboration-design-canvas-service-load-chromium',
			symbol: 'loadChromium',
			state: 'cache-skipped-and-error',
			evidence: 'examples-cases',
			file: 'cache-skipped-and-error.json'
		},
		[
			{
				name: 'cache hits skipped then error',
				input: { root: '/proj' },
				error:
					'render needs Playwright: bun add -d @playwright/test && bunx playwright install chromium'
			}
		]
	);
});
