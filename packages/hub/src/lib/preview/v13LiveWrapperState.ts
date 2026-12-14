// Pure live-wrapper state reducer shared by the Hub preview wrapper and tests.
// Guarantees: unconnected pages & error states NEVER mount sample data, empty lists, or fake 0 counts.
import type { SessionReadOutcome } from './v13LinkedSession';
import { getLiveRouteBinding } from './v13LiveRouteRegistry';

export type LiveWrapperRenderState<TProps = Record<string, unknown>> =
	| { view: 'sample'; showPage: true; banner: null; retryable: false; props: null }
	| { view: 'unconnected'; showPage: false; banner: 'Not connected here yet'; retryable: false; props: null }
	| { view: 'loading'; showPage: false; banner: string; retryable: false; props: null }
	| { view: 'ready'; showPage: true; banner: null; retryable: false; props: TProps }
	| { view: 'stale'; showPage: true; banner: string; retryable: true; props: TProps }
	| { view: 'error'; showPage: false; banner: string; retryable: boolean; props: null };

export function computeLiveWrapperState<TValue, TProps = Record<string, unknown>>(input: {
	pageName: string;
	pageLabel: string;
	isLiveMode: boolean;
	loading: boolean;
	outcome: SessionReadOutcome<TValue> | null;
	mapValue: (value: TValue) => TProps;
}): LiveWrapperRenderState<TProps> {
	if (!input.isLiveMode) {
		return { view: 'sample', showPage: true, banner: null, retryable: false, props: null };
	}
	const binding = getLiveRouteBinding(input.pageName);
	if (binding.mode === 'unconnected') {
		return { view: 'unconnected', showPage: false, banner: binding.unconnectedMessage, retryable: false, props: null };
	}
	if (!input.outcome) {
		if (input.loading) {
			return { view: 'loading', showPage: false, banner: `Loading ${input.pageLabel}...`, retryable: false, props: null };
		}
		return { view: 'error', showPage: false, banner: 'Not connected here yet', retryable: false, props: null };
	}
	if (input.outcome.status === 'ready') {
		return { view: 'ready', showPage: true, banner: null, retryable: false, props: input.mapValue(input.outcome.value) };
	}
	if (input.outcome.status === 'stale') {
		return {
			view: 'stale',
			showPage: true,
			banner: input.outcome.staleNotice,
			retryable: true,
			props: input.mapValue(input.outcome.value)
		};
	}
	return {
		view: 'error',
		showPage: false,
		banner: input.outcome.error.message,
		retryable: input.outcome.error.retryable,
		props: null
	};
}

export interface InlineNoticeProps {
	message: string;
	tone: 'info' | 'warning' | 'error' | 'success';
	actions: Array<{ id: string; label: string; variant: 'primary' | 'secondary' }>;
	busy?: boolean;
}

/** Map a LiveWrapperRenderState to shared InlineNotice props (uses ActionButton for "Try again"). */
export function toInlineNoticeProps(state: LiveWrapperRenderState<unknown>): InlineNoticeProps | null {
	if (state.view === 'sample' || state.view === 'ready') return null;
	if (state.view === 'loading') {
		return { message: state.banner, tone: 'info', actions: [], busy: true };
	}
	if (state.view === 'unconnected') {
		return { message: state.banner, tone: 'info', actions: [] };
	}
	if (state.view === 'stale') {
		return {
			message: state.banner,
			tone: 'warning',
			actions: state.retryable ? [{ id: 'retry', label: 'Try again', variant: 'secondary' }] : []
		};
	}
	const isUpdate = /Update the Harness app|Reload this page/i.test(state.banner);
	return {
		message: state.banner,
		tone: isUpdate ? 'warning' : 'error',
		actions: state.retryable ? [{ id: 'retry', label: 'Try again', variant: 'secondary' }] : []
	};
}
