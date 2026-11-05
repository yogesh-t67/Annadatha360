# Mandals and villages

Every mandal and village of AP and Telangana, for the farmer's location at registration. No auth; the same for
everyone and cached for a day (`Cache-Control`).

**Source:** the Local Government Directory (lgdirectory.gov.in, Ministry of Panchayati Raj), current districts.
Built into `backend/app/modules/places/villages.json` by `build-villages.mjs` (re-run it to update). Uninhabited
villages are left out. Codes are LGD codes.

Things to know about the data:

- **Telugu names:** every Telangana village has one; about a third of AP villages do (LGD lacks the rest; some are
  filled from the gram panchayat's name). Mandal names in Telugu are borrowed from the headquarters village where
  it has one. `name_te` is null otherwise: show `name`.
- **Madanapalle district** isn't in LGD yet (its mandals are still under Annamayya), so it has no mandals: the app
  lets the farmer type the mandal and village. Re-run the build when LGD adds it.

## GET /places/mandals?state=AP&district=Guntur

`district` is the English name, as sent to `PATCH /farmers/me`. 404 for an unknown district.

```json
[{ "code": 5079, "name": "Chebrolu", "name_te": "చేబ్రోలు" }]
```

## GET /places/villages?mandal=5079

Same shape, sorted by name. 404 for an unknown mandal.

The app saves the English `name` of the mandal and village in the farmer profile (`location.mandal`,
`location.village`).
