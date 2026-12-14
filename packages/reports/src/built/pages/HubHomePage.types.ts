export interface HubHomePageProps {
	overview?: Partial<Record<'activeAgentsCount' | 'needsYouCount' | 'blockedTasksCount' | 'activeTasksCount', number | null>>;
	computers?: { hostId: string; name: string }[] | null;
	quota?: { id: string; provider: string; limits: { remainingPercent: number }[] }[] | null;
}
