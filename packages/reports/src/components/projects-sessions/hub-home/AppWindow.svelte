<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import {
		hostedPreviewKey,
		previewLinkKey,
		sendPreviewMotion,
		attachFrameMessageListener,
		buildPartSelection,
		classifyAppWindowState
	} from './AppWindow';
	import type { AppWindowProps, HostedPreview, PreviewLink } from './AppWindow.types';
	import { describeUrlRejection, sanitizeAppUrl } from './BrowserBar';
	import EmptyMessage from './EmptyMessage.svelte';
	import StatusLabel from './StatusLabel.svelte';
	import PreviewPlatformFrame from './PreviewPlatformFrame.svelte';
	import { attachPartTappedListener } from './previewOverlay';
	import { platformFrameKind } from './previewPlatform';
	import { getContext, setContext } from 'svelte';
	import './AppWindow.css';

	const local = getContext<HostedPreview | undefined>(hostedPreviewKey);
	setContext(hostedPreviewKey, undefined);
	let p: AppWindowProps = $props();
	let frameEl = $state<HTMLIFrameElement>();
	setContext<PreviewLink>(previewLinkKey, {
		get motion() {
			return p.motion;
		},
		report(value) {
			if ('page' in value) p.onPageChange?.(value.page);
			p.onMotion?.(value);
		}
	});
	let frameFailed = $state(false);
	let lastFailure = '';

	const env = $derived(p.environment ?? null);
	const size = $derived(p.screenSize ?? 'desktop');
	const isConsole = $derived(platformFrameKind(p.platform?.id) === 'console');
	const mode = $derived(classifyAppWindowState(env, Boolean(p.openInSecureBrowser)));
	const urlCheck = $derived(
		sanitizeAppUrl(p.address ?? env?.address, env?.allowedHosts ?? p.allowedHosts)
	);
	const LocalApp = $derived(
		local &&
			local.projectId === p.projectId &&
			env?.version === local.version &&
			urlCheck.ok &&
			urlCheck.href === local.origin + '/'
			? local.component
			: null
	);
	const canEmbed = $derived(
		mode === 'embed' && !p.loading && !p.error && !frameFailed && urlCheck.ok && !isConsole
	);
	const envLabel = $derived(env ? env.name.trim() || env.id : '');

	$effect(() => {
		void `${env?.id ?? ''}:${env?.version ?? ''}:${urlCheck.ok ? urlCheck.href : ''}`;
		frameFailed = false;
	});
	$effect(() => {
		if (mode !== 'embed' || !env || urlCheck.ok) {
			lastFailure = '';
			return;
		}
		const key = `${env.id}:${urlCheck.reason}`;
		if (key !== lastFailure) {
			lastFailure = key;
			p.onCouldNotOpen?.(urlCheck.reason, describeUrlRejection(urlCheck.reason));
		}
	});
	$effect(() => {
		if (!canEmbed || !urlCheck.ok || !env) return;
		const { id, version } = env;
		return attachFrameMessageListener(
			urlCheck.origin,
			() => frameEl,
			(msg) => {
				if (msg.kind === 'scrolled' && msg.scroll !== undefined)
					p.onMotion?.({ scroll: msg.scroll });
				if (msg.kind === 'page-changed' && msg.page) {
					p.onPageChange?.(msg.page);
					if (/^[a-zA-Z0-9_-]{1,80}$/.test(msg.page)) p.onMotion?.({ page: msg.page });
				}
				if (msg.kind === 'part-selected' && msg.part) {
					p.onPartSelect?.(
						buildPartSelection(
							{ part: msg.part, label: msg.label, page: msg.page ?? (p.currentPage || undefined) },
							id,
							version
						)
					);
				}
			}
		);
	});
	function syncFrame() {
		if (canEmbed && urlCheck.ok && frameEl?.contentWindow && p.motion)
			sendPreviewMotion(frameEl.contentWindow, urlCheck.origin, p.motion);
	}
	$effect(syncFrame);
	$effect(() => {
		if (!canEmbed || !urlCheck.ok || !p.onPartTap) return;
		return attachPartTappedListener(
			urlCheck.origin,
			() => frameEl,
			(msg) => p.onPartTap?.(msg)
		);
	});
</script>

{#snippet stateCard(
	tone: string,
	label: string,
	body: string,
	action?: string,
	run?: () => void,
	primary = false
)}
	<hx-div class="aw-state" role="status">
		<StatusLabel state={tone} {label} />
		<hx-p>{body}</hx-p>
		{#if action && run}<hx-button
				type="button"
				class="aw-btn"
				class:aw-primary={primary}
				onclick={run}>{action}</hx-button
			>{/if}
	</hx-div>
{/snippet}

<hx-section
	class="aw-shell"
	data-part="AppWindow"
	data-harness-component="app-window"
	data-screen-size={size}
	data-environment={env?.id ?? ''}
	data-platform={p.platform?.id}
	data-labels-on={p.labelsOn ? 'true' : undefined}
	aria-label="App window"
>
	{#if isConsole && p.platform}
		<PreviewPlatformFrame
			from="app"
			projectId={p.projectId}
			projectName={p.projectName}
			envId={env?.id}
			screenSize={size}
			pageName={p.pageName || p.currentPage}
			pageFactory={p.pageFactory}
			urlHost={p.urlHost}
			endpoints={p.endpoints}
			labelsOn={p.labelsOn}
			platform={p.platform}
			partPlacements={p.partPlacements}
			onPartTap={p.onPartTap}
		/>
	{:else if mode === 'missing' || !env}<EmptyMessage text="No environment selected." />
	{:else if p.loading}<EmptyMessage kind="loading" text={`Loading ${envLabel}…`} />
	{:else if mode === 'secure-browser'}{@render stateCard(
			'waiting',
			'Secure browser',
			'This app cannot be shown inside the Hub. Your comments stay attached to this environment.',
			p.onOpenSecureBrowser ? 'Open in secure browser' : undefined,
			() => p.onOpenSecureBrowser?.(env.id)
		)}
	{:else if mode === 'asleep'}{@render stateCard(
			'paused',
			'Asleep',
			`${envLabel} is asleep. Start it to inspect the live app.`,
			p.onStartEnvironment ? 'Start environment' : undefined,
			() => p.onStartEnvironment?.(env.id),
			true
		)}
	{:else if mode === 'not-live'}{@render stateCard(
			'error',
			'Not live',
			'No live release is available for this environment yet.',
			p.onRetry ? 'Try again' : undefined,
			p.onRetry
		)}
	{:else if p.error || frameFailed}<EmptyMessage
			kind="error"
			text={p.error || 'This app could not be opened inside the Hub.'}
			retry={p.onRetry}
		/>
	{:else if !urlCheck.ok}<EmptyMessage
			kind={urlCheck.reason === 'missing' ? 'empty' : 'error'}
			text={describeUrlRejection(urlCheck.reason)}
			retry={urlCheck.reason === 'missing' ? undefined : p.onRetry}
		/>
	{:else}
		<PreviewPlatformFrame
			className={`aw-viewport aw-${size}`}
			from="app"
			projectId={p.projectId}
			projectName={p.projectName}
			envId={env.id}
			screenSize={size}
			pageName={p.currentPage || p.pageName}
			pageFactory={p.pageFactory}
			urlHost={p.urlHost || urlCheck.origin.replace(/^https?:\/\//, '')}
			endpoints={p.endpoints}
			labelsOn={p.labelsOn}
			platform={p.platform}
			partPlacements={p.partPlacements}
			onPartTap={p.onPartTap}
		>
			{#if p.commentMode && !p.labelsOn}
				<hx-div class="aw-strip" role="region" aria-label="Pick a part to comment on">
					<hx-span
						>Comment mode active{#if p.currentPage}
							· {p.currentPage}{/if}</hx-span
					>
					{#if p.parts?.length && p.onPartSelect}
						<hx-div class="aw-parts">
							{#each p.parts as part (part.id)}<hx-button
									type="button"
									class="aw-btn"
									onclick={() =>
										p.onPartSelect?.(
											buildPartSelection(
												{ part: part.id, label: part.label, page: p.currentPage || undefined },
												env.id,
												env.version
											)
										)}>{part.label}</hx-button
								>{/each}
						</hx-div>
					{/if}
				</hx-div>
			{/if}
			{#if LocalApp}<hx-div class="aw-frame aw-hosted"><LocalApp /></hx-div>{:else}<hx-iframe
					bind:this={frameEl}
					onload={syncFrame}
					class="aw-frame"
					src={urlCheck.href}
					title={`${envLabel} app (${env.version || 'unversioned'})`}
					sandbox="allow-scripts allow-forms allow-same-origin"
					referrerpolicy="no-referrer"
					loading="lazy"
					onerror={() => {
						frameFailed = true;
						p.onCouldNotOpen?.('load-error', 'This app could not be opened inside the Hub.');
					}}
				></hx-iframe>{/if}
		</PreviewPlatformFrame>
	{/if}
</hx-section>
