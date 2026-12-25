import type { PrivateBrowserView } from './PrivateBrowserStreamService.types';
import type { PrivateBrowserSwitchService } from './PrivateBrowserSwitchService';
import type {
	PrivateBrowserKind,
	PrivateBrowserSwitchReason
} from './PrivateBrowserSwitchService.types';

export type PrivateBrowserFallbackReason = Exclude<PrivateBrowserSwitchReason, 'person-asked'>;

export interface PrivateBrowserFallbackConfig {
	/** Which browser is open now. */
	browser(): Promise<PrivateBrowserKind>;
	view: Pick<PrivateBrowserView, 'status'>;
	switcher: Pick<PrivateBrowserSwitchService, 'harness'>;
	/** Shows the viewers that a person is needed. */
	ask(): void;
}
