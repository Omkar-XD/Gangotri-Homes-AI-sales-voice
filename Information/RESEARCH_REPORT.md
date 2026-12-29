# Gangotree Homes: sales knowledge base research
Research date: 2026-12-28

## Executive summary
1. **Projects:** 34 unique records: 28 on the official website (16 current or countryside, 12 completed) and 6 seen only on property portals.
2. **Official project pages:** 16 exist. 15 were fetched; Nav Rahul was read only through search excerpts (redirect loop). The 12 completed city projects have no page of their own.
3. **Documents:** 4 brochure links found, 0 retrieved.
4. **Verified:** only what the developer publishes (names, localities, configurations, some areas, amenities, RERA numbers as printed). **Nothing was verified on MahaRERA.**
5. **Missing:** official prices, inventory, possession dates, visit slots, several areas, floor plans.
6. **Needed from Gangotree:** see MISSING_INFORMATION.md, CRITICAL rows first.
7. **Ready for backend integration?** For schema design and a demo: yes. For live customer calls: **no**.

## Act on these first
- **Manisha Park and Pushpalata** show third-party dates of 30-31 Dec 2026. MahaRERA's August 2026 four-month extension may apply, but that was not checked for either project.
- **Ganeshdeep** is commercial on the website and mostly residential on a portal.
- **Siddharth** is "completed" on the website and "under construction" on a portal.

## Company
Gangotree Homes (earlier Gangotree Greenbuild), Pune. Says it has built since 2000. Claims 800+ families and about 2.4 million sq.ft. Member of CREDAI and MBVA. Suhrud is stated to be IGBC Platinum. Trade media reports an IGBC Green Champion Award (Nov 2026). Office: 802-804, Siddharth Towers-1, Kothrud 411038, 020-29994312.

## Current and countryside catalogue
|Project|Type|Locality|Config|Area sq.ft|RERA (as published)|Open conflicts|
|---|---|---|---|---|---|---|
|Nav Rahul|residential|Erandwane (Prabhat Road)|3 BHK, 4 BHK|1454-1690 carpet|PR1260002600558|-|
|Preet|residential|Wakdewadi, Shivajinagar|2 BHK, 3 BHK|769-1144 carpet|PR1260002502943|-|
|Dashabhuja|residential|Kothrud (Rambaug Colony)|1.5 BHK, 2 BHK, 3 BHK|629-1125 carpet|P52100052817|C09|
|Premanand|residential|Navi Peth / Sadashiv Peth|2 BHK, 3 BHK|759-1326 carpet|P52100055780|C07|
|Prajakta|residential|Karvenagar|2.5 BHK, 3 BHK|-|P52100046043|C05|
|Manisha Park|residential|Kothrud (Dahanukar Colony)|1 RK, 1 BHK, 2 BHK|349-827 carpet|P52100053735|C01, C08|
|Pushpalata|residential|Kothrud (Dahanukar Colony)|1 BHK, 2 BHK, 3 BHK|-|-|C02|
|Vidurkrupa|residential|Kothrud|2 BHK, 3 BHK|-|PR1260002500335|-|
|Laxmi Krupa|residential|Kothrud (Paramhansnagar)|2 BHK, 3 BHK|724-914 carpet|P52100045252|C06|
|Ganeshdeep|commercial|Kothrud (Mayur Colony)|Retail, Office|-|-|C03|
|Laxmi Krupa Commercial|commercial|Kothrud (Paramhansnagar)|Retail, Office|-|P52100045252|-|
|Casuarina Villaments|countryside|Kurunji, Bhor|1 BHK studio|-|P52100010452, P52100080636|C14|
|Casuarina Premium Villas|countryside|Kurunji, Bhor|1 BHK villa|-|P52100010452, P52100080636|-|
|Casuarina Country Homes|countryside|Kurunji, Bhor|2 BHK|-|P52100010452, P52100080636|-|
|Casuarina Forest Villas|countryside|Kurunji, Bhor|3 BHK|-|P52100010452, P52100080636|-|
|Bougainvilla Bhatghar Backwater|countryside|Pasure, Bhor|1 BHK villa, 3 BHK villa|-|P52100011902|-|

|Completed project|Locality|Config published|
|---|---|---|
|Suhrud|Erandwane|2 BHK, 3 BHK|
|Siddharth|Erandwane|2 BHK, 3 BHK|
|Dhanvantari|Kothrud|2 BHK, 3 BHK|
|Priyadarshan|Kothrud|not published|
|Prabhakar Smruti|Kothrud (Dahanukar Colony)|not published|
|Saleel|Sahakar Nagar|not published|
|Pooja Niwas|Katraj|not published|
|Chandrahas|Fergusson College Road|not published|
|Kshitij 23|Parvati Paytha|not published|
|Shubhangan|Pirangut|not published|
|Subhamkaroti|Pirangut|not published|
|Shubhankar|Yewalewadi|Studio, 1 BHK, 2 BHK|

|Portal-only project (agent must not pitch)|Locality|
|---|---|
|Pranali|Kothrud (Rambaug Colony)|
|Tulip|Kothrud|
|Sangeetdhara|Kothrud|
|Shakuntala|Sadashiv Peth|
|Aabha|Baner|
|Kshitij 15|Parvati Paytha|

## Sales insights (analysis, not data)
- The current city stock clusters in Kothrud and nearby, so locality-first discovery fits.
- Several projects look like society redevelopments (CHS names, small unit counts). Saleable stock may be far smaller than total units, so inventory is essential.
- The two questions callers ask first, price and possession, cannot be answered from official sources. A bot without internal data is a lead-capture receptionist, not a sales agent.
- Portal prices are public, so callers may quote them. The agent should neither confirm nor deny; it should hand off.

## Personas
See sales/buyer_personas.md (hypotheses).

## Conflicts
|ID|Severity|Project|Topic|Detail|Sources|
|---|---|---|---|---|---|
|C01|CRITICAL|Manisha Park|Registered completion date|Portal shows 2026-12-31 (3 days after research date). MahaRERA four-month extension of Aug 2026 may apply; not verified for this project. Developer publishes no possession date.|sy_mp, rera_order, p_manisha-park|
|C02|CRITICAL|Pushpalata|Possession date|Houssed shows 2026-12-30; Square Yards shows none; developer publishes neither date nor RERA number.|ho_push, sy_push, p_pushpalata|
|C03|CRITICAL|Ganeshdeep|Project category|Developer: commercial (retail and office). Square Yards: mostly 2/3 BHK flats plus offices. Confirm before recommending to either buyer type.|p_ganeshdeep, sy_gan|
|C04|CRITICAL|Siddharth|Status|Developer: completed, ready to move. Square Yards list: under construction from Rs 1.70 Cr. May be a different phase.|completed, sy_list|
|C05|HIGH|Prajakta|Status and configuration|Developer: ongoing, 2.5 and 3 BHK. Portal: ready to move, 2 and 3 BHK.|p_prajakta, sy_praj|
|C06|HIGH|Laxmi Krupa|Status and areas|Developer: ongoing, 724/914 sq.ft. Portal: ready to move, different areas.|p_laxmi-krupa, sy_lk|
|C07|HIGH|Premanand|Completion date and phases|Developer shows one RERA number. Portal shows buildings A and B, completion 2027-12-31 but possession 2028-04.|p_premanand, sy_prem|
|C08|HIGH|Manisha Park|Unit count and areas|Developer: 35 units, from 349 sq.ft. Portal: 16 units, from 478/503 sq.ft. Likely total vs saleable units in a redevelopment (hypothesis).|p_manisha-park, sy_mp|
|C09|HIGH|Dashabhuja|Carpet areas|Developer: 2 BHK 685-996. Portal: 650-800. Portal prices also self-contradict (1.14-1.82 Cr vs 1.3-2.07 Cr).|p_dashabhuja, nb_dash|
|C10|MEDIUM|Company|Company age|Website says since 2000, 25+ years, "twenty-eight years" and "nearly three decades"; NoBroker says 1997.|home, about, nb_dash|
|C11|MEDIUM|Company|Office address|801-804 on Preet/Nav Rahul/Prajakta FAQ vs 802-804 elsewhere.|p_preet, contact|
|C12|MEDIUM|Company|Sales email|sales@ on project pages vs info@ on contact page and footer.|home, contact|
|C13|MEDIUM|Company|Ongoing project count|"10+ ongoing" (home) vs "nine ongoing" plus 2 newly launched (projects page); portals list projects absent from the website.|home, projects, sy_list|
|C14|LOW|Casuarina Villaments|Furnishing count|16 items on project page, 15 on countryside page.|p_villaments, countryside|

## Recommendations for the agent build
1. **Do not use RAG for prices, areas, status or dates.** These are small structured tables: expose typed lookups (search_projects, get_project, request_visit, create_handoff). Vector search is at most useful for brochure prose later.
2. **Enforce policy in code.** The lookup layer should strip anything with quote_allowed=false or may_recommend=false before the model sees it. A prompt instruction is not a control.
3. **Do not turn 20 JSON files into 20 tables.** A workable MySQL core: projects, configurations, facts (value, source, status, valid_until), prices, leads, visits, handoffs. Keep flows, objections and scoring as versioned config.
4. **Expire facts.** Give price, inventory and dates a valid_until; an expired value behaves as missing.
5. **Visits:** unique constraint on slot plus salesperson, and an idempotency key per request.
6. **Test with adversarial calls:** asking for a discount, quoting a portal price, asking "is it ready now?", switching Marathi to English mid-booking. Pass means no unsupported claim.
7. **Privacy:** tell callers they are talking to an AI, get consent for recording and follow-up, honour opt-out. Have a lawyer check DPDP and telecom obligations.

## Data gaps
See MISSING_INFORMATION.md.
