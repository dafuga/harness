import type { Browser } from '@playwright/test';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { drawLayout } from '../../../src/commands/development-tooling/build-command/designFromReferences';
import { matchFailingSectionIds } from '../../../src/commands/development-tooling/build-command/designSectionSplit';
import { loadSharedShell } from '../../../src/commands/development-tooling/build-command/designSharedShell';
import type { DrawSession } from '../../../src/commands/development-tooling/build-command/designReferenceDrawing.types';
import { loadChromium } from '../../../src/services/planning-collaboration/design-canvas-service/loadChromium';
import {
	answerPhoneSplitCall,
	largeEntityDesktopHtml,
	type RecordedDesignCall
} from '../../support/design-split-fixture';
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

function hubXFeedPhoneHtml(): string {
	const cards = Array.from(
		{ length: 8 },
		(_, i) => `<article class="feed-card"><a rel="noopener">Post ${i + 1}</a><p>Summary for feed entry ${i + 1}.</p></article>`
	).join('\n');
	return (
		'<style>.xf-ph{padding:12px;display:flex;flex-direction:column;gap:12px;color:var(--hx-color-text)}' +
		'.hd{display:flex;justify-content:space-between;align-items:center}' +
		'.feed-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}' +
		'.feed-card{display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid var(--hx-color-border);border-radius:8px;background:var(--hx-color-surface-card)}</style>' +
		'<div class="xf-ph">\n' +
		'<!-- harness-section:start:header -->\n' +
		'<header class="hd"><h1>X Feed</h1><p><span>Run time</span>\n  not measured</p></header>\n' +
		'<!-- harness-section:end:header -->\n' +
		'<!-- harness-section:start:feed -->\n' +
		`<section class="feed-list">${cards}</section>\n` +
		'<!-- harness-section:end:feed -->\n' +
		'</div>'
	);
}

test('matchFailingSectionIds selects section-0 for defects there and falls back to all sections on any unattributable defect', () => {
	const sections = [
		{ id: 'header', css: '', html: '<header class="hd"><h1>X Feed</h1><p><span>Run time</span>\n  not measured</p></header>' },
		{ id: 'feed', css: '', html: '<section class="feed-list"><a rel="noopener">Post 1</a></section>' }
	];
	const embeddedHtml = hubXFeedPhoneHtml();

	const section0OnlyFix = [
		'A self-check of your last artboard found these problems; correct each and keep the rest:',
		'- Phone contains internal/debug jargon ("Run time not measured"); replace with plain user-facing product copy.',
		'Your last page content (to sit inside .hub-shell-content):\n' + embeddedHtml
	].join('\n\n');
	expect(matchFailingSectionIds(sections, section0OnlyFix)).toEqual(['header']);

	expect(matchFailingSectionIds(sections, "- Remove 'Run time not measured' from the top summary.")).toEqual(['header']);

	const mixedFix = [
		'A self-check of your last artboard found these problems; correct each and keep the rest:',
		[
			'- Phone is missing action "open chat" shown on desktop.',
			'- Phone is missing action "open" shown on desktop.',
			'- Phone contains internal/debug jargon ("Run time not measured"); replace with plain user-facing product copy.'
		].join('\n'),
		'Your last page content (to sit inside .hub-shell-content):\n' + embeddedHtml
	].join('\n\n');
	expect(matchFailingSectionIds(sections, mixedFix)).toEqual(['header', 'feed']);

	const unattributableMix = [
		'- Phone adds action "Post 1" not shown on desktop.',
		'- Phone omits the status block shown on desktop.'
	].join('\n');
	expect(matchFailingSectionIds(sections, unattributableMix)).toEqual(['header', 'feed']);

	const three = [
		sections[0],
		{ id: 'middle', css: '', html: '<section class="mid"><p>Unchanged</p></section>' },
		{ id: 'footer', css: '', html: '<footer class="ft"><button>Export CSV</button></footer>' }
	];
	const twoSectionsFix = [
		'- Phone contains internal/debug jargon ("Run time not measured"); replace with plain user-facing product copy.',
		'- Phone adds action "Export CSV" not shown on desktop.'
	].join('\n');
	expect(matchFailingSectionIds(three, twoSectionsFix)).toEqual(['header', 'footer']);
});

test('split phone fix round redraws section-0 when a defect lives in section-0 and fixes it', () =>
	withTempDir('design-split-fix-section0-', async (root) => {
		const shell = await loadSharedShell(process.cwd());
		const fix = [
			'A self-check of your last artboard found these problems; correct each and keep the rest:',
			'- Phone contains internal/debug jargon ("Run time not measured"); replace with plain user-facing product copy.',
			'Your last page content (to sit inside .hub-shell-content):\n' + hubXFeedPhoneHtml()
		].join('\n\n');
		const calls: RecordedDesignCall[] = [];
		runner.call.mockReset();
		runner.call.mockImplementation(async (_cwd: string, req: RecordedDesignCall) => {
			calls.push(req);
			return {
				model: req.model,
				costUsd: 0.01,
				data: {
					css: '.hd{display:flex;justify-content:space-between;align-items:center;padding:8px 0}',
					html: '<header class="hd"><h1>X Feed</h1><p>Updated just now</p></header>'
				}
			};
		});
		const session: DrawSession = { cwd: root, run: root, budget: 2, attempts: [] };
		const drawn = await drawLayout(
			{ root: process.cwd(), target: 'the page HubXFeedPage', layout: 'phone', pictures: [], brief: 'The request: HubXFeedPage phone view.', compare: false, fix, sharedShell: shell },
			{ session, browser }
		);
		expect(session.attempts.map((a) => a.part)).toEqual(['section-0']);
		expect(calls).toHaveLength(1);
		expect(drawn.html).toContain('Updated just now');
		expect(drawn.html).not.toContain('not measured');
		expect(drawn.html).toContain('Post 1');
	}), 60_000);

test('split phone fix round redraws all sections including section-0 when missing-action defects cannot be attributed', () =>
	withTempDir('design-split-fix-all-', async (root) => {
		const shell = await loadSharedShell(process.cwd());
		const fix = [
			'A self-check of your last artboard found these problems; correct each and keep the rest:',
			[
				'- Phone is missing action "open chat" shown on desktop.',
				'- Phone is missing action "open" shown on desktop.',
				'- Phone contains internal/debug jargon ("Run time not measured"); replace with plain user-facing product copy.'
			].join('\n'),
			'Your last page content (to sit inside .hub-shell-content):\n' + hubXFeedPhoneHtml()
		].join('\n\n');
		runner.call.mockReset();
		runner.call.mockImplementation(async (_cwd: string, req: RecordedDesignCall) => {
			if (req.prompt.includes('id: header')) {
				return {
					model: req.model,
					costUsd: 0.01,
					data: {
						css: '.hd{display:flex;justify-content:space-between;align-items:center;gap:8px}',
						html: '<header class="hd"><h1>X Feed</h1><button type="button">Open chat</button></header>'
					}
				};
			}
			return {
				model: req.model,
				costUsd: 0.01,
				data: {
					css: '.feed-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.feed-card{display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid var(--hx-color-border);border-radius:8px;background:var(--hx-color-surface-card)}',
					html: '<section class="feed-list"><article class="feed-card"><strong>Post 1</strong><button type="button">Open</button></article><article class="feed-card"><strong>Post 2</strong><button type="button">Open</button></article></section>'
				}
			};
		});
		const session: DrawSession = { cwd: root, run: root, budget: 2, attempts: [] };
		const drawn = await drawLayout(
			{ root: process.cwd(), target: 'the page HubXFeedPage', layout: 'phone', pictures: [], brief: 'The request: HubXFeedPage phone view.', compare: false, fix, sharedShell: shell },
			{ session, browser }
		);
		expect(session.attempts.map((a) => a.part)).toEqual(['section-0', 'section-1']);
		expect(drawn.html).toContain('Open chat');
		expect(drawn.html).toContain('Open');
		expect(drawn.html).not.toContain('not measured');
	}), 60_000);

test('split section draw unescapes double-escaped model css and html before rendering', () =>
	withTempDir('design-split-double-escaped-', async (root) => {
		const shell = await loadSharedShell(process.cwd());
		runner.call.mockReset();
		runner.call.mockImplementation(async (_cwd: string, req: RecordedDesignCall) => {
			const ans = answerPhoneSplitCall(req) as { css: string; html: string };
			return {
				model: req.model,
				costUsd: 0.01,
				data: {
					css: JSON.stringify(ans.css).slice(1, -1),
					html: JSON.stringify(ans.html).slice(1, -1) + '\n'
				}
			};
		});
		const phoneBrief =
			'The request: The EntityPage page.\n\nKeep the content, colour tokens and type of this desktop artboard:\n\n' +
			largeEntityDesktopHtml();
		const session: DrawSession = { cwd: root, run: root, budget: 2, attempts: [] };
		const drawn = await drawLayout(
			{
				root: process.cwd(),
				target: 'the page EntityPage',
				layout: 'phone',
				pictures: [],
				brief: phoneBrief,
				compare: false,
				sharedShell: shell
			},
			{ session, browser }
		);
		expect(drawn.html).not.toContain('\\"');
		expect(drawn.html).not.toContain('>\\n');
		expect(drawn.html).toContain('Entity: BuildCommand');
	}), 60_000);
