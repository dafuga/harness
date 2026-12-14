// @harness-uid u_hdrdup01
/**
 * Plan check: refuse page headers that display the same field value twice
 * (e.g. route shown both beside the title and as a pill, summary shown above
 * and below pills, or bare "approved" beside "Lifecycle: approved").
 */

type DesignView = { viewport: string; html: string };

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
const normKey = (s: string) => norm(s).toLowerCase();

function extractHeaderRegion(html: string): string {
	const cleaned = html.replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)>/gi, ' ');
	const mainMatch = /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(cleaned);
	const body = mainMatch ? mainMatch[1] : cleaned;
	const withoutNavs = body.replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi, ' ');
	const stop = /<(?:section\b|ul\b|article\b|table\b|div\b[^>]*\bclass\s*=\s*["'][^"']*\b(?:grid|cards|projects-grid|ny-grid)\b)/i.exec(
		withoutNavs
	);
	return stop ? withoutNavs.slice(0, stop.index) : withoutNavs;
}

function collectLeafTexts(region: string): string[] {
	const out: string[] = [];
	const leafRe = /<(h1|h2|h3|p|span|code|small|a|div)\b[^>]*>([^<]*(?:<(?:code|strong|em|b|i)\b[^>]*>[^<]*<\/(?:code|strong|em|b|i)>[^<]*)*)<\/\1>/gi;
	for (let m = leafRe.exec(region); m; m = leafRe.exec(region)) {
		const text = norm(m[2].replace(/<[^>]+>/g, ' '));
		if (text.length >= 3) out.push(text);
	}
	return out;
}

export function headerDuplicateFieldIssues(
	target: string,
	kind: 'page' | 'component',
	design: readonly DesignView[]
): string[] {
	if (kind !== 'page' || target.trim().endsWith('Shell')) return [];
	const html = design.find((d) => d.viewport === 'desktop')?.html ?? design[0]?.html;
	if (!html) return [];
	const region = extractHeaderRegion(html);
	if (!region.trim()) return [];

	const leaves = collectLeafTexts(region);
	const seen = new Map<string, string>();
	const labeled = new Map<string, { label: string; value: string }>();
	const issues: string[] = [];

	for (const raw of leaves) {
		const key = normKey(raw);
		if (seen.has(key)) {
			issues.push(
				`Page header for ${target} shows duplicate field value "${raw}" twice; render each header field once`
			);
		} else {
			seen.set(key, raw);
		}
		const kv = /^([A-Za-z][A-Za-z\s]{1,24}):\s*(.{3,})$/.exec(raw);
		if (kv) {
			labeled.set(normKey(kv[2]), { label: norm(kv[1]), value: norm(kv[2]) });
		}
	}

	for (const [valKey, info] of labeled) {
		if (seen.has(valKey)) {
			issues.push(
				`Page header for ${target} repeats "${info.label}: ${info.value}" as bare "${info.value}"; show each field once`
			);
		}
	}

	return [...new Set(issues)];
}
