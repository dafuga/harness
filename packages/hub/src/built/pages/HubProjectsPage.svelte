<script lang="ts">
	import './HubProjectsPage.css';
	import type { HubProjectsPageProps } from './HubProjectsPage.types';

	let {
		projectId = 'harness',
		projectId2 = 'nudge',
		projectId3 = 'harbor',
		projectId4 = 'fluora',
		count4 = 4,
		project1Name = 'Harness',
		project1Kind = '3 apps \u00b7 Shared',
		project1Status = 'Inbox updated',
		project2Name = 'Nudge',
		project2Kind = '2 apps \u00b7 Shared',
		project2Status = 'Calendar synced',
		project3Name = 'Harbor',
		project3Kind = '1 app \u00b7 Shared',
		project3Status = 'Checks passed',
		project4Name = 'Fluora',
		project4Kind = '2 apps \u00b7 Shared',
		project4Status = 'Palette changed'
	}: HubProjectsPageProps = $props();
</script>

<main class="ny hub-projects-page" aria-labelledby="ny-title">
	<div class="ny-wrap">
		<div class="ny-head">
			<div>
				<div class="ny-title-row">
					<h1 class="ny-title" id="ny-title">Projects</h1>
					<span class="hx-pill" data-field="count4">{count4}</span>
				</div>
				<p class="ny-summary">Shared workspaces and recent activity.</p>
			</div>
		</div>
		<ul class="ny-grid" role="list">
			<li>
				<article class="hx-card ny-tile ny-tile--first" aria-labelledby="ny-q1">
					<div class="ny-tile-head">
						<span class="ny-glyph ny-glyph--mark"
							><svg
								data-brand-mark="modular-h"
								aria-hidden="true"
								fill="currentColor"
								width="22"
								height="22"
								viewBox="0 0 32 32"
								><rect x="0" y="0" width="10" height="10" /><rect
									x="22"
									y="0"
									width="10"
									height="10"
								/><rect x="11" y="11" width="10" height="10" /><rect
									x="0"
									y="22"
									width="10"
									height="10"
								/><rect x="22" y="22" width="10" height="10" /></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">{project1Name}</p>
							<p class="ny-kind">{project1Kind}</p>
						</div>
					</div>
					<p class="ny-q" id="ny-q1">{project1Status}</p>
					<a
						id="pg-open-project"
						data-action="openProject"
						aria-label="Open project"
						class="ny-review"
						href="/projects/{projectId}"
						>Open project <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						></a
					>
				</article>
			</li>
			<li>
				<article class="hx-card ny-tile ny-tile--calm" aria-labelledby="ny-q2">
					<div class="ny-tile-head">
						<span class="ny-glyph ny-glyph--calm"
							><svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"
								><path d="M5 7h14M7 4v6M17 4v6M6 12h12l-2 8H8z" /><path d="M10 15h4" /></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">{project2Name}</p>
							<p class="ny-kind">{project2Kind}</p>
						</div>
					</div>
					<p class="ny-q" id="ny-q2">{project2Status}</p>
					<a
						id="pg-open-project-2"
						data-action="openProject2"
						aria-label="Open project"
						class="ny-review"
						href="/projects/{projectId2}"
						>Open project <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						></a
					>
				</article>
			</li>
			<li>
				<article class="hx-card ny-tile" aria-labelledby="ny-q3">
					<div class="ny-tile-head">
						<span class="ny-glyph"
							><svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"
								><path d="M4 19h16M6 19V9l6-4 6 4v10M9 19v-5h6v5M4 9h16" /></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">{project3Name}</p>
							<p class="ny-kind">{project3Kind}</p>
						</div>
					</div>
					<p class="ny-q" id="ny-q3">{project3Status}</p>
					<a
						id="pg-open-project-3"
						data-action="openProject3"
						aria-label="Open project"
						class="ny-review"
						href="/projects/{projectId3}"
						>Open project <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						></a
					>
				</article>
			</li>
			<li>
				<article class="hx-card ny-tile ny-tile--quiet" aria-labelledby="ny-q4">
					<div class="ny-tile-head">
						<span class="ny-glyph ny-glyph--quiet" aria-hidden="true">F</span>
						<div class="ny-meta">
							<p class="ny-project">{project4Name}</p>
							<p class="ny-kind">{project4Kind}</p>
						</div>
					</div>
					<p class="ny-q" id="ny-q4">{project4Status}</p>
					<a
						id="pg-open-project-4"
						data-action="openProject4"
						aria-label="Open project"
						class="ny-review"
						href="/projects/{projectId4}"
						>Open project <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						></a
					>
				</article>
			</li>
		</ul>
	</div>
</main>
