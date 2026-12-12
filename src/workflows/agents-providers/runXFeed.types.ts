// @harness-uid u_wqj4w5kpog
import type { XFeedSource } from '../../services/agents-providers/x-feed-service/xFeed.types';

export interface RunXFeedOptions {
	source: XFeedSource;
	since?: string;
	limit?: number;
	fresh?: boolean;
	json?: boolean;
	env?: Readonly<Record<string, string | undefined>>;
	now?: () => Date;
	stdout?: (line: string) => void;
	stderr?: (line: string) => void;
}
