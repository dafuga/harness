// @harness-uid u_kw7hf3onif
import { trackerCheckAnswers } from './buildTracker';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import { canvasArtifact } from '../../../services/planning-collaboration/design-canvas-service/canvasArtifact';
import { pinnedDesignSource } from '../../../utils/projects-sessions/trackerDeliveryReview';
import type { TrackerArtifact } from '../../../utils/projects-sessions/trackerPlanning.types';
import type { DesignTrackerCall, ReviewAsk, TrackerRow } from './designReviewPost.types';

const row = z.object({ id: z.string(), title: z.string() });
const item = row.extend({
	project: z.string().nullish(),
	planning: z.object({ artifacts: z.record(z.string(), z.unknown()) }).nullish()
});
const similar = z.object({ open: z.array(row), ignored: z.array(row) });
const choices = [
	'--option',
	'Approve=Plan the page from this design',
	'--option',
	'Request changes=Draw the design again with your notes',
	'--recommend',
	'1'
];
const budgetChoices = [
	'--option',
	'Raise cap and continue=Allow more spend to finish drawing this page',
	'--option',
	'Stop here=Leave the page design stopped at the spend cap',
	'--recommend',
	'2'
];

const showItem = async (call: DesignTrackerCall, id: string) =>
	item.parse(JSON.parse(await call(['show', id, '--json'])));

/** The Harness item among `rows` with exactly this title; check rows carry no project. */
async function titled(call: DesignTrackerCall, rows: TrackerRow[], title: string) {
	for (const found of rows.filter((r) => r.title === title)) {
		const shown = await showItem(call, found.id);
		if (shown.project === 'harness') return shown.id;
	}
	return undefined;
}

/** The one open Harness item with this title, added when there is none; never launched. */
async function findOrAdd(call: DesignTrackerCall, title: string, notes: string) {
	const checked = similar.parse(
		JSON.parse(await call(['check', title, '--json'], trackerCheckAnswers))
	);
	const ignored = await titled(call, checked.ignored, title);
	if (ignored) throw new ExpectedCliError(`${title} (${ignored}) was ignored on the tracker.`);
	const open = await titled(call, checked.open, title);
	if (open) return { id: open, added: false };
	// The server also refuses titles that merely resemble this one; the same title was ruled out above.
	const add = ['add', title, '--project', 'harness', '--notes', notes];
	const { id } = row.parse(JSON.parse(await call([...add, '--later', '--force', '--json'])));
	await call(['unlaunch', id, '--never']);
	return { id, added: true };
}

/** The design stage as it was, with this canvas on it as its only pinned design. */
async function attach(call: DesignTrackerCall, id: string, ask: ReviewAsk) {
	const held = (await showItem(call, id)).planning?.artifacts.design as TrackerArtifact | undefined;
	const links = held?.links?.filter((link) => !pinnedDesignSource(link.url));
	const artifact = canvasArtifact(ask.canvas, ask.source, { ...held, links });
	const folder = await mkdtemp(join(tmpdir(), 'harness-design-'));
	try {
		const file = join(folder, 'artifact.json');
		await writeFile(file, JSON.stringify(artifact));
		await call(['artifact', id, 'design', file]);
	} finally {
		await rm(folder, { recursive: true, force: true });
	}
	return (await showItem(call, id)).planning?.artifacts.design;
}

/**
 * Ask Chief of Staff `Review the design (<version>)?` with the pinned canvas as the one design
 * attachment. The version is of the stage as the tracker holds it, so an Approve answers exactly
 * these artboards.
 */
export async function postDesignReview(call: DesignTrackerCall, ask: ReviewAsk) {
	const title = 'Review design: ' + ask.name;
	const id = ask.item ?? (await findOrAdd(call, title, ask.note)).id;
	const artifact = await attach(call, id, ask);
	const version = createHash('sha256').update(JSON.stringify(artifact)).digest('hex').slice(0, 12);
	const question = `Review the design (${version})?`;
	const { repository, commit } = ask.source;
	const design = `${repository}/tree/${commit}/designs/${ask.canvas.name}`;
	await call(['note', id, ask.note]);
	await call(['flag', id, question, ...choices, '--force', '--design', design]);
	return { item: id, question, design, artifact };
}

/** A design that did not pass opens one small item, or notes the one already open; no review. */
export async function openFailureItem(call: DesignTrackerCall, name: string, note: string) {
	const title = 'Design self-check failed: ' + name;
	const found = await findOrAdd(call, title, note);
	if (!found.added) await call(['note', found.id, note]);
	return { item: found.id, title };
}

/** A drawing that hit the per-page spend cap stops and raises one Chief of Staff question. */
export async function postBudgetStop(
	call: DesignTrackerCall,
	ask: { name: string; item?: string; budgetUsd: number; costUsd: number; note: string }
) {
	const title = 'Design spend cap reached: ' + ask.name;
	const resolved = ask.item
		? { id: ask.item, added: false }
		: await findOrAdd(call, title, ask.note);
	if (!resolved.added) await call(['note', resolved.id, ask.note]);
	const question = `Design for ${ask.name} reached the $${ask.budgetUsd} per-page spend cap ($${ask.costUsd.toFixed(2)} spent). Continue?`;
	await call(['flag', resolved.id, question, ...budgetChoices]);
	return { item: resolved.id, title, question };
}
