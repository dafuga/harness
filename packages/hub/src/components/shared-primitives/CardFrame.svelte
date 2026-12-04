<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		site: 'openai.com - Sign in',
		device: 'daniel-primary-mbp',
		taskLabel: 'Task',
		task: 'Rotate OpenAI key',
		status: 'live',
		startedLabel: 'Started',
		started: '23:41',
		viewerLabel: 'Open viewer'
	};
</script>

<script lang="ts">
	let {
		site,
		device,
		taskLabel,
		task,
		status,
		startedLabel,
		started,
		viewerLabel,
		onopen
	}: {
		site: string;
		device: string;
		taskLabel: string;
		task: string;
		status: string;
		startedLabel: string;
		started: string;
		viewerLabel: string;
		onopen?: () => void;
	} = $props();
</script>

<hx-article class="card-frame" data-harness-component="card-frame">
	<hx-div class="cell site">
		<hx-svg class="icon" viewBox="0 0 16 16" aria-hidden="true">
			<hx-svg-circle cx="8" cy="8" r="5.5" />
			<hx-svg-path d="M2.5 8h11M8 2.5c2 2.2 2 8.8 0 11M8 2.5c-2 2.2-2 8.8 0 11" />
		</hx-svg>
		<hx-span class="name">{site}</hx-span>
	</hx-div>
	<hx-div class="cell device">
		<hx-svg class="icon" viewBox="0 0 16 16" aria-hidden="true">
			<hx-svg-rect x="2.5" y="3" width="11" height="8" rx="1.5" />
			<hx-svg-path d="M6 13.5h4M8 11v2.5" />
		</hx-svg>
		<hx-span class="device-name">{device}</hx-span>
	</hx-div>
	<hx-div class="cell stack task">
		<hx-span class="caption">{taskLabel}</hx-span>
		<hx-span class="name">{task}</hx-span>
	</hx-div>
	<hx-div class="cell state">
		<hx-span class="pill">
			<hx-span class="dot"></hx-span>
			{status}
		</hx-span>
	</hx-div>
	<hx-div class="cell stack started">
		<hx-span class="caption">{startedLabel}</hx-span>
		<hx-span class="name">{started}</hx-span>
	</hx-div>
	<hx-div class="cell action">
		<hx-button class="viewer" type="button" onclick={onopen}>
			<hx-svg class="icon" viewBox="0 0 16 16" aria-hidden="true">
				<hx-svg-path d="M1.5 8s2.4-4 6.5-4 6.5 4 6.5 4-2.4 4-6.5 4-6.5-4-6.5-4z" />
				<hx-svg-circle cx="8" cy="8" r="2" />
			</hx-svg>
			{viewerLabel}
		</hx-button>
	</hx-div>
</hx-article>

<style>
	.card-frame {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		width: 1148px;
		max-width: 100%;
		height: 73px;
		margin: 0;
		padding: 16px 20px;
		background: var(--hx-color-surface);
		border: 1px solid var(--hx-color-border);
		border-radius: 12px;
		color: var(--hx-color-text);
	}

	.cell {
		display: flex;
		flex: none;
		align-items: center;
	}

	.stack {
		flex-direction: column;
		align-items: flex-start;
		gap: 2px;
	}

	.site {
		gap: 12px;
		width: 293px;
	}

	.device {
		gap: 10px;
		width: 201px;
	}

	.task {
		width: 216px;
	}

	.state {
		width: 134px;
	}

	.started {
		width: 127px;
	}

	.action {
		width: 131px;
	}

	.icon {
		display: block;
		flex: none;
		width: 16px;
		height: 16px;
		fill: none;
		stroke: var(--hx-color-text);
		stroke-width: 1.4;
	}

	.name,
	.device-name,
	.caption,
	.pill,
	.viewer {
		display: block;
		margin: 0;
		font-family: inherit;
		white-space: nowrap;
	}

	.name {
		font-size: 14px;
		font-weight: 600;
		line-height: 18px;
		color: var(--hx-color-text);
	}

	.device-name {
		font-size: 14px;
		font-weight: 400;
		line-height: 18px;
		color: var(--hx-color-text);
	}

	.caption {
		font-size: 12px;
		font-weight: 400;
		line-height: 14px;
		color: var(--hx-color-text-muted);
	}

	.pill {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		box-sizing: border-box;
		height: 25px;
		padding: 3px 10px;
		background: var(--hx-color-success-soft);
		border: 1px solid var(--hx-color-success-line);
		border-radius: 999px;
		font-size: 12px;
		font-weight: 600;
		line-height: 14px;
		color: var(--hx-color-success-ink);
	}

	.dot {
		display: block;
		flex: none;
		width: 6px;
		height: 7px;
		background: var(--hx-color-success-ink);
		border-radius: 50%;
	}

	.viewer {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		width: 131px;
		height: 34px;
		padding: 0 14px;
		background: var(--hx-color-background);
		border: 1px solid var(--hx-color-border-strong);
		border-radius: 8px;
		font-size: 13px;
		font-weight: 600;
		line-height: 16px;
		color: var(--hx-color-text);
		cursor: pointer;
	}
</style>
