# Nimbus pages: IntuneSync theming and audits (from the IntuneSync session, 2026-10-03)

Nick: "Work with intune sync plugin to match the themes and audit it does to all new pages."
Nimbus is an IntuneSync add-on, so every Nimbus page must look and behave exactly like an
IntuneSync page in every theme, and pass every IntuneSync audit. Read the named files in
E:\IntuneSync-Dev\tools when you need detail; do not explore further.

## How a page gets themed

- Themes are added at push time. `tools/page_transform.js` (read its header) adds the cached
  runtime `intune_shared_rt` (prelude, theme runtime, nav star and folding, IntuneUI dialogs),
  SHARED_CSS and js_min to every page. It runs inside `tools/sn_push.js`.
- A page pushed any other way gets none of it. So Nimbus pages are pushed with IntuneSync's
  `sn_push.js` and a page-root option pointing at `servicenow\ui_pages` in this repo (the
  IntuneSync session is adding that option, dev only).
- Folder layout: `servicenow\ui_pages\intune_imaging_<name>\html.html` and `client_script.js`.

## Skeleton and styles

- Start from an IntuneSync page skeleton (for example `src/ui_pages/intune_lifecycle/html.html`).
  Keep:
  - `aside.sidebar` with `nav.sidebar-nav`, then `.main-area`
  - the `.ph` page header (PH_CSS is added only when `class="ph"` is present)
  - `.page-body`, `.card`, `.card-header`, `.card-title`
  - `.btn btn-primary`, `btn-secondary`, `btn-sm`
  - `.badge badge-success`, `-error`, `-warning`, `-info`
  - `.data-table` and `.tab-btn`
- Keep the `jvar_intune_ok`, `jvar_intune_addons` and `jvar_intune_nav` lines. For a Nimbus page:
  - `jvar_intune_ok`: `new IntunePageGate().pageAllowed('intune_imaging_x', '<role>')`
  - `jvar_intune_nav`: `navFor('intune_imaging_x', '<role>')`
- Colours come from tokens only:
  - ink and surfaces: `--text`, `--text2`, `--heading`, `--card`, `--surface2`, `--border`, `--blue`
  - status: `--ok-bg`/`--ok-fg`, `--err-*`, `--warn-*`, `--info-*`
  - tints: `--tint-green`/`-red`/`-amber`/`-blue`
  - status text: `--fg-green`/`-red`/`-amber`/`-blue`

  The token sources are `theme_dark.js`, `theme_palettes.js`, `theme_character.js` and
  `theme_marks.js`.
- Never put a literal pastel background under token text; it becomes unreadable on dark themes.
- No overlays over text. No class names that ServiceNow's own CSS styles. No raw `>` in a page
  style block. Text 11.5px or larger. Each built page under 200,000 characters (Jelly: no raw
  `&` or `<` in inline script or style).

## Audits (static, read only, run from E:\IntuneSync-Dev with the page-root option)

- Page structure: `lint_jelly`, `lint_xml_wellformed` (also checks the size budget),
  `lint_page_globals`.
- Code: `audit_undefined_calls`, `audit_regressions`.
- Platform and wording: `audit_platform_classes`, `audit_us_spelling`.
- Theme contrast: `audit_light_literals`, `audit_dark_contrast`, `audit_themes`,
  `audit_theme_marks`, `audit_sidebar_contrast`, `audit_heading_glare`, `audit_glare`.
- Layout and type: `audit_small_type`, `audit_truncation`, `audit_double_submit`, `audit_perf`.

## Live checks on dev (browser pane; never touch the keep-alive tab "seed")

- `IntuneTheme.preview(name)` through every theme, without saving anyone's choice. Check Iron
  Man wherever there are stat tiles.
- 100% zoom at 1366 px wide, and alignment at about 2500 px.
- Page timing, both cached and after a click.
- Click-through every tab and button with writes faked, and read the console error log.
- Dialogs with fields keep typed text on an outside click or Escape (the shared runtime does
  this; never add your own backdrop-close).
- Access: Nick and the deploy account see the Imaging section; a user without the role sees
  nothing and gets Access Denied on every Nimbus page URL.

## Review

When pages are on dev, message the "Intune Sync Plugin" session with the page names. It will run
its audits and a click-through and report back. It checks the shared usage window first.
