// @harness-uid u_d67c3gyrmy
// A notice counts only behind the CLI's own glyph, so quoted text in a transcript is ignored.
const notices = {
	codex:
		/^\s*■\s+(?:you['’]ve hit your usage limit|workspace (?:owner|member) credits (?:are )?depleted|(?:you['’]re )?out of credits|spend limit (?:was )?reached)/i,
	claude:
		/^\s*⎿\s+(?:you['’]ve (?:hit|reached) your (?:(?:session|5-hour|weekly|usage) )?limit|you['’]ve reached your usage limit|you['’]re out of (?:extra )?usage|credit balance is too low)/i,
	gemini:
		/^\s*(?:Error:|✖|✕)\s+(?:.*\b(?:baseline quota|(?:five|5)[ -]hour (?:quota|limit)|weekly (?:quota|limit))\b.*\b(?:exhausted|reached|exceeded)\b|you have exhausted your capacity on this model)/i
};
const creditWarning =
	/using (?:available )?credits|continu(?:e|ing) (?:with|on) credits automatically/i;
const escape = '\u001b';
const styles = new RegExp(escape + '\\[[0-9;:]*m', 'g');

/** The exhaustion notice on a screen. Codex never falls back to credits; Claude warnings still ignore credits. */
export function trackerQuotaNotice(screen: string, cli: keyof typeof notices): string | null {
	const lines = screen.replace(styles, '').split('\n');
	const found = lines.find(
		(line, index) =>
			notices[cli].test(line) &&
			(cli === 'codex' || !creditWarning.test(`${line} ${lines[index + 1]?.trim() ?? ''}`))
	);
	return found?.trim() ?? null;
}
