import type { HomeInfoReadInput } from '$reports/lib/projects-sessions/hub-home/homeChatInput';
import type { HomeChatReceipt } from '$reports/lib/projects-sessions/hub-home/homeChat.types';
import type { TrackerSources } from '$reports/lib/projects-sessions/project-overview/projectOverviewTracker.types';

/** Only the IDs displayed in the open card are acknowledged, even if a new update arrived. */
export async function acknowledgeHomeInfo(
	input: HomeInfoReadInput,
	sources: TrackerSources | null,
	fetcher: typeof fetch
): Promise<HomeChatReceipt> {
	const { id, itemId, infoIds } = input;
	const item = sources?.items.find((item) => item.id === itemId);
	if (!item || item.deleted || item.sensitive || item.status === 'ignored')
		return { id, status: 'refused' };
	try {
		const response = await fetcher(`http://127.0.0.1:7701/items/${itemId}/read`, {
			method: 'POST',
			body: JSON.stringify({ ids: infoIds }),
			headers: { 'Content-Type': 'application/json', 'x-tracker-as': 'Daniel' },
			credentials: 'omit',
			redirect: 'error',
			signal: AbortSignal.timeout(4000)
		});
		await response.body?.cancel();
		if (response.ok) return { id, status: 'sent' };
		return { id, status: response.status < 500 ? 'refused' : 'unconfirmed' };
	} catch {
		return { id, status: 'unconfirmed' };
	}
}
