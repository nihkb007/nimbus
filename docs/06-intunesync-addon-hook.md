# IntuneSync add-on module hook (spec for the IntuneSync session)

Nimbus (IntuneSync Imaging) is an add-on module for IntuneSync. It must appear as its own
**Imaging** section in the IntuneSync menu **only** for users who hold the Nimbus role. Without the
role, nobody sees it or can open its pages, **admins included** (Nick, 2026-10-02).

IntuneSync must keep working exactly as today with or without Nimbus installed. This hook is
generic, so IntuneSync never needs a change per add-on.

## What IntuneSync adds (one time)

1. **Registry.** The menu reads add-on sections from the system property `intunesync.addons`
   (JSON). Missing, empty or invalid means no add-on sections and no errors (log once, render
   nothing). Shape:

   ```json
   [
     {
       "id": "nimbus",
       "section": "Imaging",
       "role": "x_intune_imaging",
       "order": 900,
       "items": [
         { "label": "Overview", "page": "intune_imaging_overview", "icon": "cloud" },
         { "label": "Jobs", "page": "intune_imaging_jobs", "icon": "list" }
       ]
     }
   ]
   ```

2. **Exact role check.** An add-on section renders only if the user's role set (built from
   `sys_user_has_role`, the way `IntunePageGate` already builds it) contains the add-on's `role`
   by name. Never `gs.hasRole()`, which passes every admin. Contained roles count (a user with
   `x_intune_imaging_admin` also holds `x_intune_imaging`). The `admin` role alone does not.

3. **Rendering.** Same look as the built-in sections: same section header, item style, active
   state and badges. The section sits after IntuneSync's own sections by `order`. No change to
   how built-in sections render.

4. **Page gate.** `IntunePageGate` gets an optional required-role argument, so add-on pages can
   use IntuneSync's normal chrome (sidebar, `.ph` header, themes) and its normal access-denied
   behaviour. A page that names a role refuses users without it by the same exact check,
   admins included.

5. **Caching.** If the menu is rendered into a cached UI Script (`intune_shared_rt`), the add-on
   section must not be baked into a cache shared across users. Evaluate it per user, or render
   only a placeholder that the per-user role set fills in. Otherwise one user's menu could leak
   to another.

6. **Item-level roles.** An item may carry its own `role` that overrides the section's. Nimbus
   has three roles: `x_intune_imaging` (Technician: images devices), `x_intune_imaging_builder`
   (Sequence Builder: task sequences and Windows versions) and `x_intune_imaging_admin` (Admin:
   approvals, boot media, settings, Access; contains both others). So a technician sees Overview,
   Jobs and Claim, but not Task sequences.

## What Nimbus provides

- The `intunesync.addons` entry for `nimbus` (installed by the Nimbus update set; removed by
  hand only).
- Its pages `intune_imaging_*`. Each one calls `IntunePageGate` with role `x_intune_imaging`
  (admin pages: `x_intune_imaging_admin`), and also checks
  `IntuneImagingUtil.pageAllowed('tech' | 'admin')` on the server.
- Nothing else in IntuneSync is touched.

## Done means

- A user without the Nimbus role (try a plain admin on dev) sees no Imaging section, and an
  Imaging page URL shows IntuneSync's access-denied page.
- Nick (with the role) sees the section and can open the pages.
- With `intunesync.addons` missing or invalid, IntuneSync renders exactly as before on every
  theme.
- The change follows IntuneSync's dev-first and TEST/Prod line rules.

## As built on dev (IntuneSync session, 2026-10-03)

Live on exampledev, dev line only (not TEST, Prod, packages or the checklist).

- Property `intunesync.addons`: JSON array exactly as specified. A section needs a name and a role
  of `[a-z0-9_]`. Item pages must match `intune_[a-z0-9_]+`. An item role overrides the section
  role. Sections sort by `order`, after the built-in ones. Labels are capped at 60 characters,
  section names at 40.
- `IntunePageGate.pageAllowed(page, requiredRole)`: an explicit role wins, with the exact check
  (`sys_user_has_role`, contained roles count, no admin bypass). Without a role, a registered
  add-on item uses its item or section role.
- NEW `navFor(page, requiredRole)`: use it for add-on pages that are not menu items, such as a job
  detail page. Otherwise the chrome's "page not in your list" check shows Access Denied there.
  Also available: `addonVisible()`, `addonPages()`, `addonsFor()`.
- Icons are names mapped to emoji: cloud, list, claim/qr, sequence(s), windows,
  approvals/approve, media/disc, settings, access, key, agents, computer, logs, history, home,
  dashboard, user(s), build, tasks, codes, name. A raw emoji also works. Anything else shows a
  bullet.
- An item whose page is not installed is hidden, and a section with no visible items is hidden.
  Invalid JSON logs one `gs.warn` per session and renders nothing.
- Rendering is a per-person payload next to the per-user nav list, appended to `.sidebar-nav`
  before the theme runtime runs. Nothing goes into `intune_shared_rt`.
- Chrome for a Nimbus page: copy any IntuneSync page's Jelly, set
  `jvar_intune_ok = new IntunePageGate().pageAllowed('intune_imaging_x', 'x_intune_imaging')` and
  `jvar_intune_nav = navFor('intune_imaging_x', 'x_intune_imaging')`, and keep the
  `jvar_intune_addons` line.
- Nimbus owns only its own `nimbus` entry in `intunesync.addons`. Register it by merging into the
  array, never by overwriting the whole property, so future add-ons are not clobbered.
