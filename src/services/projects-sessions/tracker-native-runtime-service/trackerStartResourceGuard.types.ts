import type { TrackerDispatchEvent } from '../../agents-providers/TrackerDispatcherService.types';

export type Start<R extends { run: { item_id: string } }> = (
	reservation: R,
	signal: AbortSignal,
	instructions: string
) => Promise<TrackerDispatchEvent | undefined>;
