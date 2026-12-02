// @harness-uid u_j6x62wz6ol
import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
import type { ComponentProps } from 'svelte';
import type HubReplyListCard from './HubReplyListCard.svelte';
import type { buildReplyPairs } from './hubPersonalWorkspace';

export interface HubPersonalNeedsYouProps {
	linkedComputers?: number;
	scopedReplies: ReturnType<typeof buildReplyPairs>;
	scope: HubScope;
	openTasks: () => void;
	openReply: ComponentProps<typeof HubReplyListCard>['open'];
	sendReply: ComponentProps<typeof HubReplyListCard>['send'];
}
