<script lang="ts">
  import './HubPlansPage.css';
  import type { HubPlansPageProps } from './HubPlansPage.types';

  // Isolated example/sample props for the SSR visual fixture: planId* defaults
  // below are example slugs from the artboard tile titles and count4=4 is the
  // artboard count. Production callers pass real values; nothing here fetches.

  let {
    planId = 'project-overview',
    planId2 = 'reminder-rollout',
    planId3 = 'test-environment',
    planId4 = 'palette-refresh',
    count4 = 4,
  }: HubPlansPageProps = $props();
</script>

<main class="ny hub-plans-page" aria-labelledby="ny-title">
  <div class="ny-wrap">
    <div class="ny-head">
      <div>
        <div class="ny-title-row">
          <h1 class="ny-title" id="ny-title">Plans</h1>
          <span class="hx-pill" data-field="count4">{count4}</span>
        </div>
        <p class="ny-summary">Project plans, progress and next steps.</p>
      </div>
    </div>
    <ul class="ny-grid" role="list">
      <li>
        <article class="hx-card ny-tile ny-tile--first" aria-labelledby="ny-q1">
          <div class="ny-tile-head">
            <span class="ny-glyph ny-glyph--mark">
              <svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19V5M5 19h15" /><path d="M8 16l4-5 3 2 5-7" /></svg>
            </span>
            <div class="ny-meta">
              <p class="ny-project">Harness</p>
              <p class="ny-kind"><span class="ny-state">In progress</span></p>
            </div>
          </div>
          <div class="ny-progress-row">
            <span>3/8 steps</span>
            <div class="ny-progress" role="img" aria-label="3 of 8 steps complete"><span style="width:37.5%"></span></div>
          </div>
          <p class="ny-q" id="ny-q1">Project overview</p>
          <a id="pg-open-steps" aria-label="Open steps" class="ny-review" href="/plans/{planId}">Open steps <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg></a>
        </article>
      </li>
      <li>
        <article class="hx-card ny-tile ny-tile--calm" aria-labelledby="ny-q2">
          <div class="ny-tile-head">
            <span class="ny-glyph ny-glyph--calm">
              <svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h12v16H6zM9 8h6M9 12h6M9 16h3" /></svg>
            </span>
            <div class="ny-meta">
              <p class="ny-project">Nudge</p>
              <p class="ny-kind"><span class="ny-state">In review</span></p>
            </div>
          </div>
          <div class="ny-progress-row">
            <span>0/8 steps</span>
            <div class="ny-progress" role="img" aria-label="0 of 8 steps complete"><span style="width:0%"></span></div>
          </div>
          <p class="ny-q" id="ny-q2">Reminder rollout</p>
          <a id="pg-open-steps-2" aria-label="Open steps" class="ny-review" href="/plans/{planId2}">Open steps <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg></a>
        </article>
      </li>
      <li>
        <article class="hx-card ny-tile" aria-labelledby="ny-q3">
          <div class="ny-tile-head">
            <span class="ny-glyph">
              <svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l4 4L19 6" /><circle cx="12" cy="12" r="9" /></svg>
            </span>
            <div class="ny-meta">
              <p class="ny-project">Harbor</p>
              <p class="ny-kind"><span class="ny-state">Approved</span></p>
            </div>
          </div>
          <div class="ny-progress-row">
            <span>0/5 steps</span>
            <div class="ny-progress" role="img" aria-label="0 of 5 steps complete"><span style="width:0%"></span></div>
          </div>
          <p class="ny-q" id="ny-q3">Test environment</p>
          <a id="pg-open-steps-3" aria-label="Open steps" class="ny-review" href="/plans/{planId3}">Open steps <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg></a>
        </article>
      </li>
      <li>
        <article class="hx-card ny-tile ny-tile--quiet" aria-labelledby="ny-q4">
          <div class="ny-tile-head">
            <span class="ny-glyph ny-glyph--quiet">
              <svg class="ny-ico ny-glyph-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l4 4L19 6" /><path d="M4 4h16v16H4z" /></svg>
            </span>
            <div class="ny-meta">
              <p class="ny-project">Fluora</p>
              <p class="ny-kind"><span class="ny-state">Done</span></p>
            </div>
          </div>
          <div class="ny-progress-row">
            <span>4/4 steps</span>
            <div class="ny-progress" role="img" aria-label="4 of 4 steps complete"><span style="width:100%"></span></div>
          </div>
          <p class="ny-q" id="ny-q4">Palette refresh</p>
          <a id="pg-open-steps-4" aria-label="Open steps" class="ny-review" href="/plans/{planId4}">Open steps <svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg></a>
        </article>
      </li>
    </ul>
  </div>
</main>
