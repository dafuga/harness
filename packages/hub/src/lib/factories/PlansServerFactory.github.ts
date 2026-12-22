import { confirmReceipt } from '@dafuga01/factory-runtime/modules/confirmReceipt';
import { z } from 'zod';
import { TrackerGithubCommentAdapter } from '../../../../../src/adapters/projects-sessions/TrackerGithubCommentAdapter';
import { hubHash } from '../../utils/development-tooling/hubJson';

const number = z.int().positive();
export const bindings = z.array(
	z.strictObject({
		task: z.string().min(1),
		project: z.string().min(1),
		repo: z.string().regex(/^[a-zA-Z0-9-]+\/[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}$/),
		map: number,
		account: z.string().min(1),
		userId: number,
		write: z.boolean(),
		token: z.string().regex(/^[A-Za-z0-9_]{1,4096}$/)
	})
);
export type Binding = z.infer<typeof bindings>[number];
const user = z.object({ login: z.string() });
const issue = z.object({
	number,
	title: z.string(),
	body: z.string().nullable(),
	html_url: z.string(),
	updated_at: z.iso.datetime(),
	labels: z.array(z.object({ name: z.string() })),
	assignees: z.array(user),
	state: z.enum(['open', 'closed']),
	pull_request: z.never().optional()
});
type Issue = z.infer<typeof issue>;
export class Outage extends Error {}

async function github(b: Binding, path: string, close = false) {
	const response = await fetch('https://api.github.com/repos/' + b.repo + '/issues/' + path, {
		method: close ? 'PATCH' : 'GET',
		redirect: 'error',
		signal: AbortSignal.timeout(10000),
		headers: {
			authorization: 'Bearer ' + b.token,
			accept: 'application/vnd.github+json',
			'user-agent': 'harness-hub',
			'content-type': 'application/json'
		},
		body: close ? JSON.stringify({ state: 'closed', state_reason: 'completed' }) : undefined
	}).catch(() => {
		throw new Outage();
	});
	if (response.status >= 500 || response.status === 429) throw new Outage();
	if (response.status !== 200 || response.headers.get('link')?.includes('rel="next"'))
		throw new Error();
	return response.json();
}

function verifyIssue(b: Binding, row: Issue, id: number) {
	if (row.number !== id || row.html_url !== 'https://github.com/' + b.repo + '/issues/' + id)
		throw new Error();
}

function ticket(b: Binding, row: Issue) {
	verifyIssue(b, row, row.number);
	if (
		row.number === b.map ||
		!row.labels.some((l) => /^wayfinder:(task|research|grilling|prototype)$/.test(l.name))
	)
		throw new Error();
	return {
		id: row.number,
		title: row.title,
		url: row.html_url,
		state: row.state,
		assignees: row.assignees.map((a) => a.login),
		body: row.body ?? ''
	};
}

function section(body: string, name: string) {
	const parts = body.split(/^##\s+/m);
	const found = parts.slice(1).find((part) => part.split('\n')[0].trim().toLowerCase() === name);
	return found?.split('\n').slice(1).join('\n').trim() ?? '';
}

export async function readMap(b: Binding, updatedAt: string) {
	const map = issue.parse(await github(b, String(b.map)));
	verifyIssue(b, map, b.map);
	if (!map.labels.some((l) => l.name === 'wayfinder:map')) throw new Error();
	const children = z.array(issue).parse(await github(b, b.map + '/sub_issues?per_page=100'));
	const tickets = children.map((child) => ticket(b, child));
	if (new Set(tickets.map((t) => t.id)).size !== tickets.length) throw new Error();
	const body = map.body ?? '';
	const content = await hubHash(
		JSON.stringify([map.title, body, tickets.map((t) => [t.id, t.title, t.body])])
	);
	const revision = await hubHash(JSON.stringify([b.task, b.project, updatedAt, map, children]));
	return {
		task: b.task,
		project: b.project,
		id: b.map,
		title: map.title,
		url: map.html_url,
		destination: section(body, 'destination'),
		decisions: section(body, 'decisions so far'),
		openQuestions: section(body, 'not yet specified'),
		tickets,
		content,
		revision,
		canWrite: b.write && map.state === 'open',
		fetchedAt: new Date().toISOString(),
		stale: false
	};
}

const comment = z.object({
	id: number,
	html_url: z.string(),
	body: z.string(),
	user: z.object({ id: number })
});
/** A comment counts only when GitHub reads back exactly what was written. */
const readBack = confirmReceipt({ outcomes: ['posted'] });
async function post(b: Binding, id: number, body: string) {
	const adapter = new TrackerGithubCommentAdapter({
		account: b.account,
		userId: b.userId,
		repositories: [b.repo],
		readAccessToken: async () => b.token
	});
	const result = await adapter.send({
		channel: 'github-comment',
		account: b.account,
		to: [b.repo + '#' + id],
		cc: [],
		body
	});
	if (result.kind !== 'sent') throw new Error();
	const { reference, url } = result.receipt;
	if (url !== 'https://github.com/' + b.repo + '/issues/' + id + '#issuecomment-' + reference)
		throw new Error();
	const proof = readBack(await github(b, 'comments/' + reference), {
		parse: (value) => comment.safeParse(value).data,
		match: (row) =>
			String(row.id) === reference &&
			row.html_url === url &&
			row.user.id === b.userId &&
			row.body === body
				? 'posted'
				: undefined
	});
	if (!proof.confirmed) throw new Error();
	return url;
}

export async function decide(
	b: Binding,
	map: Awaited<ReturnType<typeof readMap>>,
	id: number,
	answer?: string
) {
	const text = answer ?? 'Approved Wayfinder map #' + b.map + ' at revision ' + map.revision + '.';
	const url = await post(b, id, text + '\n\n[ai-generated]');
	if (answer) {
		const latest = issue.parse(await github(b, String(id)));
		verifyIssue(b, latest, id);
		const original = map.tickets.find((row) => row.id === id);
		if (JSON.stringify(ticket(b, latest)) !== JSON.stringify(original)) throw new Error();
		const closed = issue.extend({
			state: z.literal('closed'),
			state_reason: z.literal('completed')
		});
		verifyIssue(b, closed.parse(await github(b, String(id), true)), id);
		verifyIssue(b, closed.parse(await github(b, String(id))), id);
	}
	return { url, issue: id, closed: Boolean(answer) };
}
