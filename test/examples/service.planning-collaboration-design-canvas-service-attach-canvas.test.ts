import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { attachCanvas } from '../../src/services/planning-collaboration/design-canvas-service/attachCanvas';
import type { Attach } from '../../src/services/planning-collaboration/design-canvas-service/attachCanvas.types';
import { committedCanvas } from '../../src/services/planning-collaboration/design-canvas-service/committedCanvas';
import type { DesignCanvasData } from '../../packages/reports/src/utils/planning-collaboration/designCanvas.types';

vi.mock('node:child_process', () => ({ execFileSync: vi.fn() }));
vi.mock('../../src/services/planning-collaboration/design-canvas-service/committedCanvas', () => ({
	committedCanvas: vi.fn(() => ({
		commit: 'abc123',
		repository: 'https://github.com/acme/app',
		branch: 'main'
	}))
}));

const canvas = {
	name: 'cards',
	title: 'Cards',
	boards: [{ file: 'Desktop.html', title: 'Desktop', width: 1440, height: 900 }]
} as DesignCanvasData;
const args = { root: '/fake/root', item: 'ab12cd', stage: 'design' } as Attach;
const options = { encoding: 'utf8', timeout: 30000 };
const source = { commit: 'abc123', repository: 'https://github.com/acme/app', branch: 'main' };
const runner = vi.mocked(execFileSync);
const committed = vi.mocked(committedCanvas);
const unit = {
	unitId: 'service.planning-collaboration-design-canvas-service-attach-canvas',
	symbol: 'attachCanvas'
};

/** Fakes the tracker: `show` returns the given text; `artifact` runs `onArtifact` with the temp file. */
function fakeTracker(show: string, onArtifact: (file: string) => void = () => {}) {
	runner.mockImplementation(((_cmd: string, cmdArgs: string[]) => {
		if (cmdArgs[0] === 'show') return show;
		onArtifact(cmdArgs[3]);
		return '';
	}) as never);
}

function errorOf(run: () => unknown): Error | undefined {
	try {
		run();
	} catch (caught) {
		return caught as Error;
	}
	return undefined;
}

beforeEach(() => {
	vi.clearAllMocks();
	committed.mockImplementation(() => source);
});

test('attachCanvas records the built artifact through the tracker', () => {
	let captured = '';
	fakeTracker(JSON.stringify({}), (file) => {
		captured = readFileSync(file, 'utf8');
	});
	const result = attachCanvas(canvas, args);
	const file = String(runner.mock.calls[1]?.[1]?.[3]);
	expect(file).toMatch(/artifact\.json$/);
	expect(runner.mock.calls).toEqual([
		['tracker', ['show', 'ab12cd', '--json'], options],
		['tracker', ['artifact', 'ab12cd', 'design', file], options]
	]);
	expect(committed).toHaveBeenCalledWith('/fake/root', 'designs/cards');
	expect(result).toEqual({
		pages: [
			{
				name: 'Cards · Desktop',
				links: [
					{
						label: 'Desktop artboard (1440x900)',
						url: 'https://github.com/acme/app/blob/abc123/designs/cards/Desktop.html'
					}
				]
			}
		],
		links: [
			{
				label: 'Cards · committed canvas',
				url: 'https://github.com/acme/app/tree/abc123/designs/cards'
			}
		]
	});
	expect(JSON.parse(captured)).toEqual(result);
	expect(existsSync(file)).toBe(false);
	recordExampleCases(
		{
			...unit,
			state: 'records-artifact',
			evidence: 'examples-cases',
			file: 'records-artifact.json'
		},
		[{ name: 'builds and records the canvas artifact', input: { canvas, args }, output: result }]
	);
});

test('attachCanvas keeps other stage pages and adds the viewer link first', () => {
	const shown = {
		planning: {
			artifacts: {
				design: {
					pages: [
						{ name: 'Other', links: [] },
						{ name: 'Cards · Old', links: [] }
					],
					links: []
				}
			}
		}
	};
	fakeTracker(JSON.stringify(shown));
	const viewer = 'https://hub.example.invalid/projects/p1/';
	const result = attachCanvas(canvas, { ...args, viewer });
	expect(result.pages?.map((page) => page.name)).toEqual(['Other', 'Cards · Desktop']);
	expect(result.links?.[0]).toEqual({
		label: 'Cards · open canvas',
		url: 'https://hub.example.invalid/projects/p1/designs/cards?branch=main'
	});
	expect(result.links?.[1].label).toBe('Cards · committed canvas');
	recordExampleCases(
		{
			...unit,
			state: 'keeps-existing-and-viewer',
			evidence: 'examples-cases',
			file: 'keeps-existing-and-viewer.json'
		},
		[
			{
				name: 'keeps other pages and prepends the viewer link',
				input: { canvas, args: { ...args, viewer }, shown },
				output: result
			}
		]
	);
});

test('attachCanvas refuses a malformed item id before any command runs', () => {
	const bad = ['', 'abc', 'AB12CD', 'a'.repeat(21), '--x12'];
	const cases = bad.map((item) => {
		const error = errorOf(() => attachCanvas(canvas, { ...args, item }));
		expect(error?.name).toBe('DesignCanvasError');
		expect(error?.message).toBe('--item is a tracker id.');
		return {
			name: `rejects item ${JSON.stringify(item)}`,
			input: { item },
			error: { name: error?.name, message: error?.message }
		};
	});
	expect(runner).not.toHaveBeenCalled();
	expect(committed).not.toHaveBeenCalled();
	fakeTracker(JSON.stringify({}));
	attachCanvas(canvas, { ...args, item: 'abcd' });
	expect(runner).toHaveBeenCalled();
	recordExampleCases(
		{ ...unit, state: 'invalid-item-id', evidence: 'examples-cases', file: 'invalid-item-id.json' },
		[
			...cases,
			{ name: 'accepts a four-character id', input: { item: 'abcd' }, output: { accepted: true } }
		]
	);
});

test('attachCanvas stops at an uncommitted canvas and never calls the tracker', () => {
	const message = 'Commit designs/cards before attaching it.';
	committed.mockImplementation(() => {
		throw new Error(message);
	});
	const error = errorOf(() => attachCanvas(canvas, args));
	expect(error?.message).toBe(message);
	expect(runner).not.toHaveBeenCalled();
	recordExampleCases(
		{
			...unit,
			state: 'uncommitted-stops',
			evidence: 'examples-cases',
			file: 'uncommitted-stops.json'
		},
		[
			{
				name: 'uncommitted canvas stops before the tracker',
				input: { canvas, args },
				error: { name: error?.name, message: error?.message }
			}
		]
	);
});

test('attachCanvas propagates a tracker write failure and removes its temp folder', () => {
	let saved = '';
	fakeTracker(JSON.stringify({}), (file) => {
		saved = file;
		throw new Error('tracker failed');
	});
	const error = errorOf(() => attachCanvas(canvas, args));
	expect(error?.message).toBe('tracker failed');
	expect(existsSync(dirname(saved))).toBe(false);
	recordExampleCases(
		{
			...unit,
			state: 'write-failure-cleans-up',
			evidence: 'examples-cases',
			file: 'write-failure-cleans-up.json'
		},
		[
			{
				name: 'tracker write failure propagates and cleans up',
				input: { canvas, args },
				error: { name: error?.name, message: error?.message }
			}
		]
	);
});
