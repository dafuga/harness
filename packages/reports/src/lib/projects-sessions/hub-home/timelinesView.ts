import { readTimelinePlace, saveTimelinePlace } from './TimelinesFactory.place';
import '../../../../../../designs/prototype-player/1.0.0/timeline-player.js';
import type { TimelineScene } from './TimelinesFactory';

type ClockItem = {
	i: number;
	t0: number;
	dur: number;
	step: TimelineScene['segments']['opening']['steps'][number];
};
type Clock = { items: ClockItem[]; total: number; choice: unknown; end: { label: string } | null };
type Position = { id: string; path: string[]; time: number; speed: number };
const scopes = new WeakMap<TimelineScene[], { project: string; revision: string }>();

/** Only published timelines have a stable device key. Keep previews and concurrent loads separate. */
export function scopeTimeline(scenes: TimelineScene[], project: string, revision: string) {
	scopes.set(scenes, { project, revision });
}

const player = (
	globalThis as typeof globalThis & {
		TimelinePlayer: {
			version: string;
			layout: (scene: TimelineScene, path: string[]) => Clock;
			validate: (scene: TimelineScene) => string[];
			mount: (
				el: HTMLElement,
				scenes: TimelineScene[],
				options: Record<string, unknown>
			) => {
				getState(): Position;
				setState(value: Position): void;
				destroy(): void;
			};
		};
	}
).TimelinePlayer;

export const timelinePlayer = {
	...player,
	mount(...args: Parameters<typeof player.mount>) {
		const [, scenes, options] = args;
		const instance = player.mount(...args);
		const scope = scopes.get(scenes);
		if (!scope) return instance;
		const { project, revision } = scope;
		const saved = readTimelinePlace(project, revision);
		if (saved && saved.scene === options.start) {
			const { scene: id, path = [], time, speed } = saved;
			instance.setState({ id, path, time, speed });
		}
		const save = () => {
			const { id, path, time, speed } = instance.getState();
			saveTimelinePlace(project, revision, { scene: id, path, time, speed });
		};
		window.addEventListener('pagehide', save);
		return {
			...instance,
			destroy() {
				window.removeEventListener('pagehide', save);
				save();
				instance.destroy();
			}
		};
	}
};
