import { plugin } from 'bun';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface BuiltWorkerCheckResult {
	artifactDir: string;
	passed: boolean;
	failures: string[];
	checks: {
		sameOriginStatus: number;
		sameOriginReferrer: string | null;
		foreignOriginStatus: number;
		missingOriginStatus: number;
		prodNoOverrideStatus: number;
		htmlStatus: number;
		htmlReferrer: string | null;
		htmlMetaReferrer: string | null;
	};
	removedFromPreviousGood: {
		previousGoodDir: string | null;
		removedRoutes: string[];
		removedShellFeatures: string[];
	};
}

let pluginInstalled = false;

export function ensureCloudflareStubs(): void {
	if (typeof (globalThis as Record<string, unknown>).caches === 'undefined') {
		(globalThis as Record<string, unknown>).caches = {
			default: { match: async () => undefined, put: async () => {} }
		};
	}
	if (!pluginInstalled) {
		pluginInstalled = true;
		plugin({
			name: 'stub-cloudflare-workers-verify',
			setup(build) {
				build.module('cloudflare:workers', () => ({
					exports: { env: {}, waitUntil: () => {} },
					loader: 'object'
				}));
			}
		});
	}
}

export function extractManifestRoutes(artifactDir: string): string[] {
	const manifestPath = join(artifactDir, 'cloudflare-tmp', 'manifest.js');
	if (!existsSync(manifestPath)) return [];
	const raw = readFileSync(manifestPath, 'utf8');
	const routes = new Set<string>();
	for (const m of raw.matchAll(/id:\s*"([^"]+)"/g)) {
		routes.add(m[1]);
	}
	return [...routes].sort();
}

export function detectShellFeatures(artifactDir: string): string[] {
	const features: string[] = [];
	const serverDir = join(artifactDir, 'output', 'server');
	const manifestPath = join(artifactDir, 'cloudflare-tmp', 'manifest.js');
	const blob = existsSync(manifestPath) ? readFileSync(manifestPath, 'utf8') : '';
	if (blob.includes('/api/feedback')) features.push('POST /api/feedback (v6 Feedback API)');
	const layoutChunk = join(serverDir, 'entries', 'pages', '_layout.svelte.js');
	if (existsSync(layoutChunk) && readFileSync(layoutChunk, 'utf8').includes('HubFeedbackButton')) {
		features.push('HubFeedbackButton (v6 shell screenshot feedback)');
	}
	return features;
}

export function collectWorkerCheckFailures(
	checks: BuiltWorkerCheckResult['checks'],
	previewOrigin: string
): string[] {
	const failures: string[] = [];
	if (checks.sameOriginStatus !== 200) {
		failures.push(`Same-origin POST /api/auth/challenge on ${previewOrigin} returned ${checks.sameOriginStatus} (expected 200)`);
	}
	if (checks.foreignOriginStatus !== 403) {
		failures.push(`Foreign-origin POST /api/auth/challenge returned ${checks.foreignOriginStatus} (expected 403)`);
	}
	if (checks.missingOriginStatus !== 403) {
		failures.push(`Missing-origin POST /api/auth/challenge returned ${checks.missingOriginStatus} (expected 403, matching v6)`);
	}
	if (checks.prodNoOverrideStatus !== 403) {
		failures.push(`Production host POST /api/auth/challenge received origin override (${checks.prodNoOverrideStatus}, expected 403)`);
	}
	if (checks.htmlStatus !== 200) {
		failures.push(`GET /preview returned ${checks.htmlStatus} (expected 200)`);
	}
	if (checks.htmlReferrer !== 'strict-origin-when-cross-origin') {
		failures.push(`HTML Referrer-Policy is "${checks.htmlReferrer}" (expected "strict-origin-when-cross-origin")`);
	}
	if (checks.htmlMetaReferrer !== 'strict-origin-when-cross-origin') {
		failures.push(`HTML meta[name=referrer] is "${checks.htmlMetaReferrer}" (expected "strict-origin-when-cross-origin")`);
	}
	if (checks.sameOriginReferrer !== 'no-referrer') {
		failures.push(`API Referrer-Policy is "${checks.sameOriginReferrer}" (expected "no-referrer")`);
	}
	return failures;
}
