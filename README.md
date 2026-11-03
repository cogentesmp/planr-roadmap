# PLANR Roadmap (public, encrypted)

A password-protected, auto-updating view of the PLANR **Jul–Dec 2026** workplan.
Confirmed completed, in-progress, To do and pending-review work uses issue dates.
Undated To do and Blocked tasks are shown one at a time as sequential projections
after dated Tier 1–3 work. Dependencies are placed first; tier and task ID determine
the remaining order. Confirmed To do and in-progress tasks may overlap.

## How it works

```
cogentesmp/agsteward  PLANR project board   ← single source of truth
        │  (GitHub Actions, daily + manual)
        ▼
  scripts/build-data.mjs   reads matching task issues from the project board,
                           merges native fields + issue-body sections,
                           writes planr-activities.json, then AES-GCM
                           encrypts it → planr-activities.enc
        ▼
  GitHub Pages   serves index.html (data-free shell) + planr-activities.enc
                 the page asks for the shared password and decrypts in-browser
```

**Nothing sensitive is in the repo or the served HTML** — the roadmap only exists
as ciphertext (`planr-activities.enc`), unlocked client-side with the shared password.

## Editing the roadmap
All closed issues are shown as completed, including those closed as not planned,
even if their board column has not been updated. Existing task dates and details
are retained.
Open issues follow their board column, including Done → completed.

Edit the **GitHub issues** on the board — not this repo. The tracker retains board
issues using a `TX.X — Title` task title unless they set `include: false`. It also
includes any issue in the **In Progress** column carrying a **Maintenance** label.
Maintenance appears in its own section below Tier 3 and does not affect undated
schedule projections. For this additional group, the GitHub issue number is shown
when the title has no task code. Issue content follows
[`ISSUE_BODY_TEMPLATE.md`](ISSUE_BODY_TEMPLATE.md). Start date, Target date and
categorical Effort come from issue fields. Days and dependencies live in the
` ```planr ` block in the issue body. Changes appear after the next sync (daily, or
trigger **Actions → Sync roadmap & publish → Run workflow**).

## Secrets (repo settings → Secrets and variables → Actions)
- `PLANR_BOARD_TOKEN` — fine-grained PAT with **Projects: read** + **Issues: read** on `cogentesmp/agsteward`.
- `PLANR_PASSPHRASE` — the shared viewing password (also given to viewers).

## Rotating the password
Change `PLANR_PASSPHRASE` and re-run the workflow; the new `.enc` re-encrypts with the new key.
