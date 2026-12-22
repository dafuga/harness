import { planCards } from '../packages/reports/src/lib/projects-sessions/hub-home/PlansFactory';
import {
	plansCollection,
	workspaceReader
} from '../packages/hub/src/lib/projects-sessions/hubPlansCollection';
import type {
	HomeAgent,
	HomePlan
} from '../packages/reports/src/lib/projects-sessions/hub-home/hubHome.types';
import { z } from 'zod';
import { resource } from '../packages/engine/src/runtime';
import type { OpenDeviceStore } from '../packages/factory-runtime/src/workflows/factory-line/modules/rememberOnDevice.types';

const count = z.number().int().nonnegative();
const record = z.object({
	id: z.string(),
	project: z.string(),
	model: z.string(),
	title: z.string(),
	state: z.enum(['needs', 'doing', 'todo']),
	stepProgress: z.object({ total: count, done: count }),
	description: z.string().optional(),
	steps: z.array(z.tuple([z.string(), z.number()])).optional(),
	hasMap: z.boolean(),
	prototypeReady: z.boolean(),
	hasTimeline: z.boolean(),
	reviewCount: count,
	commentCount: count,
	screenshotCount: count.max(100),
	ticketProgress: z.object({ total: count, done: count, working: count, blocked: count }).nullable()
});
const records = z.array(record);
export const readRecords = (raw: unknown) => records.parse(raw);
export function plansStore(open: OpenDeviceStore) {
	return resource({
		dataset: 'plans-spike',
		version: 2,
		open,
		validate: (raw) => records.parse(raw),
		authorize: (scope) => plansCollection.permits(workspaceReader(scope.owner, 'mock-owner'))
	});
}
export function project(raw: unknown) {
	const data = records.parse(raw);
	const plans: HomePlan[] = data.map((p) => ({
		id: p.id,
		project: p.project,
		title: p.title,
		updatedAt: '2026-12-21',
		state: ({ needs: 'in-review', doing: 'in-progress', todo: 'approved' } as const)[p.state],
		total: p.stepProgress.total,
		done: p.stepProgress.done,
		steps: [],
		prototypeReady: Boolean(p.prototypeReady),
		commentCount: p.commentCount,
		planning: {
			promotions: [],
			artifacts: {
				design: {
					links:
						Array.from({ length: p.screenshotCount }, (_, i) => ({
							label: 'Screenshot ' + (i + 1),
							kind: 'image' as const,
							url: 'https://example.org/' + p.id + '-' + i + '.png'
						})) ?? []
				}
			}
		}
	}));
	const agents: HomeAgent[] = data.map((p) => ({
		id: p.id,
		name: p.model,
		itemId: p.id,
		state: 'working',
		model: p.model,
		sessions: 1,
		tasks: [],
		subAgents: { sessions: 0, tasks: [] },
		task: p.title,
		machine: null,
		since: '2026-12-21',
		question: null,
		messages: []
	}));
	const maps = new Map(
		data
			.filter((p) => p.hasMap)
			.map((p) => [
				p.id,
				{
					itemId: p.id,
					title: p.title,
					url: '',
					progress: p.ticketProgress
						? { ...p.ticketProgress, checkedAt: '2026-12-21', error: null, failedAt: null }
						: undefined
				}
			])
	);
	const result = planCards(plans, agents, maps);
	const cards = result.cards.map(
		({ plan, progress, status, model, images, comments, prototypeReady }, i) => {
			const p = data[i]!;
			const info = [
				p.hasMap && 'Wayfinder map',
				images && images + ' screenshots',
				prototypeReady && 'prototype ready',
				p.hasTimeline && 'timeline',
				comments && comments + (comments === 1 ? ' comment' : ' comments')
			].filter(Boolean);
			return {
				id: plan.id,
				title: plan.title,
				project: plan.project,
				description: p.description,
				status,
				owner: model + ' · ' + status,
				card: result.cards[i]!,
				isMap: Boolean(p.hasMap),
				isSteps: !p.hasMap,
				percent: progress.total ? (100 * (progress.done ?? 0)) / progress.total : 0,
				progress: progress.text,
				detail: info.join(' · '),
				caption: 'Progress',
				review: p.reviewCount
					? p.reviewCount + (p.reviewCount === 1 ? ' build' : ' builds') + ' to review'
					: '',
				eye: 'M1 12Q12 -3 23 12Q12 27 1 12M15 12a3 3 0 1 1 -6 0a3 3 0 1 1 6 0',
				warn: 'warn',
				steps: p.steps?.map(([title, n], id) => ({
					id,
					title,
					status: n === 1 ? 'Done' : n === 0 ? 'Next' : 'Planned'
				}))
			};
		}
	);
	return { rows: data, cards, waiting: result.waiting };
}
