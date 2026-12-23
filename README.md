# Cryptic Grid

A local website for solving variant ("cryptic") sudoku, for personal use. No server and no build step.

## Run it

**Online:** https://rorycole92.github.io/cryptic-grid/ works on any device. On an iPhone or iPad, tap Share → Add to Home Screen to open it like an app.

**Offline:** download this repository and open `index.html` in a browser. Everything, including your progress, is saved in that browser's local storage. Use **Import puzzle → Export backup** to move progress to another browser.

## What's included

- **About 350 puzzles from Logic Masters Deutschland** by over 100 creators (clover included), including about 60 that use only kropki dots and/or XV. All are rated above 75% with at least 20 solves (used only to pick good puzzles; solve counts aren't shown) and using only the allowed rule types (`js/puzzles-lmd.js`).
- **10 generated sample puzzles** (kropki, XV, killer, little killer, thermo, arrow and combinations), each checked by a solver to have exactly one solution (`js/puzzles-builtin.js`). Their difficulty stars are rough estimates.

## Allowed rule types

Only puzzles that use normal sudoku rules plus these rule types are shown or imported (`js/allowed-types.js`):
Kropki, Full Kropki, XV, Full XV, Killer, Little Killer, Anti-Knight, Anti-King, Non-Consecutive, Miracle, Thermo, Arrow, Quadruple.

"Full" Kropki and XV mean every possible dot or X/V is shown. Puzzles are also left out when their rules contain wording that doesn't belong to one of these types, such as negative digits or unusual cage rules. To try another type, add it to `js/allowed-types.js`.

## Solving controls

- Select: click or drag. Ctrl/Shift-click adds cells. Double-click a digit to select every copy of it.
- Modes: **Z** Normal, **X** Corner, **C** Centre, **V** Colour, **B** Smart. Space cycles. Hold Shift for corner, Ctrl for centre, or Ctrl+Shift for colour.
- Delete/Backspace clears. Ctrl+Z undoes and Ctrl+Y redoes. Arrow keys move.
- **Smart mode** picks the mark type when you select cells, and keeps it until the selection changes:
  - one empty cell → centre marks
  - one cell that already has marks or a digit → full digit
  - several cells all inside one killer cage → centre
  - two cells joined by a kropki dot, X or V → centre
  - several cells in one box → corner
  - several cells in one row or column → centre
  - anything else → centre
  - press Smart (or B) again to step through Normal → Corner → Centre for the current selection; selecting other cells goes back to the automatic choice
  - when Smart adds centre marks and a digit's centre marks in a box sit in exactly the cells where that digit is corner-marked, those corner marks are removed
- If a digit repeats in a row, column or box, the clashing cells glow soft red (can be turned off in Settings).
- **Cage combinations:** when every selected cell is inside one killer cage, a panel lists the digit combinations that make its total (beside the grid on a computer, below the keypad on a phone). Tap a combination to shade it as not possible; tap again to undo. Shading is saved with your progress. Select cells across two or more cages to see the cages' combined total instead.
- When a digit has been placed nine times (one per row), its key darkens.
- Select a cell with a digit to see where else that digit is: placed copies glow green, cells with it as a corner or centre mark glow teal. With nothing selected, tap a number key to show the same glow for that digit (tap again to turn it off).
- Digits are centred by their actual shape, and Settings has seven digit fonts (Standard, Rounded, Serif, Classic, Geometric, Typewriter, Handwritten).
- Placing a digit removes the corner and centre marks it rules out in its row, column and box (can be turned off in Settings).
- Corner marks skip any spot covered by a clue (cage totals, quadruple circles, kropki dots, X/V and other clue text), and kropki dots keep their real black and white colours in dark themes.
- **Check** compares your grid with the stored solution when the puzzle has one. Otherwise it only checks for repeated digits.

## Settings (⚙)

Eight preset themes (four light, four dark), a custom theme editor, nine shading colours (picked from Classic, Pastel, Neon and Metallic tabs, or any colour from the colour wheel; metallic colours shade with a sheen), shading strength, and solving options.

## Adding puzzles

- **One at a time:** Import puzzle → paste a SudokuPad link (`sudokupad.app/...`) or an f-puzzles link (`f-puzzles.com/?load=...`), check the details, then Add. Short SudokuPad links are downloaded from sudokupad.app. If the browser blocks that, use SudokuPad's long-form share link.
- **A whole creator from Logic Masters** (needs Node 18+ and curl):

  ```
  node tools/fetch-lmd.mjs clover "another creator" --min-rating 75 --min-solves 20
  node tools/fetch-lmd.mjs --bulk --target 200     # add up to 200 more from all of LMD
  node tools/fetch-lmd.mjs --bulk --tag Kropki --only "Kropki,Full Kropki,XV,Full XV" --target 50   # kropki/XV-only puzzles
  node tools/fetch-lmd.mjs                         # re-check saved puzzles against the rules
  ```

  This merges the results into `js/puzzles-lmd.js`, including rating, difficulty and a link to the puzzle page. Puzzles that only have a Penpa link are skipped, because Penpa isn't supported. Plain kropki/XV puzzles without a stored solution are solved by the importer and kept only if the solution is unique. Rule types are guessed from the rules text, and any types you edit in the file are kept on later runs.

## Limitations

- Only standard sudoku rules are checked live. Variant rules are verified only when you finish, by comparing with the stored solution.
- Fog of war isn't supported. Puzzles needing negative digits, shading or two-digit cells (for example Sub-Zero Thermometers or LITSdoku) can be marked with colours and pencil marks, but the app can't check them automatically.

## Credits

Puzzle-format decoding (`js/vendor/sudokupad-format.js`) is bundled from [sudokupad-penpa-import](https://github.com/marktekfan/sudokupad-penpa-import) (MIT licence, see `js/vendor/`). Puzzles © their authors, imported for personal solving only.
