import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import {
	mockDesignPublisher,
	mockDesignTracker
} from '../../../src/commands/development-tooling/build-command/designDrawMock';
import { drawPageDesign } from '../../../src/commands/development-tooling/build-command/designPageDraw';
import { resolveTrackerBuildDesignDecision } from '../../../src/commands/development-tooling/build-design-input/resolveTrackerBuildDesignDecision';
import { runHarness } from '../../support/cli';
import { paidCliSpies } from '../../support/paidCliSpies';
import type { TemporaryRepo } from '../../support/temporary.types';
import type {
	DrawRun,
	FixtureDrawSpec,
	FixtureVariant,
	LayoutMutator,
	TrackerCalls
} from './designPageDrawFixture.types';

/** `harness design page <name> --mock --json` with every paid model CLI replaced by a spy. */
export async function mockDraw(root: string, args: string[], scenario = 'success') {
	const spies = await paidCliSpies(root);
	const env = {
		PATH: spies.path,
		HARNESS_ANALYTICS_DISABLED: '1',
		HARNESS_BUILD_MOCK_SCENARIO: scenario
	};
	const result = await runHarness(
		['design', 'page', ...args, '--mock', '--json'],
		root,
		false,
		env
	);
	if (!result.stdout.trim().startsWith('{')) throw new Error(result.stdout + result.stderr);
	return { ...result, receipt: JSON.parse(result.stdout) as DrawRun, paid: await spies.paid() };
}

export const commands = (calls: TrackerCalls, name: string) =>
	calls.filter((args) => args[0] === name);

/** A PNG's size is in its header: bytes 16-23. */
export function pngSize(path: string) {
	const bytes = readFileSync(path);
	return bytes.readUInt32BE(16) + 'x' + bytes.readUInt32BE(20);
}

/** What the approval reader decides once Daniel answers Approve to the asked review. */
export function approvedBy(run: Pick<DrawRun, 'review'>) {
	const review = run.review!;
	return resolveTrackerBuildDesignDecision(review.item, () => ({
		id: review.item,
		resolved: true,
		needs_daniel: false,
		answered_by: 'Daniel',
		answer: 'Approve',
		question: review.question,
		project: 'harness',
		attachments: [{ kind: 'design', url: review.design }],
		planning: { artifacts: { design: review.artifact } }
	}));
}

const board = (size: string, text: string) =>
	`<!doctype html><meta name="artboard-size" content="${size}"><style>:root{--bg:#fff;--ink:#111}` +
	`:root[data-theme="dark"]{--bg:#111;--ink:#eee}body{margin:0;background:var(--bg);color:var(--ink)}` +
	`</style><h1>${text}</h1><p>The approved pilot screen with its list of saved reminders.</p>`;

/** A project whose page already has a saved, approved desktop and phone design. */
export async function approvedPage({ root, git }: TemporaryRepo) {
	const folder = join(root, 'designs/pilot-approved');
	await mkdir(folder, { recursive: true });
	await writeFile(join(folder, 'Desktop.html'), board('1440x900', 'Approved desktop'));
	await writeFile(join(folder, 'Phone.html'), board('390x1000', 'Approved phone'));
	git('add', 'designs');
	git('commit', '-qm', 'approved boards');
	const revision = git('rev-parse', 'HEAD');
	const artboards = ['Desktop', 'Phone'].map((name) => {
		const path = `designs/pilot-approved/${name}.html`;
		return { name, path, blob: git('rev-parse', 'HEAD:' + path) };
	});
	const manifest = { version: 1, page: 'Pilot', decision: 'approved', approvalItem: 'old1' };
	await mkdir(join(root, 'designs/pages'), { recursive: true });
	await writeFile(
		join(root, 'designs/pages/Pilot.json'),
		JSON.stringify({ ...manifest, revision, artboards, library: [] })
	);
	git('add', 'designs');
	git('commit', '-qm', 'approved manifest');
}

/** A checkout whose origin reads as GitHub but pushes into a bare repository beside it. */
export async function pushableRepo({ root, git }: TemporaryRepo, bare: string) {
	execFileSync('git', ['init', '-q', '--bare', bare]);
	await writeFile(join(root, '.gitignore'), 'output/\n');
	git('add', '.gitignore');
	git('commit', '-qm', 'fixture');
	git('remote', 'add', 'origin', 'https://github.com/dafuga/harness.git');
	git('config', 'remote.origin.pushurl', bare);
	git('push', '-q', 'origin', 'main');
	return (...args: string[]) =>
		execFileSync('git', ['--git-dir', bare, ...args], { encoding: 'utf8' }).trim();
}

function pngChunk(type: string, data: Buffer) {
	const head = Buffer.alloc(8);
	head.writeUInt32BE(data.length, 0);
	head.write(type, 4, 4, 'ascii');
	const crc = Buffer.alloc(4);
	crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
	return Buffer.concat([head, data, crc]);
}

function blankPng(width: number, height: number) {
	const ihdr = Buffer.alloc(13);
	ihdr.writeUInt32BE(width, 0);
	ihdr.writeUInt32BE(height, 4);
	ihdr[8] = 8; // 8-bit grayscale
	const raw = Buffer.alloc((width + 1) * height);
	const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
	return Buffer.concat([
		sig,
		pngChunk('IHDR', ihdr),
		pngChunk('IDAT', deflateSync(raw)),
		pngChunk('IEND', Buffer.alloc(0))
	]);
}

const baseFixturesDir = join(process.cwd(), 'test/commands/build-command/fixtures');

/** Mock-mode draw of a committed fixture set (with optional reference pictures or HTML mutator). */
export async function pageFixtureDraw(root: string, spec: FixtureDrawSpec) {
	const dir = join(baseFixturesDir, spec.subdir);
	const htmls = {
		desktop: await readFile(join(dir, 'Desktop.html'), 'utf8'),
		tablet: await readFile(join(dir, 'Tablet.html'), 'utf8'),
		phone: await readFile(join(dir, 'Phone.html'), 'utf8')
	};
	const refs = [
		['ref-desktop.png', 1440, 960],
		['ref-tablet.png', 834, 1194],
		['ref-phone.png', 390, 844]
	] as const;
	if (spec.withReferences) {
		for (const [name, w, h] of refs) await writeFile(join(root, name), blankPng(w, h));
	}
	const asked: { stage: string; prompt: string }[] = [];
	const tracker = mockDesignTracker();
	const options = spec.withReferences
		? { redraw: true, reference: refs.map(([name]) => name) }
		: {};
	const receipt = await drawPageDesign(root, spec.page, options, {
		call: tracker.call,
		publisher: mockDesignPublisher,
		compareReferences: false,
		mock: 'MOCK: fixture renders; no model called, USD 0.',
		model: async (_cwd, { prompt }) => {
			if (prompt.startsWith('Check the rendered artboards')) {
				asked.push({ stage: 'review', prompt });
				return { costUsd: 0, data: { findings: [] } };
			}
			const layout = /Draw the (\w+) layout/.exec(prompt)![1] as 'desktop' | 'tablet' | 'phone';
			asked.push({ stage: layout, prompt });
			const html = spec.mutate ? spec.mutate(layout, htmls[layout]) : htmls[layout];
			return { costUsd: 0, data: { title: spec.page + ': ' + layout, html } };
		}
	});
	return { receipt, asked, tracker: tracker.calls };
}

/** Mock-mode draw of HubRemindersPage using committed rejected or approved renders as fixtures. */
export function remindersFixtureDraw(
	root: string,
	variant: FixtureVariant,
	mutate?: LayoutMutator
) {
	return pageFixtureDraw(root, {
		page: 'HubRemindersPage',
		subdir: join('hub-reminders-page', variant),
		withReferences: true,
		mutate
	});
}
