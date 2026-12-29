# SARVAM_MANAGED_AGENT_TOOLS.md — Sarvam Dashboard API Tool Configuration

Exact configuration for connecting the **Gangotree Homes Receptionist** (Sarvam Managed Voice Agent) to your Node.js + MySQL (`gangotree_ai`) backend.

Replace `<YOUR_HTTPS_DOMAIN>` with your deployed HTTPS URL (or temporary HTTPS tunnel URL during local testing).  
Replace `<SARVAM_TOOL_API_KEY>` with the value set in `.env` (generate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).

---

## Global Authentication (Same for All 6 Tools)

- **Authentication Type:** Bearer Token
- **Header:** `Authorization: Bearer <SARVAM_TOOL_API_KEY>`
- **Content-Type (for POST tools):** `application/json`
- **Never** expose `ADMIN_API_KEY`, `DB_PASSWORD`, or `SARVAM_API_KEY` to Sarvam tool configs.

---

## Tool A — `search_approved_projects`

1. **Tool name:** `search_approved_projects`
2. **Description for AI agent:** Search approved Gangotree Homes projects that are permitted to be discussed with customers. Pass `intent: "recommend"` (default) when giving recommendations — proactively recommend at most 2 projects. Pass `intent: "list_all"` ONLY when the caller explicitly asks for a complete list of projects, and enumerate only the projects returned. Never proactively mention Manisha Park or Pushpalata. Never proactively recommend Ganeshdeep or Siddharth. Do not invent projects not returned by this tool.
3. **HTTP method:** `GET`
4. **HTTPS endpoint:** `https://<YOUR_HTTPS_DOMAIN>/api/sarvam/tools/projects`
5. **Auth:** Bearer Token (`SARVAM_TOOL_API_KEY`)
6. **Headers:** `Authorization: Bearer <SARVAM_TOOL_API_KEY>`
7. **JSON request schema (query params):**
   ```json
   {
     "type": "object",
     "properties": {
       "locality": { "type": "string", "description": "Preferred Pune locality, e.g. Kothrud, Erandwane, Wakdewadi" },
       "config": { "type": "string", "description": "Preferred configuration, e.g. 2 BHK, 3 BHK, 4 BHK" },
       "category": { "type": "string", "enum": ["residential", "commercial", "countryside"] },
       "query": { "type": "string", "description": "Optional search keyword" },
       "intent": { "type": "string", "enum": ["recommend", "list_all"], "description": "Use 'recommend' (max 2 returned) for suggestions; 'list_all' only when caller asks for a complete project list." }
     },
     "additionalProperties": false
   }
   ```
8. **Required / Optional:** None required (all optional filters).
9. **Example request:** `GET /api/sarvam/tools/projects?locality=Erandwane&config=3%20BHK`
10. **Example success response (`200`):**
    ```json
    {
      "success": true,
      "count": 1,
      "projects": [
        {
          "project_id": "GH-NAVRAHUL",
          "name": "Nav Rahul",
          "category": "residential",
          "locality": "Erandwane (Prabhat Road)",
          "configurations": ["3 BHK", "4 BHK"],
          "published_status": "newly_launched",
          "availability": "UNKNOWN",
          "official_pricing_available": false
        }
      ],
      "note": "Official pricing and live unit availability must be confirmed by the sales team."
    }
    ```
11. **Example error response (`401`):**
    ```json
    { "success": false, "code": "UNAUTHORIZED", "message": "Unauthorized: invalid Bearer token." }
    ```
12. **When to invoke:** When a caller asks about available properties, localities, or BHK options. Do not invoke for unrelated chit-chat.

---

## Tool B — `get_project_details`

1. **Tool name:** `get_project_details`
2. **Description for AI agent:** Retrieve approved details for a specific Gangotree Homes project including configurations, carpet area notes, location, amenities, and whether official pricing or live inventory is available. Never quote unverified prices or claim MahaRERA verification if `maharera_verified` is false.
3. **HTTP method:** `GET`
4. **HTTPS endpoint:** `https://<YOUR_HTTPS_DOMAIN>/api/sarvam/tools/projects/{projectId}`
5. **Auth:** Bearer Token (`SARVAM_TOOL_API_KEY`)
6. **Headers:** `Authorization: Bearer <SARVAM_TOOL_API_KEY>`
7. **JSON request schema (path param):**
   ```json
   {
     "type": "object",
     "properties": {
       "projectId": { "type": "string", "description": "Approved project ID such as GH-NAVRAHUL, GH-PREET, GH-DASHABHUJA" }
     },
     "required": ["projectId"],
     "additionalProperties": false
   }
   ```
8. **Required:** `projectId`.
9. **Example request:** `GET /api/sarvam/tools/projects/GH-NAVRAHUL`
10. **Example success response (`200`):**
    ```json
    {
      "success": true,
      "project": {
        "project_id": "GH-NAVRAHUL",
        "name": "Nav Rahul",
        "category": "residential",
        "published_status": "newly_launched",
        "may_recommend_proactively": true,
        "status_confirmation_required": false,
        "configurations": [{ "label": "3 BHK", "carpet_area_min_sqft": null, "carpet_area_max_sqft": null, "area_note": "Official range 1454-1690 sq.ft RERA carpet; per-BHK split from portal only" }],
        "rera": { "published_rera_numbers": ["PR1260002600558"], "maharera_verified": false, "possession_date": null },
        "pricing": { "quotable": false, "message": "Official approved pricing is not available. Offer a sales callback." },
        "inventory": { "status": "UNKNOWN", "available_units": null, "message": "Live unit inventory must be confirmed by the sales team." }
      }
    }
    ```
11. **Example error response (`404`):**
    ```json
    { "success": false, "code": "PROJECT_NOT_FOUND", "message": "This project is not available in the approved catalogue." }
    ```
12. **When to invoke:** When a caller asks specifically about a named project returned by `search_approved_projects` or asks about its carpet area, location, amenities, RERA number, pricing, or availability.

---

## Tool C — `create_sales_lead`

1. **Tool name:** `create_sales_lead`
2. **Description for AI agent:** Save or update a genuine customer property enquiry for the Gangotree Homes sales team. ONLY invoke after the customer voluntarily shares their phone number and explicitly consents to sales follow-up (`consent_followup: true`). Never collect Aadhaar, PAN, OTP, card, or bank details. Never tell the caller the enquiry is saved until this tool returns `success: true`.
3. **HTTP method:** `POST`
4. **HTTPS endpoint:** `https://<YOUR_HTTPS_DOMAIN>/api/sarvam/tools/leads`
5. **Auth:** Bearer Token (`SARVAM_TOOL_API_KEY`)
6. **Headers:** `Authorization: Bearer <SARVAM_TOOL_API_KEY>`, `Content-Type: application/json`
7. **JSON request schema:**
   ```json
   {
     "type": "object",
     "properties": {
       "name": { "type": "string" },
       "phone": { "type": "string", "description": "Indian mobile number" },
       "property_category": { "type": "string", "enum": ["residential", "commercial", "countryside"] },
       "preferred_locality": { "type": "string" },
       "preferred_project_id": { "type": "string" },
       "preferred_bhk": { "type": "string" },
       "budget_max_inr": { "type": "number" },
       "purchase_timeline": { "type": "string" },
       "possession_need": { "type": "string", "enum": ["ready_to_move", "under_construction", "flexible"] },
       "preferred_callback_time": { "type": "string" },
       "preferred_language": { "type": "string", "enum": ["en-IN", "hi-IN", "mr-IN"] },
       "consent_followup": { "type": "boolean" },
       "call_reference": { "type": "string" },
       "notes": { "type": "string" }
     },
     "required": ["phone", "consent_followup"],
     "additionalProperties": false
   }
   ```
8. **Required:** `phone`, `consent_followup`. All others optional.
9. **Example request:**
   ```json
   {
     "name": "Amit Deshmukh",
     "phone": "9876543210",
     "property_category": "residential",
     "preferred_locality": "Erandwane",
     "preferred_project_id": "GH-NAVRAHUL",
     "preferred_bhk": "3 BHK",
     "preferred_language": "en-IN",
     "consent_followup": true
   }
   ```
10. **Example success response (`201`):**
    ```json
    {
      "success": true,
      "created": true,
      "leadId": 12,
      "status": "created",
      "message": "Your enquiry has been saved for the Gangotree Homes sales team."
    }
    ```
11. **Example error response (`400`):**
    ```json
    { "success": false, "code": "CONSENT_REQUIRED", "message": "Explicit customer consent for sales follow-up is required before saving a lead." }
    ```
12. **When to invoke:** Once during or at the end of a genuine enquiry after collecting at least the phone number and explicit consent.

---

## Tool D — `create_callback_request`

1. **Tool name:** `create_callback_request`
2. **Description for AI agent:** Record an explicitly requested callback from a Gangotree Homes sales representative (for example, when the customer asks for official pricing, live unit availability, discounts, or legal/RERA documents). If the caller's name is unknown, politely ask for their name first; collect phone number if missing; obtain explicit follow-up consent (`consent_followup: true`); map `customer_name` and `phone` accurately. If the caller declines to provide their name, omit `customer_name` — never invent one. Do not promise a specific callback time.
3. **HTTP method:** `POST`
4. **HTTPS endpoint:** `https://<YOUR_HTTPS_DOMAIN>/api/sarvam/tools/callbacks`
5. **Auth:** Bearer Token (`SARVAM_TOOL_API_KEY`)
6. **Headers:** `Authorization: Bearer <SARVAM_TOOL_API_KEY>`, `Content-Type: application/json`
7. **JSON request schema:**
   ```json
   {
     "type": "object",
     "properties": {
       "idempotency_key": { "type": "string" },
       "call_reference": { "type": "string" },
       "customer_name": { "type": "string" },
       "phone": { "type": "string" },
       "project_id": { "type": "string" },
       "preferred_language": { "type": "string", "enum": ["en-IN", "hi-IN", "mr-IN"] },
       "reason": { "type": "string" },
       "preferred_callback_time": { "type": "string" },
       "priority": { "type": "string", "enum": ["urgent", "high", "normal", "low"] },
       "consent_followup": { "type": "boolean" }
     },
     "required": ["phone", "reason", "consent_followup"],
     "additionalProperties": false
   }
   ```
8. **Required:** `phone`, `reason`, `consent_followup`.
9. **Example request:**
   ```json
   {
     "customer_name": "Amit Deshmukh",
     "phone": "9876543210",
     "project_id": "GH-NAVRAHUL",
     "reason": "Customer requested official price sheet for 3 BHK",
     "priority": "high",
     "consent_followup": true
   }
   ```
10. **Example success response (`201`):**
    ```json
    {
      "success": true,
      "callbackId": 4,
      "status": "pending",
      "idempotentReplay": false,
      "message": "Your callback request has been recorded. A Gangotree Homes sales representative will reach out as soon as available. Specific callback timing is not confirmed yet."
    }
    ```
11. **Example error response (`403`):**
    ```json
    { "success": false, "code": "LEAD_OPTED_OUT", "message": "This customer has opted out of sales follow-up callbacks." }
    ```
12. **When to invoke:** When a customer asks for information the agent cannot confirm (official price, inventory, legal certificate, discount) or explicitly requests a human callback.

---

## Tool E — `check_site_visit_slots`

1. **Tool name:** `check_site_visit_slots`
2. **Description for AI agent:** Check genuinely available site-visit time slots for a specific date (and optional project). ALWAYS invoke this tool before offering appointments in English, Hindi, **and Marathi** — never substitute a callback automatically without checking slots first. Never invent time slots. If no slots are returned, inform the caller honestly and offer a callback request instead.
3. **HTTP method:** `GET`
4. **HTTPS endpoint:** `https://<YOUR_HTTPS_DOMAIN>/api/sarvam/tools/site-visits/slots`
5. **Auth:** Bearer Token (`SARVAM_TOOL_API_KEY`)
6. **Headers:** `Authorization: Bearer <SARVAM_TOOL_API_KEY>`
7. **JSON request schema (query params):**
   ```json
   {
     "type": "object",
     "properties": {
       "date": { "type": "string", "description": "Date in YYYY-MM-DD format" },
       "projectId": { "type": "string" },
       "salesRepId": { "type": "integer" }
     },
     "required": ["date"],
     "additionalProperties": false
   }
   ```
8. **Required:** `date`.
9. **Example request:** `GET /api/sarvam/tools/site-visits/slots?date=2027-02-15&projectId=GH-NAVRAHUL`
10. **Example response when unconfigured (`200`):**
    ```json
    {
      "success": true,
      "date": "2027-02-15",
      "projectId": "GH-NAVRAHUL",
      "available": false,
      "reason": "NO_AVAILABILITY_CONFIGURED",
      "slots": [],
      "message": "No site-visit slots are configured or available for this date."
    }
    ```
11. **Example error response (`400`):**
    ```json
    { "success": false, "code": "VALIDATION_ERROR", "message": "Request validation failed" }
    ```
12. **When to invoke:** Before offering or booking any site-visit date/time.

---

## Tool F — `book_site_visit`

1. **Tool name:** `book_site_visit`
2. **Description for AI agent:** Book a confirmed site visit ONLY after checking `check_site_visit_slots` and receiving explicit confirmation of the exact slot (`customer_confirmed_slot: true`) and consent (`consent_followup: true`). If the tool fails, clearly tell the caller the visit was NOT confirmed.
3. **HTTP method:** `POST`
4. **HTTPS endpoint:** `https://<YOUR_HTTPS_DOMAIN>/api/sarvam/tools/site-visits`
5. **Auth:** Bearer Token (`SARVAM_TOOL_API_KEY`)
6. **Headers:** `Authorization: Bearer <SARVAM_TOOL_API_KEY>`, `Content-Type: application/json`
7. **JSON request schema:**
   ```json
   {
     "type": "object",
     "properties": {
       "phone": { "type": "string" },
       "customer_name": { "type": "string" },
       "project_id": { "type": "string" },
       "sales_rep_id": { "type": "integer" },
       "date": { "type": "string", "description": "YYYY-MM-DD" },
       "start_time": { "type": "string", "description": "HH:mm" },
       "consent_followup": { "type": "boolean" },
       "customer_confirmed_slot": { "type": "boolean" },
       "idempotency_key": { "type": "string" },
       "call_reference": { "type": "string" },
       "notes": { "type": "string" }
     },
     "required": ["phone", "project_id", "sales_rep_id", "date", "start_time", "consent_followup", "customer_confirmed_slot"],
     "additionalProperties": false
   }
   ```
8. **Required:** `phone`, `project_id`, `sales_rep_id`, `date`, `start_time`, `consent_followup`, `customer_confirmed_slot`.
9. **Example request:**
   ```json
   {
     "phone": "9876543210",
     "customer_name": "Amit Deshmukh",
     "project_id": "GH-NAVRAHUL",
     "sales_rep_id": 1,
     "date": "2027-02-15",
     "start_time": "11:00",
     "consent_followup": true,
     "customer_confirmed_slot": true
   }
   ```
10. **Example success response (`201`):**
    ```json
    {
      "success": true,
      "idempotentReplay": false,
      "bookingReference": "A7K2M9",
      "status": "scheduled",
      "projectId": "GH-NAVRAHUL",
      "startAt": "2027-02-15 11:00:00",
      "endAt": "2027-02-15 12:00:00",
      "message": "Site visit confirmed with reference A7K2M9."
    }
    ```
11. **Example error response (`409`):**
    ```json
    { "success": false, "code": "SLOT_CONFLICT", "message": "This sales representative already has a site visit booked in the requested slot" }
    ```
12. **When to invoke:** ONLY after `check_site_visit_slots` returns an open slot and the customer explicitly agrees to that exact slot.

---

## Agent Behaviour Guardrails (Paste into Sarvam Dashboard System Prompt)

- **Language consistency (Marathi lock):** Always reply in the language the caller is actually using (`en-IN`, `hi-IN`, or `mr-IN`). Do **not** default to Hindi when the caller consistently speaks Marathi.
- **Marathi site visits:** Follow the exact same booking workflow as English/Hindi — call `check_site_visit_slots` **before** offering any appointment or falling back to a callback.
- **Project discovery vs recommendations:** For recommendations, pass `intent: "recommend"` and proactively recommend at most **2** projects. Only when asked for a complete list, pass `intent: "list_all"` and enumerate only returned approved projects. Never proactively mention Manisha Park or Pushpalata; never proactively recommend Ganeshdeep or Siddharth.
- **Callback customer name:** Ask politely for the caller's name if unknown, collect phone if missing, obtain explicit consent (`consent_followup: true`), and populate `customer_name` and `phone`. If the caller declines to give their name, omit `customer_name` — never invent a name.
- **Abusive callers:** Stay calm and professional. Give **one** polite warning if abusive behaviour continues. If it continues after the warning, politely end the call. **Never** claim a phone number has been removed from a contact/DNC list unless a verified opt-out operation succeeded.
- **Silence handling:** Do not end the call immediately after the greeting. Wait a reasonable interval (6–8 seconds), give **one** gentle check-in (`"Hello, are you still there? How may I help you?"` or Hindi/Marathi equivalent), and only politely close the call if there is still no response after another interval (8–10 seconds).
- **Write-tool payload integrity:**
  - `create_sales_lead`: `phone` (required), `consent_followup` (required `true`), `name`, `preferred_project_id`, `preferred_locality`, `preferred_bhk`, `property_category`, `preferred_language`, `preferred_callback_time`.
  - `create_callback_request`: `phone` (required), `reason` (required), `consent_followup` (required `true`), `customer_name`, `project_id`, `preferred_language`, `priority`, `preferred_callback_time`.
  - `book_site_visit`: `phone`, `project_id`, `sales_rep_id`, `date`, `start_time`, `consent_followup` (`true`), `customer_confirmed_slot` (`true`) (all required), `customer_name`, `notes`.
  - Never omit collected values, never fabricate missing fields, and never claim persistence succeeded unless the backend returns `success: true`.

---

## Local Testing & HTTPS Exposure

1. Generate a dedicated Bearer token:
   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
2. Add it to `.env` as `SARVAM_TOOL_API_KEY=<token>`.
3. Start the backend:
   ```powershell
   npm start
   ```
4. Expose **only** the Node.js HTTP port (`5000`) over HTTPS — **never** expose MySQL (`3306`):
   - Development tunnel (example): `cloudflared tunnel --url http://localhost:5000` or `ngrok http 5000`
   - Production: deploy Node.js behind Nginx/Caddy/Cloudflare with valid TLS (`https://api.yourdomain.com`) and `DB_SSL=true`.
5. Test with curl:
   ```powershell
   curl -H "Authorization: Bearer <SARVAM_TOOL_API_KEY>" "http://127.0.0.1:5000/api/sarvam/tools/projects?locality=Erandwane"
   ```
