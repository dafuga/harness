// @harness-uid u_kw7hf3onif
import { domainReadNames } from './domainFactoryInputs';
import { z } from 'zod';
import type { FactoryModelScript } from './factoryBuild.types';
import type { FactoryActionCall, FactoryActionShape } from './factoryActionShapes.types';
import {
	FAMILY_ACTION_SHAPES,
	FIXED_ACTION_SHAPES,
	FS_READ,
	FS_WRITE,
	LINKED_TRACKER_SHAPES,
	RENDER
} from './factoryActionShapesCatalog';

/**
 * @pure
 * The request and reply shape of the live adapter (factoryRunAdapters) behind `family:action`,
 * or undefined when no live adapter handles it. When `operation` is a linked Tracker operation,
 * returns its operation-specific shape while preserving default tracker:read / tracker:write.
 */
export function liveActionShape(name: string, operation?: string): FactoryActionShape | undefined {
	if (operation && Object.hasOwn(LINKED_TRACKER_SHAPES, operation)) {
		const linked = LINKED_TRACKER_SHAPES[operation];
		if (linked.action === name) return linked.shape;
	}
	const [family, action = ''] = name.split(':');
	if (family === 'fs') return action.startsWith('read') ? FS_READ : FS_WRITE;
	if (family === 'render') return RENDER;
	return FIXED_ACTION_SHAPES[name] ?? FAMILY_ACTION_SHAPES[family];
}

const braces = (fields: string[]) => (fields.length ? `{ ${fields.join(', ')} }` : '{}');

/** @pure Why the live adapter would not take this request, or undefined when it would. */
export function actionRequestReason(
	call: FactoryActionCall,
	operation?: string
): string | undefined {
	const op =
		operation ?? (typeof call.request.operation === 'string' ? call.request.operation : undefined);
	if (op && Object.hasOwn(LINKED_TRACKER_SHAPES, op)) {
		const linked = LINKED_TRACKER_SHAPES[op];
		if (call.action !== linked.action) {
			return `Called ${call.action} for linked operation "${op}", expected "${linked.action}"; the live adapter takes ${braces(linked.shape.takes)}.`;
		}
		if (call.request.operation !== op) {
			return `Called ${call.action} with operation "${String(call.request.operation ?? '')}", expected "${op}"; the live adapter takes ${braces(linked.shape.takes)}.`;
		}
		const allowed = new Set(linked.shape.takes.map((f) => f.replace(/\?$/, '')));
		const extra = Object.keys(call.request).find((k) => !allowed.has(k));
		if (extra) {
			return `Called ${call.action} (${op}) with unexpected field ${extra}; the live adapter takes ${braces(linked.shape.takes)}.`;
		}
	}
	const live = liveActionShape(call.action, op);
	if (!live) return `Called ${call.action}, which has no live adapter; use a wired action.`;
	const missing = live.takes.find((f) => !f.endsWith('?') && call.request[f] === undefined);
	if (!missing) return undefined;
	return `Called ${call.action} without ${missing}; the live adapter takes ${braces(live.takes)}.`;
}

/** @pure Why a scripted reply has a key the live adapter never returns, or undefined. */
export function actionReplyReason(
	name: string,
	script: FactoryModelScript | undefined,
	operation?: string
): string | undefined {
	const live = liveActionShape(name, operation);
	const reply = script?.reply;
	if (!live || !reply || typeof reply !== 'object' || Array.isArray(reply)) return undefined;
	const extra = Object.keys(reply).find((key) => !live.returns.includes(key));
	if (!extra) return undefined;
	return `Scripted ${name} reply has ${extra}, which the live adapter never returns; it returns ${braces(live.returns)}.`;
}

/**
 * @pure
 * The refusal for a recorded outside call whose request or scripted reply the live adapter
 * would not accept or produce, or undefined when every call matches.
 */
export function actionShapeReason(
	calls: FactoryActionCall[],
	scripts: Record<string, FactoryModelScript> = {},
	operation?: string
): string | undefined {
	if (operation && Object.hasOwn(LINKED_TRACKER_SHAPES, operation)) {
		const expected = LINKED_TRACKER_SHAPES[operation].action;
		if (calls.length === 0) {
			return `Expected ${expected} call for linked operation "${operation}", but no outside action was called.`;
		}
		if (calls.length > 1) {
			return `Expected at most 1 ${expected} call for linked operation "${operation}", got ${calls.length}.`;
		}
	}
	for (const call of calls) {
		const op =
			operation ?? (typeof call.request.operation === 'string' ? call.request.operation : undefined);
		const reason =
			actionRequestReason(call, op) ?? actionReplyReason(call.action, scripts[call.action], op);
		if (reason) return reason;
	}
	return undefined;
}

/** @pure One prompt line per permitted action naming its live request and reply shape. */
export function actionShapeLines(actions: string[], operation?: string): string[] {
	return actions.map((name) => {
		const live = liveActionShape(name, operation);
		if (!live) return `${name} has no live adapter yet; a call to it fails the row.`;
		return `${name} takes ${braces(live.takes)} and returns ${braces(live.returns)}.`;
	});
}

const token = z.string().trim().min(1).max(256);
const taskKey = { taskId: token };
const writeKey = { ...taskKey, requestId: token };
export const taskCalls = {
	read: z.discriminatedUnion('operation', [
		z.strictObject({
			operation: z.literal('ReadTasks'),
			cursor: token.optional(),
			limit: z.number().int().min(1).max(100).optional(),
			status: token.optional()
		}),
		z.strictObject({ operation: z.literal('ReadTaskDetail'), ...taskKey }),
		z.strictObject({
			operation: z.literal('ReadScheduled'),
			source: z.enum(['all','tracker','claude']).optional(),
			cursor: token.optional(),
			limit: z.number().int().min(1).max(100).optional()
		}),
		z.strictObject({
			operation: z.literal('ReadChiefMessages'),
			after: token.optional()
		}),
		z.strictObject({
			operation: z.enum(
				domainReadNames.filter(
					(n) => !['ReadScheduled', 'ReadChiefMessages', 'ReadQuota', 'ReadProviderPreference', 'ReadOverviewStatus'].includes(n)
				)
			),
			cursor: token.optional(),
			limit: z.number().int().min(1).max(100).optional()
		}),
		z.strictObject({
			operation: z.enum(['ReadQuota', 'ReadProviderPreference', 'ReadOverviewStatus'])
		})
	]),
	write: z.discriminatedUnion('operation', [
		z.strictObject({ operation: z.literal('ControlTask'), ...writeKey, action: token }),
		z.strictObject({
			operation: z.literal('OpenTaskChat'),
			...writeKey,
			message: z.string().trim().min(1).max(8000)
		})
	])
};
