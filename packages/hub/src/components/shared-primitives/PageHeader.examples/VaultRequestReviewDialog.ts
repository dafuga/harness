// @harness-uid u_laftdpmrbz
import type { PageHeaderProps } from '../PageHeader.types';
import { reviewActions } from './actions';

export const VaultRequestReviewDialog = {
	title: 'Review request',
	variant: 'vault-approval',
	get actions() {
		return reviewActions;
	}
} satisfies PageHeaderProps;
