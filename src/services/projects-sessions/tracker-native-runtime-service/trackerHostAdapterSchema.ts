// @harness-uid u_bl6xl2h4a3
import { z } from 'zod';

const author = z.object({ login: z.string().max(100), type: z.string().max(40).optional() });
const date = z.iso.datetime({ offset: true });
const label = z.object({ name: z.string().max(100) });

export const adapterIssue = z.object({
	id: z.int().positive(),
	number: z.int().positive(),
	title: z.string().max(1024),
	state: z.enum(['open', 'closed']),
	created_at: date,
	updated_at: date,
	labels: z.array(label).max(100),
	pull_request: z.unknown().optional(),
	user: author.nullish().transform((user) => user ?? undefined)
});

export const adapterIssues = z.array(adapterIssue).max(5000);

export const adapterTimeline = z
	.array(
		z.object({
			id: z.union([z.int(), z.string()]).optional(),
			event: z.string().optional(),
			created_at: date,
			label: label.optional(),
			actor: author.nullish().transform((actor) => actor ?? undefined)
		})
	)
	.max(5000);

export const adapterComments = z
	.array(
		z.object({
			id: z.int().positive(),
			issue_url: z.string().max(512),
			body: z
				.string()
				.nullish()
				.transform((body) => body ?? undefined),
			author_association: z.string().optional(),
			created_at: date,
			user: author.nullish().transform((user) => user ?? undefined),
			performed_via_github_app: z.unknown().optional()
		})
	)
	.max(5000);

const wayfinderTicket = z.object({
	id: z.int().positive(),
	number: z.int().positive(),
	title: z.string().max(1024),
	state: z.enum(['open', 'closed']),
	body: z
		.string()
		.nullish()
		.transform((body) => body ?? undefined),
	labels: z.array(label).max(100),
	assignees: z.array(author).max(100),
	html_url: z.string().max(512),
	updated_at: date,
	closed_at: date.nullish().transform((closed) => closed ?? undefined),
	issue_dependencies_summary: z.object({ blocked_by: z.int().nonnegative() }).optional()
});

export const wayfinderMapIssues = z
	.array(wayfinderTicket.pick({ number: true, title: true, body: true, html_url: true }))
	.max(100);

export const wayfinderTickets = z.array(wayfinderTicket).max(500);

export const wayfinderMaps = z
	.array(wayfinderMapIssues.element.extend({ tickets: wayfinderTickets }))
	.max(100);

export const adapterMapTickets = z
	.array(
		z.object({
			number: z.int().positive(),
			state: z.enum(['open', 'closed']),
			state_reason: z.string().max(40).nullish(),
			assignees: z
				.array(z.object({ login: z.string().max(100) }))
				.max(100)
				.nullish(),
			issue_dependencies_summary: z.object({ blocked_by: z.int().nonnegative() }).nullish()
		})
	)
	.max(5000);

export const adapterWrite = z.strictObject({ acknowledged: z.literal(true) });
