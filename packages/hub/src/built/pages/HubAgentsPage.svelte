<script lang="ts">
	import './HubAgentsPage.css';
	import type { HubAgentsPageProps } from './HubAgentsPage.types';

	let {
		openChat,
		openChat2,
		openChat3,
		openChat4,
		triageRequests = 'Triage requests',
		checkTabletLayout = 'Check tablet layout',
		restoreWorkspace = 'Restore workspace',
		testNewPalette = 'Test new palette'
	}: HubAgentsPageProps = $props();
</script>

<main class="ny hub-agents-page" aria-labelledby="ny-title">
	<div class="ny-wrap">
		<div class="ny-head">
			<div class="ny-heading">
				<h1 class="ny-title" id="ny-title">Agents</h1>
				<p class="ny-summary">Your team, ready when you are.</p>
			</div>
		</div>
		<ul class="ny-grid" role="list">
			<li>
				<article class="hx-card ny-tile ny-tile--first">
					<div class="ny-tile-head">
						<span class="ny-glyph ny-glyph--mark"
							><svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"
								><path d="M12 3 19 7v10l-7 4-7-4V7zM8 10h8M8 14h5" /></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">
								<span class="ny-chief-short">Chief</span><span class="ny-chief-full"
									>Chief of Staff</span
								>
							</p>
							<p class="ny-kind">Available</p>
						</div>
					</div>
					<h2 class="ny-q" data-field="triageRequests">{triageRequests}</h2>
					<button
						id="pg-open-chat"
						aria-label="Open chat"
						class="ny-review"
						type="button"
						onclick={openChat}
						data-action="openChat"
					>
						Open chat <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						>
					</button>
				</article>
			</li>
			<li>
				<article class="hx-card ny-tile ny-tile--calm">
					<div class="ny-tile-head">
						<span class="ny-glyph ny-glyph--calm"
							><svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"
								><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">Astra</p>
							<p class="ny-kind">Running</p>
						</div>
					</div>
					<h2 class="ny-q" data-field="checkTabletLayout">{checkTabletLayout}</h2>
					<button
						id="pg-open-chat-2"
						aria-label="Open chat"
						class="ny-review"
						type="button"
						onclick={openChat2}
						data-action="openChat2"
					>
						Open chat <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						>
					</button>
				</article>
			</li>
			<li>
				<article class="hx-card ny-tile">
					<div class="ny-tile-head">
						<span class="ny-glyph"
							><svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"
								><path d="M6 12h12M12 6v12" /><circle cx="12" cy="12" r="9" /></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">Ember</p>
							<p class="ny-kind">Queued</p>
						</div>
					</div>
					<h2 class="ny-q" data-field="restoreWorkspace">{restoreWorkspace}</h2>
					<button
						id="pg-open-chat-3"
						aria-label="Open chat"
						class="ny-review"
						type="button"
						onclick={openChat3}
						data-action="openChat3"
					>
						Open chat <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						>
					</button>
				</article>
			</li>
			<li>
				<article class="hx-card ny-tile ny-tile--quiet">
					<div class="ny-tile-head">
						<span class="ny-glyph ny-glyph--quiet"
							><svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"
								><path d="M4 18 9 6l4 9 3-6 4 9" /></svg
							></span
						>
						<div class="ny-meta">
							<p class="ny-project">Terra</p>
							<p class="ny-kind">Running</p>
						</div>
					</div>
					<h2 class="ny-q" data-field="testNewPalette">{testNewPalette}</h2>
					<button
						id="pg-open-chat-4"
						aria-label="Open chat"
						class="ny-review"
						type="button"
						onclick={openChat4}
						data-action="openChat4"
					>
						Open chat <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
							><path d="M5 12h14M13 6l6 6-6 6" /></svg
						>
					</button>
				</article>
			</li>
		</ul>
	</div>
</main>
