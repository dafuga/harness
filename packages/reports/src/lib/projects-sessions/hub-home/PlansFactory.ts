import type { HomeAgent, HomePlan } from './hubHome.types';

function imageCount(plan: HomePlan) {
	const urls = new Set<string>();
	for (const artifact of Object.values(plan.planning?.artifacts ?? {})) {
		const links = [
			...(artifact.links ?? []),
			...(artifact.pages ?? []).flatMap((page) => page.links ?? [])
		];
		for (const link of links) if (link.kind === 'image') urls.add(link.url);
	}
	return urls.size;
}

export function planCard(plan: HomePlan, agents: readonly HomeAgent[]) {
	const ids = new Set([plan.id, ...plan.steps.filter((step) => !step.done).map((step) => step.id)]);
	const owner = agents.find((agent) => agent.itemId && ids.has(agent.itemId));
	const waiting =
		plan.state === 'in-review' || (plan.state !== 'done' && owner?.state === 'needs-you');
	const status = waiting
		? 'needs you'
		: {
				draft: 'draft',
				approved: 'approved',
				'in-progress': 'running',
				done: 'done',
				'in-review': 'in review'
			}[plan.state];
	return { plan, waiting, status, model: owner?.model, images: imageCount(plan) };
}

export function planCards(plans: readonly HomePlan[], agents: readonly HomeAgent[]) {
	const cards = plans.map((plan) => planCard(plan, agents));
	return { cards, waiting: cards.filter((card) => card.waiting).length };
}
