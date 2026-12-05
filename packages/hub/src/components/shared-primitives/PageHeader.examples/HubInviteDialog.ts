// @harness-uid u_laftdpmrbz
import type { PageHeaderProps } from '../PageHeader.types';
import { inviteActions } from './actions';

export const HubInviteDialog = {
	title: 'Invite someone',
	variant: 'dialog',
	get actions() {
		return inviteActions;
	}
} satisfies PageHeaderProps;
