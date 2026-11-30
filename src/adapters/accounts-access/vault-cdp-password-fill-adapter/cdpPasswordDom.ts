// @harness-uid u_ezn6k73uwy
import type { VaultCdpFillTarget } from '../VaultCdpPasswordFillAdapter.types';

const RESOLVE_TARGETS_FN = `
function resolvePasswordTargets(cfg) {
	const isMaskedInput = (el) => {
		if (!(el instanceof HTMLInputElement)) return false;
		if (el.type !== 'password' || el.disabled || el.readOnly) return false;
		const rect = el.getBoundingClientRect();
		const style = getComputedStyle(el);
		return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
	};
	const addUnique = (list, el) => {
		if (el && !list.includes(el)) list.push(el);
	};
	const found = [];
	if (cfg.fill === 'focused') {
		const active = document.activeElement;
		if (!isMaskedInput(active)) return { ok: false, reason: 'focused-not-password', hostname: location.hostname, count: 0, hasConfirm: false };
		addUnique(found, active);
		if (cfg.confirmFill) {
			for (const el of document.querySelectorAll(cfg.confirmFill)) {
				if (!isMaskedInput(el)) return { ok: false, reason: 'confirm-not-password', hostname: location.hostname, count: 0, hasConfirm: false };
				addUnique(found, el);
			}
		} else if (cfg.autoConfirm) {
			const scope = active.form || document;
			const others = Array.from(scope.querySelectorAll('input[type="password"]')).filter((el) => el !== active && isMaskedInput(el) && el.value.length === 0);
			if (others.length === 1) addUnique(found, others[0]);
		}
	} else {
		const primary = Array.from(document.querySelectorAll(cfg.fill));
		if (primary.length === 0) return { ok: false, reason: 'selector-not-found', hostname: location.hostname, count: 0, hasConfirm: false };
		for (const el of primary) {
			if (!isMaskedInput(el)) return { ok: false, reason: 'selector-not-password', hostname: location.hostname, count: 0, hasConfirm: false };
			addUnique(found, el);
		}
		if (cfg.confirmFill) {
			const extra = Array.from(document.querySelectorAll(cfg.confirmFill));
			if (extra.length === 0) return { ok: false, reason: 'confirm-not-found', hostname: location.hostname, count: 0, hasConfirm: false };
			for (const el of extra) {
				if (!isMaskedInput(el)) return { ok: false, reason: 'confirm-not-password', hostname: location.hostname, count: 0, hasConfirm: false };
				addUnique(found, el);
			}
		}
	}
	return { ok: found.length > 0, reason: 'ok', hostname: location.hostname, count: found.length, hasConfirm: found.length > 1, elements: found };
}
`;

export interface DomPreflightInfo {
	ok: boolean;
	reason: string;
	hostname: string;
	count: number;
	hasConfirm: boolean;
}

/** Builds a metadata-only JS expression that validates hostname and password fields (never reads values). */
export function buildPreflightExpression(options: VaultCdpFillTarget): string {
	const cfg = JSON.stringify({
		fill: options.fill,
		confirmFill: options.confirmFill ?? null,
		autoConfirm: Boolean(options.autoConfirm)
	});
	return `(() => {
		${RESOLVE_TARGETS_FN}
		const res = resolvePasswordTargets(${cfg});
		return { ok: res.ok, reason: res.reason, hostname: res.hostname, count: res.count, hasConfirm: res.hasConfirm };
	})()`;
}

/** Builds a JS expression that snapshots target elements into a private WeakRef list for safe indexed focus. */
export function buildCaptureTargetsExpression(options: VaultCdpFillTarget): string {
	const cfg = JSON.stringify({
		fill: options.fill,
		confirmFill: options.confirmFill ?? null,
		autoConfirm: Boolean(options.autoConfirm)
	});
	return `(() => {
		${RESOLVE_TARGETS_FN}
		const res = resolvePasswordTargets(${cfg});
		if (!res.ok) return { ok: false, reason: res.reason, hostname: res.hostname, count: 0 };
		window.__harnessVaultFillTargets = res.elements;
		return { ok: true, reason: 'ok', hostname: res.hostname, count: res.elements.length };
	})()`;
}

/** Focuses and clears the i-th captured masked password field without revealing any value. */
export function buildFocusTargetExpression(index: number): string {
	return `(() => {
		const list = window.__harnessVaultFillTargets;
		const el = Array.isArray(list) ? list[${index}] : null;
		if (!(el instanceof HTMLInputElement) || el.type !== 'password' || el.disabled || el.readOnly) return false;
		el.focus();
		if (el.value.length > 0) {
			const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
			if (setter) setter.call(el, '');
			else el.value = '';
			el.dispatchEvent(new Event('input', { bubbles: true }));
		}
		return document.activeElement === el;
	})()`;
}

/** Verifies only the length and masked type of the i-th target after CDP Input.insertText. */
export function buildVerifyTargetExpression(index: number, expectedLength: number): string {
	return `(() => {
		const list = window.__harnessVaultFillTargets;
		const el = Array.isArray(list) ? list[${index}] : null;
		if (!(el instanceof HTMLInputElement) || el.type !== 'password') return false;
		if (el.value.length !== ${expectedLength}) return false;
		el.dispatchEvent(new Event('change', { bubbles: true }));
		return true;
	})()`;
}

/** Removes the temporary element reference array from window after filling. */
export const CLEAR_TARGETS_EXPRESSION = `(() => { delete window.__harnessVaultFillTargets; return true; })()`;
