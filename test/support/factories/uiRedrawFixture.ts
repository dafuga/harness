import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runFactory } from '../../../src/commands/development-tooling/factory-command/factoryRunRunner';
import type { RedrawCase } from './uiRedrawFixture.types';

const devices = ['desktop', 'tablet', 'phone'] as const;

export function boardDoc(title: string, extra = '') {
	return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title></head><body${extra}><main>${title}</main></body></html>`;
}

function reviewReply(clean: boolean, device: string) {
	return {
		status: clean ? 'clean' : 'problems-found',
		passed: clean,
		clean,
		summary: clean ? 'All revised artboards passed.' : `${device}: layout defect`,
		'artboards-reviewed': 3,
		artboards: devices.map((name) => ({
			device: name,
			status: !clean && name === device ? 'failed' : 'passed',
			issues: !clean && name === device ? ['layout defect'] : []
		})),
		issues: clean ? [] : [{ device, issue: 'layout defect' }],
		'structural-problems': []
	};
}

function parseFacts(prompt: string): Record<string, unknown> {
	const marker = '\n\nFacts:\n';
	const index = prompt.indexOf(marker);
	return index < 0
		? {}
		: (JSON.parse(prompt.slice(index + marker.length)) as Record<string, unknown>);
}

function makeModelCaller(
	options: RedrawCase,
	state: { reviews: number; redraws: number; reviewFacts: Record<string, unknown>[] }
) {
	return async ({ stepId, model, prompt }: { stepId: string; model: string; prompt: string }) => {
		if (stepId.startsWith('draw-')) {
			const device = stepId.split('-')[1];
			const doc = boardDoc(`ComparePanel ${device}`);
			return {
				model,
				costUsd: 0,
				data: { [device + '-artboard']: `${device} ComparePanel`, [device + '-html']: doc }
			};
		}
		if (stepId === 'ai-vision-review') {
			state.reviews += 1;
			state.reviewFacts.push(parseFacts(prompt));
			const clean = state.reviews > options.cleanAfter;
			return {
				model,
				costUsd: 0,
				data: { 'self-check-report': reviewReply(clean, options.failDevice) }
			};
		}
		if (stepId === 'redraw-problem-layouts') {
			state.redraws += 1;
			const html =
				state.redraws >= 2 && options.secondRevisedHtml
					? options.secondRevisedHtml
					: options.revisedHtml;
			const artboard = `${options.failDevice} ComparePanel revised ${state.redraws}`;
			const entry = { device: options.failDevice, status: 'revised', artboard };
			return {
				model,
				costUsd: 0,
				data: { 'revised-artboards': [entry], 'revised-html': html }
			};
		}
		throw new Error('Unexpected step ' + stepId);
	};
}

export async function runRedrawScenario(options: RedrawCase) {
	const outDir = mkdtempSync(join(tmpdir(), 'ui-redraw-'));
	const state = { reviews: 0, redraws: 0, reviewFacts: [] as Record<string, unknown>[] };
	const saved: Record<string, unknown>[] = [];
	const inputs = {
		'page-name': 'ComparePanel',
		'canvas-name': 'compare-panel',
		'budget-usd': 1,
		'tracker-item': 'it-99',
		'no-publish': true,
		'paid-call-needed': false
	};
	try {
		const receipt = await runFactory('UIDesignFactory', {
			root: process.cwd(),
			outDir,
			flow: 'main-design-and-publish',
			model: 'muse-ember-1.1:max',
			budgetUsd: 1,
			inputs,
			testActions: new Set(['tracker:read', 'fs:write']),
			outsideAdapter: async (family, action, req) => {
				if (family === 'tracker') return { content: {} };
				if (family === 'fs' && action === 'write') saved.push(req);
				return { ok: true, path: req.path };
			},
			modelCaller: makeModelCaller(options, state)
		});
		return { receipt, ...state, saved };
	} finally {
		rmSync(outDir, { recursive: true, force: true });
	}
}

export const redrawCases = [
	{
		kind: 'clean',
		failDevice: 'tablet' as const,
		cleanAfter: 1,
		revisedHtml: boardDoc('ComparePanel tablet', ' data-revised="true"'),
		status: 'passed',
		redraws: 1,
		reviews: 2
	},
	{
		kind: 'unclean',
		failDevice: 'tablet' as const,
		cleanAfter: 99,
		revisedHtml: boardDoc('ComparePanel tablet', ' data-revised="true"'),
		status: 'failed',
		redraws: 2,
		reviews: 3
	},
	{
		kind: 'invalid',
		failDevice: 'phone' as const,
		cleanAfter: 1,
		revisedHtml: boardDoc('ComparePanel phone').replace(
			'<meta name="viewport" content="width=device-width">',
			''
		),
		status: 'failed',
		redraws: 2,
		reviews: 1
	},
	{
		kind: 'invalid-then-clean',
		failDevice: 'phone' as const,
		cleanAfter: 1,
		revisedHtml: boardDoc('ComparePanel phone').replace(
			'<meta name="viewport" content="width=device-width">',
			''
		),
		secondRevisedHtml: boardDoc('ComparePanel phone', ' data-revised="true"'),
		status: 'passed',
		redraws: 2,
		reviews: 2
	}
];
