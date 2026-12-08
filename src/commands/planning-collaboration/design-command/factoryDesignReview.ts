// @harness-uid u_mivrfzcqpq
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { FactorySpec } from '../../../../packages/factory-runtime/src';
import type { FactoryDesignReviewGate, FactoryDesignReviewPayload } from './factoryDesign.types';
import { renderFactoryDesignDiagrams } from './factoryDesignDiagrams';
import { renderFactoryReviewSheet } from './factoryDesignSheet';

function gitBlobHash(bytes: Buffer): string {
	return createHash('sha1').update(`blob ${bytes.byteLength}\0`).update(bytes).digest('hex');
}

function tryHeadCommit(root: string): string | null {
	try {
		return execFileSync('git', ['rev-parse', '--verify', 'HEAD'], {
			cwd: root,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore']
		}).trim();
	} catch {
		return null;
	}
}

function reviewVersion(factoryPath: string, blob: string, commit: string | null): string {
	return createHash('sha256')
		.update(JSON.stringify({ factoryPath, blob, commit }))
		.digest('hex')
		.slice(0, 12);
}

function defaultReviewGate(mode: 'MOCK' | 'LIVE'): FactoryDesignReviewGate {
	return async (payload: FactoryDesignReviewPayload) => ({
		question: payload.question,
		pinnedPath: payload.factoryPath,
		blob: payload.blob,
		mode
	});
}

/** Write designs/factories/<Name>/factory.json, render diagrams/sheet, and post to the review gate. */
export async function emitAndReviewFactoryDesign(
	name: string,
	root: string,
	spec: FactorySpec,
	options: {
		mock: boolean;
		outDir?: string;
		skipPngRender?: boolean;
		reviewGate?: FactoryDesignReviewGate;
	}
) {
	const factoryPath = `designs/factories/${name}/factory.json`;
	mkdirSync(join(root, 'designs', 'factories', name), { recursive: true });
	const serialized = `${JSON.stringify(spec, null, '\t')}\n`;
	writeFileSync(join(root, factoryPath), serialized);
	const blob = gitBlobHash(Buffer.from(serialized, 'utf8'));
	const commit = tryHeadCommit(root);
	const rendered = await renderFactoryReviewSheet({
		root,
		outDir: resolve(root, options.outDir ?? join('output', 'designs', 'factories', name)),
		spec,
		diagrams: renderFactoryDesignDiagrams(spec),
		skipPngRender: options.skipPngRender
	});
	const version = reviewVersion(factoryPath, blob, commit);
	const gate = options.reviewGate ?? defaultReviewGate(options.mock ? 'MOCK' : 'LIVE');
	const review = await gate({
		factoryName: name,
		factoryPath,
		blob,
		commit,
		question: `Review the design (${version})?`,
		version,
		sheetHtmlPath: rendered.sheetHtmlPath,
		sheetPngPaths: rendered.sheetPngPaths
	});
	return { factoryPath, blob, commit, rendered, review };
}
