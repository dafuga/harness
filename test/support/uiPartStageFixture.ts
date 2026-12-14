import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { vi } from 'vitest';
import { runUiPartTester } from '../../src/commands/development-tooling/factory-command/factoryRunUiPartTester';
import { UI_RUNTIME_PACKAGES } from '../../src/commands/development-tooling/factory-command/factoryRunUiRuntime';
import { syntheticPng } from './syntheticPng';
import { pinUiPartTestRepo } from './uiPartTesterRepo';
const planSha256 = 'b'.repeat(64);
export const targets = ['Masthead', 'Navigation'].map((part) => {
	const path = 'src/' + part + '.svelte';
	return {
		part,
		componentName: part,
		path,
		target: path,
		content: 'Show ' + part,
		sharedDependencies: [],
		planSha256
	};
});
function requests(root: string) {
	const planCommit = pinUiPartTestRepo(root);
	const out = join(root, 'out');
	const files = targets.map(({ path, part }) => ({
		path,
		content: '<section data-part="' + part + '">' + part + '</section>'
	}));
	const code = JSON.stringify({ files });
	const codeSha256 = createHash('sha256').update(code).digest('hex');
	const run = (index: number) =>
		runUiPartTester(
			root,
			{
				...targets[index],
				planCommit,
				'prepared-targets': targets,
				'ui-part-code': code,
				'judge-rows': targets.map((row) => ({ ...row, status: 'pending-review' })),
				'module-test-result': { ok: true, passed: true, codeSha256 }
			},
			out
		);
	return { run, out };
}

function fakeBrowser(step: <T>(name: string, value: T) => Promise<T>, mounts: string[]) {
	let width = 0;
	let height = 0;
	const contextClose = vi.fn(() => step('context-close', undefined));
	const browserClose = vi.fn(() => step('browser-close', undefined));
	const page = {
		on: () => {},
		off: () => {},
		setViewportSize: (size: { width: number; height: number }) => {
			height = size.height;
			width = size.width;
			return step('viewport-' + width, undefined);
		},
		goto: () => step('navigate-' + width, undefined),
		locator: () => ({
			evaluateAll: (_: unknown, part: string) =>
				step('inspect-' + width, [{ part, visible: true, meaningful: true, fits: true }])
		}),
		evaluate: async (_fn: unknown, arg?: unknown) => {
			if (arg && typeof arg === 'object' && 'partName' in arg) {
				return {
					isShell: Boolean((arg as { shell?: boolean }).shell),
					viewport: { width: width || 1440, height: height || 900 },
					rootText: 'Example',
					rootRect: { left: 0, top: 0, right: width || 1440, bottom: 80, width: width || 1440, height: 80 },
					firstContentTop: 0,
					h1s: [],
					headings: [],
					cards: [],
					looseIconsOrButtons: 0,
					clippedTexts: [],
					countLabels: [],
					visibleItemCount: 1,
					sectionTexts: []
				};
			}
			return [];
		},
		screenshot: () => step('screenshot-' + width, syntheticPng(width, height))
	};
	const context = {
		route: async (_pattern: string, handler: (route: unknown) => Promise<unknown>) => {
			await handler({
				request: () => ({ url: () => 'https://candidate.invalid/mount.js' }),
				fulfill: ({ body }: { body: string }) => mounts.push(body)
			});
			return step('route-install', undefined);
		},
		newPage: () => step('page-open', page),
		close: contextClose
	};
	const launch = vi.fn(() =>
		step('browser-launch', { newContext: () => step('context-open', context), close: browserClose })
	);
	return { launch, contextClose, browserClose };
}
const pending = () => new Promise<never>(() => {});
export function fixture(root: string, load: ReturnType<typeof vi.fn>) {
	vi.stubEnv('HOME', root);
	const { run, out } = requests(root);
	let stall = '';
	const events: string[] = [];
	const mounts: string[] = [];
	const step = async <T>(name: string, value: T) => {
		events.push(name);
		if (name === stall) return pending();
		return value;
	};
	const build = vi.fn(async () =>
		step('runtime-build', {
			success: true,
			outputs: UI_RUNTIME_PACKAGES.map((_, i) => ({
				path: './lib' + i + '.js',
				text: () => step('runtime-read', 'export {};')
			}))
		})
	);
	vi.stubGlobal('Bun', { build });
	const { launch, contextClose, browserClose } = fakeBrowser(step, mounts);
	load.mockImplementation(() => step('browser-load', { launch }));
	return {
		run,
		out,
		build,
		launch,
		contextClose,
		browserClose,
		mounts,
		events,
		stall: (stage: string) => {
			stall = stage;
		}
	};
}
