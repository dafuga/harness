import { writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { afterEach, expect, test, vi } from 'vitest';
import { executeLoadAndCapture } from '../output/built-factories/UIPlanFactory/steps/load-and-capture/load-and-capture';
import { hostOutsideAdapter } from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { withTempDir } from './support/temporary';

const launch = vi.hoisted(() => vi.fn());
vi.mock('../src/services/planning-collaboration/design-canvas-service/loadChromium', () => ({
	loadChromium: async () => ({ launch })
}));
afterEach(() => {
	vi.unstubAllGlobals();
	vi.resetAllMocks();
});

function element(tag: string, [x, y, width, height]: number[], visible = true) {
	return {
		localName: tag,
		id: '',
		classList: [],
		parentElement: null,
		checkVisibility: () => visible,
		getBoundingClientRect: () => ({ left: x, top: y, right: x + width, bottom: y + height })
	};
}

function mockPage() {
	const nodes = [
		element('main', [0, 0, 320, 240]),
		element('button', [1.2, 3.8, 20.5, 26.8]),
		element('button', [58, 3, 20, 27]),
		element('span', [0, 0, 50, 12], false),
		element('aside', [-2, 0, 18, 40])
	];
	const body = { localName: 'body', children: nodes };
	for (const node of nodes) Object.assign(node, { parentElement: body });
	const querySelectorAll = (selector: string) => {
		if (selector === 'body *') return nodes;
		if (selector === 'button') return nodes.slice(1, 3);
		const index = Number(/:nth-child\((\d+)\)/.exec(selector)?.[1]);
		return index ? [nodes[index - 1]] : nodes.filter((n) => n.localName === selector);
	};
	vi.stubGlobal('document', { body, querySelectorAll });
	vi.stubGlobal('innerWidth', 320);
	vi.stubGlobal('innerHeight', 240);
}

test('capture retains per-board measured instances and skips hidden, full and clipped boxes', async () => {
	await withTempDir('measured-', async (root) => {
		mockPage();
		const evaluate = vi.fn((callback: () => unknown) => callback());
		const page = {
			setContent: vi.fn(),
			evaluate,
			screenshot: async ({ path }: { path: string }) =>
				writeFileSync(path, PNG.sync.write(new PNG({ width: 320, height: 240, fill: true })))
		};
		const context = { route: vi.fn(), newPage: async () => page, close: vi.fn() };
		launch.mockResolvedValue({ newContext: async () => context, close: vi.fn() });
		const host = hostOutsideAdapter(root, root);
		const artboards = [
			{
				id: 'sample',
				width: 320,
				height: 240,
				html: '<main><button>One</button><button>Two</button></main>'
			}
		];
		const result = await executeLoadAndCapture(
			{ manifestPath: 'sample.json' },
			{
				'filesystem.read-design-manifest': async () => ({
					content: { decision: 'approved', artboards }
				}),
				'playwright.launch': (action, req) => host('playwright.launch', action, req)
			}
		);
		expect(result['artboard captures']).toMatchObject([
			{
				id: 'sample',
				domBounds: [
					{ selector: 'button:nth-child(2)', x: 1, y: 3, width: 21, height: 28 },
					{ selector: 'button:nth-child(3)', x: 58, y: 3, width: 20, height: 27 }
				]
			}
		]);
		expect(evaluate).toHaveBeenCalledOnce();
		expect(context.close).toHaveBeenCalledOnce();
	});
});
