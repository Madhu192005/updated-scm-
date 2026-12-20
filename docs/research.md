> Research notes from the earlier edition. The current implementation and limitations are described in the [user guide](guide.md).

# Why critical spares

**Problem.** When a machine fails, a technician needs to know which bin contains a spare and how many usable units remain. A buyer needs to distinguish a real shortage from a delivery already on the way. A physical count should leave an explanation when it corrects the recorded balance.

## Published challenges reviewed

- [Sakthi Hackathon 2.0 PS-028](https://hackathon.drmcet.ac.in/problem-statements/PS-028/) is the closest match. The brief connects spare availability to downtime and requests location, movements, minimums, alerts, physical verification and replenishment. This adaptation uses searchable records, in-app minimum alerts, order tracking and physical count variance. Critical availability is the share of flagged SKUs with positive quantity right now, not historical uptime. The latest-count match ratio measures only parts checked. Neither is a claim of measured improvement. The app records when a live part reaches zero. It does not yet calculate historical shortage duration or replenishment lead-time reports. No external ERP connection.
- [Sakthi PS-019](https://hackathon.drmcet.ac.in/problem-statements/PS-019/) needs traceable casting lots and authorized exceptions to FIFO. A single SKU balance cannot prove which lot was used. Defer until a real user has batch data.
- [Sakthi PS-035](https://hackathon.drmcet.ac.in/problem-statements/PS-035/) depends on company purchasing records, market prices and landed costs. The supplied database lacks those histories. Do not present target-level replenishment as an optimized purchasing strategy.
- [Ministry of MSME, Idea Hackathon 5.0, theme 5](https://my.msme.gov.in/inc/WriteReadData/Manuals/MSME_Idea_Hackathon_5.0_Instructions_for_Participation.pdf#page=7) includes inventory management, risk and forecasting. The inventory track is feasible with the current data. Simulation and trained forecasts would need more observations and evaluation.
- [Barcode detection compatibility](https://developer.mozilla.org/en-US/docs/Web/API/Barcode_Detection_API) and [web app installation](https://web.dev/learn/pwa/installation) informed the manual-code fallback and home-screen instructions.

These are reference briefs, not claims of current event eligibility, official affiliation or competition results.

## Decisions from the submitted project

The uploaded database contained seven product rows and a single stock-log entry. Its code had more functionality than its saved data. The original consumption calculation divided by days with recorded demand. For a spare used once per month, that can make intermittent usage look like a daily requirement. The new edition instead uses an explicit minimum and target.

Keep the original build for purchasing approvals, supplier scorecards and historical records. This focused edition replaces the broad dashboard, direct quantity edits and separate user pages with bin-level decisions, recorded counts, and role-aware actions. Retain the core concepts of accepted-only receipts, access control and an auditable movement log. The new code and schema are independent of the legacy system. It is a focused rebuild, not a patch.

Added: camera-assisted code lookup with manual fallback, critical flags, per-SKU bins, physical count variance, duplicate receipt reference checks, one open order per SKU, explicit rejected replacements, mobile installation metadata, server-enforced conflicts and CSV export. No app-store binary, background push, offline write queue, multi-bin allocation or supplier messaging.

## Pilot before operational reliance

Use a small shelf and run in parallel with the existing records for a week. Compare a physical baseline with the app daily, time a sample of lookups, and note missed entries. Compare mismatches, rejected quantities and outstanding orders with receipt slips. Test real label symbologies, camera permissions, the private site sign-in and stockroom connectivity. Verify account access and revocation on two separate devices before enabling a team. No field trial or load test is implied.
