export type V7DataMode = 'sample' | 'live' | 'coming-soon';

export interface DeployPageSpec {
	page: string;
	route: string;
	dataMode: V7DataMode;
}

export interface AcceptanceFailure {
	check: string;
	route: string;
	viewport?: string;
	owner: 'hub-neon-builder' | 'hub-neon-code' | 'unknown';
	detail: string;
}

export interface VisibleButtonAudit {
	text: string;
	id: string;
	disabled: boolean;
	reason: string;
}

const VALID_MODES = new Set<V7DataMode>(['sample', 'live', 'coming-soon']);

/** Parse the Page receipts & data modes markdown table in DEPLOY.md. */
export function parseDeployDoc(markdown: string): DeployPageSpec[] {
	const out: DeployPageSpec[] = [];
	for (const line of markdown.split(/\r?\n/)) {
		if (!line.trim().startsWith('|')) continue;
		const cells = line
			.split('|')
			.slice(1, -1)
			.map((c) => c.trim());
		if (cells.length < 4) continue;
		const page = cells[0];
		const route = cells[1].replace(/^`|`$/g, '').trim();
		const mode = cells[3].toLowerCase() as V7DataMode;
		if (!route.startsWith('/') || !VALID_MODES.has(mode)) continue;
		out.push({ page, route, dataMode: mode });
	}
	return out;
}

/** Validate that 'Sample data' appears if and only if DEPLOY.md marks the route as sample. */
export function checkSampleDataBanner(
	spec: DeployPageSpec,
	visibleText: string
): AcceptanceFailure | undefined {
	if (spec.dataMode === 'coming-soon') return undefined;
	const hasBanner = /\bsample\s+data\b/i.test(visibleText);
	if (spec.dataMode === 'sample' && !hasBanner) {
		return {
			check: 'sample-data-label',
			route: spec.route,
			owner: 'hub-neon-builder',
			detail: `DEPLOY.md marks ${spec.page} as sample, but no "Sample data" label is visible`
		};
	}
	if (spec.dataMode === 'live' && hasBanner) {
		return {
			check: 'sample-data-label',
			route: spec.route,
			owner: 'hub-neon-builder',
			detail: `DEPLOY.md marks ${spec.page} as live, but a "Sample data" label is visible`
		};
	}
	return undefined;
}

/** Check disabled buttons all carry a user-facing reason. */
export function checkDisabledButtonsHaveReason(
	route: string,
	viewport: string,
	buttons: readonly VisibleButtonAudit[]
): AcceptanceFailure[] {
	const failures: AcceptanceFailure[] = [];
	for (const btn of buttons) {
		if (!btn.disabled) continue;
		if (!btn.reason.trim()) {
			failures.push({
				check: 'button-disabled-reason',
				route,
				viewport,
				owner: 'hub-neon-code',
				detail: `Disabled button "${btn.text || btn.id || '(unnamed)'}" has no title, aria-label, or aria-describedby reason`
			});
		}
	}
	return failures;
}

/** Check that a simulated 500 API response shows an error state with a Retry button (never silent empty). */
export function checkApi500ErrorState(
	route: string,
	visibleText: string,
	buttonLabels: readonly string[]
): AcceptanceFailure | undefined {
	const hasRetry = buttonLabels.some((label) => /\bretry\b/i.test(label));
	const hasErrorText = /\b(?:error|failed|unable|unavailable|couldn't|could not|something went wrong|try again)\b/i.test(
		visibleText
	);
	if (!hasRetry || !hasErrorText) {
		const missing = [!hasErrorText ? 'error notice' : '', !hasRetry ? 'Retry button' : '']
			.filter(Boolean)
			.join(' and ');
		return {
			check: 'api-500-error-retry',
			route,
			owner: 'hub-neon-builder',
			detail: `On HTTP 500 from /api, route ${route} is missing ${missing}`
		};
	}
	return undefined;
}

export function normalizeBaseUrl(raw: string): string {
	const url = new URL(raw);
	if (!['http:', 'https:'].includes(url.protocol)) {
		throw new Error(`Unsupported protocol "${url.protocol}"; expected http:// or https://`);
	}
	return url.origin + url.pathname.replace(/\/+$/, '');
}
