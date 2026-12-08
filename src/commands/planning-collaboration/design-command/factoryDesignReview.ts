// @harness-uid u_mivrfzcqpq
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { FactorySpec } from '../../../../packages/factory-runtime/src';
import type { AskNotifier } from '../../../services/planning-collaboration/factory-review-service/commitAndAsk.types';
import { commitAndAsk } from '../../../services/planning-collaboration/factory-review-service/commitAndAsk';
import { validateFactoryName } from './factoryDesignBrief';
import { renderFactoryDesignDiagrams } from './factoryDesignDiagrams';
import { renderFactoryReviewSheet } from './factoryDesignSheet';
import {
	checkApproval,
	recordApproval
} from '../../../services/planning-collaboration/factory-review-service/recordApproval';
import type { ApprovalTarget } from '../../../services/planning-collaboration/factory-review-service/recordApproval.types';

function gitBlobHash(bytes: Buffer): string {
	return createHash('sha1').update(`blob ${bytes.byteLength}\0`).update(bytes).digest('hex');
}

function factoryDir(name: string): string {
	return `designs/factories/${name}`;
}

function approvalTarget(name: string, root: string): ApprovalTarget {
	return {
		root: resolve(root),
		path: `${factoryDir(name)}/factory.json`,
		approvalPath: `${factoryDir(name)}/approved.json`
	};
}

/** Steps 5-6: write factory.json, draw sheet.png beside it, commit both and ask Chief of Staff. */
export async function emitAndAskFactoryDesign(
	name: string,
	root: string,
	spec: FactorySpec,
	options: { outDir?: string; skipPngRender?: boolean; item?: string; notifier: AskNotifier }
) {
	const factoryPath = `${factoryDir(name)}/factory.json`;
	const sheetPath = `${factoryDir(name)}/sheet.png`;
	mkdirSync(join(root, factoryDir(name)), { recursive: true });
	const serialized = `${JSON.stringify(spec, null, '\t')}\n`;
	writeFileSync(join(root, factoryPath), serialized);
	const blob = gitBlobHash(Buffer.from(serialized, 'utf8'));
	const rendered = await renderFactoryReviewSheet({
		root,
		outDir: resolve(root, options.outDir ?? join('output', 'designs', 'factories', name)),
		sheetPath: join(root, sheetPath),
		spec,
		diagrams: renderFactoryDesignDiagrams(spec),
		skipPngRender: options.skipPngRender
	});
	const ask = await commitAndAsk({
		root,
		files: rendered.sheet.path ? [factoryPath, sheetPath] : [factoryPath],
		message: `chore: design factory ${name} for review`,
		question: `Design factory ${name} is ready: ${factoryPath} and sheet.png. Approve with \`harness design factory ${name} --approve <commit>\`.`,
		item: options.item,
		notifier: options.notifier
	});
	return { factoryPath, blob, rendered, ask };
}

/** Step 7: record Daniel's approval of factory.json at a commit in approved.json. */
export async function approveFactoryDesign(
	name: string,
	options: { root: string; commit: string }
) {
	validateFactoryName(name);
	return recordApproval(approvalTarget(name, options.root), options.commit);
}

/** Whether approved.json still matches factory.json (stale after any edit). */
export function checkFactoryDesignApproval(name: string, root: string) {
	validateFactoryName(name);
	return checkApproval(approvalTarget(name, root));
}
