// @harness-uid u_laftdpmrbz
import type { PageHeaderProps } from '../PageHeader.types';
import { computerDetailActions } from './actions';

export const HubComputerDetailDialog = {
	title: '{computer name}',
	status: '{status}',
	variant: 'computer-detail',
	get actions() {
		return computerDetailActions;
	}
} satisfies PageHeaderProps;
