// @harness-uid u_hl03apischema
import { z } from 'zod';
import type { HubListAction } from '$reports/lib/projects-sessions/hub-home/hubLists.types';

/** Zod checks for the 20 Hub Lists wire actions. Each POST variant may carry expectedRevision. */
const id = z.string().min(1).max(80);
const name = z.string().trim().min(1).max(120);
const agentName = z.string().trim().min(1).max(80);
const text = z.string().trim().min(1).max(500);
const texts = z.array(text).min(1).max(50);
const iso = z.iso.datetime({ offset: true });
const revision = z.int().nonnegative();
const area = z.enum(['work', 'personal']);
const agentIds = z.array(id).max(50);

const actor = z.object({
	kind: z.enum(['owner', 'member', 'agent']),
	id,
	name: z.string().max(120)
});
const item = z.object({
	id,
	text,
	done: z.boolean(),
	order: z.int().nonnegative(),
	createdAt: iso,
	createdBy: actor,
	doneAt: iso.nullable().optional(),
	doneBy: actor.nullable().optional(),
	isNewForOwner: z.boolean().optional()
});
const due = z
	.object({
		dueAt: iso,
		reminder: z.enum(['at-due', 'evening-before', 'none']),
		reminderAt: iso.nullable(),
		snoozedUntil: iso.nullable().optional()
	})
	.nullable();
const member = z.object({
	actorId: id,
	email: z.string().max(200).optional(),
	name: z.string().max(120).optional(),
	role: z.enum(['owner', 'editor', 'viewer']),
	addedAt: iso,
	revokedAt: iso.nullable().optional()
});
const sharing = z.object({
	mode: z.enum(['private', 'shared-e2e']),
	keyId: z.string().max(120).nullable(),
	keyEpoch: z.int().nonnegative(),
	cipherSuite: z.enum(['xchacha20-poly1305', 'aes-256-gcm']).nullable(),
	envelopeVersion: z.int().nonnegative().optional()
});
const list = z.object({
	id,
	name,
	area,
	ownerId: id,
	members: z.array(member).max(50),
	sharing,
	showOnHome: z.boolean(),
	homeOrder: z.int().nonnegative(),
	due,
	allowedAgentIds: agentIds,
	items: z.array(item).max(500),
	createdAt: iso,
	updatedAt: iso,
	lastChangeText: z.string().max(200),
	allDoneAt: iso.nullable(),
	deletedAt: iso.nullable().optional()
});

const withRevision = <S extends z.ZodRawShape>(shape: S) =>
	z.strictObject({ ...shape, expectedRevision: revision.optional() });
const listId = id;
const itemId = id;
const action = (value: string) => z.literal(value);

const listsPostAction = z.discriminatedUnion('action', [
	withRevision({
		action: action('create-list'),
		name,
		area,
		showOnHome: z.boolean(),
		due,
		allowedAgentIds: agentIds
	}),
	withRevision({
		action: action('update-list'),
		listId,
		name: name.optional(),
		area: area.optional()
	}),
	withRevision({ action: action('delete-list'), listId }),
	withRevision({ action: action('restore-list'), list }),
	withRevision({ action: action('set-home'), listId, showOnHome: z.boolean() }),
	withRevision({ action: action('set-due'), listId, due }),
	withRevision({ action: action('set-agents'), listId, allowedAgentIds: agentIds }),
	withRevision({ action: action('mark-seen'), listId }),
	withRevision({ action: action('add-items'), listId, texts }),
	withRevision({ action: action('toggle-item'), listId, itemId, done: z.boolean().optional() }),
	withRevision({ action: action('edit-item'), listId, itemId, text }),
	withRevision({ action: action('reorder-item'), listId, itemId, toIndex: revision }),
	withRevision({ action: action('delete-item'), listId, itemId }),
	withRevision({ action: action('restore-item'), listId, item }),
	withRevision({ action: action('clear-done'), listId }),
	withRevision({ action: action('restore-done'), listId, items: z.array(item).max(500) }),
	withRevision({
		action: action('agent-add-items'),
		listId,
		agentId: id,
		agentName,
		texts
	}),
	withRevision({
		action: action('agent-tick-item'),
		listId,
		itemId,
		agentId: id,
		agentName
	}),
	withRevision({
		action: action('agent-create-list'),
		name,
		area,
		agentId: id,
		agentName,
		texts: texts.optional()
	}),
	withRevision({ action: action('undo-agent-receipt'), receiptId: id })
]);

export type ParsedListsPost =
	| { ok: true; action: HubListAction; expectedRevision?: number }
	| { ok: false };

/** Validates a POST body. Any shape or Zod mismatch yields { ok: false } and never reaches a store. */
export function parseListsPostBody(raw: unknown): ParsedListsPost {
	const parsed = listsPostAction.safeParse(raw);
	if (!parsed.success) return { ok: false };
	const { expectedRevision, ...rest } = parsed.data;
	const domain = rest as HubListAction;
	return expectedRevision === undefined
		? { ok: true, action: domain }
		: { ok: true, action: domain, expectedRevision };
}
