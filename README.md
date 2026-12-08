# Callan · Gymnastics Scores

A small web app for tracking Callan's Excel Bronze meet scores. She competes for **ASI Gymnastics The Woodlands**. You can enter scores as they post, compare event averages between seasons, and follow the move-up goal.

**Move-up goal (2026–27, per the team handbook):** Excel Bronze moves up to Excel Silver or Level 2 with either
1. **two all-around scores of 36 or higher** in the season, or
2. **one 36+ and an all-around average of 35+** across the season's meets.

For 2025–26 the app uses the rule we were told then: two scores of 36+. Each season's rule is set in `js/data.js` (`goal`, and `altGoal` for the 35-average option).

## What it does

- **Season switch.** Flip between *Last year (2025–26)* and *This year (2026–27)*. Every section updates, and each average shows how it compares with the other season.
- **Move-up goal.** Shows both ways to move up side by side and marks each one met or not yet. It also shows her best all-around, how far she is from 36 (overall and per event), her season average with the score she needs at the next meet to keep a 35 average, her strongest event and the one with the most room to grow, plus a countdown to the next meet. The 35 is an **all-around** average, and it uses only meets switched on under **Counts toward the move-up goal**. Pre-season meets don't count by default (`countsTowardGoal: false` in `js/data.js`). If you learn they do, tick **Pre-season meet counts toward moving up** on the Move-up goal card. Every meet also has its own **Counts toward the move-up goal** checkbox in its details.
- **Event averages.** Beam, Floor, Vault, Bars and All-around, each with its best score.
- **Last year vs this year.** A chart of the average for each event in both seasons.
- **Score trend.** Every scored meet across both seasons, with the 36 line marked. Use the dropdown to show All-around, All events, or one event.
- **Meets & schedule.** The 2026–27 schedule with dates, gym, address (opens in Maps) and affiliation. Meets at her own gym are marked **Home gym**. Tap a meet to see its scores. The dropdown filters by All, Scored, Upcoming, Home gym or Away.
- **Scoresheet.** The same layout as the original spreadsheet, plus Average, Best and Sum rows.
- **View menu.** Show or hide any section, collapse or expand everything, and export or import your data.

### Entering scores at a meet

Tap **Enter scores**. The app picks today's meet, or the next one if there's no meet today. Type each score as it shows on the screen:

- `9.25`, `925` → 9.250, and `8725` → 8.725. Scores save as you type.
- After each score, the app shows the running total, what she still needs on the remaining events to reach 36, and what she needs to keep a 35 season average.
- Each meet has a **Counts toward the move-up goal** switch, in case a meet (for example, pre-season) doesn't count.
- Use **Add a meet** for meets that aren't on the schedule.

The app also works with no signal after you've opened it once. You can add it to your phone's home screen: in Safari, tap **Share → Add to Home Screen**.

## Where the data lives

- `js/data.js` holds the seasons, the schedule and every score from the original spreadsheet. **To make a score permanent on every device, add it here and commit.**
- Scores you type in the app are saved **in that browser only** (localStorage). To move them to another phone or computer, open **View → Export backup** on the first device, then **Import backup** on the second. **View → Export spreadsheet (.csv)** opens in Excel.

## Hosting on Netlify

No build step is needed.

1. In Netlify, click **Add new site → Import an existing project → GitHub** and pick this repository.
2. Leave **Build command** empty and set **Publish directory** to `.` (`netlify.toml` already sets both).
3. Click **Deploy**. Each push to `main` redeploys the site.

To run it locally, start a static server from this folder (for example, `python3 -m http.server`) and open http://localhost:8000.
