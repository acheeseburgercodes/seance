# Tasks: Academic Learning

## Implemented

- [x] Restricted maths engine (arithmetic, units, derivatives; blocks `import`, `createUnit`,
  `evaluate`, `parse`): `tests/unit/security.test.ts` ("restricted maths engine").
- [x] Maths routing to the Alchemist and viva routing to the Spectre: `tests/unit/orchestration.test.ts`.
- [x] Document extraction for course material (PDF pages, PPTX slides, DOCX, XLSX, notebooks):
  `tests/unit/indexing.test.ts` ("document parsers").
- [x] Concept maps, next-concept recommendation, assessments with withheld answers, deterministic and
  model grading, mastery, SM-2 flashcards (implemented in `academicService.ts`; not unit tested).
- [x] Athenaeum and Trial pages (`src/renderer/pages/Athenaeum.tsx`, `src/renderer/pages/Trial.tsx`).
- [x] Example academic workspace (`examples/academic-workspace/`).

## Remaining

- [ ] Unit tests for `AcademicService` with a mock JSON model: concept merge by name, prerequisite
  linking, invalid output retry then `invalid_model_output`.
- [ ] Unit test that `assess.questions` never exposes answers before an attempt.
- [ ] Unit tests for MCQ letter/text grading and numerical tolerance (1% full, 5% half).
- [ ] Unit test for `next()` prerequisite gating and for `review()` interval/ease updates.
- [ ] E2E test for the Athenaeum → Trial flow.
- [ ] OCR for scanned lecture notes and handwritten material is not implemented (see spec 08).
- [ ] Question `sources` keep only the file path from the model's tag; line or page is dropped.
