import { readHub } from '@dafuga01/factory-runtime/modules/readHub';
import { z } from 'zod';

const issue = z.object({
	id: z.int().positive(),
	title: z.string(),
	url: z.string().regex(/^https:\/\/github\.com\/[\w-]+\/[\w.-]+\/issues\/[1-9]\d*$/)
});
const snapshot = issue.extend({
	task: z.string(),
	project: z.string(),
	destination: z.string(),
	decisions: z.string(),
	openQuestions: z.string(),
	revision: z.string().regex(/^[a-f0-9]{64}$/),
	fetchedAt: z.iso.datetime(),
	stale: z.boolean(),
	approved: z.boolean(),
	canWrite: z.boolean(),
	tickets: z.array(
		issue.extend({
			state: z.enum(['open', 'closed']),
			assignees: z.array(z.string()),
			body: z.string()
		})
	)
});
export type PublishedMap = z.infer<typeof snapshot>;
export type Decision = { id: number; answer: string } | 'approve';

function path(task: string) {
	if (!task || task === '.' || task === '..') throw new Error('Invalid plan');
	return '/api/maps/' + encodeURIComponent(task);
}
const options = { credentials: 'same-origin', redirect: 'error', cache: 'no-store' } as const;
const read = readHub({ cache: 'no-store' });
export async function readMap(task: string, project: string, signal: AbortSignal) {
	const response = await read(path(task), { send: fetch, signal });
	if (!response.ok) throw new Error('Map unavailable');
	const map = snapshot.parse(response.data);
	const base = map.url.slice(0, map.url.lastIndexOf('/') + 1);
	const ids = new Set([map.id]);
	if (map.task !== task || map.project !== project || map.url !== base + map.id)
		throw new Error('Invalid map');
	for (const ticket of map.tickets) {
		if (ids.has(ticket.id) || ticket.url !== base + ticket.id) throw new Error('Invalid ticket');
		ids.add(ticket.id);
	}
	return map;
}

export function writable(map: PublishedMap, decision: Decision) {
	if (map.stale || !map.canWrite) return false;
	if (decision === 'approve') return !map.approved;
	return map.tickets.some((t) => t.id === decision.id && t.state === 'open');
}

export async function confirmDecision(map: PublishedMap, decision: Decision) {
	if (!writable(map, decision)) throw new Error('Read only');
	const answering = decision !== 'approve';
	const answer = answering ? z.string().trim().min(1).max(8000).parse(decision.answer) : undefined;
	const id = answering ? decision.id : map.id;
	const route = answering ? '/tickets/' + id + '/answer' : '/approve';
	const response = await fetch(path(map.task) + route, {
		...options,
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({
			confirmed: true,
			close: answering || undefined,
			revision: map.revision,
			answer
		})
	});
	if (!response.ok) {
		if (response.status === 409)
			return { error: 'Map changed or action already recorded. Refresh before continuing.' };
		if (response.status === 403) return { error: 'Permission denied. Refresh to check access.' };
		throw new Error('Unconfirmed');
	}
	return validateReceipt(await response.json(), map.url, id, answering);
}

function validateReceipt(data: unknown, url: string, id: number, answering: boolean) {
	const { receipt } = z
		.object({
			receipt: z.object({ url: z.string(), issue: z.literal(id), closed: z.literal(answering) })
		})
		.parse(data);
	const prefix = url.slice(0, url.lastIndexOf('/') + 1) + id + '#issuecomment-';
	if (!receipt.url.startsWith(prefix) || !/^[1-9]\d*$/.test(receipt.url.slice(prefix.length)))
		throw new Error('Invalid receipt');
	return { receipt };
}
