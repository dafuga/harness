// @harness-uid u_laftdpmrbz
import * as toolbar from '../PageHeaderToolbar.svelte';
import type { PageHeaderProps } from '../PageHeader.types';

const { example: toolbarExample } = toolbar as typeof toolbar & { example: PageHeaderProps };

export const toolbarExamples = {
	get VaultRequestsPage() {
		return { ...toolbarExample, variant: 'toolbar' as const };
	}
} satisfies Record<string, PageHeaderProps>;
