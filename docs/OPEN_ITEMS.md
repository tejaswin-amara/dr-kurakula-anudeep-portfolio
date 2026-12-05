# Open Items Needing Author Decisions

These came from comparing the CV, the revised thesis, the certificates and the site data. None contain personal identifiers.

## Wording and evidence

1. **Ph.D. conferral.** Decided 2 Dec 2026: keep "Dr." and "Ph.D. Sep 2021 – Nov 2026" (author's decision).
2. **KSRMCE end date (Jul 2021).** No end-date document was provided.

## Decided 2 Dec 2026 (round 2)

- Thesis title: the revised title.
- DRDO-CARS: project title, PI (Prof. Sandip S. Deshmukh) and co-PIs (Prof. Alivelu Manga Parimi, Prof. Parikshit Sahatiya) are public.
- Paper under review: no author list or BibTeX until it is published.
- Digital Twin page: keep all five sensor inputs.
- Courses and certifications: shown on About and in the CV.
- Patent 582152: filed 2022, granted 2026.
- JRF tenure: Jan 2022 – Jul 2023, as in the CV. ICEFEET 2024 author order: Anudeep, Parimi, Deshmukh, Sahatiya.

## Thesis inconsistencies

Listed with exact locations and corrected wording in `docs/THESIS_ERRATA.md` (ten items, including charging 35% → 65%, 0.75% → 98.5%, Chapter 5 dSPACE validation, journal names, the JRF timing in the author biography and the ICEFEET author order in reference [338]). The site already follows Table 5.1.

Per-mode HIL efficiencies: the thesis text gives simulation values only, so the site shows the rounded abstract values.

## CV corrections (outside this repository)

The CV PDF built by `npm run build:pdf` (CI artifact `cv-pdf`) already uses the certificate values below; it can replace the old PDF.

- M.Tech CGPA: CV 8.29, memo 8.24.
- GCET end: CV 02/2021, certificate 13 Mar 2021.

## Content still needed

Headshot, KL University course list, award and patent certificates, Google Scholar or GitHub links.

Student co-author consent for the four 2026 group papers: pending. The papers are hidden (`"listed": false`) until the students agree.

## Home page facts (6 Dec 2026)

- The home page now reads "Ph.D., BITS Pilani (2026). Formerly Junior Research Fellow on the DRDO‑CARS project." in place of "Former Research Associate ... DRDO CAS". It is built from `profile.json`, `experience.json` and `paper-facts.json` in `src/lib/facts.ts`.
- The home paper count is 8 published (listed and published), with "4 more accepted, 1 under review" in the detail line. The four accepted papers are the hidden student papers; only the count appears, never a title. Tests (`tests/facts.test.ts`, `tests/counts.spec.ts`) fail if the count or a hidden title leaks.
- Colour contrast (`tests/contrast.test.ts`): in the light theme the chart colours `--chart-2` (1.93:1) and `--chart-3` (2.91:1) are below the 3:1 that WCAG 1.4.11 asks of graphics that carry meaning. The test records this as an expected failure. Needs a colour decision from the owner.
