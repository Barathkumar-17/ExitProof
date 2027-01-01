# Changelog

## Unreleased

### Fixed
- Asana task lists follow the next page wherever Produck names it, and stop if two names disagree.
- The label for sample, simulated or live services also shows on tablets.

## 1.0.2, 1 January 2027

### Added
- Results of the first live case, a Produck call trace and a recorded clone refusal after the key was deleted.

### Changed
- Report times also show the viewer's own clock.

### Fixed
Found while running against real services:
- Produck's nested Asana task lists, and its `details` and `collaborators` list wrappers on GitHub, are read correctly.
- Asana tasks are read back without `opt_fields`, which Produck strips.
- Asana asks who is connected before using the configured admin ID.

## 1.0.1, 1 January 2027

### Added
- Public demo mode and Render deployment, with simulated services only.
- On phones, the warning sits with the hold button. The Docker demo web service has a health check.
- Licence, security policy and issue templates.

### Fixed
- Asana handover moves only tasks in the configured project.
- A failed worker tick logs the error name and code.

## 1.0.0, 1 January 2027

### Added
- Find, approve, cut and prove workflow for GitHub, Clerk and Asana, with crash recovery.
- Ghost scan, access paths, watch, safe key replacement and evidence export.
- Read-only connectors with admin approval of an exact mapping.
- CI, CodeQL and Dependabot.

### Fixed
- Access removal still runs when the GitHub issue handover cannot be read.
- A `404` inside a Produck error reply is kept as a `404`. A `200` or `204` inside one is still an error.
