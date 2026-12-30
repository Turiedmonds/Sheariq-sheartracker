# SHEΔR iQ Shear Tracker

## How to launch the app

The SHEΔR iQ Shear Tracker is a **local web app**. It does not open like a normal hosted website on the internet. Instead, it must be started with the local startup script:

`start_sheartracker.bat`

That script starts two local services:

- Local web server on `http://localhost:8080`
- Shelly proxy/helper on `http://localhost:5000`

Why both are needed:

- The web server (`localhost:8080`) serves the app page so it can load correctly in the browser.
- The proxy/helper (`localhost:5000`) lets the app communicate with the Shelly device for **live motor ON/OFF tracking**.

After startup, the script automatically opens:

`http://localhost:8080/index.html`

Keep the command windows open while using the app. If those windows are closed, the app may stop loading and/or live Shelly tracking may stop working.

## Normal startup steps

1. Double-click `start_sheartracker.bat`.
2. Wait for the browser to open automatically.
3. Leave the proxy/server command windows running.
4. Use the app in the browser.

## After pulling code updates

Before a trial, export any session you need and close the old tab and launcher windows. In VS Code open the Shear Tracker folder and use Terminal → New Terminal. Run `git branch --show-current`. If it shows `main`, run `git pull --ff-only origin main`. If Git reports a conflict, keep the existing files and resolve it before launching.

1. Check the pull completed successfully.
2. Close the old browser tab if needed.
3. Close old ShearTracker command windows if the app does not refresh properly.
4. Double-click `start_sheartracker.bat` again.
5. The browser should reopen automatically.
6. If the old version still appears, do a hard refresh.

Notes for common refresh issues:

- If the browser still shows the old version, it may be using a cached copy.
- A saved browser tab can sometimes reopen an older cached version.
- Hard reload / empty cache may be needed after updates.
- If the app says **localhost refused to connect**, the local web server is usually not running.
- If the page loads but live Shelly tracking fails, the proxy/helper may not be running, or the laptop may not be connected to the Shelly Wi-Fi/AP.

## What works without the Shelly

- You can use **Simulation mode** without a Shelly connection.
- You can use manual **Motor ON / Motor OFF** buttons for testing.
- Live automatic motor tracking requires both the Shelly connection and the proxy/helper running.

## Real Evo/Shelly connection workflow

1. **Power on the shearing plant.**  
   Plug in and power on the Heiniger Evo shearing plant. This also powers the Shelly inside the plant.
2. **Connect laptop Wi-Fi to `Shear-Tracker-Shelly`.**  
   If Windows says **No internet**, this is normal for this setup.
3. **On the laptop desktop/home screen, open `Shear Tracker Launcher`.**  
   Double-clicking it opens two command windows (`ShearTracker Web` and `ShearTracker Proxy`) and should also open a browser tab at: `http://localhost:8080/index.html`. That browser tab is the SHEΔR iQ Shear Tracker app.
4. **Keep command windows open.**  
   If they are closed, the app may stop loading or stop talking to the Shelly.
5. **In the app, open Settings → Connection Settings and confirm:**
   - Shelly IP: `192.168.33.1`
   - Endpoint Mode: `/rpc/Shelly.GetStatus (gen2+)`
   - Poll Interval: `200`
6. **Click `Test Connection`.**  
   You want: Connection `ok`, Motor `ON` or `OFF`, and a response time shown in ms.
7. **Return to Dashboard and set Simulation Mode = OFF.**
8. **Click `Start Run`.**
9. **Pull the Evo cord** to start the motor.  
   You should see Trigger state `ON` and current shear time counting.
10. **Stop the motor.**  
    You should see Trigger state `OFF` and a sheep entry added to Sheep Log.

Troubleshooting:

- **App does not open:** double-click `Shear Tracker Launcher` again and keep command windows open.
- **Test Connection fails:** confirm Wi-Fi `Shear-Tracker-Shelly`, Shelly IP `192.168.33.1`, Endpoint Mode `/rpc/Shelly.GetStatus (gen2+)`, and command windows still running.
- **Pulling cord does nothing:** confirm Simulation Mode is OFF, Start Run was clicked, and Test Connection says Connection `ok`.
- **Sheep is not logged:** logging happens only after motor ON then motor OFF, and only after the run has started.

## Plain-English architecture

```text
Browser app
→ local web server on localhost:8080
→ local proxy/helper on localhost:5000
→ Shelly device at 192.168.33.1
→ motor ON/OFF signals
```

Quick meaning of addresses:

- `localhost` means **this computer**.
- `8080` is the local app page.
- `5000` is the local Shelly helper/proxy.

## Record trial checklist

Use one tracker tab in the same Edge or Chrome profile at [localhost](http://localhost:8080/index.html). Keep the laptop on power and awake. Leave both command windows open. For an extra display use Windows + P → Duplicate. No second web session is needed. The app only monitors motor state.

### Rehearse before the attempt

1. Check **Runs & reports**, **Refereeing** and **? Help**. Find **Review events** in Sheep Log. If missing, press Ctrl + F5. Keep Autosave on. Set the session date, event, day target, Time System and Day Start Time. Select the mode before starting. For simulation use **5 min test** or **Custom test minutes**. For a real attempt use **Real run** with Simulation Mode off.
2. Start at 07:00 official time while the laptop shows another time. Press Start Run on the referee's go. After about 4 seconds press Motor ON, then Motor OFF about 30 seconds later. Expect one row with roughly 4 seconds catch, 30 shear and 34 total, ending about 07:00:34. Open **Timing → Adjust clock**. Press +1 s then −1 s. The clock should change and the row should stay intact. A Windows time adjustment during a simulation must not change measured durations.
3. Run a short simulation. Leave a sheep ON across the bell, then press OFF. Expect one last sheep and the break countdown already running. A new ON at or after the bell should add nothing. Hide the banner. Open history or a comparison. The break badge should remain visible. Leave one full break to run down. Expect warnings at 60 and 10 seconds and a fresh run without closing your review. Use **Skip Break for Testing** for other simulated breaks. It is unavailable in real mode.
4. You can skip **Refereeing** in practice. To test it, enter 50 official for this period, rating 1.2 and 3 rejected. Under **Rejection reasons**, add different reasons for rejects 1 and 3. Leave 2 blank. Save. Expect 50 official, 3 rejects and the original timed count. Check the next period number, PDF and History. Choose the earlier run for late results. Official totals sum the counts you enter. Live pace uses timed sheep less recorded rejects.
5. Confirm drink and cutter together on one row. Under **Review events** expect one of each and a single shared catch. Add a custom marker and check it can be reused. Compare a live run with another using Refresh live data. Confirm the default window is the shorter duration. Test full and custom periods.
6. **Export session** saves a JSON backup. Save it separately after each run. **Day PDF** saves the shareable report. Compare figures with referee notes. Verify files open without internet. If local storage fills up, export immediately. Do not clear browser data while relying on local saves.
7. Refresh during a practice run, then choose **Load Last Autosave** before starting anything else. Expect the last saved clock, completed rows and history. Manual Load Session and Import session open active runs paused. Break saves continue counting from their saved time. Unpause as appropriate, compare with the referee and use **Timing → Adjust clock** to enter the signed difference in seconds. A positive correction can cross the bell. A pause freezes the record clock. Sleep, a closed tab or Wi-Fi loss can miss transitions. Review the tally. Never add invented timings.
8. In a controlled equipment rehearsal connect to **Shear-Tracker-Shelly** and use the connection settings above. Start with motor OFF. Check ten normal ON/OFF cycles against an independent stopwatch. Expect ten rows and one per cycle. Record individual differences and any drift. Polling at 200 ms plus network and browser delays limits precision. Check starts and stops close to the bell separately.
9. Interrupt Wi-Fi during a practice cycle. Expect an unknown or uncertain signal, no fabricated completion and a note in the report. Reconnect. If ON is observed before OFF, the next catch can start at that OFF. If already OFF, the next shear may be logged only as a timing note until an OFF edge establishes a catch. Verify a complete subsequent cycle logs normally. Check motor tests in breaks add no sheep.
10. Disconnect the duplicated monitor during timing. The laptop should keep logging. Complete a full real-duration rehearsal on the intended equipment. Compare the clock with the referee at every bell. Keep independent records until satisfied with accuracy and recovery.

| System | Expected working periods at default start | Breaks in minutes |
| --- | --- | --- |
| 8 hours | 07:00–09:00, 09:30–11:30, 12:30–14:30, 15:00–17:00 | 30, 60, 30 |
| 9 hours | 05:00–07:00, 08:00–09:45, 10:15–12:00, 13:00–14:45, 15:15–17:00 | 60, 30, 60, 30 |

**Stop Run** ends timing manually. **Finish Run / Break** can deliberately start the break early and move the next start. Let the schedule advance automatically during the trial. **Start New Day** clears the current record and replaces that date's autosave. Export first.

### Timing while reviewing

For livestream practice keep the tracker window selected. In Simulation Mode press **0** to start shearing and **Enter** to finish, including while viewing graphs, reports or Settings. Click outside form fields first. Numbers and Enter inside notes and fields belong to the form. In real mode try typing a note against sheep 1 as sheep 2 finishes and sheep 3 starts. Save it and check each complete cycle appears once and only sheep 1 has the note. The physical cord works independently of keyboard focus while the tracker is running. Keep the browser tab open and visible.

### Automated checks

Run `node tests/trial.cjs` and `node tests/offline.cjs` with Node 22 or newer from the project folder. These simulate the page controls, clock, motor readings and cache. They use the bundled PDF libraries. No packages or physical devices are needed. Hardware, browser layout and Windows launch tests remain separate.

### Run start, official pause and completed-run review (29 Dec 2026)

- **Automatically start next run at the bell** is on by default. Turn it off if you need manual control. At zero the break waits; Start Next Run uses the scheduled start even if clicked late. In simulation, Start Next Run early advances to the scheduled time. In real mode an early start requires confirmation that the referee changed the schedule.
- **Pause** freezes the official clock, run and break immediately. It does not operate the Shelly or alter the official referee clock. Motor readings cannot count while paused. If a sheep is unfinished, use **Resume same sheep** or **Discard unfinished sheep / resume**. Resume same sheep requires an OFF reading followed by the actual ON; a known measured segment is retained and the stoppage excluded. An uncertain segment is not included in timed sheep statistics. Use referee counts separately and signed clock adjustments for any authorised allowance. Export backups and keep Autosave enabled.
- **Review Run** (latest completed) or **Run History** (any completed run) opens saved results independent of current live input. Choose review panels to hide/show sections without changing recorded data. Review includes quarter counts, timing and pace, target, marker combinations, pen fill history, refereeing and expandable sheep log. Visibility is stored in this browser. Late corrections are available on reopening the review.
- Separate crew display and pen refill planner improvements remain future work. Continue using Windows Duplicate for the trial. Complete the physical rehearsal before relying on the new controls.

### Run Review workspace and PDF reports

- **Review Run** and **Run History** open maximised. Restore the window to move it by its title bar or resize it from any edge or corner. Double-click the title bar to maximise or restore. Minimise to a restore button, use Full screen to enter browser fullscreen (maximised fallback), or close it.
- **Choose review panels** hides sections. Each section has width and detail height controls, up/down ordering and collapse. The layout adapts to the available width; your selections and window geometry are saved on this browser. Reset layout restores the panel defaults. These settings never remove recorded data.
- Read the performance cards, first/second-half timing comparisons, 15-minute actual/required counts, pace and pen-refill graphs. Green indicates a measured improvement or target met; red indicates slower timing or a target shortfall. Missing information is N/A, not zero. Counts are physical timed counts unless labelled official. Pen refill graphs separate confirmed amounts and clean before/after catch samples; they do not prove causation.
- Use Export PDF from a review, Day PDF from the reports toolbar, or PDF from Compare runs. Select run, day or the last refreshed comparison, then choose the report sections or Summary only. Save PDF generates a local A4 file; no internet or printer required. The old live-dashboard Export PDF remains available separately. Older saves may lack measured target or refill data. Keep JSON backups for recovery and original text (the built-in PDF font simplifies macrons).
- Test on Windows before trial: resize, move, minimise, restore, maximise and enter/exit fullscreen; try a narrow window, hide/reorder panels, reopen the review and check that a new sheep still records normally. Export a run, day and matched comparison with different sections and open each downloaded PDF. Optional real browser test: `node tests/browser.cjs` (Playwright and Chromium required).

### Run Review refinements (29 Dec 2026)

- The review and history windows have their own zoom buttons in the title bar: 60% to 150%, reset to 100%, independent of dashboard zoom. The browser remembers each review's zoom. Use the panel ? button for help and gear for width/height; change position with the arrows.
- **15-Minute Results** shows whole sheep completed and fractional progress separately. Progress uses the proportion of each recorded shearing interval within the quarter; a sheep crossing a boundary contributes to both in proportion, with no double-counting. The final late sheep still counts as completed but progress ends at the bell. If a saved interval cannot be reconstructed, progress shows N/A rather than guessing. The live progress estimate remains unchanged.
- **Run Pace Graph** uses the archived individual sheep, the same target and graph scale rules as the dashboard; select full run, last 15/30 minutes, custom range or compare periods. Select a point for official time, catch/shear/total and notes. The PDF shows the full individual-sheep plot. Timing and sheep progress display three decimal places; official counts remain whole.
- **Drink, Cutter & Comb** expands individual occurrences; **Other Events & Notes** contains custom events and notes. Shear start/finish are associated official times, not an exact event onset. Running catch average includes recorded catches to that sheep. Shared catches count for each marker but only solo catches enter the solo average; shared combinations have their own averages. Older judging records are shown without inventing official totals.
- PDF uses shared results and labels. Select individual activity history and refill graphs/history when detailed records are needed. Browser zoom and panel settings do not affect PDF scale or any recording.

**Run Review layout (30 Dec 2026):** Review settings holds zoom and visible panels; each panel has help, collapse and a gear menu for width, height and order. The new default arrangement resets earlier panel sizes/order without changing recordings. Green/red values compare to the named target or run average; the amber dashed line is required pace. Open Detailed 15-minute results for the fractional and whole-sheep table. Marker times are recorded on saving against the official clock; older markers show the associated sheep finish with a source label. PDF reports use the same measurements and palette.

**Run Review and incident notes (30 Dec 2026):** Performance Averages includes quickest and slowest total time per sheep, with the official finish time. Switch the 15-minute chart to Difference from target for a signed comparison. The Run Pace Graph can show averages and quarter boundaries; select a longest faster/slower stretch to highlight it and its associated notes. The PDF includes full-run pace statistics and both quarter chart views. Performance Trends summarises saved observations, with original detail available on expansion.

In the sheep marker editor, choose **Incident / custom** and type part of an incident label to filter remembered choices (e.g. handpiece kicked off, awkward catch, sheep not released cleanly). Add a new label or select a previously saved note to avoid repeated typing. Saved labels and notes are remembered on this browser, separately from the actual sheep records. Keep routine drink/cutter/comb markers alongside incidents: a routine catch is not excluded simply because an incident was noted on the same sheep. Multiple routine markers on one catch are still grouped separately from solo averages. Historical free text is kept as entered; the app does not decide what caused a slower sheep. Timing shortcuts and live recording are unchanged.

**Review detail and report presets:** The Difference from target and Cumulative difference from target charts use a marked, symmetric sheep scale. Zero is on target; the same unit on either side has the same length. A shaded pace-chart area identifies the selected sheep or period; Clear selection removes it, and View selected sheep opens the relevant log rows. Reference lines have direct labels. Fastest/slowest cards include saved markers and notes. Performance Trends compares each consecutive five-sheep block with the previous five (at least four moving in the same direction, and a mean change of at least 0.2 seconds), separately for catch, shear and total. Saved live observations remain available separately; none of these comparisons establishes a cause.

Refill history includes official times and the average interval between confirmed refills where measured elapsed data exists. Routine activity intervals use associated sheep shear-start elapsed times as a consistent approximation, not a measured drink or cutter-change onset. Missing timing breaks a comparison. New event entries show the recorded official clock at save; older entries show associated sheep finish explicitly. Free-text observations display their actual wording; use Review / reclassify saved markers to confirm a routine marker or incident in historical data. The original notes remain unless you edit them. Export PDF offers Quick review, Performance report and Full detailed report, or individual sections; print charts are static full-run views. The report uses local branding when available.

**Routine activity cadence and review summary:** A comb/handpiece change is also a fresh cutter, so cutter replacement intervals include it. A drink recorded as a routine marker, or as the exact legacy note "Drink" alongside a gear change, counts once in the drink history; longer free text remains an observation for operator review. Shared catches are not used as solo catch averages. The original saved markers and notes are unchanged. Planned intervals are shown when captured in the run's settings; older runs without them show N/A. The review does not change live reminders.

The summary places timed sheep, rejects and official count together. Target status and average pace use the physical timed count, not a partial referee total. Select 60, 30, 15 or 5 minutes for the equivalent average and required pace over the run, not the individual block results. Refill history also shows shortest/longest intervals, average sheep between refills and a time-between-refills graph. Sustained trends compare adjacent clean five-sheep blocks, omitting marked observations and isolated outliers; slower observed incidents and subsequent clean catches are reported separately, without claiming causation.

**Quality rating in Run Review:** The top summary shows the latest numeric liaison rating by reported period, the day average of confirmed numeric ratings. Refereeing Results retains each reported period, entry time, accepted count, rejects, rating and actual official warnings. Judging normally starts every 30 minutes, but period numbers follow receipt order and do not establish exact judging times or coverage. Legacy scores stay visible as unconfirmed, and practice without a liaison rating displays Not confirmed. The day average is calculated from the ratings received so far, not an official aggregate rating.

**Live TV:** Open Live TV from the dashboard and allow its pop-up. On Windows select Extend (Win+P), move the pop-up to the TV, and select Full screen. Keep the operator dashboard open. Select the split-circle icon beside the clock to change the theme; the preference is remembered independently. Use the adjacent full-screen icon to enter or exit full screen. Simulation mode is shown only in the operator dashboard. The official clock, run/day counts, confirmed referee results and quality ratings stay visible. Current sheep time includes the live catch and shear and changes from green to red when it exceeds required time. Catch/shear trends compare the latest five sheep with earlier sheep in the current run, coloured only for a sustained change. Time ahead/behind target converts completed estimated pace count versus elapsed target into seconds; it is not projected target-catch time. Predicted daily count is beside today's tally. Pen count and sheep until refill are separate; refill instructions come from the operator's automatic planner. The final refill forecast is shown only in the final 30 minutes with sufficient timing and catch data. The planning margin is 10 seconds before the bell; the displayed actual estimated margin can be larger. The old fixed refill time setting is retired; actual refill confirmations and manual quantity/count corrections remain available. The refill number pulses yellow for the dashboard's two/one-sheep warning and refill-due cue, without a coloured panel; it returns to neutral after the dashboard clears the reminder. Drink and gear-change reminders use static icons and emphasis, not flashing. The latest five sheep show confirmed drink, cutter, comb/handpiece and refill icons; a full gear change uses one comb icon and an exact legacy Drink note beside a gear change also shows a drop. During a break, the screen shows the countdown, next scheduled start and completed run result, retaining the run graph and daily totals. The next run follows the operator's auto-start setting. Missing referee results show a dash. The 16:9 canvas fits without scrolling; other aspect ratios have margins. The TV is read-only and requests a fresh dashboard snapshot every 200 ms while Chrome allows it. The TV uses the operator's published current cycle sample, official clock, day projection, pace graph points and alert decisions. Both windows paint the dashboard’s timestamped sample on each available display frame, advancing only its known catch or shear phase and official/run/break clocks. A new operator sample replaces the previous one; no recorded timing comes from the TV. The display stops advancing if a moving sample is over 1.25 seconds old; a pause or completed day holds its values until the next genuine operator update. Actual motor changes and clock corrections arrive with the next feed response. Reopen both windows after updating the app to use the same feed version. A short delay shows a yellow retrying notice; after eight seconds the notice turns red. Figures stay frozen and dim until a fresh reply arrives. Retry now requests fresh data; if the dashboard was closed, open Live TV again from the dashboard. A visible TV is not proof the motor feed is healthy: keep the laptop awake, operator dashboard open and visible, and verify Shelly and official tally independently. The pace graph totals count only valid plotted sheep against the required total time (equal counts as on target).

**Live TV — completed pace and daily records:** Time gained / lost (three decimal places, in seconds) adds the difference between each completed sheep's actual catch + shear time and the required cycle for the current run. It holds steady during the next sheep; Current sheep time and predicted catches still update live. The daily fastest and slowest completed timings remain below the run pace chart across runs. A new daily fastest after the first sheep displays a silent five-second highlight with its improvement; saved-session recovery restores the stats without replaying old highlights. The figures are physical timed sheep, not official accepted tallies. TV uses centred sentence-case card headers on shallow neutral strips, separated from the prominent values by a fine divider. The large official clock has a centred label, and the small theme-matched SHEAR iQ logo is centred across the whole screen. Artwork and the shared app favicon are cached for offline use.
