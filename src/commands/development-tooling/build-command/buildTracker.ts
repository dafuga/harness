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

/** `tracker check` exits 5 when it lists similar items; callers name such codes as answers. */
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
	const listed = z.object({ id: z.string(), title: z.string() });
	const checked = z
		.object({ open: z.array(listed), ignored: z.array(listed) })
		.parse(JSON.parse(await trackerBuildCall(['check', title, '--json'], [0, 5])));
	// Check rows carry no project, so each exact title is confirmed through `show`.
	const same = async (rows: z.infer<typeof listed>[]) => {
		const shown = await Promise.all(
			rows
				.filter((row) => row.title === title)
				.map(async (row) =>
					itemShape.parse(JSON.parse(await trackerBuildCall(['show', row.id, '--json'])))
				)
		);
		return shown.filter((item) => item.project === 'harness');
	};
	if ((await same(checked.ignored)).length)
		throw new ExpectedCliError('A matching request was ignored on the tracker.');
	const matches = await same(checked.open);
	if (matches.length > 1)
		throw new ExpectedCliError('Multiple open build requests match. Select one using --from.');
	return matches.length
		? trackerItem(['show', matches[0].id])
		: trackerItem(['add', title, '--project', 'harness']);
}
