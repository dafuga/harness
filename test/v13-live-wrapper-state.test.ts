import { describe, expect, test } from 'vitest';
import { computeLiveWrapperState, toInlineNoticeProps } from '../packages/hub/src/lib/preview/v13LiveWrapperState';

const identity = <T>(v: T) => v;

describe('v13LiveWrapperState (live states, zero sample fallback, zero fake empty/0)', () => {
	test('every page without a Wave 2 live read renders ONLY "Not connected here yet" (no samples, no empty list, no 0)', () => {
		for (const pageName of ['Tasks', 'Reminders', 'Home', 'Scheduled', 'Settings', 'Vault', 'AgentChat']) {
			const state = computeLiveWrapperState({
				pageName,
				pageLabel: pageName,
				isLiveMode: true,
				loading: false,
				outcome: null,
				mapValue: identity
			});
			expect(state).toEqual({
				view: 'unconnected',
				showPage: false,
				banner: 'Not connected here yet',
				retryable: false,
				props: null
			});
			const json = JSON.stringify(state);
			expect(json).not.toMatch(/Reports Portal|Sam Example|\[\]|"total":0/);
		}
	});

	test('connected pages render loading, stale ("Shown as of HH:MM"), Mac unreachable, and update-app without ever showing sample or empty lists', () => {
		const loading = computeLiveWrapperState({
			pageName: 'NeedsYouList',
			pageLabel: 'Needs you',
			isLiveMode: true,
			loading: true,
			outcome: null,
			mapValue: identity
		});
		expect(loading).toEqual({ view: 'loading', showPage: false, banner: 'Loading Needs you...', retryable: false, props: null });

		const stale = computeLiveWrapperState({
			pageName: 'NeedsYouList',
			pageLabel: 'Needs you',
			isLiveMode: true,
			loading: false,
			outcome: {
				status: 'stale',
				value: { asks: [{ id: 'a1', title: 'Real ask' }] },
				staleNotice: 'Shown as of 10:15. Your Mac did not answer just now.',
				error: { state: 'no-answer', message: 'No linked Mac answered. Try again.', retryable: true }
			},
			mapValue: identity
		});
		expect(stale.view).toBe('stale');
		expect(stale.showPage).toBe(true);
		expect(stale.banner).toBe('Shown as of 10:15. Your Mac did not answer just now.');
		expect(stale.props).toEqual({ asks: [{ id: 'a1', title: 'Real ask' }] });

		const unreachable = computeLiveWrapperState({
			pageName: 'Agents',
			pageLabel: 'Agents',
			isLiveMode: true,
			loading: false,
			outcome: { status: 'error', value: null, staleNotice: null, error: { state: 'no-answer', message: 'No linked Mac answered. Try again.', retryable: true } },
			mapValue: identity
		});
		expect(unreachable).toEqual({ view: 'error', showPage: false, banner: 'No linked Mac answered. Try again.', retryable: true, props: null });

		const updateApp = computeLiveWrapperState({
			pageName: 'Plans',
			pageLabel: 'Plans',
			isLiveMode: true,
			loading: false,
			outcome: { status: 'error', value: null, staleNotice: null, error: { state: 'update-app', message: 'Update the Harness app on your Mac', retryable: false } },
			mapValue: identity
		});
		expect(updateApp).toEqual({ view: 'error', showPage: false, banner: 'Update the Harness app on your Mac', retryable: false, props: null });

		expect(toInlineNoticeProps(loading)).toEqual({ message: 'Loading Needs you...', tone: 'info', actions: [], busy: true });
		expect(toInlineNoticeProps(stale)).toEqual({
			message: 'Shown as of 10:15. Your Mac did not answer just now.',
			tone: 'warning',
			actions: [{ id: 'retry', label: 'Try again', variant: 'secondary' }]
		});
		expect(toInlineNoticeProps(unreachable)).toEqual({
			message: 'No linked Mac answered. Try again.',
			tone: 'error',
			actions: [{ id: 'retry', label: 'Try again', variant: 'secondary' }]
		});
		expect(toInlineNoticeProps(updateApp)).toEqual({
			message: 'Update the Harness app on your Mac',
			tone: 'warning',
			actions: []
		});
	});
});
