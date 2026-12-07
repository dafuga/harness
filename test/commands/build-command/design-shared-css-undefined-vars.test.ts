import type { Browser } from '@playwright/test';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { drawLayout } from '../../../src/commands/development-tooling/build-command/designFromReferences';
import type { DrawSession } from '../../../src/commands/development-tooling/build-command/designReferenceDrawing.types';
import { loadChromium } from '../../../src/services/planning-collaboration/design-canvas-service/loadChromium';
import type { RecordedDesignCall } from '../../support/design-split-fixture';
import { withTempDir } from '../../support/temporary';

const runner = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock(
	'../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall',
	() => ({ structuredDesignCall: runner.call })
);

let browser: Browser;

beforeAll(async () => {
	browser = await (await loadChromium(process.cwd())).launch();
}, 60_000);

afterAll(async () => {
	await browser?.close();
});

function answerSharedOnlyCall(req: RecordedDesignCall) {
	if (/outline/i.test(req.prompt) && /sections/i.test(req.prompt)) {
		return {
			title: 'RevisionPickerDialog: desktop',
			pageClass: 'rev-dialog',
			sharedCss:
				'.rev-dialog { font-family: var(--hx-madeup-font, system-ui); border-radius: var(--hx-madeup-radius); }',
			sections: [
				{ id: 'hdr', title: 'Header', kind: 'header', spec: 'Dialog title.' },
				{ id: 'body', title: 'Revisions', kind: 'list', spec: 'Revision rows.' }
			]
		};
	}
	if (req.prompt.includes('id: hdr')) {
		return { css: '', html: '<header><h1>Choose revision</h1></header>' };
	}
	return {
		css: '',
		html: '<div><p>main · 5b3a078 · Verified clean on staging and ready to pick</p></div>'
	};
}

function answerSharedAndBodyCall(req: RecordedDesignCall, onBodyCall: () => number) {
	if (/outline/i.test(req.prompt) && /sections/i.test(req.prompt)) {
		return {
			title: 'DeployDialog: desktop',
			pageClass: 'deploy-dialog',
			sharedCss: '.deploy-dialog { gap: var(--hx-madeup-gap); }',
			sections: [
				{ id: 'hdr', title: 'Header', kind: 'header', spec: 'Title.' },
				{ id: 'body', title: 'Targets', kind: 'main', spec: 'Targets.' }
			]
		};
	}
	if (req.prompt.includes('id: hdr')) {
		return { css: '', html: '<header><h1>Deploy</h1></header>' };
	}
	const count = onBodyCall();
	return {
		css: count === 1 ? '.t { padding: var(--hx-madeup-pad); }' : '.t { padding: 12px; }',
		html: '<div class="t">Staging environment · us-east-1 · 3 connected nodes</div>'
	};
}

test(
	'drawSplitLayout heals undefined var() reads in outline sharedCss without redrawing clean sections (#1394)',
	() =>
		withTempDir('design-shared-css-unset-', async (root) => {
			runner.call.mockReset();
			runner.call.mockImplementation(async (_cwd: string, req: RecordedDesignCall) => ({
				model: req.model,
				costUsd: 0.01,
				data: answerSharedOnlyCall(req)
			}));
			const session: DrawSession = {
				cwd: root,
				run: root,
				budget: 2,
				attempts: [],
				splitSections: true
			};
			const drawn = await drawLayout(
				{
					root: process.cwd(),
					target: 'the page RevisionPickerDialog',
					layout: 'desktop',
					pictures: [],
					brief: 'RevisionPickerDialog.\n\n' + 'Context: '.repeat(1300),
					compare: false
				},
				{ session, browser }
			);
			expect(session.attempts).toHaveLength(3);
			expect(drawn.html).toContain('font-family: system-ui');
			expect(drawn.html).not.toContain('--hx-madeup-radius');
		}),
	60_000
);

test(
	'drawSplitLayout heals sharedCss and redraws only the section referencing an undefined var() (#1394)',
	() =>
		withTempDir('design-shared-and-sec-unset-', async (root) => {
			let bodyCalls = 0;
			runner.call.mockReset();
			runner.call.mockImplementation(async (_cwd: string, req: RecordedDesignCall) => ({
				model: req.model,
				costUsd: 0.01,
				data: answerSharedAndBodyCall(req, () => ++bodyCalls)
			}));
			const session: DrawSession = {
				cwd: root,
				run: root,
				budget: 2,
				attempts: [],
				splitSections: true
			};
			const drawn = await drawLayout(
				{
					root: process.cwd(),
					target: 'the page DeployDialog',
					layout: 'desktop',
					pictures: [],
					brief: 'DeployDialog.\n\n' + 'Context: '.repeat(1300),
					compare: false
				},
				{ session, browser }
			);
			expect(session.attempts).toHaveLength(4);
			expect(drawn.html).not.toContain('--hx-madeup-gap');
			expect(drawn.html).not.toContain('--hx-madeup-pad');
		}),
	60_000
);
