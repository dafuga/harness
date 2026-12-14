// @harness-uid u_kw7hf3onif
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NormalizablePlan } from './uiWiringReplayNormalize.types';

const IMAGE_URL_KEYS = new Set(['url', 'src', 'thumbUrl', 'fullUrl', 'image']);

export function repairMissingPreviewUrls<T>(value: T, target: string, root: string): { value: T; changed: boolean } {
	const staticRoot = join(root, 'packages', 'hub', 'static');
	if (!existsSync(join(staticRoot, 'part-previews'))) return { value, changed: false };
	const isCard = /Component/i.test(target);
	const isFactory = /Factor/i.test(target);
	const prefix = isFactory ? 'sample-factory' : isCard ? 'sample-card' : 'sample-page';
	const dims = isCard ? { width: 770, height: 770 } : { width: 584, height: 428 };
	const thumbUrl = `/part-previews/${prefix}-thumb.webp`;
	const fullUrl = `/part-previews/${prefix}-full.webp`;
	let changed = false;

	const walk = (node: unknown): unknown => {
		if (!node || typeof node !== 'object') return node;
		if (Array.isArray(node)) return node.map(walk);
		const out: Record<string, unknown> = {};
		let repairedImage = false;
		for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
			if (IMAGE_URL_KEYS.has(k) && typeof v === 'string' && v.trim() && !/^data:image\//i.test(v)) {
				const rel = v.trim().replace(/^\/+/, '');
				if (!v.startsWith('/') || !existsSync(join(staticRoot, rel))) {
					changed = true;
					repairedImage = true;
					out[k] = k === 'thumbUrl' || v.includes('-thumb.') ? thumbUrl : fullUrl;
					continue;
				}
			}
			out[k] = walk(v);
		}
		if (repairedImage && !('width' in out) && !('height' in out)) {
			out.width = dims.width;
			out.height = dims.height;
		}
		if (typeof out.scenario === 'string' && typeof out.viewport === 'string' && !('thumbUrl' in out) && !('url' in out) && !('fullUrl' in out)) {
			changed = true;
			out.thumbUrl = thumbUrl;
			out.fullUrl = fullUrl;
		}
		return out;
	};

	const walked = walk(value) as T;
	return changed ? { value: walked, changed: true } : { value, changed: false };
}

export function syncPlanDocFile(planPath: string, plan: NormalizablePlan): void {
	if (!existsSync(planPath)) return;
	const planDoc = JSON.parse(readFileSync(planPath, 'utf8')) as Record<string, unknown>;
	planDoc.uiWiring = plan;
	if ((!Array.isArray(planDoc.parts) || planDoc.parts.length === 0) && plan.target) {
		planDoc.parts = [plan.target];
	}
	if ((!Array.isArray(planDoc.sections) || planDoc.sections.length === 0) && plan.target) {
		const compPath =
			plan.bindings.find((b) => b.component.endsWith(`/${plan.target}.svelte`))?.component ??
			plan.bindings[0]?.component ??
			`packages/reports/src/built/components/${plan.target}.svelte`;
		const owned = plan.bindings.filter((b) => b.component === compPath);
		planDoc.sections = [
			{
				id: plan.target,
				componentName: plan.target,
				path: compPath,
				content: [plan.target, ...owned.map((b) => `${b.prop} -> ${b.factory}.${b.step}`), `States: ${plan.states.map((s) => s.name).join(', ')}`].join('\n'),
				sharedDependencies: []
			}
		];
	}
	if (Array.isArray(planDoc.sections)) {
		planDoc.sections = (planDoc.sections as Array<Record<string, unknown>>).map((sec) => {
			const owned = plan.bindings.filter((b) => b.component === String(sec.path ?? ''));
			if (!owned.length) return sec;
			const lines = [
				String(sec.componentName ?? plan.target),
				...owned.filter((b) => b.kind === 'field').map((b) => `${b.prop} -> ${b.factory}.${b.step}`),
				...owned.filter((b) => b.kind === 'route').map((b) => `${b.prop} -> route ${b.route ?? b.step}`),
				...owned.filter((b) => b.kind === 'action').map((b) => `${b.prop} -> ${b.factory}.${b.step}`),
				`States: ${plan.states.map((s) => s.name).join(', ')}`
			];
			return { ...sec, content: lines.join('\n') };
		});
	}
	writeFileSync(planPath, JSON.stringify(planDoc, null, 2) + '\n', 'utf8');
}

export function syncReceiptFile(receiptPath: string, plan: NormalizablePlan): void {
	if (!existsSync(receiptPath)) return;
	const receipt = JSON.parse(readFileSync(receiptPath, 'utf8')) as {
		status?: string;
		steps?: Array<Record<string, unknown>>;
		uiWiring?: { issues?: string[] };
	};
	const step = {
		stepId: 'normalize-stored-proposal',
		status: plan.issues.length === 0 ? 'passed' : 'failed',
		attempts: 1,
		costUsd: 0,
		note: 'normalised from stored proposal',
		issues: plan.issues
	};
	receipt.steps = [...(receipt.steps ?? []).filter((s) => s.stepId !== 'normalize-stored-proposal'), step];
	if (receipt.uiWiring) receipt.uiWiring.issues = plan.issues;
	const allStepsPassed = receipt.steps.every((s) => s.status === 'passed' || s.status === 'skipped');
	receipt.status = plan.issues.length === 0 && allStepsPassed ? 'passed' : 'failed';
	writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + '\n', 'utf8');
}
