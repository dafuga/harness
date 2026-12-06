import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	boardGap,
	canvasBoards
} from '../../packages/reports/src/utils/planning-collaboration/canvasBoards';
import type { CanvasManifest } from '../../packages/reports/src/utils/planning-collaboration/designCanvas.types';

test('Keeps explicitly positioned artboards', () => {
	const manifest: CanvasManifest = {
		schemaVersion: 1,
		title: 'Positioned canvas',
		artboards: [{ file: 'fixed.html', title: 'Fixed', x: 20, y: 30 }]
	};
	const sources = new Map([['fixed.html', '<meta name="artboard-size" content="400x300">']]);
	const boards = canvasBoards(manifest, sources);
	expect(boards).toMatchObject([{ x: 20, y: 30, width: 400, height: 300, problem: null }]);
	recordExampleCases(
		{
			unitId: 'reports.function.planning-collaboration-canvas-boards',
			symbol: 'canvasBoards',
			state: 'keeps-explicitly-positioned-artboards',
			evidence: 'examples-cases',
			file: 'keeps-explicitly-positioned-artboards.json'
		},
		[
			{
				name: 'one fixed 400 by 300 artboard at 20,30',
				input: { manifest, sources: Object.fromEntries(sources) },
				output: boards
			}
		]
	);
	expect(boardGap).toBe(80);
	recordExampleCases(
		{
			unitId: 'reports.function.planning-collaboration-canvas-boards',
			symbol: 'boardGap',
			state: 'keeps-explicitly-positioned-artboards',
			evidence: 'examples-cases',
			file: 'keeps-explicitly-positioned-artboards.json'
		},
		[{ name: 'canvas spacing constant', input: {}, output: boardGap }]
	);
});

test('Places automatic artboards to the right of the fixed one', () => {
	const manifest: CanvasManifest = {
		schemaVersion: 1,
		title: 'Mixed canvas',
		artboards: [
			{ file: 'fixed.html', title: 'Fixed', x: 20, y: 0 },
			{ file: 'first.html', title: 'First' },
			{ file: 'second.html', title: 'Second' }
		]
	};
	const sources = new Map([
		['fixed.html', '<meta name="artboard-size" content="400x300">'],
		['first.html', '<meta name="artboard-size" content="300x200">'],
		['second.html', '<meta name="artboard-size" content="200x100">']
	]);
	const boards = canvasBoards(manifest, sources);
	expect(boards.map(({ title, x, y }) => ({ title, x, y }))).toEqual([
		{ title: 'Fixed', x: 20, y: 0 },
		{ title: 'First', x: 500, y: 0 },
		{ title: 'Second', x: 880, y: 0 }
	]);
	recordExampleCases(
		{
			unitId: 'reports.function.planning-collaboration-canvas-boards',
			symbol: 'canvasBoards',
			state: 'places-automatic-artboards-to-the-right-of-the-fixed-one',
			evidence: 'examples-cases',
			file: 'places-automatic-artboards-to-the-right-of-the-fixed-one.json'
		},
		[
			{
				name: 'fixed board followed by automatic 300 and 200 pixel boards',
				input: { manifest, sources: Object.fromEntries(sources) },
				output: boards
			}
		]
	);
});

test('Starts at the origin when an artboard has no position', () => {
	const manifest: CanvasManifest = {
		schemaVersion: 1,
		title: 'Automatic canvas',
		artboards: [
			{ file: 'first.html', title: 'First' },
			{ file: 'second.html', title: 'Second' }
		]
	};
	const sources = new Map([
		['first.html', '<meta name="artboard-size" content="300x200">'],
		['second.html', '<meta name="artboard-size" content="300x200">']
	]);
	const boards = canvasBoards(manifest, sources);
	expect(boards.map(({ x, y }) => ({ x, y }))).toEqual([
		{ x: 0, y: 0 },
		{ x: 380, y: 0 }
	]);
	recordExampleCases(
		{
			unitId: 'reports.function.planning-collaboration-canvas-boards',
			symbol: 'canvasBoards',
			state: 'starts-at-the-origin-when-an-artboard-has-no-position',
			evidence: 'examples-cases',
			file: 'starts-at-the-origin-when-an-artboard-has-no-position.json'
		},
		[
			{
				name: 'two automatic 300 pixel boards',
				input: { manifest, sources: Object.fromEntries(sources) },
				output: boards
			}
		]
	);
});

test('Reports missing or unsized artboard files', () => {
	const manifest: CanvasManifest = {
		schemaVersion: 1,
		title: 'Unavailable canvas',
		artboards: [
			{ file: 'missing.html', title: 'Missing' },
			{ file: 'unsized.html', title: 'Unsized' }
		]
	};
	const sources = new Map([['unsized.html', '']]);
	const boards = canvasBoards(manifest, sources);
	expect(boards).toMatchObject([
		{ width: 1440, height: 900, problem: 'The artboard file is missing.' },
		{
			width: 1440,
			height: 900,
			html: '',
			problem: 'The artboard declares no usable artboard-size.'
		}
	]);
	recordExampleCases(
		{
			unitId: 'reports.function.planning-collaboration-canvas-boards',
			symbol: 'canvasBoards',
			state: 'reports-missing-or-unsized-artboard-files',
			evidence: 'examples-cases',
			file: 'reports-missing-or-unsized-artboard-files.json'
		},
		[
			{
				name: 'missing file and present empty markup without a size meta',
				input: { manifest, sources: Object.fromEntries(sources) },
				output: boards
			}
		]
	);
});
