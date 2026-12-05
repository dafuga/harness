Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubAboutPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub About Page | The complete approved page. | — | [View](./artboard-0.png) |
| Top bar | Page-level top bar (e52) with the Harness logo link (e53: icon e54, wordmark e57) and the Page nav (e58) containing the How it works (e59), Download (e60) and Log in (e61) links. Planned as ordinary page content, not as the shared page header. | HubAboutPage | [View](./main-0.png) |
| Hero | Hero text block (e63): eyebrow line (e64), main heading (e65 with 'Build with agents.' and the 'Ship what you can prove.' span e66), intro paragraph (e67), action row (e68 with the Log in link e69 and the Mac app coming soon button e70), and the availability meta line (e71). | HubAboutPage | [View](./main-1.png) |
| Loop preview | Loop preview panel (e72) with a header label (e73, 'Harness loop · checkout-flow'), four ordered loop rows (e75 spec, e78 red, e81 green, e84 proof) each pairing a text label with a status tag, and a closing caption (e87). Rows are grouped as one repeated list. | HubAboutPage | [View](./main-2.png) |
| How it works | Three-step section (e88): eyebrow (e89), heading (e90), and a row of three step articles (e92, e96, e100) each with a numbered marker (e93, e97, e101), a title (h3) and a description paragraph. | HubAboutPage | [View](./main-3.png) |
| Why Harness | Value-proposition section (e104): eyebrow (e105), heading (e106), and a two-column grid (e107) of four feature cards (e108, e111, e114, e117) each with a title (h3) and a description paragraph. | HubAboutPage | [View](./main-4.png) |
| Download | Download call-to-action section (e120): eyebrow (e122), heading (e123), intro paragraph (e124), action block (e125 with the Mac app coming soon button e126 and the iPhone app coming soon status line e127), and the closing note (e128). | HubAboutPage | [View](./main-5.png) |
| Footer | Page footer (e129) with the brand block (e130: logo icon e132 and wordmark e135, plus tagline e136) and the Footer nav (e137) containing How it works (e138), Download (e139) and Log in (e140) links. | HubAboutPage | [View](./main-6.png) |
| Log in link | Reusable text-link control to the login entry point, appearing in the top bar (e61), hero actions (e69) and footer nav (e140). Visibility is driven by the browser session. | HubAboutPage | [View](./main-7.png) |
| Mac app download button | Reusable button control labeled 'Mac app coming soon', appearing in the hero actions (e70) and the download section (e126). Its state comes from the download availability helper. | HubAboutPage | [View](./main-8.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Link list | Navigation element holding three text links (How it works, Download, Log in). It appears in the top bar and in the footer. | Top bar, Footer | new | — | [View](./shared-0.png) |
| Text link | Anchor showing plain visible text: How it works, Download, or Log in. It is the repeated row of the link list and also the Log in control. | Link list, Log in link | new | — | [View](./shared-1.png) |
| Coming-soon button | Button, 176x40, labeled 'Mac app coming soon'. It appears in the hero and in the download section. | Hero, Download, Mac app download button | new | — | [View](./shared-2.png) |
| Card frame | Generic bordered or filled box that wraps grouped content such as a heading, paragraph or rows. The specific cards below are built from it. | Loop trace card, Step card, Feature card | new | — | [View](./shared-3.png) |
| Loop trace card | Card built from Card frame, sized 544x312. It shows a title line 'Harness loop · checkout-flow', the loop step list, and a closing caption 'Every change carries its own evidence.' | Loop preview | new | — | [View](./shared-4.png) |
| Loop step list | Group of four repeated step rows inside the loop trace card: spec, failing test, repair and audit. | Loop trace card | new | — | [View](./shared-5.png) |
| Loop step row | Repeated row that pairs a step label, such as 'Failing test recorded first', with a status chip value, such as 'red'. It is a label and value pair. | Loop step list | new | — | [View](./shared-6.png) |
| Status chip | Small tag, 24 px tall, showing one short word: spec, red, green or proof. | Loop step row | new | — | [View](./shared-7.png) |
| Section heading | Second-level heading (h2) that opens a page section's content, such as 'From an idea to a proven change in three steps', 'Built for people and agents working together' or 'Get Harness on your Mac'. | How it works, Why Harness, Download | new | — | [View](./shared-8.png) |
| Step card | Card built from Card frame, sized 368x184. It shows a 32x32 numbered marker (1, 2 or 3), a heading and a paragraph. | How it works | new | — | [View](./shared-9.png) |
| Feature card | Card built from Card frame, sized 560x128. It shows a heading and a paragraph describing one Harness capability. | Why Harness | new | — | [View](./shared-10.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Browser session for login entry points | Supplies the browser session the page reads to decide whether the Log in entry points are shown in the top bar, hero and footer. | Top bar login and navigation, Hero actions, Footer login link | packages/hub/src/routes/+layout.ts | exists |
| Landing content source | Holds the typed copy records for the hero, the three how-it-works steps, the why-Harness cards, the loop preview rows and the download block, and supplies them to the page sections. Static, with no fetching. | Hero section, How it works section, Why Harness section, Loop preview, Download section | NEW | new |
| Download availability helper | Decides whether the Mac app action is shown as coming soon and whether the iPhone app is marked coming soon, so every download control reads from one state. | Hero download control, Download section button, Download section status line | NEW | new |
| Section anchor navigation controller | Routes the How it works and Download links in the top bar and footer to their matching in-page sections. | Top bar page navigation, Footer page navigation | NEW | new |
| Loop preview step helper | Maps each loop preview row kind (spec, red, green, proof) to its status tone and groups the rows into the preview's ordered loop. | Loop preview | NEW | new |
