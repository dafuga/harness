import { beforeEach, test, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { attachCanvas } from '../../src/services/planning-collaboration/design-canvas-service/attachCanvas';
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

const canvas: DesignCanvasData = {
	name: 'cards',
	title: 'Cards',
	boards: [
		{
			file: 'Desktop.html',
			title: 'Desktop',
			width: 1440,
			height: 900,
			x: 0,
			y: 0,
			html: '',
			problem: null
		}
	]
};
const args = { root: '/fake/root', item: 'ab12cd', stage: 'design' as const };
const options = { encoding: 'utf8', timeout: 30_000 };

/** Answers `show` with `show`, and reads the artifact file the way the tracker would. */
function stubTracker(show: unknown, failWrite = false) {
	const seen: { file: string; json: string } = { file: '', json: '' };
	vi.mocked(execFileSync).mockImplementation(((_cmd: string, cliArgs: string[]) => {
		if (cliArgs[0] === 'show') return JSON.stringify(show);
		seen.file = cliArgs[3];
		seen.json = readFileSync(cliArgs[3], 'utf8');
		if (failWrite) throw new Error('tracker failed');
		return '';
	}) as never);
	return seen;
}

function thrownBy(run: () => unknown): Error {
	try {
		run();
	} catch (caught) {
		return caught as Error;
	}
	throw new Error('expected a throw');
}

beforeEach(() => vi.clearAllMocks());

test('attachCanvas records the canvas artifact through the tracker', () => {
	const seen = stubTracker({});
	const result = attachCanvas(canvas, args);
	const expected = {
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
	};
	expect(result).toEqual(expected);
	expect(JSON.parse(seen.json)).toEqual(result);
	expect(seen.file.endsWith('artifact.json')).toBe(true);
	expect(existsSync(dirname(seen.file))).toBe(false);
	expect(committedCanvas).toHaveBeenCalledWith('/fake/root', 'designs/cards');
	expect(execFileSync).toHaveBeenNthCalledWith(1, 'tracker', ['show', 'ab12cd', '--json'], options);
	expect(execFileSync).toHaveBeenNthCalledWith(
		2,
		'tracker',
		['artifact', 'ab12cd', 'design', seen.file],
		options
	);
	recordExampleCases(
		{
			unitId: 'service.planning-collaboration-design-canvas-service-attach-canvas',
			symbol: 'attachCanvas',
			state: 'records-artifact',
			evidence: 'examples-cases',
			file: 'records-artifact.json'
		},
		[{ name: 'attach writes the canvas artifact', input: args, output: result }]
	);
});

test('attachCanvas keeps other stage pages and puts the viewer link first', () => {
	stubTracker({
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
	});
	const result = attachCanvas(canvas, {
		...args,
		viewer: 'https://hub.example.invalid/projects/p1/'
	});
	expect(result.pages?.map((page) => page.name)).toEqual(['Other', 'Cards · Desktop']);
	expect(result.links?.[0]).toEqual({
		label: 'Cards · open canvas',
		url: 'https://hub.example.invalid/projects/p1/designs/cards?branch=main'
	});
	expect(result.links?.[1]?.label).toBe('Cards · committed canvas');
	recordExampleCases(
		{
			unitId: 'service.planning-collaboration-design-canvas-service-attach-canvas',
			symbol: 'attachCanvas',
			state: 'keeps-existing-and-viewer',
			evidence: 'examples-cases',
			file: 'keeps-existing-and-viewer.json'
		},
		[{ name: 'keep other pages and add viewer', input: args, output: result }]
	);
});

test('attachCanvas refuses a malformed tracker item id before any command', () => {
	const refused = ['', 'abc', 'AB12CD', 'a'.repeat(21), '--x12'];
	for (const item of refused) {
		const error = thrownBy(() => attachCanvas(canvas, { ...args, item }));
		expect(error.name).toBe('DesignCanvasError');
		expect(error.message).toBe('--item is a tracker id.');
	}
	expect(execFileSync).not.toHaveBeenCalled();
	expect(committedCanvas).not.toHaveBeenCalled();
	stubTracker({});
	expect(() => attachCanvas(canvas, { ...args, item: 'abcd' })).not.toThrow();
	recordExampleCases(
		{
			unitId: 'service.planning-collaboration-design-canvas-service-attach-canvas',
			symbol: 'attachCanvas',
			state: 'invalid-item-id',
			evidence: 'examples-cases',
			file: 'invalid-item-id.json'
		},
		[
			{
				name: 'malformed item id is refused',
				input: { ...args, item: '--x12' },
				error: '--item is a tracker id.'
			},
			{ name: 'four character item id is accepted', input: { ...args, item: 'abcd' }, output: null }
		]
	);
});

test('attachCanvas stops when the canvas is not committed', () => {
	vi.mocked(committedCanvas).mockImplementationOnce(() => {
		throw new Error('Commit designs/cards before attaching it.');
	});
	expect(() => attachCanvas(canvas, args)).toThrow('Commit designs/cards before attaching it.');
	expect(execFileSync).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId: 'service.planning-collaboration-design-canvas-service-attach-canvas',
			symbol: 'attachCanvas',
			state: 'uncommitted-stops',
			evidence: 'examples-cases',
			file: 'uncommitted-stops.json'
		},
		[
			{
				name: 'uncommitted canvas is refused',
				input: args,
				error: 'Commit designs/cards before attaching it.'
			}
		]
	);
});

test('attachCanvas propagates a failed tracker write and removes the temp folder', () => {
	const seen = stubTracker({}, true);
	expect(() => attachCanvas(canvas, args)).toThrow('tracker failed');
	expect(existsSync(dirname(seen.file))).toBe(false);
	recordExampleCases(
		{
			unitId: 'service.planning-collaboration-design-canvas-service-attach-canvas',
			symbol: 'attachCanvas',
			state: 'write-failure-cleans-up',
			evidence: 'examples-cases',
			file: 'write-failure-cleans-up.json'
		},
		[{ name: 'tracker write failure propagates', input: args, error: 'tracker failed' }]
	);
});
