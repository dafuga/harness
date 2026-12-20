import '../../../../../../designs/prototype-player/1.0.0/timeline-player.js';
import { z } from 'zod';
import {
	conversations,
	timelineSchema
} from '../../../../../../src/commands/planning-collaboration/design-command/prototypeTemporal';

const id = z.string().regex(/^[a-zA-Z][\w-]{0,63}$/);
export const timelineVersion = z.string().regex(/^[a-f0-9]{64}$/);
const page = z.object({ id, timeline: timelineSchema.optional() });
const designSchema = z.object({ pages: z.array(page).min(1).max(20) });
export type TimelineScene = ReturnType<typeof timelineScenes>[number];

export function timelineScenes(design: unknown) {
	const pages = designSchema.parse(design).pages;
	if (new Set(pages.map((p) => p.id)).size !== pages.length) throw Error('Duplicate timeline page');
	return pages.flatMap((p) =>
		(conversations({ ...p, title: p.id, subtitle: p.id, sections: [], layout: 'stack' }) ?? []).map(
			(c) => ({ ...c, id: p.id + '-' + c.id })
		)
	);
}

type ClockItem = {
	i: number;
	t0: number;
	dur: number;
	step: TimelineScene['segments']['opening']['steps'][number];
};
type Clock = { items: ClockItem[]; total: number; choice: unknown; end: { label: string } | null };
export const timelinePlayer = (
	globalThis as typeof globalThis & {
		TimelinePlayer: {
			version: string;
			layout: (scene: TimelineScene, path: string[]) => Clock;
			validate: (scene: TimelineScene) => string[];
			mount: (
				el: HTMLElement,
				scenes: TimelineScene[],
				options: Record<string, unknown>
			) => { destroy: () => void };
		};
	}
).TimelinePlayer;

export function timelinePosition(scene: TimelineScene, answer: string | undefined, time: number) {
	if (
		answer !== undefined &&
		!scene.segments.opening.choice.options.some((o: { id: string }) => o.id === answer)
	)
		return null;
	const clock = timelinePlayer.layout(scene, answer ? [answer] : []);
	const active = clock.items.find((item) => time < item.t0 + item.dur);
	const item = active ?? clock.items.at(-1);
	if (!item) return null;
	return {
		index: item.i,
		start: item.t0,
		step: item.step,
		choice: active ? null : clock.choice,
		ending: active ? null : (clock.end?.label ?? null)
	};
}

export function changedScenes(current: TimelineScene[], before: TimelineScene[]) {
	const byId = (scenes: TimelineScene[]) =>
		new Map(scenes.map((scene) => [scene.id, JSON.stringify(scene)]));
	const a = byId(current),
		b = byId(before);
	return {
		added: [...a.keys()].filter((k) => !b.has(k)),
		removed: [...b.keys()].filter((k) => !a.has(k)),
		changed: [...a.keys()].filter((k) => b.has(k) && a.get(k) !== b.get(k))
	};
}
