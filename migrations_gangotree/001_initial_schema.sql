-- Migration 001: Normalized schema for Gangotree Homes AI Sales Assistant
-- Target database: `gangotree_ai` (SEPARATE from legacy `appointfy` database)
-- Charset: utf8mb4 / utf8mb4_unicode_ci (supports English, Hindi, Marathi Devanagari)
-- Idempotent: safe to re-run (CREATE TABLE IF NOT EXISTS)

-- =============================================================================
-- 1. SOURCE PROVENANCE
-- =============================================================================

CREATE TABLE IF NOT EXISTS `sources` (
  `source_id` VARCHAR(64) NOT NULL,
  `source_url` VARCHAR(512) DEFAULT NULL,
  `source_title` VARCHAR(255) NOT NULL,
  `source_type` VARCHAR(64) NOT NULL,
  `snapshot_date` DATE DEFAULT NULL,
  `access_status` VARCHAR(64) DEFAULT NULL,
  `retrieved_on` DATE DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`source_id`),
  KEY `idx_sources_type` (`source_type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- 2. PROJECTS & CATALOGUE (with code-enforced agent policy flags)
-- =============================================================================

CREATE TABLE IF NOT EXISTS `projects` (
  `project_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `alternate_names_json` JSON DEFAULT NULL,
  `category` VARCHAR(64) NOT NULL,
  `published_status` VARCHAR(120) NOT NULL,
  `listed_on_official_website` TINYINT(1) NOT NULL DEFAULT 0,
  `individual_official_page` VARCHAR(512) DEFAULT NULL,
  `description` TEXT DEFAULT NULL,
  `positioning` VARCHAR(255) DEFAULT NULL,
  `target_segment` VARCHAR(160) DEFAULT NULL,
  `images_json` JSON DEFAULT NULL,
  `related_project_ids_json` JSON DEFAULT NULL,
  `conflict_ids_json` JSON DEFAULT NULL,
  `may_mention` TINYINT(1) NOT NULL DEFAULT 0,
  `may_recommend` TINYINT(1) NOT NULL DEFAULT 0,
  `hold_reason` VARCHAR(255) DEFAULT NULL,
  `availability` VARCHAR(40) NOT NULL DEFAULT 'UNKNOWN',
  `verification_status` VARCHAR(40) NOT NULL DEFAULT 'unverified_research',
  `confidence` VARCHAR(20) DEFAULT NULL,
  `source_id` VARCHAR(64) DEFAULT NULL,
  `raw_provenance_json` JSON DEFAULT NULL,
  `extracted_at` DATE DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`project_id`),
  KEY `idx_projects_category` (`category`),
  KEY `idx_projects_policy` (`may_mention`, `may_recommend`),
  KEY `idx_projects_verification` (`verification_status`),
  KEY `idx_projects_source` (`source_id`),
  CONSTRAINT `fk_projects_source` FOREIGN KEY (`source_id`) REFERENCES `sources` (`source_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `project_configurations` (
  `config_id` VARCHAR(80) NOT NULL,
  `project_id` VARCHAR(64) NOT NULL,
  `label` VARCHAR(120) NOT NULL,
  `carpet_area_min_sqft` DECIMAL(10,2) DEFAULT NULL,
  `carpet_area_max_sqft` DECIMAL(10,2) DEFAULT NULL,
  `builtup_area_sqft` DECIMAL(10,2) DEFAULT NULL,
  `saleable_area_sqft` DECIMAL(10,2) DEFAULT NULL,
  `area_note` TEXT DEFAULT NULL,
  `availability` VARCHAR(40) NOT NULL DEFAULT 'UNKNOWN',
  `floor_plan_url` VARCHAR(512) DEFAULT NULL,
  `verification_status` VARCHAR(40) NOT NULL DEFAULT 'unverified_research',
  `confidence` VARCHAR(20) DEFAULT NULL,
  `source_id` VARCHAR(64) DEFAULT NULL,
  `raw_provenance_json` JSON DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`config_id`),
  KEY `idx_configs_project` (`project_id`),
  KEY `idx_configs_label` (`label`),
  CONSTRAINT `fk_configs_project` FOREIGN KEY (`project_id`) REFERENCES `projects` (`project_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_configs_source` FOREIGN KEY (`source_id`) REFERENCES `sources` (`source_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `project_locations` (
  `project_id` VARCHAR(64) NOT NULL,
  `full_address` TEXT DEFAULT NULL,
  `locality` VARCHAR(160) DEFAULT NULL,
  `city` VARCHAR(100) DEFAULT 'Pune',
  `pin_code` VARCHAR(16) DEFAULT NULL,
  `latitude` DECIMAL(10,7) DEFAULT NULL,
  `longitude` DECIMAL(10,7) DEFAULT NULL,
  `maps_link` VARCHAR(768) DEFAULT NULL,
  `maps_link_note` VARCHAR(255) DEFAULT NULL,
  `nearby_json` JSON DEFAULT NULL,
  `distance_basis` VARCHAR(255) DEFAULT NULL,
  `verification_status` VARCHAR(40) NOT NULL DEFAULT 'unverified_research',
  `confidence` VARCHAR(20) DEFAULT NULL,
  `source_id` VARCHAR(64) DEFAULT NULL,
  `raw_provenance_json` JSON DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`project_id`),
  KEY `idx_locations_locality` (`locality`),
  KEY `idx_locations_city` (`city`),
  CONSTRAINT `fk_locations_project` FOREIGN KEY (`project_id`) REFERENCES `projects` (`project_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_locations_source` FOREIGN KEY (`source_id`) REFERENCES `sources` (`source_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `project_legal_details` (
  `project_id` VARCHAR(64) NOT NULL,
  `rera_numbers_json` JSON DEFAULT NULL,
  `rera_number_published_by_developer` TINYINT(1) NOT NULL DEFAULT 0,
  `maharera_verified` TINYINT(1) NOT NULL DEFAULT 0,
  `official_rera_project_name` VARCHAR(255) DEFAULT NULL,
  `registration_status` VARCHAR(100) DEFAULT NULL,
  `registered_promoter` VARCHAR(255) DEFAULT NULL,
  `registered_address` TEXT DEFAULT NULL,
  `registered_completion_date` DATE DEFAULT NULL,
  `published_approvals_json` JSON DEFAULT NULL,
  `third_party_reported_json` JSON DEFAULT NULL,
  `verification_status` VARCHAR(40) NOT NULL DEFAULT 'unverified_research',
  `confidence` VARCHAR(20) DEFAULT NULL,
  `source_id` VARCHAR(64) DEFAULT NULL,
  `raw_provenance_json` JSON DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`project_id`),
  CONSTRAINT `fk_legal_project` FOREIGN KEY (`project_id`) REFERENCES `projects` (`project_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_legal_source` FOREIGN KEY (`source_id`) REFERENCES `sources` (`source_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `project_amenities` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `amenity_key` VARCHAR(191) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `project_id` VARCHAR(64) NOT NULL,
  `amenity` VARCHAR(255) NOT NULL,
  `description` TEXT DEFAULT NULL,
  `placement` VARCHAR(64) NOT NULL DEFAULT 'inside_project',
  `claim_basis` VARCHAR(255) DEFAULT NULL,
  `verification_status` VARCHAR(40) NOT NULL DEFAULT 'unverified_research',
  `source_id` VARCHAR(64) DEFAULT NULL,
  `raw_provenance_json` JSON DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_amenity_key` (`amenity_key`),
  KEY `idx_amenities_project` (`project_id`),
  CONSTRAINT `fk_amenities_project` FOREIGN KEY (`project_id`) REFERENCES `projects` (`project_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_amenities_source` FOREIGN KEY (`source_id`) REFERENCES `sources` (`source_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `project_pricing` (
  `price_id` VARCHAR(96) NOT NULL,
  `project_id` VARCHAR(64) NOT NULL,
  `configuration` VARCHAR(120) DEFAULT NULL,
  `carpet_area_sqft` DECIMAL(10,2) DEFAULT NULL,
  `amount_inr` DECIMAL(15,2) DEFAULT NULL,
  `amount_max_inr` DECIMAL(15,2) DEFAULT NULL,
  `price_type` VARCHAR(40) NOT NULL DEFAULT 'unverified',
  `currency` CHAR(3) NOT NULL DEFAULT 'INR',
  `quote_allowed` TINYINT(1) NOT NULL DEFAULT 0,
  `requires_role` VARCHAR(80) DEFAULT NULL,
  `observed_on` DATE DEFAULT NULL,
  `potentially_outdated` TINYINT(1) DEFAULT NULL,
  `booking_amount` VARCHAR(120) DEFAULT NULL,
  `payment_plan` TEXT DEFAULT NULL,
  `gst` VARCHAR(120) DEFAULT NULL,
  `stamp_duty` VARCHAR(120) DEFAULT NULL,
  `registration_charges` VARCHAR(120) DEFAULT NULL,
  `maintenance` VARCHAR(120) DEFAULT NULL,
  `other_charges` TEXT DEFAULT NULL,
  `offers` TEXT DEFAULT NULL,
  `price_valid_until` DATE DEFAULT NULL,
  `verification_status` VARCHAR(40) NOT NULL DEFAULT 'NOT_FOUND',
  `confidence` VARCHAR(20) DEFAULT NULL,
  `source_id` VARCHAR(64) DEFAULT NULL,
  `raw_provenance_json` JSON DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`price_id`),
  KEY `idx_pricing_project_quote` (`project_id`, `quote_allowed`, `price_valid_until`),
  CONSTRAINT `fk_pricing_project` FOREIGN KEY (`project_id`) REFERENCES `projects` (`project_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_pricing_source` FOREIGN KEY (`source_id`) REFERENCES `sources` (`source_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `inventory_units` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `project_id` VARCHAR(64) NOT NULL,
  `config_id` VARCHAR(80) DEFAULT NULL,
  `unit_code` VARCHAR(64) NOT NULL,
  `floor_number` INT DEFAULT NULL,
  `carpet_area_sqft` DECIMAL(10,2) DEFAULT NULL,
  `availability_status` ENUM('available','hold','booked','sold','unknown') NOT NULL DEFAULT 'unknown',
  `official_price_inr` DECIMAL(15,2) DEFAULT NULL,
  `valid_until` DATETIME DEFAULT NULL,
  `source_system` VARCHAR(64) NOT NULL DEFAULT 'manual',
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_inventory_project_unit` (`project_id`, `unit_code`),
  KEY `idx_inventory_status` (`project_id`, `availability_status`),
  CONSTRAINT `fk_inventory_project` FOREIGN KEY (`project_id`) REFERENCES `projects` (`project_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_inventory_config` FOREIGN KEY (`config_id`) REFERENCES `project_configurations` (`config_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- 3. KNOWLEDGE BASE (company facts, FAQs, specs, updates, documents, missing info)
-- =============================================================================

CREATE TABLE IF NOT EXISTS `knowledge_documents` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `doc_type` VARCHAR(48) NOT NULL,
  `doc_key` VARCHAR(120) NOT NULL,
  `project_id` VARCHAR(64) DEFAULT NULL,
  `title` VARCHAR(255) DEFAULT NULL,
  `content` LONGTEXT DEFAULT NULL,
  `metadata_json` JSON DEFAULT NULL,
  `answerable` TINYINT(1) NOT NULL DEFAULT 1,
  `requires_handoff` TINYINT(1) NOT NULL DEFAULT 0,
  `verification_status` VARCHAR(40) NOT NULL DEFAULT 'unverified_research',
  `confidence` VARCHAR(20) DEFAULT NULL,
  `source_id` VARCHAR(64) DEFAULT NULL,
  `valid_until` DATE DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_knowledge_type_key` (`doc_type`, `doc_key`),
  KEY `idx_knowledge_project` (`project_id`),
  KEY `idx_knowledge_type_answerable` (`doc_type`, `answerable`),
  CONSTRAINT `fk_knowledge_project` FOREIGN KEY (`project_id`) REFERENCES `projects` (`project_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_knowledge_source` FOREIGN KEY (`source_id`) REFERENCES `sources` (`source_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- 4. LEADS & INTERACTIONS
-- =============================================================================

CREATE TABLE IF NOT EXISTS `leads` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(150) DEFAULT NULL,
  `original_name_transcript` VARCHAR(255) DEFAULT NULL,
  `phone` VARCHAR(20) NOT NULL,
  `alternate_phone` VARCHAR(20) DEFAULT NULL,
  `email` VARCHAR(180) DEFAULT NULL,
  `preferred_language` VARCHAR(16) NOT NULL DEFAULT 'en-IN',
  `preferred_project_id` VARCHAR(64) DEFAULT NULL,
  `preferred_locality` VARCHAR(160) DEFAULT NULL,
  `preferred_bhk` VARCHAR(64) DEFAULT NULL,
  `budget_min_inr` DECIMAL(15,2) DEFAULT NULL,
  `budget_max_inr` DECIMAL(15,2) DEFAULT NULL,
  `purchase_purpose` VARCHAR(80) DEFAULT NULL,
  `purchase_timeline` VARCHAR(80) DEFAULT NULL,
  `funding_preference` VARCHAR(80) DEFAULT NULL,
  `preferred_visit_date` DATE DEFAULT NULL,
  `requirements_notes` TEXT DEFAULT NULL,
  `lead_category` ENUM('hot','warm','cold','unqualified') NOT NULL DEFAULT 'unqualified',
  `lead_score` INT NOT NULL DEFAULT 0,
  `scoring_reasons_json` JSON DEFAULT NULL,
  `missing_fields_json` JSON DEFAULT NULL,
  `status` ENUM('new','contacted','qualified','visit_scheduled','visit_completed','negotiation','won','lost','do_not_call') NOT NULL DEFAULT 'new',
  `source_channel` VARCHAR(40) NOT NULL DEFAULT 'voice_inbound',
  `consent_recording` TINYINT(1) DEFAULT NULL,
  `consent_followup` TINYINT(1) DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_leads_phone` (`phone`),
  KEY `idx_leads_category_status` (`lead_category`, `status`),
  KEY `idx_leads_project` (`preferred_project_id`),
  KEY `idx_leads_created` (`created_at`),
  CONSTRAINT `fk_leads_project` FOREIGN KEY (`preferred_project_id`) REFERENCES `projects` (`project_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `lead_interactions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `lead_id` BIGINT UNSIGNED NOT NULL,
  `channel` VARCHAR(40) NOT NULL DEFAULT 'voice',
  `direction` ENUM('inbound','outbound','internal') NOT NULL DEFAULT 'inbound',
  `summary` TEXT DEFAULT NULL,
  `metadata_json` JSON DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_lead_interactions_lead` (`lead_id`, `created_at`),
  CONSTRAINT `fk_lead_interactions_lead` FOREIGN KEY (`lead_id`) REFERENCES `leads` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- 5. SALES REPRESENTATIVES, AVAILABILITY & SITE VISITS (transactional locking)
-- =============================================================================

CREATE TABLE IF NOT EXISTS `sales_representatives` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(150) NOT NULL,
  `phone` VARCHAR(20) DEFAULT NULL,
  `email` VARCHAR(180) DEFAULT NULL,
  `languages_json` JSON DEFAULT NULL,
  `assigned_projects_json` JSON DEFAULT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `is_demo` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_sales_reps_active` (`is_active`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sales_availability` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `sales_rep_id` BIGINT UNSIGNED NOT NULL,
  `project_id` VARCHAR(64) DEFAULT NULL,
  `day_of_week` TINYINT UNSIGNED NOT NULL COMMENT 'ISO: 1=Mon .. 7=Sun',
  `start_time` TIME NOT NULL,
  `end_time` TIME NOT NULL,
  `slot_duration_minutes` TINYINT UNSIGNED NOT NULL DEFAULT 60,
  `effective_from` DATE DEFAULT NULL,
  `effective_to` DATE DEFAULT NULL,
  `is_available` TINYINT(1) NOT NULL DEFAULT 1,
  `is_demo` TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_sales_avail_rep_day` (`sales_rep_id`, `day_of_week`, `is_available`),
  CONSTRAINT `fk_sales_avail_rep` FOREIGN KEY (`sales_rep_id`) REFERENCES `sales_representatives` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_sales_avail_project` FOREIGN KEY (`project_id`) REFERENCES `projects` (`project_id`) ON DELETE SET NULL,
  CONSTRAINT `chk_sales_avail_dow` CHECK (`day_of_week` BETWEEN 1 AND 7),
  CONSTRAINT `chk_sales_avail_time` CHECK (`end_time` > `start_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sales_schedule_overrides` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `sales_rep_id` BIGINT UNSIGNED DEFAULT NULL COMMENT 'NULL = company-wide holiday/closure',
  `override_date` DATE NOT NULL,
  `override_type` ENUM('full_day','specific_slots','custom_hours') NOT NULL,
  `blocked_slots` JSON DEFAULT NULL,
  `start_time` TIME DEFAULT NULL,
  `end_time` TIME DEFAULT NULL,
  `slot_duration_minutes` TINYINT UNSIGNED DEFAULT NULL,
  `reason` VARCHAR(255) DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_sales_override_date` (`override_date`, `sales_rep_id`),
  CONSTRAINT `fk_sales_override_rep` FOREIGN KEY (`sales_rep_id`) REFERENCES `sales_representatives` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `site_visit_locks` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `sales_rep_id` BIGINT UNSIGNED NOT NULL,
  `visit_date` DATE NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_visit_lock_rep_date` (`sales_rep_id`, `visit_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `site_visits` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `visit_code` CHAR(6) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `idempotency_key` VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  `lead_id` BIGINT UNSIGNED NOT NULL,
  `project_id` VARCHAR(64) NOT NULL,
  `sales_rep_id` BIGINT UNSIGNED NOT NULL,
  `start_at` DATETIME NOT NULL,
  `end_at` DATETIME NOT NULL,
  `status` ENUM('scheduled','confirmed','completed','rescheduled','cancelled','no_show') NOT NULL DEFAULT 'scheduled',
  `booking_source` VARCHAR(40) NOT NULL DEFAULT 'voice',
  `contact_phone` VARCHAR(20) DEFAULT NULL,
  `notes` TEXT DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_site_visits_code` (`visit_code`),
  UNIQUE KEY `uq_site_visits_idempotency` (`idempotency_key`),
  KEY `idx_site_visits_rep_start` (`sales_rep_id`, `start_at`, `status`),
  KEY `idx_site_visits_lead` (`lead_id`),
  KEY `idx_site_visits_project` (`project_id`),
  CONSTRAINT `fk_site_visits_lead` FOREIGN KEY (`lead_id`) REFERENCES `leads` (`id`),
  CONSTRAINT `fk_site_visits_project` FOREIGN KEY (`project_id`) REFERENCES `projects` (`project_id`),
  CONSTRAINT `fk_site_visits_rep` FOREIGN KEY (`sales_rep_id`) REFERENCES `sales_representatives` (`id`),
  CONSTRAINT `chk_site_visits_time` CHECK (`end_at` > `start_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `site_visit_cancellations` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `site_visit_id` BIGINT UNSIGNED NOT NULL,
  `lead_id` BIGINT UNSIGNED NOT NULL,
  `visit_code` CHAR(6) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `cancellation_reason` TEXT DEFAULT NULL,
  `cancellation_source` VARCHAR(40) NOT NULL DEFAULT 'voice',
  `cancelled_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_visit_cancel_visit` (`site_visit_id`),
  KEY `idx_visit_cancel_lead` (`lead_id`),
  CONSTRAINT `fk_visit_cancel_visit` FOREIGN KEY (`site_visit_id`) REFERENCES `site_visits` (`id`),
  CONSTRAINT `fk_visit_cancel_lead` FOREIGN KEY (`lead_id`) REFERENCES `leads` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `site_visit_reschedule_history` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `site_visit_id` BIGINT UNSIGNED NOT NULL,
  `lead_id` BIGINT UNSIGNED NOT NULL,
  `visit_code` CHAR(6) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `previous_sales_rep_id` BIGINT UNSIGNED NOT NULL,
  `new_sales_rep_id` BIGINT UNSIGNED NOT NULL,
  `previous_start_at` DATETIME NOT NULL,
  `previous_end_at` DATETIME NOT NULL,
  `new_start_at` DATETIME NOT NULL,
  `new_end_at` DATETIME NOT NULL,
  `reschedule_source` VARCHAR(40) NOT NULL DEFAULT 'voice',
  `rescheduled_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_visit_resched_visit` (`site_visit_id`),
  CONSTRAINT `fk_visit_resched_visit` FOREIGN KEY (`site_visit_id`) REFERENCES `site_visits` (`id`),
  CONSTRAINT `fk_visit_resched_lead` FOREIGN KEY (`lead_id`) REFERENCES `leads` (`id`),
  CONSTRAINT `fk_visit_resched_prev_rep` FOREIGN KEY (`previous_sales_rep_id`) REFERENCES `sales_representatives` (`id`),
  CONSTRAINT `fk_visit_resched_new_rep` FOREIGN KEY (`new_sales_rep_id`) REFERENCES `sales_representatives` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- 6. CALLS, CONVERSATIONS & HUMAN HANDOFFS
-- =============================================================================

CREATE TABLE IF NOT EXISTS `calls` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `provider_call_id` VARCHAR(100) NOT NULL,
  `provider_name` VARCHAR(40) NOT NULL DEFAULT 'modular_ws',
  `caller_phone` VARCHAR(20) NOT NULL,
  `lead_id` BIGINT UNSIGNED DEFAULT NULL,
  `direction` ENUM('inbound','outbound') NOT NULL DEFAULT 'inbound',
  `call_status` ENUM('active','completed','failed','dropped','transferred') NOT NULL DEFAULT 'active',
  `preferred_language` VARCHAR(16) DEFAULT 'en-IN',
  `started_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `ended_at` DATETIME DEFAULT NULL,
  `duration_seconds` INT UNSIGNED DEFAULT NULL,
  `expires_at` DATETIME DEFAULT NULL,
  `summary` TEXT DEFAULT NULL,
  `metadata_json` JSON DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_calls_provider_id` (`provider_call_id`),
  KEY `idx_calls_phone` (`caller_phone`),
  KEY `idx_calls_lead` (`lead_id`),
  CONSTRAINT `fk_calls_lead` FOREIGN KEY (`lead_id`) REFERENCES `leads` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `conversations` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `call_id` BIGINT UNSIGNED DEFAULT NULL,
  `lead_id` BIGINT UNSIGNED DEFAULT NULL,
  `channel` VARCHAR(40) NOT NULL DEFAULT 'voice',
  `language_code` VARCHAR(16) NOT NULL DEFAULT 'en-IN',
  `state` VARCHAR(64) DEFAULT NULL,
  `draft_json` JSON DEFAULT NULL,
  `started_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `ended_at` DATETIME DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_conversations_call` (`call_id`),
  KEY `idx_conversations_lead` (`lead_id`),
  CONSTRAINT `fk_conversations_call` FOREIGN KEY (`call_id`) REFERENCES `calls` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_conversations_lead` FOREIGN KEY (`lead_id`) REFERENCES `leads` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `conversation_messages` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `conversation_id` BIGINT UNSIGNED NOT NULL,
  `role` ENUM('user','assistant','system','tool') NOT NULL,
  `content` TEXT NOT NULL,
  `language_code` VARCHAR(16) DEFAULT NULL,
  `tool_name` VARCHAR(80) DEFAULT NULL,
  `tool_payload_json` JSON DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_conv_messages_conv` (`conversation_id`, `id`),
  CONSTRAINT `fk_conv_messages_conv` FOREIGN KEY (`conversation_id`) REFERENCES `conversations` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `callback_requests` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `lead_id` BIGINT UNSIGNED DEFAULT NULL,
  `call_id` BIGINT UNSIGNED DEFAULT NULL,
  `project_id` VARCHAR(64) DEFAULT NULL,
  `customer_name` VARCHAR(150) DEFAULT NULL,
  `phone` VARCHAR(20) NOT NULL,
  `preferred_language` VARCHAR(16) DEFAULT 'en-IN',
  `reason` TEXT NOT NULL,
  `handoff_rule_id` VARCHAR(40) DEFAULT NULL,
  `priority` ENUM('urgent','high','normal','low') NOT NULL DEFAULT 'normal',
  `assigned_rep_id` BIGINT UNSIGNED DEFAULT NULL,
  `status` ENUM('pending','in_progress','completed','cancelled') NOT NULL DEFAULT 'pending',
  `preferred_callback_time` VARCHAR(120) DEFAULT NULL,
  `resolution_notes` TEXT DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_callbacks_status_priority` (`status`, `priority`),
  KEY `idx_callbacks_lead` (`lead_id`),
  CONSTRAINT `fk_callbacks_lead` FOREIGN KEY (`lead_id`) REFERENCES `leads` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_callbacks_call` FOREIGN KEY (`call_id`) REFERENCES `calls` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_callbacks_project` FOREIGN KEY (`project_id`) REFERENCES `projects` (`project_id`) ON DELETE SET NULL,
  CONSTRAINT `fk_callbacks_rep` FOREIGN KEY (`assigned_rep_id`) REFERENCES `sales_representatives` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- 7. NOTIFICATIONS (transactional outbox), AUDIT LOGS & DASHBOARD USERS
-- =============================================================================

CREATE TABLE IF NOT EXISTS `notifications` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `site_visit_id` BIGINT UNSIGNED DEFAULT NULL,
  `lead_id` BIGINT UNSIGNED DEFAULT NULL,
  `notification_type` VARCHAR(48) NOT NULL,
  `recipient_phone` VARCHAR(20) NOT NULL,
  `reference_code` VARCHAR(32) DEFAULT NULL,
  `message_body` TEXT NOT NULL,
  `template_id` VARCHAR(100) DEFAULT NULL,
  `idempotency_key` VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `provider` VARCHAR(50) DEFAULT NULL,
  `provider_message_id` VARCHAR(150) DEFAULT NULL,
  `delivery_status` ENUM('pending','processing','submitted','delivered','failed') NOT NULL DEFAULT 'pending',
  `attempt_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `next_retry_at` DATETIME DEFAULT NULL,
  `last_error` TEXT DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `sent_at` DATETIME DEFAULT NULL,
  `delivered_at` DATETIME DEFAULT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_notifications_idem` (`idempotency_key`),
  KEY `idx_notifications_status_retry` (`delivery_status`, `next_retry_at`),
  KEY `idx_notifications_visit` (`site_visit_id`),
  CONSTRAINT `fk_notifications_visit` FOREIGN KEY (`site_visit_id`) REFERENCES `site_visits` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_notifications_lead` FOREIGN KEY (`lead_id`) REFERENCES `leads` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `audit_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `actor_type` ENUM('system','ai_tool','user','webhook') NOT NULL DEFAULT 'system',
  `actor_id` VARCHAR(100) DEFAULT NULL,
  `action` VARCHAR(100) NOT NULL,
  `entity_type` VARCHAR(64) DEFAULT NULL,
  `entity_id` VARCHAR(100) DEFAULT NULL,
  `details_json` JSON DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_audit_action_created` (`action`, `created_at`),
  KEY `idx_audit_entity` (`entity_type`, `entity_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `users` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(150) NOT NULL,
  `email` VARCHAR(180) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` ENUM('admin','sales_manager','sales_rep','viewer') NOT NULL DEFAULT 'sales_rep',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
