# Fork features

This fork (`csbills/itsaplan`) adds features on top of `croffasia/itsaplan` and merges
`upstream/main` often. Fork code stays in its own folders, so a merge touches as few upstream
files as possible.

## Where fork code goes

| Part        | Folder                                   | Wired in                                    |
| ----------- | ---------------------------------------- | ------------------------------------------- |
| api routes  | `apps/api/src/extensions/`               | `extensionRoutes` in `apps/api/src/planner.ts`, `registerExtensions()` in `apps/api/src/index.ts` |
| web UI      | `apps/web/src/extensions/`               | the `@/cloud` alias in `apps/web/tsconfig.json` |
| tables      | `packages/db/src/schema/workflows.ts` (or a new file) | `packages/db/src/schema/index.ts`  |
| migrations  | `packages/db/drizzle-extensions/`        | applied by `packages/db/src/migrate.ts` after the core's |

## Migrations

- Every fork migration goes in `packages/db/drizzle-extensions/`, with its entry in
  `packages/db/drizzle-extensions/meta/_journal.json`. Never in `packages/db/drizzle/`.
- Reason: drizzle applies a core migration only when its date is after the newest row of
  `drizzle.__drizzle_migrations`. A fork migration in the core folder writes a row that is newer
  than upstream migrations created the same week. After the next merge those upstream migrations
  are skipped without an error, and the api fails on missing columns.
- The extensions folder has its own table, `drizzle.__build_migrations`, so the two never
  compete for a number or a date.
- Write the SQL by hand, or generate it with `bunx drizzle-kit generate --custom` and move the
  file. Each entry's `when` is later than the previous entry's. The tag matches the file name.
- A migration that replaces a core function (`CREATE OR REPLACE FUNCTION`) is undone when a later
  upstream migration replaces the same function. After a merge, search the new upstream
  migrations for the function name, and if one replaces it, add a fork migration that applies the
  fork's version again.
- `migrate.ts` drops a row of `drizzle.__drizzle_migrations` whose date matches no core journal
  entry. It repairs a database that ran a fork migration from the core folder.

## Pro features

The core shows a preview with a link to the Pro page for each Pro feature (`proUrl` in
`apps/web/src/utils/app.ts`). A fork implementation of a Pro feature replaces that preview in the
same place:

- Override the same export of `apps/web/src/ce/index.ts` in `apps/web/src/extensions/index.ts`,
  keeping the section's `slug`, `group` and `resource`. The URL and the side menu entry then open
  the fork's page. Do not add a second route or menu entry next to the preview.
- Search for the feature's `ProFeature` name (`'workflows'`, …) and for its preview component.
  Each place that still links to the Pro page gets the fork's version, or is left out.
- Check the result in a production build (`cd apps/web && bun run build`): the page's own API
  calls are in `.next/static/chunks`, and the preview component is not.

## Merging upstream

1. `git fetch upstream && git merge upstream/main`.
2. Conflicts in `packages/db/drizzle/meta/` mean a fork migration is in the core folder. Take
   upstream's files and move the fork migration to `drizzle-extensions/`.
3. Run `bun run typecheck`: an upstream rename of a helper the fork calls shows here, not as a
   conflict.
