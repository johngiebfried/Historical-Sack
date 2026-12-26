# Takeout: starting a new Reacting game module the way the Sack was built

Hand this file to a new Claude Code session, with the new game's repository attached. Part 1 is the prompt to paste. Part 2 explains the method behind it. Part 3 links to the work it draws on.

---

## Part 1. The prompt (paste this, filling in the brackets)

> I'm John Giebfried, a historian and the author of the Reacting to the Past game **[GAME TITLE]**. I want a digital module for it, built the way my Fourth Crusade modules were built. Read these first, in this order, before you propose anything:
>
> 1. https://github.com/johngiebfried/Historical-Sack: README.md, docs/BUILD_PLAN.md, docs/RULINGS.md, docs/RUNNING_THE_SACK.md, docs/TAKEOUT.md
> 2. https://github.com/johngiebfried/fourth-crusade-siege: its README and handoff docs
>
> Copy their method, not their content. The pieces are: content as data with a check suite; a student page plus an instructor console; result codes with a check letter; whole-class simulations; mutation tests; offline-first; a manuscript look with a bundled font; and an IM-faithful class flow.
>
> The game: **[one paragraph: period, setting, factions/roles, number of students, what the digital module should do (a phase of the game, a minigame, a reveal), and what stays on paper]**.
>
> Materials I'll upload: **[gamebook, IM, primary sources, an existing module or spreadsheet, a redesign brief]**.
>
> Rules that hold throughout:
> - The Game Book and the IM are published and cannot change. The module serves them.
> - Never write history from memory without marking it. Mark every claim **[S]** (in my sources, with a citation), **[P]** (probable, from scholarship) or **[M]** (from your memory, for me to check). Ask me before any historical-accuracy call my materials don't settle.
> - Paraphrase and cite. No chronicle quotations in the app, and no copyrighted source texts in the public repo.
> - Everything runs offline: no fetched assets, fonts bundled.
> - Use "they" for the player. **[game-specific red lines, e.g. what is never a player option, what students never see]**.
> - Work in phases. Finish each one thoroughly, with tests, then commit and push. Don't open PRs unless I ask.
>
> Start with Phase 0: read everything and give me a short design brief. It should cover what the module does in class; the data model; the student and instructor screens; what is attested, adapted or invented; and 2–3 visual approaches from most to least ambitious. Also list the questions only I can answer. Don't write code until I pick a direction.

---

## Part 2. Guidance: what made the Sack work

**Process**
- **Phases, each one complete.** The Sack went: brief → content (scenes, outcomes, source notes) → engine → student page → instructor console → glosses and debrief → map swap tool. Each phase ended green and pushed. The phase plan lives in `docs/BUILD_PLAN.md`, with a "where it stands" paragraph kept current.
- **Rulings file.** Every decision John makes goes into `docs/RULINGS.md`, so a later session doesn't relitigate it.
- **Demos before commitment.** Three visual engines were built as rough demos, John chose "Map and Leaf", and only then was it built properly.
- **Feedback loop with screenshots.** After each visual change, take Playwright screenshots on desktop and phone and look at them before reporting. Most real bugs (a card covering the place it describes, people towering over houses) were caught this way, not by tests.

**Architecture**
- **Content is data.** Authored content (`content/` → `src/data/*.json`) is separate from the engine. The check suite proves the data is consistent: every scene coded, reward ranges sane, banned phrases absent, a source note on every scene. There is a student copy of the data with instructor-only fields stripped, and a test proves they're stripped.
- **Two front doors.** A student page (phone-first; join code in, result code out) and an instructor console (projector-first; class setup, ordering, claiming, code intake, reveal, endgame export, print set). A landing page links both.
- **Codes, not servers.** Students carry state as short codes with a check letter, so a typo fails loudly. There is no backend and no accounts, and it survives bad classroom wifi. A service worker keeps each page's files.
- **Paper fallback.** The console prints the whole thing on paper (leaves, key, tally sheets) in case the tech fails.
- **Shared look.** The manuscript CSS and the bundled MedievalSharp font, cut to the characters actually used, came from the siege.

**Testing doctrine (the part to copy most faithfully)**
- **Whole-run simulation.** Simulate every path through the game end to end (`check-sim`). Check expected values with arithmetic done independently in the test, never by calling the code under test.
- **Mutation tests.** "A check that cannot fail proves nothing." Each suite has a mutant list: break one rule in a scratch copy and require that some check fails, with an unmutated control run that must pass.
- **Browser end-to-end tests.** Playwright drives the built site on a phone viewport: every place, reloads mid-run, the network cut, keyboard only, no console errors, nothing wider than the screen.
- **A release gate.** `check:release` requires an approval and a gloss on every scene, so it fails by design until the author signs off.

**Historical honesty in the product**
- Every scene carries a source note for the instructor and a student gloss for the debrief ("what the sources say").
- Mark what is attested, adapted or invented. Approximations (the fire extents, the street plan) are labelled in the data and flagged to the author.

---

## Part 3. Links

**The Sack (this project)**
- Repo: https://github.com/johngiebfried/Historical-Sack
- README (structure, every check, the console's seven steps): https://github.com/johngiebfried/Historical-Sack/blob/main/README.md
- Build plan and status: https://github.com/johngiebfried/Historical-Sack/blob/main/docs/BUILD_PLAN.md
- Rulings: https://github.com/johngiebfried/Historical-Sack/blob/main/docs/RULINGS.md
- GM's guide for running it in class: https://github.com/johngiebfried/Historical-Sack/blob/main/docs/RUNNING_THE_SACK.md
- Balance notes: https://github.com/johngiebfried/Historical-Sack/blob/main/docs/BALANCE.md
- Live site (GitHub Pages): https://johngiebfried.github.io/Historical-Sack/

**The siege (the earlier module the Sack plugs into)**
- Repo: https://github.com/johngiebfried/fourth-crusade-siege
- The siege is the source of the 52-character roster (`src/data/characters.json`), the manuscript styles, and the testing doctrine (its handoff §2 is where "a check that cannot fail proves nothing" comes from). Its results screen produces the sack order that the Sack's console takes in. Read its README for its own phases and checks. This file doesn't summarize them, to avoid getting them wrong.

**Related Fourth Crusade tools:** [Endgame Calculator](https://github.com/johngiebfried/Fourth_Crusade_Endgame_Calculator), [Sack Instructor Decoder](https://github.com/johngiebfried/Fourth_Crusade_Sack_Instructor_Decoder), and the older [Sack Module](https://github.com/johngiebfried/Fourth_Crusade_Sack_Module).
