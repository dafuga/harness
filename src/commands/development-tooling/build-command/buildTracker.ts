// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import { ExpectedCliError } from '../../../core/errors';
import { buildBranch } from './liveReceipt';

const itemShape = z.object({
	id: z.string(),
	title: z.string(),
	project: z.string().nullish(),
	notes_log: z
		.array(z.object({ text: z.string().optional(), note: z.string().optional() }))
		.optional()
});

/** `tracker check` exits 4 when it lists ignored items and 5 when it lists only open ones. */
export const trackerCheckAnswers = [0, 4, 5];

/** A call fails on any exit code the caller does not name as an answer. */
export async function trackerBuildCall(args: string[], answers: number[] = [0]) {
	const result = await new BoundedCommandAdapter().run('tracker', args, {
		cwd: process.cwd(),
		timeoutMs: 30_000,
		maxBuffer: 4 * 1024 * 1024
	});
	if (!answers.includes(result.code))
		throw new ExpectedCliError(`Tracker ${args[0]} failed (exit ${result.code}).`);
	return result.stdout.toString('utf8');
}

async function trackerItem(args: string[]) {
	const item = itemShape.parse(JSON.parse(await trackerBuildCall([...args, '--json'])));
	buildBranch(item.id);
	if (item.project && item.project !== 'harness')
		throw new ExpectedCliError('Build tracker item belongs to a different project.');
	return item;
}

export async function resolveBuildItem(kind: string, name: string, from?: string) {
	if (from) {
		buildBranch(from);
		return trackerItem(['show', from]);
	}
	const title = `Build ${kind}: ${name}`;
	const checked = z
		.object({ open: z.array(itemShape), ignored: z.array(itemShape) })
		.parse(JSON.parse(await trackerBuildCall(['check', title, '--json'], trackerCheckAnswers)));
	const same = (item: z.infer<typeof itemShape>) =>
		item.title === title && item.project === 'harness';
	if (checked.ignored.some(same))
		throw new ExpectedCliError('A matching request was ignored on the tracker.');
	const matches = checked.open.filter(same);
	if (matches.length > 1)
		throw new ExpectedCliError('Multiple open build requests match. Select one using --from.');
	return matches.length
		? trackerItem(['show', matches[0].id])
		: trackerItem(['add', title, '--project', 'harness']);
}
