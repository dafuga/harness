const CLAUDE_FAMILIES: Record<string, string> = {
	fable: 'Fable',
	opus: 'Opus',
	sonnet: 'Sonnet',
	haiku: 'Haiku'
};

const SHORT_NAMES: Record<string, string> = {
	astra: 'Astra',
	luna: 'Luna',
	sol: 'Sol',
	terra: 'Terra',
	ember: 'Ember'
};

const GEMINI_FAMILIES: Record<string, string> = {
	neon: 'Gemini Neon',
	carbon: 'Gemini Carbon',
	helium: 'Gemini Helium',
	hydrogen: 'Gemini Hydrogen',
	pro: 'Gemini Pro',
	flash: 'Gemini Flash'
};

function matchClaude(lower: string): string | null {
	const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?/.exec(lower);
	const name = m ? CLAUDE_FAMILIES[m[1]] : undefined;
	if (!name || !m) return null;
	const ver = [m[2], m[3]].filter(Boolean).join('.');
	return ver ? `${name} ${ver}` : name;
}

function matchProvider(lower: string): string | null {
	const gemini = /^gemini(?:-[\d.]+)?-([a-z]+)/.exec(lower);
	if (gemini) return GEMINI_FAMILIES[gemini[1]] ?? null;
	const gpt = /^gpt-[\d.]+-([a-z]+)/.exec(lower);
	if (gpt) return SHORT_NAMES[gpt[1]] ?? null;
	const muse = /^muse-([a-z]+)(?:-([\d.]+))?/.exec(lower);
	if (!muse || !SHORT_NAMES[muse[1]]) return null;
	return muse[2] ? `${SHORT_NAMES[muse[1]]} ${muse[2]}` : SHORT_NAMES[muse[1]];
}

/** @pure Formats a raw model identifier into a concise human-readable display name. */
export function formatTaskModelName(raw: string | null | undefined): string | null {
	const base = raw?.trim().split(':')[0]?.trim() ?? '';
	if (!base) return null;
	const lower = base.toLowerCase();
	return (
		matchClaude(lower) ??
		matchProvider(lower) ??
		SHORT_NAMES[lower] ??
		GEMINI_FAMILIES[lower] ??
		base
	);
}

/** @pure Formats a task card model meta label, e.g. "Gemini Neon · running" or "Astra · planned". */
export function formatTaskModelMeta(
	raw: string | null | undefined,
	status: 'running' | 'planned'
): string | undefined {
	const name = formatTaskModelName(raw);
	return name ? `${name} · ${status}` : undefined;
}
