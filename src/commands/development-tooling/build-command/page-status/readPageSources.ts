// @harness-uid u_kw7hf3onif
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { withLayoutParts } from '../buildLayoutPlan';
import type { PublishedPlan } from '../buildTask.types';
import { checkPlanApproval } from '../planApprovalGate';
import { publishedBuildPlan } from '../publishedBuildPlan';
import type { PageSource } from './pageStatus.types';

const designs = 'designs/pages';
const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The pages the checkout holds a design for. */
export async function designedPages(root: string) {
	const files = await readdir(join(root, designs)).catch(() => [] as string[]);
	return files
		.filter((file) => file.endsWith('.json'))
		.map((file) => decodeURIComponent(file.slice(0, -'.json'.length)));
}

async function designApproved(root: string, name: string) {
	const path = join(root, designs, encodeURIComponent(name) + '.json');
	try {
		const saved = JSON.parse(await readFile(path, 'utf8')) as { decision?: unknown };
		return saved.decision === 'approved';
	} catch {
		return false;
	}
}

/** Every part a build of the plan has: its layout and shared parts, its sections and the page. */
function planParts(saved: PublishedPlan) {
	const plan = withLayoutParts(saved);
	return [...new Set([...plan.shared, ...plan.main].map((part) => part.name).concat(plan.name))];
}

/** What the checkout says of a page: its design, its published plan and that plan's approval. */
export async function readPageSource(root: string, name: string): Promise<PageSource> {
	if (!(await designApproved(root, name))) return { name, designApproved: false };
	const source: PageSource = { name, designApproved: true };
	try {
		const plan = await publishedBuildPlan(root, name);
		if (!plan) return source;
		source.plan = { folder: plan.folder, parts: planParts(plan) };
		await checkPlanApproval(root, plan);
		return source;
	} catch (error) {
		return { ...source, refusal: reason(error) };
	}
}
