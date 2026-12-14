#!/usr/bin/env bun
import { plugin } from 'bun';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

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
function ensureCloudflareStubs(): void {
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

function extractManifestRoutes(artifactDir: string): string[] {
	const manifestPath = join(artifactDir, 'cloudflare-tmp', 'manifest.js');
	if (!existsSync(manifestPath)) return [];
	const raw = readFileSync(manifestPath, 'utf8');
	const routes = new Set<string>();
	for (const m of raw.matchAll(/id:\s*"([^"]+)"/g)) {
		routes.add(m[1]);
	}
	return [...routes].sort();
}

function detectShellFeatures(artifactDir: string): string[] {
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

export async function verifyBuiltWorker(
	artifactDir: string,
	previousGoodDir?: string
): Promise<BuiltWorkerCheckResult> {
	ensureCloudflareStubs();
	const absDir = resolve(artifactDir);
	const workerPath = join(absDir, 'cloudflare', '_worker.js');
	if (!existsSync(workerPath)) {
		throw new Error(`Built worker not found at ${workerPath}`);
	}

	const mod = await import(`${workerPath}?verify=${Date.now()}-${Math.random().toString(36).slice(2)}`);
	const worker = mod.default as {
		fetch: (req: Request, env: Record<string, unknown>, ctx: Record<string, unknown>) => Promise<Response>;
	};

	// Synthetic preview env matching real Cloudflare Pages staging bindings — zero real secrets read.
	const env: Record<string, unknown> = {
		HARNESS_ENVIRONMENT: 'staging',
		HARNESS_PUBLIC_ORIGIN: 'https://hub.example.test',
		HARNESS_SESSION_SECRET: 'test-session-secret-0000000000000000000000000000',
		HARNESS_GOOGLE_CLIENT_ID: '1234567890-testclient.apps.googleusercontent.com',
		ASSETS: { fetch: async () => new Response('not found', { status: 404 }) },
		DB: {
			prepare: () => ({
				bind: () => ({
					first: async () => ({ count: 0 }),
					all: async () => ({ results: [] }),
					run: async () => ({ success: true, meta: { changes: 1 } })
				})
			})
		},
		CACHE: { get: async () => null, put: async () => {} }
	};
	const ctx = { waitUntil: () => {}, passThroughOnException: () => {} };
	const previewOrigin = 'https://hub-fmpprv.dafuga-harness.pages.dev';
	const prodHostOrigin = 'https://prod.example.test';

	const rSame = await worker.fetch(
		new Request(`${previewOrigin}/api/auth/challenge`, {
			method: 'POST',
			headers: { host: 'hub-fmpprv.dafuga-harness.pages.dev', origin: previewOrigin, 'cf-connecting-ip': '198.51.100.11' }
		}),
		env,
		ctx
	);
	const rForeign = await worker.fetch(
		new Request(`${previewOrigin}/api/auth/challenge`, {
			method: 'POST',
			headers: { host: 'hub-fmpprv.dafuga-harness.pages.dev', origin: 'https://evil.example', 'cf-connecting-ip': '198.51.100.12' }
		}),
		env,
		ctx
	);
	const rMissing = await worker.fetch(
		new Request(`${previewOrigin}/api/auth/challenge`, {
			method: 'POST',
			headers: { host: 'hub-fmpprv.dafuga-harness.pages.dev', 'cf-connecting-ip': '198.51.100.13' }
		}),
		env,
		ctx
	);
	const rProdNoOverride = await worker.fetch(
		new Request(`${prodHostOrigin}/api/auth/challenge`, {
			method: 'POST',
			headers: { host: 'prod.example.test', origin: prodHostOrigin, 'cf-connecting-ip': '198.51.100.14' }
		}),
		env,
		ctx
	);
	const rHtml = await worker.fetch(
		new Request(`${previewOrigin}/preview`, {
			method: 'GET',
			headers: { host: 'hub-fmpprv.dafuga-harness.pages.dev' }
		}),
		env,
		ctx
	);
	const htmlBody = await rHtml.text();
	const htmlMetaReferrer = /<meta\s+name="referrer"\s+content="([^"]+)"/i.exec(htmlBody)?.[1] ?? null;

	const checks = {
		sameOriginStatus: rSame.status,
		sameOriginReferrer: rSame.headers.get('referrer-policy'),
		foreignOriginStatus: rForeign.status,
		missingOriginStatus: rMissing.status,
		prodNoOverrideStatus: rProdNoOverride.status,
		htmlStatus: rHtml.status,
		htmlReferrer: rHtml.headers.get('referrer-policy'),
		htmlMetaReferrer
	};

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

	let removedRoutes: string[] = [];
	let removedShellFeatures: string[] = [];
	const prevDir = previousGoodDir && existsSync(previousGoodDir) ? resolve(previousGoodDir) : null;
	if (prevDir) {
		const prevRoutes = extractManifestRoutes(prevDir);
		const currRoutes = new Set(extractManifestRoutes(absDir));
		removedRoutes = prevRoutes.filter((r) => !currRoutes.has(r));
		const prevFeatures = detectShellFeatures(prevDir);
		const currFeatures = new Set(detectShellFeatures(absDir));
		removedShellFeatures = prevFeatures.filter((f) => !currFeatures.has(f));
	}

	return {
		artifactDir: absDir,
		passed: failures.length === 0,
		failures,
		checks,
		removedFromPreviousGood: {
			previousGoodDir: prevDir,
			removedRoutes,
			removedShellFeatures
		}
	};
}

if (import.meta.main) {
	const dir = process.argv[2];
	const prevIdx = process.argv.indexOf('--compare');
	const prev = prevIdx >= 0 ? process.argv[prevIdx + 1] : undefined;
	if (!dir) {
		console.error('Usage: bun run packages/hub/scripts/verify-built-worker.ts <artifactDir> [--compare <prevGoodDir>]');
		process.exit(2);
	}
	const result = await verifyBuiltWorker(dir, prev);
	console.log(JSON.stringify(result, null, 2));
	if (!result.passed) process.exit(1);
}
