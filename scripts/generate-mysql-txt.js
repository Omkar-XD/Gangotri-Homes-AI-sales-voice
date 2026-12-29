"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { loadKnowledgeBundle } = require("../src/services/knowledgeLoader.service");

function toDateOnly(val) {
  if (!val) return null;
  const s = String(val).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

function sqlVal(val) {
  if (val === null || val === undefined) return "NULL";
  if (typeof val === "boolean") return val ? "1" : "0";
  if (typeof val === "number") return Number.isFinite(val) ? String(val) : "NULL";
  const str = String(val)
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/\r/g, "\\r")
    .replace(/\n/g, "\\n");
  return `'${str}'`;
}

function sqlJson(val) {
  return sqlVal(JSON.stringify(val ?? null));
}

function makeAmenityKey(projectId, amenity, placement) {
  return crypto
    .createHash("sha1")
    .update(`${projectId}|${amenity}|${placement}`)
    .digest("hex");
}

function generateMysqlTxt() {
  const bundle = loadKnowledgeBundle();
  const schemaPath = path.resolve(__dirname, "..", "migrations_gangotree", "001_initial_schema.sql");
  const schemaSql = fs.readFileSync(schemaPath, "utf8");

  const lines = [];
  lines.push("-- =============================================================================");
  lines.push("-- GANGOTREE HOMES AI SALES ASSISTANT — COMPLETE LOCAL MySQL 8 SETUP & SEED");
  lines.push(`-- Generated on: ${new Date().toISOString()}`);
  lines.push("-- Source: information/gangotree-sales-knowledge-base.zip");
  lines.push("-- Safe to re-run (uses CREATE IF NOT EXISTS + ON DUPLICATE KEY UPDATE).");
  lines.push("-- Does NOT touch or modify the legacy `appointfy` database.");
  lines.push("-- =============================================================================");
  lines.push("");
  lines.push("CREATE DATABASE IF NOT EXISTS `gangotree_ai`");
  lines.push("  CHARACTER SET utf8mb4");
  lines.push("  COLLATE utf8mb4_unicode_ci;");
  lines.push("");
  lines.push("USE `gangotree_ai`;");
  lines.push("");
  lines.push("SET NAMES utf8mb4;");
  lines.push("SET FOREIGN_KEY_CHECKS = 0;");
  lines.push("");
  lines.push(schemaSql.trim());
  lines.push("");
  lines.push("-- =============================================================================");
  lines.push(`-- 1. SOURCES (${bundle.sources.length} records)`);
  lines.push("-- =============================================================================");
  for (const s of bundle.sources) {
    lines.push(
      `INSERT INTO \`sources\` (\`source_id\`, \`source_url\`, \`source_title\`, \`source_type\`, \`snapshot_date\`, \`access_status\`, \`retrieved_on\`) VALUES (${[
        sqlVal(s.source_id),
        sqlVal(s.source_url || null),
        sqlVal(s.source_title || s.source_id),
        sqlVal(s.source_type || "unknown"),
        sqlVal(toDateOnly(s.snapshot_date)),
        sqlVal(s.access || null),
        sqlVal(toDateOnly(s.retrieved_on)),
      ].join(", ")}) ON DUPLICATE KEY UPDATE \`source_url\`=VALUES(\`source_url\`), \`source_title\`=VALUES(\`source_title\`), \`source_type\`=VALUES(\`source_type\`), \`snapshot_date\`=VALUES(\`snapshot_date\`), \`access_status\`=VALUES(\`access_status\`), \`retrieved_on\`=VALUES(\`retrieved_on\`);`
    );
  }

  lines.push("");
  lines.push("-- =============================================================================");
  lines.push(`-- 2. PROJECTS (${bundle.projects.length} records: 28 official, 6 portal-only, 15 recommendable)`);
  lines.push("-- =============================================================================");
  for (const p of bundle.projects) {
    lines.push(
      `INSERT INTO \`projects\` (\`project_id\`, \`name\`, \`alternate_names_json\`, \`category\`, \`published_status\`, \`listed_on_official_website\`, \`individual_official_page\`, \`description\`, \`positioning\`, \`target_segment\`, \`images_json\`, \`related_project_ids_json\`, \`conflict_ids_json\`, \`may_mention\`, \`may_recommend\`, \`hold_reason\`, \`availability\`, \`verification_status\`, \`confidence\`, \`source_id\`, \`raw_provenance_json\`, \`extracted_at\`) VALUES (${[
        sqlVal(p.project_id),
        sqlVal(p.name),
        sqlJson(p.alternate_names || []),
        sqlVal(p.category),
        sqlVal(p.published_status),
        sqlVal(Boolean(p.listed_on_official_website)),
        sqlVal(p.individual_official_page || null),
        sqlVal(p.description || null),
        sqlVal(p.positioning || null),
        sqlVal(p.target_segment || null),
        sqlJson(p.images || []),
        sqlJson(p.related_project_ids || []),
        sqlJson(p.conflict_ids || []),
        sqlVal(Boolean(p.agent_policy?.may_mention)),
        sqlVal(Boolean(p.agent_policy?.may_recommend)),
        sqlVal(p.agent_policy?.hold_reason || null),
        sqlVal(p.availability || "UNKNOWN"),
        sqlVal(p.provenance?.verification_status || "UNVERIFIED"),
        sqlVal(p.provenance?.confidence || null),
        sqlVal(p.provenance?.source_id || null),
        sqlJson(p.provenance || {}),
        sqlVal(toDateOnly(p.provenance?.extracted_at)),
      ].join(", ")}) ON DUPLICATE KEY UPDATE \`name\`=VALUES(\`name\`), \`category\`=VALUES(\`category\`), \`published_status\`=VALUES(\`published_status\`), \`may_mention\`=VALUES(\`may_mention\`), \`may_recommend\`=VALUES(\`may_recommend\`), \`hold_reason\`=VALUES(\`hold_reason\`), \`conflict_ids_json\`=VALUES(\`conflict_ids_json\`), \`availability\`=VALUES(\`availability\`), \`verification_status\`=VALUES(\`verification_status\`);`
    );
  }

  lines.push("");
  lines.push("-- =============================================================================");
  lines.push(`-- 3. PROJECT CONFIGURATIONS (${bundle.configurations.length} records)`);
  lines.push("-- =============================================================================");
  for (const c of bundle.configurations) {
    lines.push(
      `INSERT INTO \`project_configurations\` (\`config_id\`, \`project_id\`, \`label\`, \`carpet_area_min_sqft\`, \`carpet_area_max_sqft\`, \`builtup_area_sqft\`, \`saleable_area_sqft\`, \`area_note\`, \`availability\`, \`floor_plan_url\`, \`verification_status\`, \`confidence\`, \`source_id\`, \`raw_provenance_json\`) VALUES (${[
        sqlVal(c.config_id),
        sqlVal(c.project_id),
        sqlVal(c.label),
        sqlVal(c.carpet_area_min_sqft ?? null),
        sqlVal(c.carpet_area_max_sqft ?? null),
        sqlVal(c.builtup_area_sqft ?? null),
        sqlVal(c.saleable_area_sqft ?? null),
        sqlVal(c.area_note || null),
        sqlVal(c.availability || "UNKNOWN"),
        sqlVal(c.floor_plan_url || null),
        sqlVal(c.provenance?.verification_status || "UNVERIFIED"),
        sqlVal(c.provenance?.confidence || null),
        sqlVal(c.provenance?.source_id || null),
        sqlJson(c.provenance || {}),
      ].join(", ")}) ON DUPLICATE KEY UPDATE \`label\`=VALUES(\`label\`), \`carpet_area_min_sqft\`=VALUES(\`carpet_area_min_sqft\`), \`carpet_area_max_sqft\`=VALUES(\`carpet_area_max_sqft\`), \`area_note\`=VALUES(\`area_note\`), \`availability\`=VALUES(\`availability\`), \`verification_status\`=VALUES(\`verification_status\`);`
    );
  }

  lines.push("");
  lines.push("-- =============================================================================");
  lines.push(`-- 4. PROJECT LOCATIONS (${bundle.locations.length} records)`);
  lines.push("-- =============================================================================");
  for (const l of bundle.locations) {
    lines.push(
      `INSERT INTO \`project_locations\` (\`project_id\`, \`full_address\`, \`locality\`, \`city\`, \`pin_code\`, \`latitude\`, \`longitude\`, \`maps_link\`, \`maps_link_note\`, \`nearby_json\`, \`distance_basis\`, \`verification_status\`, \`confidence\`, \`source_id\`, \`raw_provenance_json\`) VALUES (${[
        sqlVal(l.project_id),
        sqlVal(l.full_address || null),
        sqlVal(l.locality || null),
        sqlVal(l.city || "Pune"),
        sqlVal(l.pin_code || null),
        sqlVal(l.latitude ?? null),
        sqlVal(l.longitude ?? null),
        sqlVal(l.maps_link || null),
        sqlVal(l.maps_link_note || null),
        sqlJson(l.nearby || []),
        sqlVal(l.distance_basis || null),
        sqlVal(l.provenance?.verification_status || "UNVERIFIED"),
        sqlVal(l.provenance?.confidence || null),
        sqlVal(l.provenance?.source_id || null),
        sqlJson(l.provenance || {}),
      ].join(", ")}) ON DUPLICATE KEY UPDATE \`full_address\`=VALUES(\`full_address\`), \`locality\`=VALUES(\`locality\`), \`maps_link\`=VALUES(\`maps_link\`), \`nearby_json\`=VALUES(\`nearby_json\`), \`verification_status\`=VALUES(\`verification_status\`);`
    );
  }

  lines.push("");
  lines.push("-- =============================================================================");
  lines.push(`-- 5. PROJECT LEGAL DETAILS (${bundle.legal.length} records — maharera_verified=0 on all)`);
  lines.push("-- =============================================================================");
  for (const lg of bundle.legal) {
    lines.push(
      `INSERT INTO \`project_legal_details\` (\`project_id\`, \`rera_numbers_json\`, \`rera_number_published_by_developer\`, \`maharera_verified\`, \`official_rera_project_name\`, \`registration_status\`, \`registered_promoter\`, \`registered_address\`, \`registered_completion_date\`, \`published_approvals_json\`, \`third_party_reported_json\`, \`verification_status\`, \`confidence\`, \`source_id\`, \`raw_provenance_json\`) VALUES (${[
        sqlVal(lg.project_id),
        sqlJson(lg.rera_numbers || []),
        sqlVal(Boolean(lg.rera_number_published_by_developer)),
        sqlVal(Boolean(lg.maharera_verified)),
        sqlVal(lg.official_rera_project_name || null),
        sqlVal(lg.registration_status || null),
        sqlVal(lg.registered_promoter || null),
        sqlVal(lg.registered_address || null),
        sqlVal(toDateOnly(lg.registered_completion_date)),
        sqlJson(lg.published_approvals || []),
        sqlJson(lg.third_party_reported || []),
        sqlVal(lg.provenance?.verification_status || "UNVERIFIED"),
        sqlVal(lg.provenance?.confidence || null),
        sqlVal(lg.provenance?.source_id || null),
        sqlJson(lg.provenance || {}),
      ].join(", ")}) ON DUPLICATE KEY UPDATE \`rera_numbers_json\`=VALUES(\`rera_numbers_json\`), \`maharera_verified\`=VALUES(\`maharera_verified\`), \`registered_completion_date\`=VALUES(\`registered_completion_date\`), \`third_party_reported_json\`=VALUES(\`third_party_reported_json\`), \`verification_status\`=VALUES(\`verification_status\`);`
    );
  }

  lines.push("");
  lines.push("-- =============================================================================");
  lines.push(`-- 6. PROJECT AMENITIES (${bundle.amenities.length} records)`);
  lines.push("-- =============================================================================");
  for (const a of bundle.amenities) {
    const key = makeAmenityKey(a.project_id, a.amenity, a.placement || "inside_project");
    lines.push(
      `INSERT INTO \`project_amenities\` (\`amenity_key\`, \`project_id\`, \`amenity\`, \`description\`, \`placement\`, \`claim_basis\`, \`verification_status\`, \`source_id\`, \`raw_provenance_json\`) VALUES (${[
        sqlVal(key),
        sqlVal(a.project_id),
        sqlVal(a.amenity),
        sqlVal(a.description || null),
        sqlVal(a.placement || "inside_project"),
        sqlVal(a.claim_basis || null),
        sqlVal(a.provenance?.verification_status || "UNVERIFIED"),
        sqlVal(a.provenance?.source_id || null),
        sqlJson(a.provenance || {}),
      ].join(", ")}) ON DUPLICATE KEY UPDATE \`description\`=VALUES(\`description\`), \`claim_basis\`=VALUES(\`claim_basis\`), \`verification_status\`=VALUES(\`verification_status\`);`
    );
  }

  lines.push("");
  lines.push("-- =============================================================================");
  lines.push(`-- 7. PROJECT PRICING (${bundle.pricing.length} records — quote_allowed=0 on all)`);
  lines.push("-- =============================================================================");
  for (const pr of bundle.pricing) {
    lines.push(
      `INSERT INTO \`project_pricing\` (\`price_id\`, \`project_id\`, \`configuration\`, \`carpet_area_sqft\`, \`amount_inr\`, \`amount_max_inr\`, \`price_type\`, \`currency\`, \`quote_allowed\`, \`requires_role\`, \`observed_on\`, \`potentially_outdated\`, \`booking_amount\`, \`payment_plan\`, \`gst\`, \`stamp_duty\`, \`registration_charges\`, \`maintenance\`, \`other_charges\`, \`offers\`, \`price_valid_until\`, \`verification_status\`, \`confidence\`, \`source_id\`, \`raw_provenance_json\`) VALUES (${[
        sqlVal(pr.price_id),
        sqlVal(pr.project_id),
        sqlVal(pr.configuration || null),
        sqlVal(pr.carpet_area_sqft ?? null),
        sqlVal(pr.amount_inr ?? null),
        sqlVal(pr.amount_max_inr ?? null),
        sqlVal(pr.price_type || "unverified"),
        sqlVal(pr.currency || "INR"),
        sqlVal(Boolean(pr.quote_allowed)),
        sqlVal(pr.requires || null),
        sqlVal(toDateOnly(pr.observed_on)),
        pr.potentially_outdated === null || pr.potentially_outdated === undefined ? "NULL" : sqlVal(Boolean(pr.potentially_outdated)),
        sqlVal(pr.booking_amount || null),
        sqlVal(pr.payment_plan || null),
        sqlVal(pr.gst || null),
        sqlVal(pr.stamp_duty || null),
        sqlVal(pr.registration || null),
        sqlVal(pr.maintenance || null),
        sqlVal(pr.other_charges || null),
        sqlVal(pr.offers || null),
        sqlVal(toDateOnly(pr.price_valid_until)),
        sqlVal(pr.provenance?.verification_status || "NOT_FOUND"),
        sqlVal(pr.provenance?.confidence || null),
        sqlVal(pr.provenance?.source_id || null),
        sqlJson(pr.provenance || {}),
      ].join(", ")}) ON DUPLICATE KEY UPDATE \`amount_inr\`=VALUES(\`amount_inr\`), \`amount_max_inr\`=VALUES(\`amount_max_inr\`), \`quote_allowed\`=VALUES(\`quote_allowed\`), \`price_valid_until\`=VALUES(\`price_valid_until\`), \`verification_status\`=VALUES(\`verification_status\`);`
    );
  }

  lines.push("");
  lines.push("-- =============================================================================");
  lines.push("-- 8. KNOWLEDGE DOCUMENTS (company facts, FAQs, specs, updates, comparisons, docs, missing info)");
  lines.push("-- =============================================================================");

  const pushDoc = (doc) => {
    lines.push(
      `INSERT INTO \`knowledge_documents\` (\`doc_type\`, \`doc_key\`, \`project_id\`, \`title\`, \`content\`, \`metadata_json\`, \`answerable\`, \`requires_handoff\`, \`verification_status\`, \`confidence\`, \`source_id\`, \`valid_until\`) VALUES (${[
        sqlVal(doc.doc_type),
        sqlVal(doc.doc_key),
        sqlVal(doc.project_id || null),
        sqlVal(doc.title ? String(doc.title).slice(0, 255) : null),
        sqlVal(doc.content || null),
        sqlJson(doc.metadata || {}),
        sqlVal(Boolean(doc.answerable)),
        sqlVal(Boolean(doc.requires_handoff)),
        sqlVal(doc.verification_status || "UNVERIFIED"),
        sqlVal(doc.confidence || null),
        sqlVal(doc.source_id || null),
        sqlVal(toDateOnly(doc.valid_until)),
      ].join(", ")}) ON DUPLICATE KEY UPDATE \`title\`=VALUES(\`title\`), \`content\`=VALUES(\`content\`), \`metadata_json\`=VALUES(\`metadata_json\`), \`answerable\`=VALUES(\`answerable\`), \`requires_handoff\`=VALUES(\`requires_handoff\`), \`verification_status\`=VALUES(\`verification_status\`), \`valid_until\`=VALUES(\`valid_until\`);`
    );
  };

  for (const c of bundle.companyFacts) {
    pushDoc({
      doc_type: "company_fact",
      doc_key: c.field,
      title: c.field,
      content: typeof c.value === "string" ? c.value : JSON.stringify(c.value),
      metadata: { value: c.value },
      answerable: true,
      requires_handoff: false,
      verification_status: c.provenance?.verification_status || "UNVERIFIED",
      confidence: c.provenance?.confidence || null,
      source_id: c.provenance?.source_id || null,
    });
  }

  for (const f of bundle.faqs) {
    pushDoc({
      doc_type: "faq",
      doc_key: f.faq_id,
      project_id: f.project_id || null,
      title: f.question,
      content: f.answer || "",
      metadata: { intent: f.intent },
      answerable: Boolean(f.answerable),
      requires_handoff: Boolean(f.handoff),
      verification_status: f.provenance?.verification_status || "UNVERIFIED",
      confidence: f.provenance?.confidence || null,
      source_id: f.provenance?.source_id || null,
    });
  }

  for (const s of bundle.specifications) {
    pushDoc({
      doc_type: "specification",
      doc_key: `SPEC-${s.project_id}`,
      project_id: s.project_id,
      title: `Specifications: ${s.project_id}`,
      content: JSON.stringify(s),
      metadata: s,
      answerable: true,
      requires_handoff: false,
      verification_status: s.provenance?.verification_status || "UNVERIFIED",
      confidence: s.provenance?.confidence || null,
      source_id: s.provenance?.source_id || null,
    });
  }

  for (const u of bundle.constructionUpdates) {
    pushDoc({
      doc_type: "construction_update",
      doc_key: `UPD-${u.project_id}`,
      project_id: u.project_id,
      title: `Construction Update: ${u.project_id}`,
      content: JSON.stringify(u),
      metadata: u,
      answerable: true,
      requires_handoff: false,
      verification_status: u.provenance?.verification_status || "UNVERIFIED",
      confidence: u.provenance?.confidence || null,
      source_id: u.provenance?.source_id || null,
    });
  }

  for (const cmp of bundle.comparisons) {
    const key = cmp.project_id || crypto.createHash("sha1").update(JSON.stringify(cmp)).digest("hex").slice(0, 16);
    pushDoc({
      doc_type: "comparison",
      doc_key: `CMP-${key}`,
      project_id: cmp.project_id || null,
      title: `Comparison: ${cmp.name || key}`,
      content: JSON.stringify(cmp),
      metadata: cmp,
      answerable: true,
      requires_handoff: false,
      verification_status: cmp.provenance?.verification_status || "UNVERIFIED",
      confidence: cmp.provenance?.confidence || null,
      source_id: cmp.provenance?.source_id || null,
    });
  }

  for (let i = 0; i < bundle.documents.length; i++) {
    const d = bundle.documents[i];
    pushDoc({
      doc_type: "document",
      doc_key: d.doc_id || d.document_id || `DOC-${i + 1}`,
      project_id: d.project_id || null,
      title: d.title || d.label || `Document ${i + 1}`,
      content: d.url || JSON.stringify(d),
      metadata: d,
      answerable: false,
      requires_handoff: true,
      verification_status: d.provenance?.verification_status || "NOT_FOUND",
      confidence: d.provenance?.confidence || null,
      source_id: d.provenance?.source_id || null,
    });
  }

  for (let i = 0; i < bundle.missingInfo.length; i++) {
    const m = bundle.missingInfo[i];
    pushDoc({
      doc_type: "missing_info",
      doc_key: m.id || m.item_id || `M${String(i + 1).padStart(2, "0")}`,
      title: m.missing || m.title || m.topic || `Missing Item ${i + 1}`,
      content: m.why || m.reason || "",
      metadata: m,
      answerable: false,
      requires_handoff: true,
      verification_status: "missing",
    });
  }

  lines.push("");
  lines.push("SET FOREIGN_KEY_CHECKS = 1;");
  lines.push("");
  lines.push("-- =============================================================================");
  lines.push("-- 9. VERIFICATION QUERIES");
  lines.push("-- =============================================================================");
  lines.push("SELECT 'sources' AS tbl, COUNT(*) AS cnt FROM `sources`");
  lines.push("UNION ALL SELECT 'projects', COUNT(*) FROM `projects`");
  lines.push("UNION ALL SELECT 'project_configurations', COUNT(*) FROM `project_configurations`");
  lines.push("UNION ALL SELECT 'project_locations', COUNT(*) FROM `project_locations`");
  lines.push("UNION ALL SELECT 'project_legal_details', COUNT(*) FROM `project_legal_details`");
  lines.push("UNION ALL SELECT 'project_amenities', COUNT(*) FROM `project_amenities`");
  lines.push("UNION ALL SELECT 'project_pricing', COUNT(*) FROM `project_pricing`");
  lines.push("UNION ALL SELECT 'knowledge_documents', COUNT(*) FROM `knowledge_documents`;");
  lines.push("");
  lines.push("SELECT `doc_type`, COUNT(*) AS cnt FROM `knowledge_documents` GROUP BY `doc_type` ORDER BY `doc_type`;");
  lines.push("SELECT `may_mention`, `may_recommend`, COUNT(*) AS projects FROM `projects` GROUP BY `may_mention`, `may_recommend`;");
  lines.push("SELECT `quote_allowed`, `verification_status`, COUNT(*) AS pricing_rows FROM `project_pricing` GROUP BY `quote_allowed`, `verification_status`;");
  lines.push("");

  const outPath = path.resolve(__dirname, "..", "mysql.txt");
  fs.writeFileSync(outPath, lines.join("\n"), "utf8");
  console.log(`Generated ${outPath} (${lines.length} lines, ${fs.statSync(outPath).size} bytes)`);
}

generateMysqlTxt();
