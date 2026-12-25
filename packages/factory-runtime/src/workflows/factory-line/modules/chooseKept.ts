// @harness-uid u_qed6wz2obj
import { z } from 'zod';
import type {
	ChooseKeptSettings,
	CheckResult,
	KeepChoice,
	KeepItem,
	KeepRecord,
	RunReason
} from './chooseKept.types';
import { moduleSettings } from './moduleSettings';

const schema = z.strictObject({ rerunDependents: z.boolean() });
const text = z.string().min(1);
const recordSchema = z.object({ id: text, status: text, promise: text, result: text });

/** The one readable record of an item: 'new' without any, 'unclear' when broken or double. */
function recordOf(id: string, records: readonly KeepRecord[]): KeepRecord | 'new' | 'unclear' {
	const own = records.filter((record) => record?.id === id);
	if (!own.length) return 'new';
	const parsed = own.length === 1 ? recordSchema.safeParse(own[0]) : undefined;
	return parsed?.success ? parsed.data : 'unclear';
}

/** Why the record alone already sends the item back, before anything built is read. */
function recordReason(item: KeepItem, record: ReturnType<typeof recordOf>): RunReason | undefined {
	if (record === 'new') return 'new';
	if (record === 'unclear') return 'not-finished';
	if (record.promise !== item.promise) return 'contract-changed';
	if (record.status === 'passed') return undefined;
	return record.status === 'failed' ? 'failed' : 'not-finished';
}

async function resultReason(id: string, result: string, check: CheckResult) {
	const present = await Promise.resolve()
		.then(() => check(id))
		.catch(() => null);
	if (!present) return 'result-missing';
	return present === result ? undefined : 'result-changed';
}

/** Every item that needs one of these, directly or through others. */
function needing(items: readonly KeepItem[], from: ReadonlySet<string>) {
	const found = new Set<string>();
	let size = -1;
	while (size !== found.size) {
		size = found.size;
		for (const item of items)
			if (item.dependsOn.some((id) => from.has(id) || found.has(id))) found.add(item.id);
	}
	return found;
}

/** After a stop, say which items are kept and which run again. */
export function chooseKept(settings: ChooseKeptSettings) {
	const { rerunDependents } = moduleSettings('choose-kept', schema, settings);
	return async (
		items: readonly KeepItem[],
		records: readonly KeepRecord[],
		check: CheckResult
	): Promise<KeepChoice> => {
		const saved = items.map((item) => ({ item, record: recordOf(item.id, records) }));
		// Without one readable record nobody knows the old promise, so it counts as changed.
		const changed = saved.filter(
			({ item, record }) => typeof record === 'string' || record.promise !== item.promise
		);
		const behind = needing(items, new Set(changed.map(({ item }) => item.id)));
		const own = await Promise.all(
			saved.map(async ({ item, record }) => {
				const why =
					recordReason(item, record) ??
					(behind.has(item.id) ? 'needs-changed-item' : undefined) ??
					(typeof record === 'string'
						? undefined
						: await resultReason(item.id, record.result, check));
				return { id: item.id, why };
			})
		);
		const again = new Set(own.filter(({ why }) => why).map(({ id }) => id));
		const rebuilt = rerunDependents ? needing(items, again) : new Set<string>();
		const run = own.flatMap(({ id, why }) => {
			const reason: RunReason | undefined = why ?? (rebuilt.has(id) ? 'needs-rebuilt-item' : why);
			return reason ? [{ id, why: reason }] : [];
		});
		const running = new Set(run.map(({ id }) => id));
		const kept = items.filter(({ id }) => !running.has(id));
		const recheck = kept.filter((item) => item.dependsOn.some((id) => running.has(id)));
		return { keep: kept.map(({ id }) => id), run, recheck: recheck.map(({ id }) => id) };
	};
}
