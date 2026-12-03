import { createHash } from 'node:crypto';
import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { RunbookCanvasService } from '../../src/services/agents-providers/RunbookCanvasService';
import type {
	RunbookCanvasPorts,
	RunbookCanvasState
} from '../../src/core/agents-providers/runbookCanvas.types';

const unitId = 'service.agents-providers-runbook-canvas';
const symbol = 'RunbookCanvasService';
const evidence = 'examples-cases';
const options = { title: 'QA runbooks', allowedOrigins: [], channels: ['C1'] };
const runbooks = [{ path: 'docs/qa.md', markdown: '# Login\nSteps' }];

function sha256(text: string): string {
	return createHash('sha256').update(text).digest('hex');
}

function makePorts() {
	return {
		readRunbooks: vi.fn(async () => runbooks),
		loadState: vi.fn<RunbookCanvasPorts['loadState']>(async () => undefined),
		saveState: vi.fn<RunbookCanvasPorts['saveState']>(async () => undefined),
		create: vi.fn<RunbookCanvasPorts['create']>(async () => 'F1'),
		replace: vi.fn<RunbookCanvasPorts['replace']>(async () => undefined),
		share: vi.fn<RunbookCanvasPorts['share']>(async () => undefined)
	};
}

function record(state: string, name: string, input: unknown, output: unknown) {
	recordExampleCases({ unitId, symbol, state, evidence, file: `${state}.json` }, [
		{ name, input, output }
	]);
}

test('Creates, shares and records a canvas on the first sync', async () => {
	const ports = makePorts();
	const result = await new RunbookCanvasService(ports, options).sync();

	expect(result).toEqual({ status: 'created', canvasId: 'F1' });
	expect(ports.create).toHaveBeenCalledTimes(1);
	const [[title, markdown]] = ports.create.mock.calls;
	expect(title).toBe('QA runbooks');
	expect(markdown).toContain('- Login');
	expect(ports.share).toHaveBeenCalledWith('F1', ['C1']);
	// The canvas id is saved before sharing so an interrupted sync replaces and shares it later.
	expect(ports.saveState).toHaveBeenNthCalledWith(1, { canvasId: 'F1', digest: '' });
	expect(ports.saveState).toHaveBeenLastCalledWith({ canvasId: 'F1', digest: sha256(markdown) });
	record(
		'creates-and-shares-canvas-first-time',
		'first sync with no saved state creates, shares and records the canvas',
		{ options, runbooks, savedState: null, channels: options.channels },
		result
	);
});

test('Writes nothing when the content digest is unchanged', async () => {
	const ports = makePorts();
	const service = new RunbookCanvasService(ports, options);
	await service.sync();
	const [saved] = ports.saveState.mock.calls.at(-1) ?? [];

	ports.loadState.mockResolvedValue(saved);
	ports.create.mockClear();
	ports.replace.mockClear();
	ports.saveState.mockClear();
	const result = await service.sync();

	expect(result).toEqual({ status: 'unchanged', canvasId: 'F1' });
	expect(ports.create).not.toHaveBeenCalled();
	expect(ports.replace).not.toHaveBeenCalled();
	expect(ports.saveState).not.toHaveBeenCalled();
	record(
		'unchanged-when-digest-matches',
		'second sync with the saved digest writes nothing',
		{ options, runbooks, savedState: saved },
		result
	);
});

test('Replaces the canvas when the content changed', async () => {
	const ports = makePorts();
	const saved: RunbookCanvasState = { canvasId: 'F9', digest: 'old' };
	ports.loadState.mockResolvedValue(saved);
	const result = await new RunbookCanvasService(ports, options).sync();

	expect(result).toEqual({ status: 'updated', canvasId: 'F9' });
	expect(ports.replace).toHaveBeenCalledTimes(1);
	const [[canvasId, markdown]] = ports.replace.mock.calls;
	expect(canvasId).toBe('F9');
	expect(markdown).toContain('- Login');
	const [[state]] = ports.saveState.mock.calls;
	expect(state.canvasId).toBe('F9');
	expect(state.digest).toMatch(/^[0-9a-f]{64}$/);
	expect(state.digest).toBe(sha256(markdown));
	expect(ports.create).not.toHaveBeenCalled();
	expect(ports.share).not.toHaveBeenCalled();
	record(
		'replaces-canvas-when-content-changed',
		'saved digest differs from the rendered runbooks so the existing canvas is replaced',
		{ options, runbooks, savedState: saved },
		result
	);
});
