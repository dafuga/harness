#!/usr/bin/env bun
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
	collectWorkerCheckFailures,
	detectShellFeatures,
	ensureCloudflareStubs,
	extractManifestRoutes,
	type BuiltWorkerCheckResult
} from './verify-built-worker.helpers';

export type { BuiltWorkerCheckResult };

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

	const failures = collectWorkerCheckFailures(checks, previewOrigin);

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
