// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import type { DrawSession } from './designReferenceDrawing.types';
import type { DesignPublisher } from './designCanvasPublish.types';
import type { MockDesignItem, MockDesignTracker } from './designDrawMock.types';

const scenarios = ['success', 'design-fix', 'design-fail', 'design-over-budget'];
const finding = { artboard: 'Phone', theme: 'dark', problem: 'MOCK: dark text is hard to read.' };

function mockArtboard(prompt: string) {
	const [, layout] = /Draw the (\w+) layout/.exec(prompt)!;
	const [, size] = /design artboard of (\d+x\d+)/.exec(prompt)!;
	const rework = prompt.includes('Review comments from Daniel')
		? `<!-- rework:${createHash('sha256').update(prompt).digest('hex').slice(0, 8)} -->`
		: '';
	const html =
		`<!doctype html><meta name="artboard-size" content="${size}"><style>` +
		':root{--bg:#fff;--ink:#111}:root[data-theme="dark"]{--bg:#111;--ink:#eee}' +
		'body{margin:0;padding:24px;background:var(--bg);color:var(--ink);font-family:sans-serif}' +
		`</style>${rework}<h1>MOCK ${layout}</h1><p>A fixture drawing with one list as its main piece.</p>`;
	return { title: 'MOCK ' + layout, html };
}

/**
 * Stands in for the drawer and the vision review at no cost. `design-fix` finds one problem in the
 * first review only, `design-fail` in every review.
 */
export function mockDesignModel(scenario: string): NonNullable<DrawSession['call']> {
	if (!scenarios.includes(scenario)) throw new ExpectedCliError('Unknown mock scenario.');
	let reviews = 0;
	return async (_cwd, { prompt }) => {
		const costUsd = scenario === 'design-over-budget' ? 0.75 : 0;
		if (!prompt.startsWith('Check the rendered artboards'))
			return { costUsd, data: mockArtboard(prompt) };
		reviews += 1;
		const fails = scenario === 'design-fail' || (scenario === 'design-fix' && reviews === 1);
		const ids = [...prompt.matchAll(/^- (F\d+):/gm)].map((m) => m[1]);
		const feedbackChecks = ids.length
			? ids.map((id) => ({
					id,
					met: !fails,
					artboards: ['Desktop', 'Tablet', 'Phone'] as const,
					evidence: fails ? 'MOCK: feedback requirement unmet.' : 'MOCK: feedback requirement met.'
				}))
			: undefined;
		return {
			costUsd,
			data: {
				findings: fails ? [finding] : [],
				...(feedbackChecks ? { feedbackChecks } : {})
			}
		};
	};
}

function applyFlag(held: MockDesignItem, args: string[], question: string) {
	const designAt = args.indexOf('--design');
	held.question = question;
	held.needs_daniel = true;
	held.resolved = false;
	held.answer = undefined;
	held.answered_by = undefined;
	if (designAt !== -1 && args[designAt + 1])
		held.attachments = [{ kind: 'design', url: args[designAt + 1] }];
	return '';
}

function applyAnswer(held: MockDesignItem, args: string[], text: string) {
	const byAt = args.indexOf('--by');
	held.resolved = true;
	held.needs_daniel = false;
	held.answer = text;
	held.answered_by = byAt !== -1 && args[byAt + 1] ? args[byAt + 1] : 'Daniel';
	return '';
}

function answer(items: Map<string, MockDesignItem>, args: string[]) {
	const [command, id, stage, file] = args;
	if (command === 'check') {
		const open = [...items.values()].filter((item) => item.title === id);
		return JSON.stringify({ open, ignored: [] });
	}
	if (command === 'add') {
		const added: MockDesignItem = { id: 'mock' + (items.size + 1), title: id, project: 'harness' };
		items.set(added.id, added);
		return JSON.stringify(added);
	}
	const held = items.get(id) ?? { id, title: id, project: 'harness' };
	items.set(id, held);
	if (command === 'flag') return applyFlag(held, args, stage);
	if (command === 'answer') return applyAnswer(held, args, stage);
	if (command === 'artifact')
		return readFile(file, 'utf8').then((text) => {
			held.planning = { artifacts: { [stage]: JSON.parse(text) } };
			return '';
		});
	return command === 'show' ? JSON.stringify(held) : '';
}

/** An offline tracker that keeps every command it was asked; nothing reaches a person. */
export function mockDesignTracker(seeded: string[] = []): MockDesignTracker {
	const items = new Map<string, MockDesignItem>(
		seeded.map((title, i) => [
			'seeded' + (i + 1),
			{ id: 'seeded' + (i + 1), title, project: 'harness' }
		])
	);
	const calls: string[][] = [];
	return {
		calls,
		call: async (args) => {
			calls.push(args);
			return answer(items, args);
		}
	};
}

/** Names the drawn canvas by its bytes instead of committing and pushing it. */
export const mockDesignPublisher: DesignPublisher = {
	preflight: async () => {},
	publish: async (canvasRoot, canvas) => {
		const folder = join(canvasRoot, 'designs', canvas);
		const hash = createHash('sha1');
		for (const file of (await readdir(folder)).sort())
			hash.update(await readFile(join(folder, file)));
		const repository = 'https://github.com/dafuga/harness';
		return { commit: hash.digest('hex'), branch: 'MOCK', repository };
	}
};
