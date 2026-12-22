/**
 * The address a browser view may show: https only, without credentials, query or fragment.
 * @pure
 */
export function readHttpsSite(raw: unknown): { origin: string; display: string } | null {
	if (typeof raw !== 'string') return null;
	const trimmed = raw.trim();
	if (!trimmed || /\s/.test(trimmed) || !URL.canParse(trimmed)) return null;
	const parsed = new URL(trimmed);
	if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
	const path = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
	return { origin: parsed.origin, display: `${parsed.origin}${path}` };
}
