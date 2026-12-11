// @harness-uid u_ym5z6dobbj
import type { ComponentProps } from 'svelte';
import type { SidebarExample } from '../shared-primitives/Sidebar.types';
import type HubMembersPeopleList from './HubMembersPeopleList.svelte';

export interface HubMembersPageProps {
	sidebar?: SidebarExample;
	title?: string;
	inviteLabel?: string;
	people?: ComponentProps<typeof HubMembersPeopleList>;
	onInvite?: (event: MouseEvent) => void;
}
