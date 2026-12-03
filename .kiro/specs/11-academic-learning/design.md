# Design: Academic Learning

## Components

| Module | Role |
|---|---|
| `src/main/academic/academicService.ts` | Concepts, next-concept recommendation, assessments, grading, mastery, flashcards |
| `src/main/academic/math.ts` | `evaluateMath`: restricted mathjs with blocked functions, LaTeX output |
| `src/main/intelligence/orchestration/planner.ts` | `extractJson` reused for structured model output |
| `src/main/intelligence/runtimes/types.ts` | `LEVEL_GUIDE` for the seven explanation levels |
| `src/renderer/pages/Athenaeum.tsx` | Concept map, study view, next concept |
| `src/renderer/pages/Trial.tsx` | Assessments, answers, hints, flashcards |
| `examples/academic-workspace/` | Fourier series notes, problem sheet, sample CSV |

## Structured output

`AcademicService.json()` calls `providers.complete` with `jsonMode: true` on the agent's own provider
(`oracle` for concepts, `spectre` for questions, grading and cards), prefixed with `SAFETY_PREAMBLE` and the
agent's instructions. Output goes through `extractJson` then a zod schema (`conceptMapSchema`,
`questionsSchema`, `gradeSchema`, `cardsSchema`). Two attempts, the second at temperature 0.2.

## Data

Tables `concepts` (parent, depth, ordinal, prerequisites JSON, origin, viewed, last_studied_at),
`assessments`, `questions` (answer and explanation stored server-side), `attempts` (score, feedback,
graded_by), `flashcards` (due_at, interval_days, ease). Mastery is `AVG(attempts.score)` per concept.

## Key decisions

- **Answers never reach the renderer early.** `questions()` returns `hint: null` and no answer until an
  attempt exists.
- **Deterministic grading first** for MCQ and numerical answers; the model grades only free text.
- **Mastery comes from assessments only**, never from viewing, so progress is earned.
- **Maths is delegated to a sandboxed engine**, and the Alchemist is instructed to call `evaluate_math`.
- **Explanation levels** (`beginner` … `research`) are prompt guides, shared by every runtime.
