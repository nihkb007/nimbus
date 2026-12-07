# Nimbus Server app redesign (requested by Nick, 2026-10-08)

Order: ship 0.1.1 (auto-update, release signing, the requirements fixes) first, then a mockup of
this redesign for Nick's approval, then build it and ship it as an automatic update.

## What Nick asked for
- Better grammar and capitalization everywhere: **Title Case** for headings, buttons, the menu and
  chips ("Boot Images", "Build Now", "Needs Approval"), as on the ServiceNow Imaging pages.
  Sentences in the body stay normal sentences. No em dashes.
- A dashboard for when the server is live and working, made of **modules**:
  - **Live Build:** the build running now: which stick, which step, a progress bar, time left, and
    the request it is for.
  - **Health:** service, ServiceNow requests, Azure storage, ADK, last update: green, amber or red
    with one line of why.
  - **Recent Results:** the last builds and requests, how long each took, and the reason when one
    did not work.
  - **Trends:** builds per week, average build time, failures.
- **Warnings for everything that can expire or wear out**, "because we do not want any failures":
  - Access and certificates: SAS links, the GitHub token, ServiceNow's signing certificate, the
    Nimbus release certificate. Days left; amber at 30 days, red at 7.
  - Software currency: a newer Windows ADK, a newer OSD module, a newer Nimbus Server waiting,
    Windows updates waiting for a restart.
  - Server resources: workspace disk space, a build running unusually long, the service
    restarting repeatedly.
- **Better logging: a Log page in the app** with search, filters by level (Info, Warning, Error)
  and by request, and copy or export.

## Mockup
`docs/mockups/nimbus-server-console.html`, live at (design mockup, not public)
(2026-10-08, waiting for Nick). Ships as Nimbus Server 0.2.0 through the automatic update once approved.

## Also planned
- The installed program reopens Setup to change settings (console and Start menu).
- Each warning names what to do, in one plain sentence.
