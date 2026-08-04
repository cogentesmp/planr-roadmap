# Canonical PLANR issue body

The roadmap app is generated **from** these issue bodies. Edit the issue → the app
follows on the next sync. Keep the headings exactly as written; the sync parses them.

```markdown
## Description
<Free prose. This is the authoritative task description shown in the app.>

## Completion criteria
<What "done" means for this task.>

## Risk
<Key risk / why the estimate could move.>

## External dependencies
<Who/what this waits on. Leave "None" if not applicable.>

<!-- PLANR:BEGIN machine-managed scheduling fields — edit the values, keep the fences -->
```planr
days: 10
dependsOn: [T1.1a]      # board IDs; [] if none
include: true
```
<!-- PLANR:END -->
```

Notes:
- **Start date, Target date and categorical Effort** are issue fields. **Status** comes
  from the project-board column. They are not stored in the body. Set the issue dates
  to place completed, in-progress, To do and pending-review work on the timeline.
- The tracker retains project-board issues using a `TX.X — Title` task title unless
  they set `include: false`. As an additional inclusion rule, any issue in the
  **In Progress** column with a **Maintenance** label is included. Maintenance appears
  below Tier 3 and does not affect undated schedule projections.
- `days` calculates duration when Target date is absent.
- **Completed**, **in-progress**, **To do** and **pending-review** tasks use their issue dates.
  Undated **To do** and **Blocked** tasks appear one at a time as sequential dashed
  projections after dated Tier 1–3 work. Dependencies are placed first; tier and task
  ID determine the remaining order. Confirmed To do and in-progress tasks may overlap.
- **tier** comes from the `Tier N` label.
- `dependsOn` uses **board** task IDs (e.g. `T1.3a`), not the app's old numbering.
