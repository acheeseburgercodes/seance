# Requirements: Academic Learning (Athenaeum and Trial)

Students use SÉANCE to learn a topic from their own course material: a concept map, explanations at a
chosen level, assessments with honest grading, spaced-repetition flashcards and a restricted maths engine.

## User stories

1. As a student, I want a learning map for a topic, grounded in my notes when I have them.
2. As a student, I want SÉANCE to tell me what to study next and why.
3. As a student, I want quizzes, numerical problems and viva questions that grade fairly.
4. As a student, I want flashcards scheduled by how well I remember them.
5. As a student, I want arithmetic and calculus checked by a calculator, not guessed by a model.

## Acceptance criteria

### Concepts
- WHEN a learning map is generated THE SYSTEM SHALL retrieve up to 2,500 tokens of workspace material, ask
  the Oracle for 8–20 concepts in JSON, validate them, merge by case-insensitive name with existing
  concepts, and mark origin `document` when material was used, else `model`.
- WHEN model output fails validation THE SYSTEM SHALL retry once at lower temperature, then fail with
  `invalid_model_output`.
- WHEN a concept is viewed THE SYSTEM SHALL increment its view count and last-studied time.
- WHEN the next concept is requested THE SYSTEM SHALL pick one with mastery < 0.8 whose prerequisites have
  mastery ≥ 0.6, preferring least viewed, then lowest mastery, and give the reason.

### Assessments
- WHEN an assessment is generated THE SYSTEM SHALL ask the Spectre for exactly `count` questions of the
  allowed types at the requested difficulty, with a source tag when drawn from material.
- WHEN questions are sent to the renderer THE SYSTEM SHALL withhold answers, explanations and hints until
  the question has been attempted (hints only via `assess.hint`).
- WHEN an MCQ is answered THE SYSTEM SHALL grade deterministically (letter or option text).
- WHEN a numerical answer is given and both values parse THE SYSTEM SHALL grade within 1% tolerance, with
  half credit within 5%.
- WHEN other types are answered THE SYSTEM SHALL ask the Spectre to grade against the reference with
  partial credit (correct when score ≥ 0.7) and record `gradedBy: model`.
- WHEN mastery is shown THE SYSTEM SHALL derive it only from assessment scores, with status `unseen`,
  `viewed`, `practising` or `demonstrated` (attempted and mastery ≥ 0.7).

### Flashcards
- WHEN a card is reviewed THE SYSTEM SHALL update ease and interval SM-2 style (again: 10 minutes and
  ease −0.2; hard: interval × 0.6, minimum 1 day; ease ≥ 1.3).

### Maths engine
- WHEN an expression is evaluated THE SYSTEM SHALL use a restricted mathjs instance that supports
  arithmetic, units, `derivative(f, x)` and `simplify(f)` (as top-level syntax only), return a LaTeX
  rendering, reject expressions over 2,000 characters, and SHALL block `import`, `createUnit`,
  `evaluate`, `parse`, `compile`, `parser`, `resolve`, `reviver`, `simplify` and `derivative` inside
  expressions.
- WHEN a model-backed academic feature runs without a provider THE SYSTEM SHALL fail with `no_provider` and
  point to the Summoning Forge.
