# Page-name-only plan runs

| Plan                                | Main components including page | Shared components | Design-implied behaviors | USD      |
| ----------------------------------- | ------------------------------ | ----------------- | ------------------------ | -------- |
| [HubListDetailPage](detail/plan.md) | 7                              | 12                | 17                       | 0.049208 |
| [HubListsPage](index/plan.md)       | 6                              | 8                 | 13                       | 0.011713 |

The two clean checkouts contained the approved page manifests emitted by the design command. Both omitted all unit manifests, historical plan outputs, crop reference fixtures and per-page build specifications. Every model input is recorded in the linked step receipts with the SHA-256 of its actual JPEG attachments. Each PNG in the plan is an exact crop from the original primary artboard.

## Verification

The index completed all three model steps with Haiku. On detail the shared-component check rejected the first proposal at Breadcrumb. The same step retried on Sonnet and passed. Step 6 read back the plan tables, verified that every image exists at its recorded dimensions and digest, checked design-library decisions, and reconciled reported cost. The independent pixel comparison reproduced all 19 detail crops and 14 index crops from the approved primary artboard.

[Detail validation](detail/check.json) · [Index validation](index/check.json). Total measured model cost across both runs was $0.0609209.
