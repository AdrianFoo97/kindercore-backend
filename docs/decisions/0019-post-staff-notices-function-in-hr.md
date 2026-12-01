# 0019. "Post staff notices" is a function of the HR module (the user's choice, with its risk accepted)

- **Status:** Accepted 2026-12-01 (FB-19; built v1.221.0, committed locally on `dev`, not yet on test). The user chose HR over the architect's recommendation (Operation) after
  being told the risk below. Extends decision 0002.
- **Recorded:** 2026-12-01

## Context
Posting staff notices is an access function (BR-NB-2, 3; decision 0002), held by default by the built-in Principal, HR Manager
and HR Director roles; admins always may. Every function belongs to a module (`ACCESS_FUNCTIONS` in
`constants/accessRoles.ts`). That module matters in three places:
- the role editor lets a function be ticked only once its module is ticked (frontend `pages/settings/accessRoleForm.ts`
  `toggleFunction`), so **any custom role that carries the function also opens its module**;
- `accessRoles.test.ts` requires every built-in role's functions to sit inside a module that role opens;
- settings and notification audiences check "module + function" together (`meetsAny`, `grantsAudience`).

## Decision
- The function **`HR_NOTICES_POST`** ("Post staff notices") lives in **HR**, next to `HR_SEE_ALL_STAFF` and `HR_SEE_PAY`.
- Built-in roles: **Principal** gets it automatically (every function but profit publishing; it opens every module). **HR
  Manager** and **HR Director** get the function; both already open HR (checked in `BUILT_IN_ROLES` 2026-12-01), so no built-in role
  gains a module. Their shapes stay distinct (HR Manager `HR` + `HR_SEE_ALL_STAFF`, `HR_NOTICES_POST`; HR Director the same plus
  `HR_SEE_PAY`; Team Lead `HR` alone).
- Endpoints check it with `requireView('HR_NOTICES_POST')` alone (admins pass). The settings key `staff_notice_show_days` needs
  HR + the function (`SETTING_KEY_ACCESS`), and the Settings page the same (`SETTINGS_ACCESS`).
- The desktop page is an HRMS menu entry (Employee Relations), shown with the function, under `/hr/`.

## Consequences
- **Accepted risk (the user, 2026-12-01):** a custom role built to post notices must also tick HR, and HR opens HRMS: the staff
  records (no pay), appraisals, career, training and points of everyone below the holder in the reporting line. For a holder
  with nobody below them that's an empty team, but the HRMS menu still shows. Whoever builds such a role should know it; the
  function's description in Settings → Access roles should say it comes with HR.
- Notices sit with the people who run staff matters, and nothing changes for the three built-in holders.
- If the access model later gains functions that need no module, this one can move there (a superseding record).

## Alternatives rejected
- **Operation** (the architect's recommendation): a custom role would open only everyday staff tools, but HR Manager and HR
  Director would have gained the Operation menu. The user preferred HR.
- **A function that needs no module.** Changes the access model for one function (catalog, editor, `toggleFunction`, the
  built-in-role test, `AccessNeed` / `meetsAny` on both sides).
- **A new "Communication" module.** A module is a Navbar menu (decision 0002); one page doesn't justify one.
- **By job title.** Decision 0002.
