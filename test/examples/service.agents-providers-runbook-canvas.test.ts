import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { RunbookCanvasService } from '../../src/services/agents-providers/RunbookCanvasService';
import type { RunbookCanvasState } from '../../src/core/agents-providers/runbookCanvas.types';

const UNIT = 'service.agents-providers-runbook-canvas';
const OPTIONS = { title: 'QA', allowedOrigins: [], channels: ['C1'] };
const MD =
	'# QA\n\nRead-only copy of the project QA runbooks. Edits happen in the repository.\n\n- Alpha\n\n# Alpha\nStep\n';
const DIGEST = '4e6420859c89ee21452e4e3bf4667d635ba42847ef668669c156f695c9d13aa8';

function makePorts(state: RunbookCanvasState | undefined) {
	return {
		readRunbooks: vi.fn(async () => [{ path: 'a.md', markdown: '# Alpha\nStep' }]),
		loadState: vi.fn(async () => state),
		saveState: vi.fn(async () => undefined),
		create: vi.fn(async () => 'F1'),
		replace: vi.fn(async () => undefined),
		share: vi.fn(async () => undefined)
	};
}

function record(state: string, name: string, input: unknown, output: unknown): void {
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: 'RunbookCanvasService.sync',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		[{ name, input, output }]
	);
}

test('first sync creates, shares, then saves the canvas', async () => {
	const ports = makePorts(undefined);
	const result = await new RunbookCanvasService(ports, OPTIONS).sync();
	expect(result).toEqual({ status: 'created', canvasId: 'F1' });
	expect(ports.create).toHaveBeenCalledWith('QA', MD);
	expect(ports.share).toHaveBeenCalledWith('F1', ['C1']);
	expect(ports.saveState).toHaveBeenCalledWith({ canvasId: 'F1', digest: DIGEST });
	expect(ports.replace).not.toHaveBeenCalled();
	const order = [ports.create, ports.share, ports.saveState].map(
		(fn) => fn.mock.invocationCallOrder[0]
	);
	expect(order).toEqual([...order].sort((a, b) => a - b));
	record('first-sync-creates', 'first sync creates the canvas', 'no saved state', result);
});

test('a matching digest writes nothing', async () => {
	const ports = makePorts({ canvasId: 'F9', digest: DIGEST });
	const result = await new RunbookCanvasService(ports, OPTIONS).sync();
	expect(result).toEqual({ status: 'unchanged', canvasId: 'F9' });
	expect(ports.create).not.toHaveBeenCalled();
	expect(ports.replace).not.toHaveBeenCalled();
	expect(ports.share).not.toHaveBeenCalled();
	expect(ports.saveState).not.toHaveBeenCalled();
	record('unchanged-writes-nothing', 'matching digest is unchanged', 'digest matches', result);
});

test('a different digest replaces the same canvas without resharing', async () => {
	const ports = makePorts({ canvasId: 'F9', digest: 'old' });
	const result = await new RunbookCanvasService(ports, OPTIONS).sync();
	expect(result).toEqual({ status: 'updated', canvasId: 'F9' });
	expect(ports.replace).toHaveBeenCalledWith('F9', MD);
	expect(ports.saveState).toHaveBeenCalledWith({ canvasId: 'F9', digest: DIGEST });
	expect(ports.create).not.toHaveBeenCalled();
	expect(ports.share).not.toHaveBeenCalled();
	record('changed-replaces', 'changed digest replaces the canvas', 'digest old', result);
});

test('a failed replace leaves the saved state untouched', async () => {
	const ports = makePorts({ canvasId: 'F9', digest: 'old' });
	ports.replace.mockRejectedValueOnce(new Error('down'));
	const service = new RunbookCanvasService(ports, OPTIONS);
	await expect(service.sync()).rejects.toThrow('down');
	expect(ports.saveState).not.toHaveBeenCalled();
	record('replace-failure-keeps-state', 'failed replace keeps state', 'replace fails', 'down');
});

test('a failed share rejects without saving the new canvas', async () => {
	const ports = makePorts(undefined);
	ports.share.mockRejectedValueOnce(new Error('no access'));
	const service = new RunbookCanvasService(ports, OPTIONS);
	await expect(service.sync()).rejects.toThrow('no access');
	expect(ports.create).toHaveBeenCalledTimes(1);
	expect(ports.saveState).not.toHaveBeenCalled();
	record('share-failure-not-saved', 'failed share is not saved', 'share fails', 'no access');
});
