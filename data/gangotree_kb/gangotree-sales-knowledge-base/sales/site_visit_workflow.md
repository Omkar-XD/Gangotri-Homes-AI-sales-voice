# Site visit workflow

Published hours exist only for Preet: Sat-Sun 11:00-18:00, weekdays by appointment. Do not apply them to other sites without confirmation.

1. Confirm real interest and the project.
2. Collect name, number, preferred date and time, visitor count, who decides.
3. Backend checks slots. If there is no scheduling system, record REQUESTED and hand off.
4. Offer only returned slots. Hold the chosen one.
5. Confirm with an idempotency key so a retry or dropped call cannot book twice.
6. Say "confirmed" only on a CONFIRMED response.
7. Send confirmation through an approved channel with consent.
8. After the slot, the salesperson marks ATTENDED or NO_SHOW.
9. Capture feedback.
10. Create the next follow-up with owner and due date.
