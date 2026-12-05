// @harness-uid u_laftdpmrbz
import type { PageHeaderProps } from '../PageHeader.types';
import { planDetailActions } from './actions';

export const HubPlanDetailDialog = {
	title: '[plan title]',
	subtitle: '[project name] · [state label]',
	variant: 'plan-detail',
	get actions() {
		return planDetailActions;
	}
} satisfies PageHeaderProps;
