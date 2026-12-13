<script lang="ts">
	import './HubProjectDetailPage.css';
	import type { HubProjectDetailPageProps } from './HubProjectDetailPage.types';

	let {
		projectId = 'harness',
		apps3,
		changeHistory,
		open,
		open2,
		open3,
		count3Apps = '3 apps',
		projectName = 'Harness',
		projectDescription = 'Apps and tools for building with Harness.',
		app1Name = 'Web Hub',
		app1Kind = 'Web',
		app2Name = 'Desktop',
		app2Kind = 'macOS',
		app3Name = 'iPhone',
		app3Kind = 'iOS'
	}: HubProjectDetailPageProps = $props();
</script>

<main class="ny hub-project-detail-page" aria-labelledby="ny-title">
	<div class="ny-wrap">
		<a
			id="pg-projects"
			data-action="projects"
			aria-label="Projects"
			class="ny-back"
			href="/projects"
		>
			<svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
				><path d="m15 18-6-6 6-6M9 12h11" /></svg
			>Projects
		</a>
		<div class="ny-project-identity">
			<span class="ny-glyph ny-glyph--mark">
				<svg
					data-brand-mark="modular-h"
					aria-hidden="true"
					fill="currentColor"
					width="22"
					height="22"
					viewBox="0 0 32 32"
				>
					<rect x="0" y="0" width="10" height="10" /><rect
						x="22"
						y="0"
						width="10"
						height="10"
					/><rect x="11" y="11" width="10" height="10" /><rect
						x="0"
						y="22"
						width="10"
						height="10"
					/><rect x="22" y="22" width="10" height="10" />
				</svg>
			</span>
			<div class="ny-project-name">
				<span class="ny-eyebrow">Project</span>
				<h1 id="ny-title">{projectName}</h1>
			</div>
			<span class="hx-pill" data-field="count3Apps">{count3Apps}</span>
		</div>
		<div class="ny-project-actions">
			<p>{projectDescription}</p>
			<a
				id="pg-open-project"
				data-action="openProject"
				aria-label="Open project"
				class="ny-open-project"
				href="/projects/{projectId}"
			>
				Open project
				<svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
					><path d="M14 4h6v6m0-6-9 9m7 0v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h6" /></svg
				>
			</a>
		</div>
		<div class="ny-tabs" role="tablist" aria-label="Project sections">
			<button
				id="pg-apps-3"
				data-action="apps3"
				aria-label="Apps 3"
				type="button"
				role="tab"
				aria-selected="true"
				onclick={apps3}>Apps <span>3</span></button
			>
			<button
				id="pg-change-history"
				data-action="changeHistory"
				aria-label="Change history"
				type="button"
				role="tab"
				aria-selected="false"
				onclick={changeHistory}>Change history</button
			>
		</div>
		<section aria-label="Harness apps">
			<ul class="ny-grid ny-app-grid" role="list">
				<li>
					<article class="hx-card ny-tile ny-app-tile">
						<div class="ny-app-icon">
							<svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
								><rect x="3" y="4" width="18" height="16" rx="2" /><path
									d="M3 9h18M7 6.5h.01M10 6.5h.01"
								/></svg
							>
						</div>
						<h2>{app1Name}</h2>
						<p>{app1Kind}</p>
						<button
							id="pg-open"
							data-action="open"
							aria-label="Open"
							class="ny-app-open"
							type="button"
							onclick={open}>Open</button
						>
					</article>
				</li>
				<li>
					<article class="hx-card ny-tile ny-app-tile">
						<div class="ny-app-icon">
							<svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
								><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M8 21h8m-4-4v4" /></svg
							>
						</div>
						<h2>{app2Name}</h2>
						<p>{app2Kind}</p>
						<button
							id="pg-open-2"
							data-action="open2"
							aria-label="Open"
							class="ny-app-open"
							type="button"
							onclick={open2}>Open</button
						>
					</article>
				</li>
				<li>
					<article class="hx-card ny-tile ny-app-tile">
						<div class="ny-app-icon">
							<svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
								><rect x="7" y="2.5" width="10" height="19" rx="2.2" /><path
									d="M10 5h4m-3 13.5h2"
								/></svg
							>
						</div>
						<h2>{app3Name}</h2>
						<p>{app3Kind}</p>
						<button
							id="pg-open-3"
							data-action="open3"
							aria-label="Open"
							class="ny-app-open"
							type="button"
							onclick={open3}>Open</button
						>
					</article>
				</li>
			</ul>
		</section>
	</div>
</main>
