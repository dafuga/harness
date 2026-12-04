import { beforeEach, describe, expect, test, vi } from 'vitest';
import { inspectPlanBoard } from '../../../src/commands/development-tooling/build-command/designPlanArtboard';
import { openPartPage } from '../../../src/commands/development-tooling/build-command/part-tester/partPage';

const launches = vi.hoisted(() => [] as string[][]);
const browser = vi.hoisted(() => {
	const page = { setContent: async () => undefined };
	const context = { route: async () => undefined, newPage: async () => page };
	const opened = { newContext: async () => context, close: async () => undefined };
	const launch = async (options?: { args?: string[] }) => {
		launches.push(options?.args ?? []);
		return opened;
	};
	return { launch };
});
vi.mock('@playwright/test', () => ({ chromium: browser }));
vi.mock('../../../src/services/planning-collaboration/design-canvas-service/loadChromium', () => ({
	loadChromium: async () => browser
}));

const grayText = '--disable-lcd-text';
beforeEach(() => void launches.splice(0));

describe('the design and the built part are pictured with text in one mode', () => {
	// dcnuc3, 4 Dec: Open plan, Discuss and Plan step row failed 15-47% unmatched against crops
	// with gray text, because the tester's browser drew the same text with coloured LCD edges.
	test('the plan pictures an artboard with gray text', async () => {
		await inspectPlanBoard('.', '<html></html>', async () => undefined);
		expect(launches).toEqual([[grayText]]);
	});

	test('the tester pictures the built part with gray text, as the plan does', async () => {
		await (await openPartPage('')).close();
		await inspectPlanBoard('.', '<html></html>', async () => undefined);
		expect(launches[0]).toEqual([grayText]);
		expect(launches[1]).toEqual(launches[0]);
	});

	test('the tester leaves LCD text on only for a crop stored with LCD text', async () => {
		await (await openPartPage('', undefined, 'lcd')).close();
		await (await openPartPage('', undefined, 'gray')).close();
		expect(launches).toEqual([[], [grayText]]);
	});
});
