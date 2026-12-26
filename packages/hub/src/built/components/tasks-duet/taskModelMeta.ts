import { formatModelName } from '$reports/lib/projects-sessions/hub-home/modelDisplayName';

export { formatModelName as formatTaskModelName };

/** @pure Formats a task card model meta label, e.g. "Gemini Neon · running" or "Astra · planned". */
export function formatTaskModelMeta(
	raw: string | null | undefined,
	status: 'running' | 'planned' | 'needs you'
): string | undefined {
	const name = formatModelName(raw);
	return name ? `${name} · ${status}` : undefined;
}
