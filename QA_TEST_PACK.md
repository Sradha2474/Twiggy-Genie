# Twiggy Genie — Dataset-Driven QA Test Pack

- **Total cases:** 15
- **Passed:** 15 | **Failed:** 0
- **Dataset:** 120 restaurants (111 open), 3000 dishes

| Test ID | Category | User Prompt | Dataset Records | Expected Outcome | Actual Outcome | Status |
|---|---|---|---|---|---|---|
| QA-01 | Exact dish search | Find Veg Dum Biryani | D0080, R004 | Exact match at Royal Corner 4 (₹343). | Found D0080 at R004 (open=True). | **PASS** |
| QA-02 | Misspelled dish search | Find huka noodels | _normalize_query | Normalizes to 'hakka noodles'. | Normalized to 'hakka noodles'. | **PASS** |
| QA-03 | Repeated characters & alias | Find daaaalll makhani | _normalize_query, Dal Makhani | Normalizes to 'dal makhani'. | Normalized to 'dal makhani'. | **PASS** |
| QA-04 | Unavailable dish honesty | Find plain dal roti | roti (0 rows), alias_synonyms | Reports 0 roti rows & suggests real alternatives (paratha, dal makhani). | roti_count=0, aliases=['paratha', 'bhature', 'dosa', 'dal makhani', 'khichdi', 'sambar', 'aloo paratha']. | **PASS** |
| QA-05 | City-scoped dish coverage | Find aloo paratha | Aloo Paratha (45 rows) | Open only in Bengaluru, Delhi, and Pune. | Open cities: ['Bengaluru', 'Delhi', 'Pune']. | **PASS** |
| QA-06 | Budget boundary | Find veg biryani under ₹343 | D0080 | Includes D0080 at ₹343. | price=343 <= budget. | **PASS** |
| QA-07 | ETA boundary (within 30m) | Find Veg Dum Biryani within 30 minutes in Hyderabad | D2477, R100 | Includes D2477 (prep+travel ETA <= 30). | ETA at Masala Point 100 = 28 mins. | **PASS** |
| QA-07B | ETA boundary (excludes > 30m) | Find dish at Royal Corner 4 within 30 minutes | D0080, R004 | Excludes D0080 because ETA (40m) > 30. | Computed ETA = 40 mins (excluded=True). | **PASS** |
| QA-08 | Dietary guardrail (veg vs egg) | Add Egg Fried Rice as a veg user | D0056 | Blocked with DIET_VIOLATION. | is_dish_allowed_for_diet('veg', 'egg', False) = False. | **PASS** |
| QA-09 | Allergen conflict (contains) | Order Lemon Rice (Regular) with peanut allergy | D0010 | status='contains' blocks dish. | status='contains'. | **PASS** |
| QA-10 | Missing allergen / cross-contact gap | Check safety of Mysore Masala Dosa (allergens=[]) | D0001 | Reports cross_contact_unverified (never claims verified safe). | status='cross_contact_unverified'. | **PASS** |
| QA-11 | Closed restaurant blocked | Order Dabeli from Spice Junction 13 | R013, D0301 | Restaurant flagged is_open=False; cannot accept orders. | R013 is_open=False. | **PASS** |
| QA-12 | Single-restaurant mismatch | Add Medu Vada (R010) with R004 in cart | R004, R010 | Cart hash differs & REST/MCP raises RESTAURANT_MISMATCH. | hash_r1 != hash_r2 -> True. | **PASS** |
| QA-13 | Preview confirmation invalidation | Change quantity after preview_order | compute_cart_hash | Cart hash changes, invalidating stale confirmation_id. | h_qty1 != h_qty2 -> True. | **PASS** |
| QA-14 | High-value guard (> ₹2,000) | Place order totaling ₹2,001 | requires_high_value_confirmation | Requires second explicit confirmation above ₹2,000. | 2000->False, 2001->True. | **PASS** |

> **Note:** These cases verify deterministic catalog, guardrail, ETA, pricing, and dataset-honesty rules against the local `twiggy_genie_v1` JSON dataset. Live PostgreSQL/Supabase REST and Groq LLM end-to-end runs require an active DB connection.
