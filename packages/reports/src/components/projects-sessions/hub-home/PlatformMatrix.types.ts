// @harness-uid u_omo5b2hy5n
import type { Kind } from '$reports/lib/projects-sessions/hub-home/platformsView';

/** What has been built and tested on one platform. */
export interface PlatformProgress {
	/** Words that replace a kind's count, with a quieter remark. */
	readonly cells?: Partial<
		Record<Kind, { readonly text: string; readonly remark?: string | null }>
	>;
	readonly builtPercent?: number;
	readonly tests?: { readonly text: string; readonly tone?: 'ok' | 'warn' | 'error' };
	/** Column title when it differs from the platform's name, such as Desktop. */
	readonly title?: string;
	/** Extra line under the column title. */
	readonly heading?: string;
}
