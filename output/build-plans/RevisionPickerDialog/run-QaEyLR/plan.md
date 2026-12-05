Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | RevisionPickerDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | RevisionPickerDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Revision Picker Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Revision choices | Top bar of the picker with the Branch and Commit selector buttons, the viewed context line showing the branch name, a separator and the last updated time, and the Follow branch toggle button. | RevisionPickerDialog | [View](./main-0.png) |
| Branch chooser | Branch list panel with a Branch heading, a Filter branches text field with a search icon, and a selectable branch option showing feat/activity with its last-activity period, followed by the branch tip row showing commit 8f3c21a and its committed time (Oct 11, 2026, 1:00 AM). | RevisionPickerDialog | [View](./main-1.png) |
| Commit chooser | Commit list panel with a Commit heading and a commit row showing the Commit updated label and its Unknown value. | RevisionPickerDialog | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Card frame | Bordered or filled box around grouped content, shown as the panel boxes holding the Branch chooser (448x176) and the Commit chooser (320x72). | Branch chooser, Commit chooser | new | — | [View](./shared-0.png) |
| Panel heading | Single line of heading text at the top of a chooser panel: 'Branch' above the filter and options, and 'Commit' above the commit update row. | Branch chooser, Commit chooser | new | — | [View](./shared-1.png) |
| Filter text input | Field 416x32 with a leading 16x16 search icon and placeholder text 'Filter branches'. | Branch chooser | new | — | [View](./shared-2.png) |
| Branch option list | List container for branch option rows; in the Branch chooser it holds one visible option, feat/activity. | Branch chooser | new | — | [View](./shared-3.png) |
| Branch option row | Selectable row 416x32 with a 16x16 icon, the bold branch name feat/activity, and the text 'last month'. | Branch option list | new | — | [View](./shared-4.png) |
| Label and value pair | Label text followed by its value: 'Last updated' with the date Oct 11, 2026, 1:00 AM; 'Commit updated' with 'Unknown'; and 'Branch tip committed' with the date Oct 11, 2026, 1:00 AM. | Revision choices, Branch chooser, Commit chooser | new | — | [View](./shared-5.png) |
| Choice dropdown button | Labeled button, 112x32 or 120x32, showing a text label (Branch or Commit) with a 16x16 icon and an 8x8 icon. | Revision choices | new | — | [View](./shared-6.png) |
| Follow branch button | Button 112x32 with the accessible label 'Follow branch'; the primary design shows no visible text or icon node for it. | Revision choices | new | — | [View](./shared-7.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Revision selection snapshot API | Resolves the selected branch and commit for the revision picker and returns the validated read-only snapshot that backs its branch and commit choices. | RevisionPickerDialog | packages/hub/src/routes/api/[...path]/hub-projection-service/hubSnapshot.ts | exists |
| Commit history source | Reads one page of commit history for the commit chooser with completeness metadata. | RevisionPickerDialog | packages/hub/src/utils/git-source-history/hubHistory.ts | exists |
| Revision picker state controller | Holds dialog open and close state, the active chooser, branch filter text, and the selected branch and commit. | RevisionPickerDialog | NEW | new |
| Branch filter helper | Filters and orders branches by name and last-activity period for the branch chooser. | RevisionPickerDialog | NEW | new |
| Revision time and tip formatter | Formats last-updated timestamps, branch tip commit labels, and relative activity periods shown in the picker. | RevisionPickerDialog | NEW | new |
| Follow-branch action | Toggles whether the viewed context keeps following the branch tip and persists that choice. | RevisionPickerDialog | NEW | new |
