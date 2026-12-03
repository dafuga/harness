import type { TrackerDispatchItem } from '../TrackerDispatcherService.types';

export type HoldItem = Pick<TrackerDispatchItem, 'title' | 'kind' | 'status'> &
	Partial<TrackerDispatchItem>;
