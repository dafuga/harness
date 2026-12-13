<script lang="ts">
	import './HubHomePage.css';
	import type { HubHomePageProps } from './HubHomePage.types';

	let {
		needsYou4 = 4,
		blockedTaskId,
		blocked1 = 1,
		inProgress2 = 2,
		agents4 = 4,
		value = '3 linked computers · 72% quota remaining'
	}: HubHomePageProps = $props();
</script>

<main class="ny hub-home-page" aria-labelledby="ny-title">
	<div class="ny-wrap">
		<div class="ny-head">
			<div class="ny-heading">
				<h1 class="ny-title" id="ny-title">Home</h1>
				<p class="ny-summary">Your work, at a glance.</p>
			</div>
		</div>
		<ul class="ny-grid" role="list">
			<li>
				<article class="hx-card ny-tile ny-tile--first">
					<div class="ny-tile-head">
						<span class="ny-glyph ny-glyph--mark"
							><svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"
								><path d="M5 5h14v14H5zM8 9h8M8 12h5M8 15h7" /></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">Inbox</p>
							<p class="ny-kind">To review</p>
						</div>
					</div>
					<h2 class="ny-q" data-field="needsYou4">Needs you <strong>{needsYou4}</strong></h2>
					<a id="pg-open-inbox" aria-label="Open inbox" class="ny-review" href="/needs-you"
						>Open inbox
						<svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						></a
					>
				</article>
			</li>
			<li>
				<article class="hx-card ny-tile ny-tile--calm">
					<div class="ny-tile-head">
						<span class="ny-glyph ny-glyph--calm"
							><svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"
								><path d="M4 12h16M12 4v16" /><circle cx="12" cy="12" r="9" /></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">Work</p>
							<p class="ny-kind">Projects</p>
						</div>
					</div>
					<h2 class="ny-q" data-field="blocked1">Blocked <strong>{blocked1}</strong></h2>
					<a
						id="pg-view-task"
						aria-label="View task"
						class="ny-review"
						href={blockedTaskId ? `/tasks/${blockedTaskId}` : '/tasks'}
						>View task
						<svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						></a
					>
				</article>
			</li>
			<li>
				<article class="hx-card ny-tile">
					<div class="ny-tile-head">
						<span class="ny-glyph"
							><svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"
								><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">Work</p>
							<p class="ny-kind">Projects</p>
						</div>
					</div>
					<h2 class="ny-q" data-field="inProgress2">In progress <strong>{inProgress2}</strong></h2>
					<a id="pg-view-tasks" aria-label="View tasks" class="ny-review" href="/tasks"
						>View tasks
						<svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						></a
					>
				</article>
			</li>
			<li>
				<article class="hx-card ny-tile ny-tile--quiet">
					<div class="ny-tile-head">
						<span class="ny-glyph ny-glyph--quiet"
							><svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"
								><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2.5" /><path
									d="M3.5 19a5.5 5.5 0 0 1 11 0M14 15a4.5 4.5 0 0 1 6.5 4"
								/></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">Work</p>
							<p class="ny-kind">Team</p>
						</div>
					</div>
					<h2 class="ny-q" data-field="agents4">Agents <strong>{agents4}</strong></h2>
					<a id="pg-view-agents" aria-label="View agents" class="ny-review" href="/agents"
						>View agents
						<svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						></a
					>
				</article>
			</li>
		</ul>
		<p class="ny-quiet-line" data-field="value">{value}</p>
	</div>
</main>
