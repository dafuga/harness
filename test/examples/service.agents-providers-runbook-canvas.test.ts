import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { RunbookCanvasService } from '../../src/services/agents-providers/RunbookCanvasService';
import type {
	RunbookCanvasPorts,
	RunbookCanvasState
} from '../../src/core/agents-providers/runbookCanvas.types';

const MD =
	'# QA\n\nRead-only copy of the project QA runbooks. Edits happen in the repository.\n\n- Alpha\n\n# Alpha\nStep\n';
const DIGEST = '4e6420859c89ee21452e4e3bf4667d635ba42847ef668669c156f695c9d13aa8';
const runbooks = [{ path: 'a.md', markdown: '# Alpha\nStep' }];
const options = { title: 'QA', allowedOrigins: [] as string[], channels: ['C1'] };

function makePorts(
	state: RunbookCanvasState | undefined,
	overrides: Partial<RunbookCanvasPorts> = {}
): RunbookCanvasPorts {
	return {
		readRunbooks: vi.fn().mockResolvedValue(runbooks),
		loadState: vi.fn().mockResolvedValue(state),
		saveState: vi.fn().mockResolvedValue(undefined),
		create: vi.fn().mockResolvedValue('F1'),
		replace: vi.fn().mockResolvedValue(undefined),
		share: vi.fn().mockResolvedValue(undefined),
		...overrides
	};
}

test('first-sync-creates', async () => {
	const ports = makePorts(undefined);
	const result = await new RunbookCanvasService(ports, options).sync();
	expect(result).toEqual({ status: 'created', canvasId: 'F1' });
	expect(ports.create).toHaveBeenCalledWith('QA', MD);
	expect(ports.share).toHaveBeenCalledWith('F1', ['C1']);
	expect(ports.saveState).toHaveBeenCalledWith({ canvasId: 'F1', digest: DIGEST });
	expect(ports.replace).not.toHaveBeenCalled();
	const createOrder = vi.mocked(ports.create).mock.invocationCallOrder[0];
	const shareOrder = vi.mocked(ports.share).mock.invocationCallOrder[0];
	const saveOrder = vi.mocked(ports.saveState).mock.invocationCallOrder[0];
	expect(createOrder).toBeLessThan(shareOrder);
	expect(shareOrder).toBeLessThan(saveOrder);
	recordExampleCases(
		{
			unitId: 'service.agents-providers-runbook-canvas',
			symbol: 'RunbookCanvasService',
			state: 'first-sync-creates',
			evidence: 'examples-cases',
			file: 'first-sync-creates.json'
		},
		[
			{
				name: 'no saved state creates, shares, then saves the canvas',
				input: { options, runbooks, state: null },
				output: { status: 'created', canvasId: 'F1' }
			}
		]
	);
});

test('unchanged-writes-nothing', async () => {
	const state = { canvasId: 'F9', digest: DIGEST };
	const ports = makePorts(state);
	const result = await new RunbookCanvasService(ports, options).sync();
	expect(result).toEqual({ status: 'unchanged', canvasId: 'F9' });
	expect(ports.create).not.toHaveBeenCalled();
	expect(ports.replace).not.toHaveBeenCalled();
	expect(ports.share).not.toHaveBeenCalled();
	expect(ports.saveState).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId: 'service.agents-providers-runbook-canvas',
			symbol: 'RunbookCanvasService',
			state: 'unchanged-writes-nothing',
			evidence: 'examples-cases',
			file: 'unchanged-writes-nothing.json'
		},
		[
			{
				name: 'matching digest reports unchanged and writes nothing',
				input: { options, runbooks, state },
				output: { status: 'unchanged', canvasId: 'F9' }
			}
		]
	);
});

test('changed-replaces', async () => {
	const state = { canvasId: 'F9', digest: 'old' };
	const ports = makePorts(state);
	const result = await new RunbookCanvasService(ports, options).sync();
	expect(result).toEqual({ status: 'updated', canvasId: 'F9' });
	expect(ports.replace).toHaveBeenCalledWith('F9', MD);
	expect(ports.saveState).toHaveBeenCalledWith({ canvasId: 'F9', digest: DIGEST });
	expect(ports.create).not.toHaveBeenCalled();
	expect(ports.share).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId: 'service.agents-providers-runbook-canvas',
			symbol: 'RunbookCanvasService',
			state: 'changed-replaces',
			evidence: 'examples-cases',
			file: 'changed-replaces.json'
		},
		[
			{
				name: 'different digest replaces the same canvas without resharing',
				input: { options, runbooks, state },
				output: { status: 'updated', canvasId: 'F9' }
			}
		]
	);
});

test('replace-failure-keeps-state', async () => {
	const state = { canvasId: 'F9', digest: 'old' };
	const ports = makePorts(state, { replace: vi.fn().mockRejectedValue(new Error('down')) });
	await expect(new RunbookCanvasService(ports, options).sync()).rejects.toThrow('down');
	expect(ports.saveState).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId: 'service.agents-providers-runbook-canvas',
			symbol: 'RunbookCanvasService',
			state: 'replace-failure-keeps-state',
			evidence: 'examples-cases',
			file: 'replace-failure-keeps-state.json'
		},
		[
			{
				name: 'failed replace rejects and leaves saved state untouched',
				input: { options, runbooks, state },
				error: 'down'
			}
		]
	);
});

test('share-failure-not-saved', async () => {
	const ports = makePorts(undefined, {
		share: vi.fn().mockRejectedValue(new Error('no access'))
	});
	await expect(new RunbookCanvasService(ports, options).sync()).rejects.toThrow('no access');
	expect(ports.create).toHaveBeenCalledTimes(1);
	expect(ports.saveState).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId: 'service.agents-providers-runbook-canvas',
			symbol: 'RunbookCanvasService',
			state: 'share-failure-not-saved',
			evidence: 'examples-cases',
			file: 'share-failure-not-saved.json'
		},
		[
			{
				name: 'failed share rejects without saving the new canvas',
				input: { options, runbooks, state: null },
				error: 'no access'
			}
		]
	);
});
