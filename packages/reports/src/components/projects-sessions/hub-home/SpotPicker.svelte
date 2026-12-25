<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import {
		readProjectApps,
		readProjectAppComments,
		submitProjectAppComment
	} from '$reports/lib/projects-sessions/hub-home/appViewerAdapter';
	import { previewFetcher, usePreview, pageFetch } from '$reports/lib/projects-sessions/hub-home/nativeProjectPreview';
	import type { AppCommentsLoadOptions } from '$reports/lib/projects-sessions/hub-home/appViewerAdapter.types';
	import type { AppEnvironmentComments } from './AppPage.types';
	import CommentList from './CommentList.svelte';
	import MessageBox from './MessageBox.svelte';
	import CommentBadge from './CommentBadge.svelte';
	import { untrack } from 'svelte';
	let {
		projectId,
		partId,
		body,
		initial = false,
		allowedHosts
	}: {
		projectId: string;
		partId: string;
		body?: HTMLElement;
		initial?: boolean;
		allowedHosts?: readonly string[];
	} = $props();
	const native = usePreview();
 const browserRead=pageFetch('projects');
	let picking = $state(untrack(() => initial));
	let target = $state('');
	let draft = $state('');
	let thread = $state<string>();
	function reply(id: string) {
		if (sending || draft.trim()) return;
		thread = id;
		target = 'Reply';
		picking = true;
		status = '';
		error = '';
	}
	let sending = $state(false);
	let error = $state('');
	let status = $state('');
	let scope = $state.raw<AppCommentsLoadOptions>();
	let comments = $state.raw<AppEnvironmentComments>();
	let show = $state(false);
	let refresh = $state(0);
	let previous = '',
		key = '';
	$effect(() => {
		const fetcher = previewFetcher(native(), projectId) ?? browserRead;
		const req = { projectId, allowedHosts, fetcher };
		const part = partId;
		let active = true;
		refresh;
		scope = undefined;
		comments = undefined;
		readProjectApps(req)
			.then(async (result) => {
				if (!active || !result.ok) return;
				const environment = result.environments.find((e) => e.id === result.selectedEnvironmentId);
				if (!environment) return;
				const selected = {
					...req,
					environment,
					revision: result.revision,
					partId: part,
					pageId: 'ProjectsPage'
				};
				const list = await readProjectAppComments(selected);
				if (active && list.ok) {
					scope = selected;
					comments = list.comments;
				}
			})
			.catch(() => {
				if (active) scope = undefined;
			});
		return () => {
			active = false;
		};
	});
	$effect(() => {
		const area = body;
		if (!picking || target || !area) return;
		function select(e: MouseEvent) {
			if (!(e.target instanceof Element)) return;
			e.preventDefault();
			e.stopPropagation();
			const image = e.target.closest('img');
			if (image) {
				const b = image.getBoundingClientRect();
				target =
					'Picture (' +
					Math.round((100 * (e.clientX - b.x)) / b.width) +
					'%, ' +
					Math.round((100 * (e.clientY - b.y)) / b.height) +
					'%)';
			} else
				target = (e.target.closest('p,li,h3,button,dd,dt,span')?.textContent?.trim() || 'Whole item').slice(
					0,
					120
				);
		}
		area.addEventListener('click', select, true);
		return () => area.removeEventListener('click', select, true);
	});
	async function send() {
		if (!scope || sending || !target || !draft.trim()) return;
		const { environment } = scope;
		const text = thread ? draft.trim() : target + ' — ' + draft.trim();
		const signature = JSON.stringify([
			projectId,
			partId,
			scope.revision,
			environment.id,
			environment.version,
			thread,
			text
		]);
		if (previous !== signature) {
			key = crypto.randomUUID();
			previous = signature;
		}
		sending = true;
		error = '';
		try {
			await submitProjectAppComment({
				...scope,
				submission: {
					projectId,
					part: partId,
					page: 'ProjectsPage',
					requestId: key,
					text,
					environmentId: environment.id,
					version: environment.version,
					threadId: thread,
					sendToSession: !thread
				}
			});
			previous = '';
			picking = false;
			draft = '';
			target = '';
			status = thread ? 'Reply sent' : 'Sent to session';
			thread = undefined;
			refresh++;
		} catch {
			error = 'Delivery unconfirmed. Try again.';
		} finally {
			sending = false;
		}
	}
</script>

<hx-div data-part="SpotPicker">
	{#if show}
		<CommentList
			review={{ messages: [...(comments?.messages ?? [])] }}
			{draft}
			{sending}
			{send}
			onThread={reply}
		/>
	{/if}
	<hx-div class="pf-row">
		<CommentBadge count={comments?.openCount ?? 0} open={() => (show = !show)} />
		{#if !picking}<hx-button
				type="button"
				onclick={() => {
					picking = true;
					status = '';
				}}>Comment</hx-button
			>
		{:else}
			{#if !target}
				<hx-span role="status"
					><hx-strong>Tap what you want to change</hx-strong> On the picture or any line above</hx-span
				>
				<hx-button type="button" onclick={() => (target = 'Whole item')}>Whole item</hx-button>
			{:else}
				<hx-strong>{target}</hx-strong>
				{#if !thread}<hx-button type="button" disabled={sending} onclick={() => (target = '')}
						>Pick again</hx-button
					>{/if}
			{/if}
			<hx-button
				type="button"
				disabled={sending}
				onclick={() => {
					picking = false;
					thread = undefined;
					draft = '';
					target = '';
					error = '';
				}}>Cancel</hx-button
			>
		{/if}
	</hx-div>
	{#if target}
		<MessageBox
			bind:value={draft}
			label="What should change?"
			placeholder="What should change?"
			action={thread ? 'Send reply' : 'Send to session'}
			{send}
			{sending}
			maxlength={3800}
			disabled={!scope}
			error={error || (!scope ? 'Comments unavailable.' : '')}
		/>
	{/if}
	{#if status}<hx-p role="status">{status}</hx-p>{/if}
</hx-div>
