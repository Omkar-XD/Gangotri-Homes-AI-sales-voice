"use strict";

require("dotenv").config();

const crypto = require("crypto");
const mysql = require("mysql2/promise");
const { loadKnowledgeBundle } = require("../src/services/knowledgeLoader.service");

function toDateOnly(val) {
  if (!val) return null;
  const s = String(val).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

function makeAmenityKey(projectId, amenity, placement) {
  return crypto
    .createHash("sha1")
    .update(`${projectId}|${amenity}|${placement}`)
    .digest("hex");
}

async function main() {
  const dbName = String(process.env.DB_NAME || "").trim();
  if (!dbName) {
    throw new Error("DB_NAME is not set. Set DB_NAME=gangotree_ai in .env before seeding.");
  }
  if (dbName.toLowerCase() === "appointfy") {
    throw new Error("SAFETY BLOCK: Refusing to seed Gangotree data into legacy 'appointfy' database.");
  }

  const bundle = loadKnowledgeBundle();
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: dbName,
    charset: "utf8mb4",
    allowPublicKeyRetrieval: true,
  });

  try {
    await conn.beginTransaction();

    // 1. Sources
    for (const s of bundle.sources) {
      await conn.execute(
        `INSERT INTO sources (source_id, source_url, source_title, source_type, snapshot_date, access_status, retrieved_on)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           source_url = VALUES(source_url),
           source_title = VALUES(source_title),
           source_type = VALUES(source_type),
           snapshot_date = VALUES(snapshot_date),
           access_status = VALUES(access_status),
           retrieved_on = VALUES(retrieved_on)`,
        [
          s.source_id,
          s.source_url || null,
          s.source_title || s.source_id,
          s.source_type || "unknown",
          toDateOnly(s.snapshot_date),
          s.access || null,
          toDateOnly(s.retrieved_on),
        ]
      );
    }

    // 2. Projects
    for (const p of bundle.projects) {
      await conn.execute(
        `INSERT INTO projects (
           project_id, name, alternate_names_json, category, published_status,
           listed_on_official_website, individual_official_page, description, positioning,
           target_segment, images_json, related_project_ids_json, conflict_ids_json,
           may_mention, may_recommend, hold_reason, availability,
           verification_status, confidence, source_id, raw_provenance_json, extracted_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           name = VALUES(name),
           alternate_names_json = VALUES(alternate_names_json),
           category = VALUES(category),
           published_status = VALUES(published_status),
           listed_on_official_website = VALUES(listed_on_official_website),
           individual_official_page = VALUES(individual_official_page),
           conflict_ids_json = VALUES(conflict_ids_json),
           may_mention = VALUES(may_mention),
           may_recommend = VALUES(may_recommend),
           hold_reason = VALUES(hold_reason),
           availability = VALUES(availability),
           verification_status = VALUES(verification_status),
           confidence = VALUES(confidence),
           source_id = VALUES(source_id),
           raw_provenance_json = VALUES(raw_provenance_json),
           extracted_at = VALUES(extracted_at)`,
        [
          p.project_id,
          p.name,
          JSON.stringify(p.alternate_names || []),
          p.category,
          p.published_status,
          p.listed_on_official_website ? 1 : 0,
          p.individual_official_page || null,
          p.description || null,
          p.positioning || null,
          p.target_segment || null,
          JSON.stringify(p.images || []),
          JSON.stringify(p.related_project_ids || []),
          JSON.stringify(p.conflict_ids || []),
          p.agent_policy?.may_mention ? 1 : 0,
          p.agent_policy?.may_recommend ? 1 : 0,
          p.agent_policy?.hold_reason || null,
          p.availability || "UNKNOWN",
          p.provenance?.verification_status || "UNVERIFIED",
          p.provenance?.confidence || null,
          p.provenance?.source_id || null,
          JSON.stringify(p.provenance || {}),
          toDateOnly(p.provenance?.extracted_at),
        ]
      );
    }

    // 3. Configurations
    for (const c of bundle.configurations) {
      await conn.execute(
        `INSERT INTO project_configurations (
           config_id, project_id, label, carpet_area_min_sqft, carpet_area_max_sqft,
           builtup_area_sqft, saleable_area_sqft, area_note, availability, floor_plan_url,
           verification_status, confidence, source_id, raw_provenance_json
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           label = VALUES(label),
           carpet_area_min_sqft = VALUES(carpet_area_min_sqft),
           carpet_area_max_sqft = VALUES(carpet_area_max_sqft),
           area_note = VALUES(area_note),
           availability = VALUES(availability),
           verification_status = VALUES(verification_status),
           source_id = VALUES(source_id),
           raw_provenance_json = VALUES(raw_provenance_json)`,
        [
          c.config_id,
          c.project_id,
          c.label,
          c.carpet_area_min_sqft ?? null,
          c.carpet_area_max_sqft ?? null,
          c.builtup_area_sqft ?? null,
          c.saleable_area_sqft ?? null,
          c.area_note || null,
          c.availability || "UNKNOWN",
          c.floor_plan_url || null,
          c.provenance?.verification_status || "UNVERIFIED",
          c.provenance?.confidence || null,
          c.provenance?.source_id || null,
          JSON.stringify(c.provenance || {}),
        ]
      );
    }

    // 4. Locations
    for (const l of bundle.locations) {
      await conn.execute(
        `INSERT INTO project_locations (
           project_id, full_address, locality, city, pin_code, latitude, longitude,
           maps_link, maps_link_note, nearby_json, distance_basis,
           verification_status, confidence, source_id, raw_provenance_json
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           full_address = VALUES(full_address),
           locality = VALUES(locality),
           city = VALUES(city),
           pin_code = VALUES(pin_code),
           maps_link = VALUES(maps_link),
           maps_link_note = VALUES(maps_link_note),
           nearby_json = VALUES(nearby_json),
           distance_basis = VALUES(distance_basis),
           verification_status = VALUES(verification_status),
           source_id = VALUES(source_id),
           raw_provenance_json = VALUES(raw_provenance_json)`,
        [
          l.project_id,
          l.full_address || null,
          l.locality || null,
          l.city || "Pune",
          l.pin_code || null,
          l.latitude ?? null,
          l.longitude ?? null,
          l.maps_link || null,
          l.maps_link_note || null,
          JSON.stringify(l.nearby || []),
          l.distance_basis || null,
          l.provenance?.verification_status || "UNVERIFIED",
          l.provenance?.confidence || null,
          l.provenance?.source_id || null,
          JSON.stringify(l.provenance || {}),
        ]
      );
    }

    // 5. Legal Details
    for (const lg of bundle.legal) {
      await conn.execute(
        `INSERT INTO project_legal_details (
           project_id, rera_numbers_json, rera_number_published_by_developer, maharera_verified,
           official_rera_project_name, registration_status, registered_promoter, registered_address,
           registered_completion_date, published_approvals_json, third_party_reported_json,
           verification_status, confidence, source_id, raw_provenance_json
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           rera_numbers_json = VALUES(rera_numbers_json),
           rera_number_published_by_developer = VALUES(rera_number_published_by_developer),
           maharera_verified = VALUES(maharera_verified),
           registered_completion_date = VALUES(registered_completion_date),
           published_approvals_json = VALUES(published_approvals_json),
           third_party_reported_json = VALUES(third_party_reported_json),
           verification_status = VALUES(verification_status),
           source_id = VALUES(source_id),
           raw_provenance_json = VALUES(raw_provenance_json)`,
        [
          lg.project_id,
          JSON.stringify(lg.rera_numbers || []),
          lg.rera_number_published_by_developer ? 1 : 0,
          lg.maharera_verified ? 1 : 0,
          lg.official_rera_project_name || null,
          lg.registration_status || null,
          lg.registered_promoter || null,
          lg.registered_address || null,
          toDateOnly(lg.registered_completion_date),
          JSON.stringify(lg.published_approvals || []),
          JSON.stringify(lg.third_party_reported || []),
          lg.provenance?.verification_status || "UNVERIFIED",
          lg.provenance?.confidence || null,
          lg.provenance?.source_id || null,
          JSON.stringify(lg.provenance || {}),
        ]
      );
    }

    // 6. Amenities
    for (const a of bundle.amenities) {
      const key = makeAmenityKey(a.project_id, a.amenity, a.placement || "inside_project");
      await conn.execute(
        `INSERT INTO project_amenities (
           amenity_key, project_id, amenity, description, placement, claim_basis,
           verification_status, source_id, raw_provenance_json
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           description = VALUES(description),
           claim_basis = VALUES(claim_basis),
           verification_status = VALUES(verification_status),
           source_id = VALUES(source_id)`,
        [
          key,
          a.project_id,
          a.amenity,
          a.description || null,
          a.placement || "inside_project",
          a.claim_basis || null,
          a.provenance?.verification_status || "UNVERIFIED",
          a.provenance?.source_id || null,
          JSON.stringify(a.provenance || {}),
        ]
      );
    }

    // 7. Pricing (quote_allowed preserved strictly from source — 0/53 true initially)
    for (const pr of bundle.pricing) {
      await conn.execute(
        `INSERT INTO project_pricing (
           price_id, project_id, configuration, carpet_area_sqft, amount_inr, amount_max_inr,
           price_type, currency, quote_allowed, requires_role, observed_on, potentially_outdated,
           booking_amount, payment_plan, gst, stamp_duty, registration_charges, maintenance,
           other_charges, offers, price_valid_until, verification_status, confidence, source_id,
           raw_provenance_json
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           amount_inr = VALUES(amount_inr),
           amount_max_inr = VALUES(amount_max_inr),
           quote_allowed = VALUES(quote_allowed),
           price_valid_until = VALUES(price_valid_until),
           verification_status = VALUES(verification_status),
           source_id = VALUES(source_id),
           raw_provenance_json = VALUES(raw_provenance_json)`,
        [
          pr.price_id,
          pr.project_id,
          pr.configuration || null,
          pr.carpet_area_sqft ?? null,
          pr.amount_inr ?? null,
          pr.amount_max_inr ?? null,
          pr.price_type || "unverified",
          pr.currency || "INR",
          pr.quote_allowed ? 1 : 0,
          pr.requires || null,
          toDateOnly(pr.observed_on),
          pr.potentially_outdated === null || pr.potentially_outdated === undefined ? null : pr.potentially_outdated ? 1 : 0,
          pr.booking_amount || null,
          pr.payment_plan || null,
          pr.gst || null,
          pr.stamp_duty || null,
          pr.registration || null,
          pr.maintenance || null,
          pr.other_charges || null,
          pr.offers || null,
          toDateOnly(pr.price_valid_until),
          pr.provenance?.verification_status || "NOT_FOUND",
          pr.provenance?.confidence || null,
          pr.provenance?.source_id || null,
          JSON.stringify(pr.provenance || {}),
        ]
      );
    }

    // 8. Knowledge documents (company facts, FAQs, missing info, docs)
    const upsertDoc = (doc) =>
      conn.execute(
        `INSERT INTO knowledge_documents (
           doc_type, doc_key, project_id, title, content, metadata_json,
           answerable, requires_handoff, verification_status, confidence, source_id, valid_until
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           title = VALUES(title),
           content = VALUES(content),
           metadata_json = VALUES(metadata_json),
           answerable = VALUES(answerable),
           requires_handoff = VALUES(requires_handoff),
           verification_status = VALUES(verification_status),
           source_id = VALUES(source_id),
           valid_until = VALUES(valid_until)`,
        [
          doc.doc_type,
          doc.doc_key,
          doc.project_id || null,
          doc.title || null,
          doc.content || null,
          JSON.stringify(doc.metadata || {}),
          doc.answerable ? 1 : 0,
          doc.requires_handoff ? 1 : 0,
          doc.verification_status || "UNVERIFIED",
          doc.confidence || null,
          doc.source_id || null,
          toDateOnly(doc.valid_until),
        ]
      );

    for (const c of bundle.companyFacts) {
      await upsertDoc({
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
      await upsertDoc({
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

    for (const m of bundle.missingInfo) {
      await upsertDoc({
        doc_type: "missing_info",
        doc_key: m.id || m.item_id || m.topic || crypto.randomUUID(),
        title: m.missing || m.title || m.topic || "Missing item",
        content: m.why || m.reason || "",
        metadata: m,
        answerable: false,
        requires_handoff: true,
        verification_status: "missing",
      });
    }

    await conn.commit();
    console.log(
      JSON.stringify({
        event: "gangotree_db_seeded",
        database: dbName,
        sources: bundle.sources.length,
        projects: bundle.projects.length,
        configurations: bundle.configurations.length,
        locations: bundle.locations.length,
        legal: bundle.legal.length,
        amenities: bundle.amenities.length,
        pricing: bundle.pricing.length,
        companyFacts: bundle.companyFacts.length,
        faqs: bundle.faqs.length,
        missingInfo: bundle.missingInfo.length,
      })
    );
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error("Seed failed:", err.message);
  process.exit(1);
});
