import { RemoteFailure } from '../../models/networking-security/Remote.types';
import {
	browserKeys,
	browserLimits,
	type RemoteBrowserControl,
	type RemoteBrowserInput,
	type RemoteBrowserInputs,
	type RemoteBrowserSize
} from '../../models/networking-security/RemoteBrowser.types';

import type { Fields } from './RemoteBrowserValidator.types';
const lease = /^[a-f0-9-]{36}$/;
const page = /^[a-f0-9]{16}$/;
// Typed text goes in as text. Control characters could press a key nobody chose.
const control = /\p{Cc}/u;

function refuse(): never {
	throw new RemoteFailure('invalid-message');
}
function exact(value: unknown, keys: string): Fields {
	const item = value && typeof value === 'object' && !Array.isArray(value) ? value : refuse();
	return Object.keys(item).sort().join(',') === keys ? (item as Fields) : refuse();
}
function within(value: unknown, low: number, high: number): number {
	return typeof value === 'number' && value >= low && value <= high ? value : refuse();
}
function whole(value: unknown, low: number, high: number): number {
	return Number.isSafeInteger(value) ? within(value, low, high) : refuse();
}
function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T {
	return allowed.includes(value as T) ? (value as T) : refuse();
}
function leaseId(value: unknown): string {
	return typeof value === 'string' && lease.test(value) ? value : refuse();
}
function pageName(value: unknown): string {
	return typeof value === 'string' && page.test(value) ? value : refuse();
}
function text(value: unknown): string {
	const fits = typeof value === 'string' && value && value.length <= browserLimits.textLength;
	return fits && !control.test(value) ? value : refuse();
}

const events: Record<string, (value: unknown) => RemoteBrowserInput> = {
	tap: (value) => {
		const { x, y } = exact(value, 'type,x,y');
		return { type: 'tap', x: within(x, 0, 1), y: within(y, 0, 1) };
	},
	scroll: (value) => {
		const { x, y, dx, dy } = exact(value, 'dx,dy,type,x,y');
		const at = { x: within(x, 0, 1), y: within(y, 0, 1) };
		return { type: 'scroll', ...at, dx: within(dx, -5000, 5000), dy: within(dy, -5000, 5000) };
	},
	text: (value) => ({ type: 'text', text: text(exact(value, 'text,type').text) }),
	key: (value) => ({ type: 'key', key: oneOf(exact(value, 'key,type').key, browserKeys) }),
	page: (value) => ({
		type: 'page',
		to: oneOf(exact(value, 'to,type').to, ['back', 'forward', 'reload'])
	})
};

function event(value: unknown): RemoteBrowserInput {
	const type = (value as Fields | null)?.type;
	return typeof type === 'string' && Object.hasOwn(events, type) ? events[type](value) : refuse();
}

/** What a viewer may ask a private browser. Exact shapes, bounded values, nothing passed through. */
export class RemoteBrowserValidator {
	empty(input: unknown): void {
		exact(input, '');
	}
	after(input: unknown): number {
		return whole(exact(input, 'after').after, 0, Number.MAX_SAFE_INTEGER);
	}
	control(input: unknown): RemoteBrowserControl {
		const action = (input as Fields | null)?.action;
		if (action === 'take') return { action, size: size(exact(input, 'action,size').size) };
		if (action !== 'extend' && action !== 'handBack') return refuse();
		return { action, lease: leaseId(exact(input, 'action,lease').lease) };
	}
	inputs(input: unknown): RemoteBrowserInputs {
		const item = exact(input, 'events,lease,page,sequence');
		const list = Array.isArray(item.events) ? (item.events as unknown[]) : refuse();
		if (!list.length || list.length > browserLimits.inputEvents) return refuse();
		return {
			lease: leaseId(item.lease),
			page: pageName(item.page),
			sequence: whole(item.sequence, 1, Number.MAX_SAFE_INTEGER),
			events: list.map(event)
		};
	}
}

function size(value: unknown): RemoteBrowserSize {
	const { width, height } = exact(value, 'height,width');
	const { minWidth, maxWidth, minHeight, maxHeight } = browserLimits;
	return {
		width: whole(width, minWidth, maxWidth),
		height: whole(height, minHeight, maxHeight)
	};
}
