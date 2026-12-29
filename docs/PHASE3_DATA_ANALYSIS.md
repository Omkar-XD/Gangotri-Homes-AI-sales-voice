# PHASE3_DATA_ANALYSIS.md — Gangotree Homes Knowledge Base Analysis

**Source Archive:** `information/gangotree-sales-knowledge-base.zip`  
**Extracted To:** `data/gangotree_kb/gangotree-sales-knowledge-base/`  
**Research Date:** `2026-12-28`

---

## 1. Extracted Dataset Inventory (Exact Counts)

| File | Records | Purpose |
|---|---|---|
| `source_registry.json` | 46 | Source provenance registry |
| `projects.json` | 34 | 28 official website (`may_mention=true`), 6 portal-only (`may_mention=false`) |
| `project_configurations.json` | 45 | BHK / unit configurations and official carpet area ranges |
| `project_pricing.json` | 53 | 28 official `NOT_FOUND`, 25 portal `UNVERIFIED`, **0 `quote_allowed=true`** |
| `project_locations.json` | 34 | Addresses, localities, pin codes, nearby transit/landmarks |
| `project_legal_details.json` | 34 | Published RERA numbers, `maharera_verified=false` on all rows |
| `project_amenities.json` | 169 | Published developer amenities (marketing basis) |
| `project_faqs.json` | 135 | 82 `answerable=true`, 53 `handoff=true` |
| `project_specifications.json` | 34 | Technical specifications |
| `project_construction_updates.json` | 34 | Construction update records |
| `project_comparison.json` | 16 | Side-by-side comparison summaries |
| `project_documents.json` | 4 | Brochure links found (0 PDFs retrieved) |
| `company.json` | 26 | Company facts with provenance |
| `missing_information.json` | 20 | Prioritized gaps (`M01–M20`, 9 `CRITICAL`) |
| `buyer_personas.json` | 8 | Sales persona hypotheses |
| `human_handoff_rules.json` | 10 | Mandatory escalation triggers |
| `lead_qualification_fields.json` | 36 | Field definitions across 3 qualification stages |
| `lead_scoring_rules.json` | 8 dimensions | Scoring rubric + 3 bands + 4 overrides |
| `objection_handling.json` | 9 | Safe objection-handling guidelines |
| `sales_conversation_flows.json` | 7 | Sales conversation flow configs |
| `site_visit_requirements.json` | config | Published hours, required capture fields, statuses |

---

## 2. Critical Policy Gates Enforced in Code

1. **Project Visibility (`projects.json`):**
   - `34` total projects: `28` `may_mention=true`, `6` portal-only (`may_mention=false`, must NEVER be pitched or mentioned).
   - `15` `may_recommend=true`: **Ganeshdeep** (`hold_reason: category conflict`, C03), **Siddharth** (`hold_reason: status conflict`, C04), the 11 other completed projects, and all 6 portal-only projects have `may_recommend=false`.
2. **Pricing Enforcement (`project_pricing.json`):**
   - **0 out of 53** pricing rows have `quote_allowed=true`.
   - `getVerifiedPricing()` strips every row where `quote_allowed !== true` OR `price_valid_until` is expired. Caller receives an honest refusal + callback/sales-team handoff offer.
3. **MahaRERA Honesty (`project_legal_details.json`):**
   - Developer-published RERA numbers are preserved, **never** labeled "MahaRERA verified" (`maharera_verified: false`).
4. **Inventory Honesty:**
   - `inventory_units` starts empty. Unknown availability returns `status: "UNKNOWN"` — never converted into available units.
5. **No Silent Fabrication:**
   - Missing prices, possession dates, discounts, and brochures remain explicit gaps (`M01–M20`).

---

## 3. Critical Open Conflicts Requiring Gangotree Confirmation

- **C01 (CRITICAL):** Manisha Park completion date (portal shows `2026-12-31`; developer publishes none).
- **C02 (CRITICAL):** Pushpalata possession date (`2026-12-30` on Houssed; no official date or RERA).
- **C03 (CRITICAL):** Ganeshdeep category (website: commercial; portal: mostly residential).
- **C04 (CRITICAL):** Siddharth status (website: completed; portal: under construction from Rs 1.70 Cr).
- **C05–C09 (HIGH):** Status/area/phase discrepancies on Prajakta, Laxmi Krupa, Premanand, Manisha Park, Dashabhuja.
