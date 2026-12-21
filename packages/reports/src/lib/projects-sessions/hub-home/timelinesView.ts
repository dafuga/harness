import '../../../../../../designs/prototype-player/1.0.0/timeline-player.js';
import type { TimelineScene } from './TimelinesFactory';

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
