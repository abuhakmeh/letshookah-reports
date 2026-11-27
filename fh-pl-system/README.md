# Food Holding P&L Hub

Shared monthly P&L system for the Food Holding Division (NRTC + Mirak), replacing the
multi-tab `NRTC_Food_Holding_Division_Month_of_*_PL.xlsx` workbook.

Live app: https://claude.ai/artifact/1GipMYQeDEJfiEM7fnRzyi (share it from its Share menu).

## Structure
- `src/engine.js` – chart of accounts (96 lines), divisions, entities and every P&L formula
  (Net sales, COGS, GP, opex, other income, support allocation, NPBT, net business income, EBITDA),
  GP rate/volume bridge and auto remarks. Verified to the dirham against the Oct-26 workbook.
- `src/app.js`, `src/styles.css`, `src/shell.html` – the app (overview, data entry, P&L statement,
  variance analysis, monthly trend, exports, activity).
- `tools/build.js` – inlines `src/` into `dist/fh-pl-hub.html` (the published page).
- `tools/extract_workbook.py` + `tools/build_seed.py` – pull figures out of the legacy workbook into `seed/`.
- `tools/test_engine.js` – checks engine totals against the workbook.

## Data model (artifact database)
- `pl/{scenario}_{YYYY-MM}_{entity}` – `{values: {division: {account: amount}}, status, updatedBy, updatedAt}`
  scenario A/B/E/F (Actual, Budget, Estimation, Forecast); entity NRTC, MIRAK, ELIM (eliminations), FHL (imported consolidated).
- `approvals/{id}` – editors only; an approved sheet is locked.
- `notes/{scn}_{period}_vs_{cmp}` – variance commentary.
- `activity/*` – audit log.

Food Holding = NRTC + MIRAK + ELIM, so consolidated views never need a manual copy.
