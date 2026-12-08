import { expect, test } from 'vitest';
import type { DrawSession } from '../../../src/commands/development-tooling/build-command/designReferenceDrawing.types';
import { selfCheck } from '../../../src/commands/development-tooling/build-command/designSelfCheck';
import { DesignCanvasService } from '../../../src/services/planning-collaboration/design-canvas-service/DesignCanvasService';
import { loadChromium } from '../../../src/services/planning-collaboration/design-canvas-service/loadChromium';
import { withTempDir } from '../../support/temporary';

function makeSession(root: string): DrawSession {
	return {
		cwd: root,
		run: root,
		budget: 2,
		attempts: [],
		call: async () => ({ costUsd: 0, data: { findings: [] } })
	};
}

function revisionDialogHtml(size: string, rowPx: number) {
	return (
		`<!doctype html><meta name="artboard-size" content="${size}"><style>` +
		`:root{color-scheme:light;--bg:#d8d5cc;--card:#fff;--ink:#0d1a26;--muted:#5b6472;--border:#d4dae3;--primary:#755200;--on-primary:#fff}` +
		`:root[data-theme="dark"]{color-scheme:dark;--bg:#0d1a26;--card:#14273a;--ink:#f2f5fa;--muted:#9aa8ba;--border:#1f3144;--primary:#f3c33b;--on-primary:#0d1a26}` +
		`body{margin:0;height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--ink);font-family:system-ui,sans-serif;font-size:16px}` +
		`.dlg{width:min(680px,100%);padding:24px;border-radius:16px;background:var(--card);border:1px solid var(--border);box-sizing:border-box}` +
		`h1{margin:0 0 16px;font-size:24px}.row{display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--border);font-size:${rowPx}px}` +
		`.foot{display:flex;justify-content:flex-end;gap:10px;margin-top:16px}` +
		`button{min-height:44px;padding:0 16px;border-radius:8px;border:1px solid var(--border);background:var(--card);color:var(--ink);font-size:${rowPx}px}` +
		`</style><div class="dlg" role="dialog" aria-modal="true"><h1>Choose a revision</h1>` +
		`<div class="row"><span>Revision 4</span><span>Dec 7 · Studio Mac</span></div>` +
		`<div class="row"><span>Revision 3</span><span>Dec 2 · Atlas</span></div>` +
		`<div class="foot"><button type="button">Cancel</button><button type="button" style="background:var(--primary);color:var(--on-primary)">Use revision</button></div></div>`
	);
}

function inboxDetailDialogHtml(size: string, bodyPx: number, showOtherInput: boolean) {
	return (
		`<!doctype html><meta name="artboard-size" content="${size}"><style>` +
		`:root{color-scheme:light;--bg:#d8d5cc;--card:#fff;--ink:#0d1a26;--muted:#5b6472;--border:#d4dae3;--primary:#755200;--on-primary:#fff}` +
		`:root[data-theme="dark"]{color-scheme:dark;--bg:#0d1a26;--card:#14273a;--ink:#f2f5fa;--muted:#9aa8ba;--border:#1f3144;--primary:#f3c33b;--on-primary:#0d1a26}` +
		`body{margin:0;height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--ink);font-family:system-ui,sans-serif;font-size:16px}` +
		`.dlg{width:min(680px,100%);padding:24px;border-radius:16px;background:var(--card);border:1px solid var(--border);box-sizing:border-box;display:flex;flex-direction:column;gap:14px}` +
		`h1{margin:0;font-size:20px}.q,.hint,label{margin:0;font-size:${bodyPx}px}` +
		`.tid-other{display:${showOtherInput ? 'flex' : 'none'};flex-direction:column;gap:6px}` +
		`input{min-height:44px;padding:0 12px;border:1px solid var(--border);border-radius:8px;background:var(--card);color:var(--ink);font-size:${bodyPx}px}` +
		`.foot{display:flex;justify-content:flex-end;gap:10px}` +
		`button{min-height:44px;padding:0 16px;border-radius:8px;border:1px solid var(--border);background:var(--card);color:var(--ink);font-size:${bodyPx}px}` +
		`</style><div class="dlg" role="dialog" aria-modal="true"><h1>Choose a release branch</h1>` +
		`<p class="q">Atlas needs a branch before the Cedar build ships.</p>` +
		`<p class="hint">Main — The default line the Cedar build starts from.</p>` +
		`<div class="tid-other"><label for="your-answer">Your answer</label><input id="your-answer" type="text" placeholder="Type a branch name"></div>` +
		`<div class="foot"><button type="button">Cancel</button><button type="button" style="background:var(--primary);color:var(--on-primary)">Send answer</button></div></div>`
	);
}

test(
	'self-check fails RevisionPickerDialog when desktop/tablet dialog body text is 8-9px and passes at 14-16px (#1471)',
	() =>
		withTempDir('design-1471-rev-', async (root) => {
			const browser = await (await loadChromium(process.cwd())).launch();
			try {
				const service = new DesignCanvasService(root);
				service.create('rev-tiny', 'RevisionPickerDialog');
				service.add('rev-tiny', 'Desktop', {
					title: 'Desktop',
					html: revisionDialogHtml('1440x900', 8),
					size: { width: 1440, height: 900 }
				});
				service.add('rev-tiny', 'Tablet', {
					title: 'Tablet',
					html: revisionDialogHtml('834x1194', 9),
					size: { width: 834, height: 1194 }
				});
				service.add('rev-tiny', 'Phone', {
					title: 'Phone',
					html: revisionDialogHtml('390x844', 16),
					size: { width: 390, height: 844 }
				});
				const bad = await selfCheck({
					session: makeSession(root),
					browser,
					service,
					root: process.cwd(),
					canvas: 'rev-tiny',
					target: 'the page RevisionPickerDialog',
					round: 0
				});
				expect(
					bad.problems.some((p) => p.artboard === 'Desktop' && /body text|8px/i.test(p.problem))
				).toBe(true);
				expect(
					bad.problems.some((p) => p.artboard === 'Tablet' && /body text|9px/i.test(p.problem))
				).toBe(true);

				service.create('rev-ok', 'RevisionPickerDialog');
				service.add('rev-ok', 'Desktop', {
					title: 'Desktop',
					html: revisionDialogHtml('1440x900', 15),
					size: { width: 1440, height: 900 }
				});
				service.add('rev-ok', 'Tablet', {
					title: 'Tablet',
					html: revisionDialogHtml('834x1194', 15),
					size: { width: 834, height: 1194 }
				});
				service.add('rev-ok', 'Phone', {
					title: 'Phone',
					html: revisionDialogHtml('390x844', 15),
					size: { width: 390, height: 844 }
				});
				const ok = await selfCheck({
					session: makeSession(root),
					browser,
					service,
					root: process.cwd(),
					canvas: 'rev-ok',
					target: 'the page RevisionPickerDialog',
					round: 0
				});
				expect(ok.problems).toEqual([]);
			} finally {
				await browser.close();
			}
		}),
	60_000
);

test(
	'self-check fails TrackerInboxDetailDialog when desktop hides the Your answer field shown on tablet/phone (#1471)',
	() =>
		withTempDir('design-1471-inbox-', async (root) => {
			const browser = await (await loadChromium(process.cwd())).launch();
			try {
				const service = new DesignCanvasService(root);
				service.create('inbox-missing', 'TrackerInboxDetailDialog');
				service.add('inbox-missing', 'Desktop', {
					title: 'Desktop',
					html: inboxDetailDialogHtml('1440x900', 15, false),
					size: { width: 1440, height: 900 }
				});
				service.add('inbox-missing', 'Tablet', {
					title: 'Tablet',
					html: inboxDetailDialogHtml('834x1194', 15, true),
					size: { width: 834, height: 1194 }
				});
				service.add('inbox-missing', 'Phone', {
					title: 'Phone',
					html: inboxDetailDialogHtml('390x844', 15, true),
					size: { width: 390, height: 844 }
				});
				const bad = await selfCheck({
					session: makeSession(root),
					browser,
					service,
					root: process.cwd(),
					canvas: 'inbox-missing',
					target: 'the page TrackerInboxDetailDialog',
					round: 0
				});
				expect(
					bad.problems.some(
						(p) => p.artboard === 'Desktop' && /your answer/i.test(p.problem) && /missing/i.test(p.problem)
					)
				).toBe(true);

				service.create('inbox-ok', 'TrackerInboxDetailDialog');
				service.add('inbox-ok', 'Desktop', {
					title: 'Desktop',
					html: inboxDetailDialogHtml('1440x900', 15, true),
					size: { width: 1440, height: 900 }
				});
				service.add('inbox-ok', 'Tablet', {
					title: 'Tablet',
					html: inboxDetailDialogHtml('834x1194', 15, true),
					size: { width: 834, height: 1194 }
				});
				service.add('inbox-ok', 'Phone', {
					title: 'Phone',
					html: inboxDetailDialogHtml('390x844', 15, true),
					size: { width: 390, height: 844 }
				});
				const ok = await selfCheck({
					session: makeSession(root),
					browser,
					service,
					root: process.cwd(),
					canvas: 'inbox-ok',
					target: 'the page TrackerInboxDetailDialog',
					round: 0
				});
				expect(ok.problems).toEqual([]);
			} finally {
				await browser.close();
			}
		}),
	60_000
);
