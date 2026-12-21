/** @pure Formats real linked computer counts for the Your computers row. */
export function formatLinkedComputersSummary(
	counts?: { total: number; online: number } | null
): { title: string; subtitle: string } | null {
	if (!counts || !Number.isFinite(counts.total) || counts.total < 0) return null;
	const total = Math.floor(counts.total);
	const rawOnline = Number.isFinite(counts.online) ? Math.floor(counts.online) : 0;
	const online = Math.max(0, Math.min(total, rawOnline));
	return {
		title: total === 1 ? '1 computer' : `${total} computers`,
		subtitle: `${online} online · ${total - online} offline`
	};
}
