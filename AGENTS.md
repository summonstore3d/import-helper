<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep shared pricing master data in `system_state` domains and append audit/history rows separately, because this preserves the current calculation APIs while adding durable multi-user storage.
- Keep the pricing screen seller-first and isolate calculation memory in a technical section, because future seller roles must hide it while managers and administrators retain access.
- Derive sector hourly rates and production cost at calculation time from the editable labor allocation (`src/lib/custos-industriais.ts`), never from stored spreadsheet results, so every edit flows into Custeio ABC (since the gasto total replaced it, production cost no longer enters the price — see `src/lib/AGENTS.md`); machine maintenance is never allocated to sectors — it counts only in the expense percentage from the real DRE account, to avoid double counting.
- Gate tabs by role via `user_roles` + editable `role_permissions` (checked in AppShell with `src/lib/acesso.ts`); first account becomes admin through `ensure_my_role()`, because admins must configure visibility without code changes.
- Derive expense rates from shared monthly data; the legacy `weighted` key now selects the ±2σ filtered mean for compatibility. Refresh on focus/periodically without overwriting pending edits.
- DRE imports await a direct shared-state write and read-back before updating the demonstrative or showing synchronization success; keep the import status separate from generic autosave status.
- Pricing view previews are administrator-only, local presentation state and never change actual roles or permissions; use the shared visibility predicate to preserve seller restrictions.

- Store individual product margins in one `system_state` domain per stable product code (`margin:<code>`), validate manager/admin writes in the database, and use the same lookup across pricing, catalog and dashboard; per-product writes avoid overwriting another product's margin.

- Store discount caps per product code in `system_state` domains (`discount:<code>`), enforce manager/admin cap writes and discount limits in the database, and apply bounded discounts after final price calculation; simulations retain the original price and applied discount.

- Represent logistics MOI as a synthetic excluded expense account split from gross MOI once; DRE import reconstructs the split from original monthly MOI to preserve gross totals and avoid repeated deductions.

- Self sign-up is disabled; only admins create accounts (Níveis de acesso), because shared pricing data is readable by every signed-in user.

- Every base "PBJE EA2" product carries one rubber ring of its DN in the BOM (`src/lib/anel-junta.ts`, enforced by its test); waterproofed variants inherit it through the base product line, so never add it twice. Per-product BOM overrides in the `bom` state domain replace the whole list, so update them alongside `bom.json`.
- Use `src/lib/explosao-bom.ts` as the single nested-BOM traversal: direct rows remain editable while pricing, catalog and audit consume the derived materials, so child edits propagate without overwriting source structures.

- Registering a product touches `produtos.json`, `bom.json`, `mp-totais.json`, `tipo-venda.json` and a `centro-custos.json` roteiro row, plus the stored `costCenters` roteiro and `margin:`/`discount:` domains, because the stored roteiro replaces the static one and a product without a roteiro row cannot be edited or priced.

- Lid BOMs listed in `TAMPAS_PELO_TRACO` derive concrete quantities from name dimensions × mix (`src/lib/traco-tampa.ts`, enforced by its test), and their roteiro `kgPorProduto` is that concrete weight, so change the mix or the list there and regenerate `bom.json`, `mp-totais.json` and both roteiros together.

- Show where each figure comes from with the `fonte` prop of `PageHeader`, `Panel`, `KPI` and `Th` (rendered by `src/components/Fonte.tsx`), and give every new indicator, panel or data column one, because users must trace any number to its source tab or spreadsheet; keep the text free of cost values so it is safe in the seller view.

- The Auditor is a pure rule engine (`src/lib/auditor.ts`, catalog `CRITERIOS`, category groups `GRUPOS`) fed by `src/state/auditor.tsx`, which builds its input from the live shared state so it reruns on every change; its guidelines, approved reference and run log live in `auditor:*` `system_state` domains writable only by manager/admin (database trigger). Add a check as a new `CRITERIOS` entry with a test, never inside a screen, so the report, the toggles and the status stay in sync; the Dashboard's integrity panel and attention KPI read `useAuditor()` too, never a separate check list.

- The Auditor assistant only explains: the browser sends the report text built by `src/lib/auditor-assistente.ts` to `/api/auditor-assistente`, which checks the bearer token and the manager/admin role itself and streams the model answer as NDJSON; never let the model write data or compute the report, so the audit stays deterministic and reproducible.

- Bases/Fontes archives each file (private bucket + `fontes_arquivos`, manager/admin upload, admin delete) then propagates it (parsers in `src/lib/propagar-fontes.ts`, provider writes with read-back); set `propagado_em` (tag "Propagada") only after that, so the tag never claims an update that did not happen.
- Structure propagation keeps system rules over the file: ring and spacer lines stay, `TAMPAS_PELO_TRACO` lids are skipped, armações stay components; new products: `src/lib/AGENTS.md`.
- Read Logística, Salários and Impostos through `basesVivas()` (`src/data/bases-vivas.ts`; domains `logistics`/`salaries`/`taxes`), never from the JSON or module constants, so a propagated base reaches every calculation.
- Group archive categories for display through `BASES_FONTE`, retaining legacy category IDs and paths so existing files remain accessible without database changes.

- The Auditor's manual cycle (`auditarAgora` in `src/state/auditor.tsx`) reloads shared state through `recarregar()` — which skips the reload while local writes are pending, so unsaved edits are never overwritten — then always appends an execution marked `manual`; automatic runs append only when the report signature changes.

- Pricing assumptions (loss, family margin/commission, default rate): rules in `src/lib/AGENTS.md`; price callers spread `premissasProduto()`.
