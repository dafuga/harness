// @harness-uid u_zctetyfnj7
import { z } from 'zod';
import { moduleSettings } from './moduleSettings';
import type { PlanWavesSettings, WaveItem, WavePlan } from './planWaves.types';

const schema = z.strictObject({
	maxItems: z.int().min(1),
	outside: z.enum(['refuse', 'done'])
});

const byId = (left: WaveItem, right: WaveItem) => left.id.localeCompare(right.id, 'en');
const covers = (folder: string, path: string) => path === folder || path.startsWith(`${folder}/`);
const clash = (left: WaveItem, right: WaveItem) =>
	(left.writes ?? []).some((a) => (right.writes ?? []).some((b) => covers(a, b) || covers(b, a)));

/** The items whose needs are done. Of two that write the same path, the later one waits. */
function nextWave(left: readonly WaveItem[]): WaveItem[] {
	const open = new Set(left.map((item) => item.id));
	const ready = left.filter((item) => !item.dependsOn.some((id) => open.has(id))).sort(byId);
	const wave: WaveItem[] = [];
	for (const item of ready) if (!wave.some((other) => clash(other, item))) wave.push(item);
	return wave;
}

/** Put items in an order in which each comes after everything it needs. */
export function planWaves(settings: PlanWavesSettings) {
	const { maxItems, outside } = moduleSettings('plan-waves', schema, settings);
	return (items: readonly WaveItem[]): WavePlan => {
		const ids = items.map((item) => item.id);
		if (!ids.length) return { ok: false, reason: 'no-items', ids: [] };
		const known = new Set(ids);
		const repeated = ids.filter((id, index) => ids.indexOf(id) !== index);
		if (repeated.length) return { ok: false, reason: 'duplicate-id', ids: [...new Set(repeated)] };
		if (ids.length > maxItems) return { ok: false, reason: 'too-many', ids: ids.slice(maxItems) };
		const unknown = items
			.map(({ id, dependsOn }) => ({
				id,
				needs: [...new Set(dependsOn)].filter((need) => !known.has(need))
			}))
			.filter((item) => item.needs.length);
		if (unknown.length && outside === 'refuse')
			return { ok: false, reason: 'unknown-dependency', ids: unknown.map((item) => item.id) };
		const waves: string[][] = [];
		let left = [...items];
		while (left.length) {
			const wave = nextWave(left);
			if (!wave.length) return { ok: false, reason: 'cycle', ids: left.map((item) => item.id) };
			waves.push(wave.map((item) => item.id));
			left = left.filter((item) => !wave.includes(item));
		}
		return { ok: true, waves, takenAsDone: unknown };
	};
}
