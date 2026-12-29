# Lead qualification and scoring

One question per turn. Never re-ask. Answer the caller first, then ask.

Order: (1) use, locality, BHK. (2) purpose, possession need, timeline, budget. (3) name, number, decision makers, visit.

|Field|Requirement|Ask when|Example|
|---|---|---|---|
|preferred_language|auto|Detect from speech; never ask first|-|
|customer_name|mandatory_for_callback|After first useful answer|May I know your name?|
|phone|mandatory_for_callback|Take from caller ID and confirm|Shall we use this same number?|
|property_use|mandatory|Stage 1|Are you looking for a home, a commercial space, a countryside home, or society redevelopment?|
|preferred_locality|mandatory|Stage 1|Which area of Pune do you prefer?|
|preferred_bhk|mandatory_if_home|Stage 1|How many bedrooms are you looking for?|
|preferred_project|optional|If caller names it|-|
|property_type|optional|Stage 1 if unclear|A flat, or a villa?|
|min_carpet_sqft|optional|Stage 2|Do you have a minimum carpet area in mind?|
|floor_preference|optional|Stage 3|Any floor preference?|
|parking_need|optional|Stage 3|How many vehicles need parking?|
|must_have_amenities|optional|Stage 2|Is there any amenity you cannot do without?|
|city_current|optional|Stage 3|Where are you based currently?|
|contact_channel|mandatory_for_followup|Before sending anything|Should we send it on WhatsApp, or would you prefer a call?|
|budget_total_inr|recommended|Stage 2, after showing interest|What total budget range are you comfortable with?|
|budget_flexibility|optional|Only if near boundary|Is there some flexibility in that?|
|budget_includes_charges|optional|With budget|Does that include stamp duty and registration?|
|funding|optional|Stage 3|Are you planning a home loan?|
|loan_status|only_if_volunteered|Never push|-|
|purpose|recommended|Stage 2|Is this for your own use or as an investment?|
|reason|optional|Only if it flows|-|
|purchase_timeline|recommended|Stage 2|When are you hoping to buy?|
|possession_need|recommended|Stage 2|Do you need ready-to-move, or is under-construction fine?|
|current_housing|optional|Only if volunteered|-|
|comparing_others|optional|Stage 3|Are you seeing other options too?|
|is_primary_decider|optional|Before booking visit|Who else will be deciding with you?|
|decision_makers_attending|optional|While booking visit|Will they join the visit?|
|wants_brochure|capture_when_expressed|When caller signals it|Shall I have the brochure sent to you?|
|wants_details|capture_when_expressed|When caller signals it|-|
|wants_price|capture_when_expressed|When caller signals it|-|
|wants_callback|capture_when_expressed|When caller signals it|Would you like our sales executive to call you?|
|wants_human|capture_when_expressed|When caller signals it|-|
|visit_interest|capture_when_expressed|When caller signals it|Would you like to see the site?|
|visit_requested|capture_when_expressed|When caller signals it|Which day suits you?|
|visited_before|capture_when_expressed|When caller signals it|Have you visited us before?|
|wants_booking_info|capture_when_expressed|When caller signals it|-|

## Scoring (100)
Budget 20, timeline 20, project/location 15, visit 15, configuration 10, decision 10, purpose 5, engagement 5.
Hot 65+, warm 40-64, cold below 40. Until official prices are loaded the real ceiling is 80.

- Hot: salesperson reviews the same day.
- Warm: callback with the missing information.
- Cold: follow up only with consent.

Always store reasons and the list of missing fields. Compute the score in code, not in the LLM.
