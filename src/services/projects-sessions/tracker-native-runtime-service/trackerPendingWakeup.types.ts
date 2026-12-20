import type { WatchdogPane } from '../WatchdogPaneService.types';

export type TrackerWakeupCheck = (pane: WatchdogPane) => Promise<boolean>;
