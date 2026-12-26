import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakeIssueOpener } from '../../../src/commands/development-tooling/factory-command/factoryBuildIssue';
import { PageDecisionsGateService } from '../../../src/services/agents-providers/PageDecisionsGateService';
import type { PageGateInput } from '../../../src/services/agents-providers/PageDecisionsGateService.types';
import { readLedgerEntries } from '../../../src/services/agents-providers/gemini-decisions-service/geminiDecisionsLedger';
import type {
	GeminiDecisionsRequest,
	GeminiDecisionsTransport
} from '../../../src/services/agents-providers/gemini-decisions-service/geminiDecisions.types';

const TINY_PNG =
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

const samplePage: PageGateInput = {
	pageId: 'page.home',
	pageName: 'HomePage',
	route: '/home',
	state: 'default',
	contractSummary: 'Layout: AppShell; Own components: NumberTile, ListGroup, TaskCard',
	viewports: [
		{ viewport: 'desktop', builtPngBase64: TINY_PNG, prototypePngBase64: TINY_PNG },
		{ viewport: 'tablet', builtPngBase64: TINY_PNG, prototypePngBase64: TINY_PNG },
		{ viewport: 'phone', builtPngBase64: TINY_PNG, prototypePngBase64: TINY_PNG }
	]
};

const tempDirs: string[] = [];

async function makeTempLogPath(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), 'page-decisions-gate-test-'));
	tempDirs.push(dir);
	return join(dir, 'gemini-decisions.jsonl');
}

function makeStubTransport(
	responder: (req: GeminiDecisionsRequest) => { noul: number; confidence: number; defect: string }
): { transport: GeminiDecisionsTransport; calls: GeminiDecisionsRequest[] } {
	const calls: GeminiDecisionsRequest[] = [];
	return {
		calls,
		transport: {
			kind: 'live',
			async decide(request) {
				calls.push(request);
				const out = responder(request);
				return {
					inputTokens: 1900,
					answers: {
						matches_prototype_and_contract: { noul: out.noul, confidence: out.confidence },
						primary_defect: { choice: out.defect, confidence: out.confidence }
					}
				};
			}
		}
	};
}

afterEach(async () => {
	vi.restoreAllMocks();
	while (tempDirs.length) {
		const dir = tempDirs.pop();
		if (dir) await rm(dir, { recursive: true, force: true });
	}
});

describe('PageDecisionsGateService', () => {
	it('sends one multimodal request with all device viewports + prototype + contract and passes on yes', async () => {
		const quotaLogPath = await makeTempLogPath();
		const issueOpener = createFakeIssueOpener();
		const { transport, calls } = makeStubTransport(() => ({
			noul: 0.94,
			confidence: 0.91,
			defect: 'none'
		}));
		const gate = new PageDecisionsGateService({
			environment: 'test',
			mock: false,
			transport,
			quotaLogPath,
			issueOpener
		});

		const verdict = await gate.checkPage(samplePage);
		expect(calls).toHaveLength(1);
		const parts = Array.isArray(calls[0].input) ? calls[0].input : [];
		const imageParts = parts.filter(
			(p) => typeof p === 'object' && 'type' in p && p.type === 'image'
		);
		expect(imageParts).toHaveLength(6);
		expect(verdict.passed).toBe(true);
		expect(verdict.yesNo).toBe('yes');
		expect(verdict.defectCode).toBe('none');
		expect(verdict.fixItem).toBeUndefined();
		expect(issueOpener.opened).toHaveLength(0);
	});
});

describe('PageDecisionsGateService failure filing', () => {
	it('fails with a short reason and files a fix item on no or low confidence', async () => {
		const quotaLogPath = await makeTempLogPath();
		const issueOpener = createFakeIssueOpener();
		let step = 0;
		const { transport } = makeStubTransport(() => {
			step += 1;
			return step === 1
				? { noul: 0.12, confidence: 0.89, defect: 'wrong_page_or_state' }
				: { noul: 0.61, confidence: 0.41, defect: 'none' };
		});
		const gate = new PageDecisionsGateService({
			environment: 'test',
			mock: false,
			transport,
			quotaLogPath,
			issueOpener
		});

		const summary = await gate.checkPages([
			samplePage,
			{ ...samplePage, pageId: 'page.tasks', pageName: 'TasksPage', route: '/tasks' }
		]);
		expect(summary.passed).toBe(false);
		expect(summary.failedPages).toBe(2);
		expect(summary.verdicts[0].yesNo).toBe('no');
		expect(summary.verdicts[0].defectCode).toBe('wrong_page_or_state');
		expect(summary.verdicts[0].reason).toContain('Rendered page or state does not match');
		expect(summary.verdicts[1].defectCode).toBe('low_confidence');
		expect(summary.fixItems).toHaveLength(2);
		expect(summary.fixItems[0].title).toBe('Fix page HomePage (/home)');
		expect(summary.fixItems[1].title).toBe('Fix page TasksPage (/tasks)');
	});
});

describe('PageDecisionsGateService guards and mock mode', () => {
	it('runs deterministically in mock mode with zero network calls, logs MOCK, and refuses production', async () => {
		const quotaLogPath = await makeTempLogPath();
		const fetchSpy = vi.spyOn(globalThis, 'fetch');
		const info = vi.fn();
		const gate = new PageDecisionsGateService({
			environment: 'test',
			mock: true,
			quotaLogPath,
			logger: { info, warn: vi.fn() }
		});

		const first = await gate.checkPage(samplePage);
		const second = await gate.checkPage(samplePage);
		expect(fetchSpy).not.toHaveBeenCalled();
		expect(info).toHaveBeenCalledWith('MOCK Gemini Decisions API enabled');
		expect(first.mock).toBe(true);
		expect(first.estimatedUsd).toBe(0);
		expect(first.yesNo).toBe(second.yesNo);
		expect(first.reason).toBe(second.reason);
		expect((await readLedgerEntries(quotaLogPath)).every((e) => e.mock)).toBe(true);

		expect(() => new PageDecisionsGateService({ environment: 'production', mock: true })).toThrow(
			'cannot be enabled in production'
		);
	});

	it('rejects empty page lists and missing viewports before calling the API', async () => {
		const quotaLogPath = await makeTempLogPath();
		const { transport, calls } = makeStubTransport(() => ({
			noul: 0.9,
			confidence: 0.9,
			defect: 'none'
		}));
		const gate = new PageDecisionsGateService({
			environment: 'test',
			mock: false,
			transport,
			quotaLogPath
		});

		await expect(gate.checkPages([])).rejects.toThrow('requires at least one page');
		await expect(gate.checkPage({ ...samplePage, viewports: [] })).rejects.toThrow(
			'requires pageName, contractSummary, and at least one viewport'
		);
		expect(calls).toHaveLength(0);
	});
});
