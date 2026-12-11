# Mixtime

A browser-based DJ set duration calculator for [rekordbox](https://rekordbox.com/) collections.

**[Open Mixtime → eirinnm.github.io/mixtime](https://eirinnm.github.io/mixtime/)**

No installation required — runs entirely in your browser.

## Usage

1. Go to **[eirinnm.github.io/mixtime](https://eirinnm.github.io/mixtime/)**.
2. Export your rekordbox collection: **File → Export Collection in xml format**.
3. Drag and drop the exported XML file onto the Mixtime window, or click **Browse for file**.
4. Browse your playlists in the left panel and click one to view its tracks.
5. Check the tracks you plan to play in your set. Click a row (or its checkbox) to toggle it; hold **Shift** and click another row to select the whole range between the two.
6. The summary bar at the bottom shows the estimated duration of your selection.

## Set builder

Select tracks in a playlist, then click **Add selected to set** to append them to the right-hand panel. Add tracks from different playlists; adding the same track again creates a separate set entry. The playlist checkboxes are cleared after adding tracks.

The set builder starts collapsed. It expands the first time you add tracks, and the arrow buttons in the panel header and on the collapsed rail collapse and expand it again at any time. While collapsed, the rail shows how many tracks the set holds.

- Each entry starts with the current **Performance BPM**. Change its **Played BPM** to estimate its active duration at that tempo. Leave it blank to use native tempo. The two preset buttons next to the field fill it in for you: the first shows the track's own BPM (for example **136**) and resets the entry to native tempo, the second (for example **128**) applies the current performance BPM. Tracks without source BPM data show **—** and keep their native active duration.
- Drag the handle to reorder entries, or use the up/down buttons. Remove individual entries with **×**, or use **Clear set**.
- The panel shows the set's track count and total adjusted duration. This is separate from the footer, which still summarises the current playlist selection. Transition overlaps are not subtracted.
- The set entries, their order, metadata and played BPM are saved in this browser's local storage, so they remain available after a refresh. Load a collection XML and expand the panel to reveal the saved set in the builder. The collection itself and playlist checkboxes are not saved. Loading another collection does not change existing set entries; remove and re-add an entry to update its metadata or cue-derived duration.
- Choose **CSV** or **Plain text**, then click **Export**. Exports follow the set order and include durations and cumulative start times. CSV also includes native and played BPM. All export generation stays in the browser.

Browser storage is specific to this site and browser; private browsing, storage restrictions or clearing site data can prevent persistence. A warning appears if saving or restoring fails.

## Duration estimates

Three duration values are shown for the selected tracks. They pulse whenever the selection changes, so it is easy to spot the new totals in the footer.

| Metric | Description |
|---|---|
| **Total duration** | Simple sum of full track lengths, ignoring any cue points. |
| **Active duration** | Sum of each track's *active section* (between its entry and exit marks — see below). This is the best estimate of how long you will actually play each track. |
| **Performance BPM duration** | The active duration adjusted for the tempo at which you intend to play the set. Enter your target BPM in the field on the right. Tracks are scaled proportionally: a track with an average BPM of 120 played at a performance BPM of 130 will last approximately 120/130 × its active duration. Tracks with no BPM data are included at their native active duration. |

## Entry and exit mark logic

The *active section* of a track is the portion between its **entry mark** and **exit mark**. These are derived from the cue points and loop markers you have set in rekordbox.

Both regular cue points (`Type 0`) and loop markers (`Type 4`) are considered. As in rekordbox, a **memory marker** has no colour slot assigned (internal `Num = -1`), while a **hot cue** occupies a labelled slot (A–H, internal `Num = 0–7`).

### Entry mark

The entry mark represents the point where you would typically bring the track in during a mix.

1. Find all memory markers in the **first half** of the track. If any exist, the entry mark is the **earliest** one.
2. If there are no memory markers in the first half, find all hot cues in the first half. The entry mark is the **earliest** one.
3. If neither is found, the entry mark is the **start of the track** (0:00).

### Exit mark

The exit mark represents the point by which you would typically have transitioned out of the track.

1. Find all memory markers in the **second half** of the track. If any exist, the exit mark is the **last** one.
2. If there are no memory markers in the second half, find all hot cues in the second half. The exit mark is the **first** one.
3. If neither is found, the exit mark is the **end of the track**.

### Track view

Each track row displays a horizontal bar showing the structure of the track at a fixed scale of 12 minutes:

- **Red** — the section before the entry mark
- **Green** — the active section (entry to exit)
- **Red** — the section after the exit mark

This gives a quick visual sense of how much of each track is "used" and how track lengths compare to one another.

## Development checks

The focused regression tests use Node.js and `jsdom`. With those available locally, run:

```powershell
node --test set-builder.test.cjs
```

## Notes

- All processing happens locally in your browser. No data is uploaded anywhere.
- Tracks that appear in multiple playlists share the same parsed cue data from the collection.
- A track may appear more than once in a single rekordbox playlist; Mixtime handles this correctly.
