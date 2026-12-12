# Hub design review

## Overview

Review the nine navigation destinations and three details together before authorizing a build. The proposed light theme uses the approved inbox layout, the shared Hub navigation and one floating Chief of Staff control. The canvas is in `designs/hub-inbox-layout-review`. All examples are synthetic. This review grants no approval.

## Acceptance criteria

- Home, Tasks, Reminders, Agents, Projects, Scheduled, Plans, Settings and Vault show four square summaries across on desktop and two per row at narrower widths.
- Show the Harness mark and account control at every size. Keep nine readable navigation labels on tablet and bottom tabs on phone.
- Leave forms out of summary tiles. Open each task or project in a detail view. Show three equal answer choices side by side on wide screens and stack them on phones. Other opens a separate dialog.
- Give page actions at least 44 pixels of target height and width. Keep the chat launcher clear of text and controls.
- Treat project identity, counts and times as data. Use an initial when artwork is missing. In the build, give repeated actions accessible names with their project, task or agent. Show the reason for a block, including Harbor’s pending access, in its detail.
- Keep the full Claude routines filter name available for assistive technology. Show only known recurrence and time data. Vault represents the existing navigation action. Keep approvals on the paired phone and never display credentials.

## Dependencies

UIDesignFactory at d6ced357e0c supplies the shared shell, including the tablet fallback. The three approved inbox artboards supply the page styles, wrapping structure and chat control. The generation adapter batches responsive content through the subscription CLI. It supplies local review briefs instead of reading live Tracker data. It stops before automated vision, publication and approval. The static designs rely on no remote resources.

## Verification

Run `bun run dev -- design list hub-inbox-layout-review` and `bun run dev -- design render hub-inbox-layout-review --theme light`. Inspect the individual pages and overview. Compare the 1440 × 900, 768 × 1024 and 390 × 844 screenshots with independent network-disabled browser captures after layout and fonts settle. Check overflow, square tiles, button dimensions and chat clearance. A later build needs separate keyboard, motion, theme, data and interaction tests. Static boards cannot verify these behaviors.

## Performance

For a future approved build, measure navigation latency, time to usable content and renderer memory for representative workloads opening the task board, reviewing a decision and opening a project. Repeat with a populated inbox, a missing logo and a long task name at all three sizes. Record the browser, revision, sample count, JavaScript heap and timings per route. Static artwork supplies no runtime performance evidence.
