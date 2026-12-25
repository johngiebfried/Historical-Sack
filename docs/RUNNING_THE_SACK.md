# Running the Sack

*A draft for the pilot, for GMs running the Classic Sack with the new tools. After the pilot it becomes the IM appendix (phase 6). Timings are estimates until the pilot confirms them.*

The sack now runs on two web pages, both on the game's site. Both keep working if the wifi drops once they have loaded.

- **The console** (`gm.html`), on the computer driving the projector. You run the class from it.
- **The student page** (`play.html`), on each student's phone or laptop. Students play their part of the sack here, in private.

Nothing is installed and nobody logs in. The console keeps the class in that browser and saves it to a file when asked.

---

## Before class

Allow about fifteen minutes. The evening before is better.

1. **Open the console and enter the class** (step 1, Class). The quickest way is to paste the class list from a spreadsheet, one student per line, giving:
   - the character's name;
   - fama at the end of the siege;
   - how far they got: `entered 2`, `walls 1` or `shipwrecked`.

   Names can be rough, because the console matches them to the roster and reports anything it couldn't place. You can also tick names and type fama by hand. A class larger than the roster can double a character with "+ player".
2. **Check the sack order** (step 2). The console works it out by the IM's rule:
   - those who entered the city, in the order they got in;
   - then those on the walls;
   - then everyone else by fama;
   - the shipwrecked last.

   If you have the siege's results screen, paste its order instead. You can also move anyone by hand.
3. **Save to file** (top right). Keep the file. It is your backup and lets the sack run across two days or two computers.
4. **If the room's wifi is unreliable, print the backup set** (step 7, Print): join slips, the claiming sheet, the tally sheet and the paper sack.
5. **See what students see.** Open `play.html#preview` on your phone and play any place. Preview also shows each scene's instructor's note.

## In class

### 1. Claiming, on the projector (about ten minutes for thirty students)

Open step 3, Claiming, and press **F** for full screen. Call each name in turn. The student names a region, and you either press its letter or click it (on the map or the buttons):

| Key | Region |
|---|---|
| **P** | Petrion |
| **B** | Blachernae |
| **G** | The Great Palace |
| **S** | Hagia Sophia |
| **H** | The Golden Horn |

Their banner goes onto the region's next open place, and their **join code** shows large on the screen. Other keys:

- **7** sends a student down the St Simeon path. It takes no place, and any number can go.
- **R** records a refusal.
- **U** undoes the last claim.

Once all thirty places are taken, later students take position 6 of any region again. For a very large class, step 1 has the IM's other rule: each place once per thirty students.

Students type their join code into `play.html`. The code locks them to the place they claimed. If anyone missed theirs, "All join codes" on the claiming screen shows every code so far, large.

### 2. The sack, on phones (about ten to fifteen minutes)

Each student walks a route of three scenes through their region. Each scene shows a choice, then its outcome and a short note on what the sources say. At the end each student confesses how much silver they hand in to the common stock, and gets a **result code**, for example `05H2CCA-375-Q`.

- A reload, a closed tab or a dropped connection loses nothing. The page comes back to the same scene.
- After sealing, students can tap any place in the city to read what the sources say happened there. This keeps the fast finishers busy.

### 3. Collect the codes

Students send their result codes however your class sends things: the chat, the LMS or email. Paste them into step 4, Codes, as they come, any number at a time. Names and other text can stay in, because the console picks out the codes.

- **A typo** fails the code's check letter. That code stays in the box to fix, and the rest go in.
- **A second code from the same student** replaces the first, and the console says so.
- **A code for the wrong place** goes in with a warning naming the place the student claimed.

The tabs show how many codes are in, and step 5 says so too while any are missing.

### 4. The sack, narrated on the projector (about ten minutes)

Step 5, The sack, follows the IM's "Narrating the Sack":

1. **The four qualities.** Each is a card you turn, showing the IM's band for Violence, Piety, Plunder and Sacrilege. The counts are hidden unless you tick the box.
2. **Deeds worth telling.** These are told by faction, never by name.
3. **The silver** handed in, against what Venice is owed (a hundred marks per crusader).
4. **The city after.** The whole map, with a card in the corner that you step through like slides. Each page adds one layer: the city as it stood, a third of it already ash from the fires of 1203–04; every route from the breach; what was done at each place; smoke where the sack ran harsh; households on the road to the Golden Gate. Each page has two or three sentences to read out. "Hide the card" clears the whole map.

The arrow keys or a presentation clicker move the narration on. **Nefas never appears on this screen.**

### 5. Debrief

Stay on the city. Click any place (or choose it on the last page of the card) to put what the sources say about it on the card; the arrow keys or the clicker then step from place to place. This is a good point to ask which of the class's choices happened, and how we know. Some scenes are built for that question: the high altar of Hagia Sophia, the ciborium and the mules in the sanctuary.

## After class

Step 6, Endgame, is for you, not the projector. It gives:

- **nefas** for the Endgame Calculator: the class total per ten students, never below zero;
- whether **Venice** is paid;
- who holds the **empress**, the **patriarch**, **Choniates**, each relic, the regalia, the houses and the votes;
- every student's row.

**Copy as text** gives a block for the calculator or an email, and **Download** gives the table as a spreadsheet. Then **Save to file** once more.

---

## When something goes wrong

| Problem | What to do |
|---|---|
| A student lost their join code | "All join codes" on the claiming screen, or the printed join slips |
| A student's phone died | They enter the same join code on any other device and play their place again from the start. Their new result code is the one that counts |
| A student entered the wrong code | The page shows the place the code belongs to. "Use a different code" (top right) starts again |
| The wifi dropped | Carry on. Both pages work offline once loaded. Collect codes when it's back, or on paper |
| The console's computer was swapped mid-sack | Open the saved file (Open a file) on the new computer |
| No devices at all | The paper sack in the print set runs the same scenes. Tally by hand on the tally sheet |
| A student refuses to sack | **R** at claiming. They count toward class size for nefas and the bands, as the IM's percentages do |

## What students never see

- **Nefas.** It isn't in the student page's data at all, and the projector never shows it.
- **Other students' choices.** The projector names factions, not people.
- **The instructor's source notes,** except in preview. Students see a short gloss, written from each note, after they choose.
