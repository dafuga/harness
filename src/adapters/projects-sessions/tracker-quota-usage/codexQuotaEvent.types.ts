// @harness-uid u_qzfkf6yqxd
import type { QuotaTokens } from '../../../utils/projects-sessions/trackerQuotaUsage.types';

export interface CodexQuotaState {
	model: string;
	previous?: QuotaTokens;
	sequence: number;
}
