const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');

function setup(storage = new Map()) {
  const html = fs.readFileSync(require('node:path').join(__dirname, 'index.html'), 'utf8');
  const dom = new JSDOM(html);
  let factory;
  const downloads = [];
  const context = {
    Blob,
    URL: { createObjectURL: blob => { downloads.push({ blob }); return 'blob:test'; }, revokeObjectURL() {} },
    setTimeout: callback => callback(),
    document: { addEventListener: (_, callback) => callback(), body: { appendChild() {} },
      createElement: () => ({ click() { downloads.at(-1).filename = this.download; }, remove() {} }) },
    Alpine: { data: (_, callback) => { factory = callback; } },
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    DOMParser: dom.window.DOMParser,
    confirm: () => true,
  };
  vm.runInNewContext(dom.window.document.querySelector('body > script').textContent, context);
  const app = factory();
  app.init();
  return { app, storage, downloads, dom };
}
const track = { id: '1', name: 'Track, "One"', artist: 'Artist', totalTime: 300, activeDuration: 240, avgBpm: 120 };

function selectionApp() {
  const { app } = setup();
  app.tracks = Object.fromEntries(['a', 'b', 'c', 'd'].map(id => [id, { ...track, id }]));
  app.selectedPlaylist = { trackKeys: ['a', 'b', 'c', 'd'] };
  return app;
}

test('shift-click selects the range between the anchor and the clicked row', () => {
  const app = selectionApp();
  app.handleTrackSelect({ shiftKey: false }, 1);
  assert.deepEqual([...app.selectedTrackIds], ['b']);

  app.handleTrackSelect({ shiftKey: true }, 3);
  assert.deepEqual([...app.selectedTrackIds], ['b', 'c', 'd']);

  // The anchor stays put, so shift-clicking above it extends backwards.
  app.handleTrackSelect({ shiftKey: true }, 0);
  assert.deepEqual([...app.selectedTrackIds], ['b', 'c', 'd', 'a']);

  // Plain clicks still toggle and move the anchor.
  app.handleTrackSelect({ shiftKey: false }, 0);
  assert.deepEqual([...app.selectedTrackIds], ['b', 'c', 'd']);
  app.handleTrackSelect({ shiftKey: true }, 1);
  assert.deepEqual([...app.selectedTrackIds], ['b', 'c', 'd', 'a']);
});

test('shift-click without an anchor behaves like a plain toggle', () => {
  const app = selectionApp();
  app.handleTrackSelect({ shiftKey: true }, 2);
  assert.deepEqual([...app.selectedTrackIds], ['c']);
  app.selectionAnchor = 99;
  app.handleTrackSelect({ shiftKey: true }, 0);
  assert.deepEqual([...app.selectedTrackIds], ['c', 'a']);
});

test('selection changes pulse the footer durations', () => {
  const app = selectionApp();
  assert.equal(app.pulsePhase, '');
  app.handleTrackSelect({ shiftKey: false }, 0);
  assert.equal(app.pulsePhase, 'a');
  app.handleTrackSelect({ shiftKey: true }, 2);
  assert.equal(app.pulsePhase, 'b');
  app.handleTrackSelect({ shiftKey: false }, 0);
  assert.equal(app.pulsePhase, 'a');
  // Re-assigning the same ids is not a change, so nothing pulses.
  app.updateSelection(app.selectedTrackIds.slice());
  assert.equal(app.pulsePhase, 'a');
});

test('track rows and footer durations are wired to the selection and pulse hooks', () => {
  const { dom } = setup();
  const mainMarkup = [...dom.window.document.querySelectorAll('main template')]
    .map(t => t.innerHTML).join('');
  assert.match(mainMarkup, /handleTrackSelect\(\$event, i\)/);
  const footer = dom.window.document.querySelector('footer').innerHTML;
  assert.equal(footer.match(/value-pulse-/g).length, 3);
});

test('adds selections, permits repeated entries, adjusts BPM and persists order', () => {
  const { app, storage } = setup();
  app.tracks = { '1': track };
  app.performanceBpm = 128;
  app.selectedTrackIds = ['1'];
  app.addToSet();
  assert.equal(app.setDuration, 225);
  assert.equal(app.selectedTrackIds.length, 0);
  app.selectedTrackIds = ['1'];
  app.addToSet();
  app.setPlayedBpm(0, '160');
  assert.equal(app.setTrackDuration(app.setlist[0]), 180);
  app.startSetDrag({ dataTransfer: { setData() {} } }, 0);
  app.dropSetTrack(1);
  assert.equal(app.setlist[1].playedBpm, 160);
  const restored = setup(storage).app;
  assert.equal(restored.fileLoaded, false);
  assert.equal(restored.setlist.length, 2);
  assert.equal(restored.setlist[1].playedBpm, 160);
  restored.moveSetTrack(restored.setlist[1].key, -1);
  assert.equal(restored.setlist[0].playedBpm, 160);
  restored.removeSetTrack(restored.setlist[0].key);
  assert.equal(restored.setlist.length, 1);
  restored.clearSet();
  assert.equal(setup(storage).app.setlist.length, 0);
});

test('set builder panel starts collapsed and opens when tracks are added', () => {
  const { app, dom } = setup();
  assert.equal(app.setPanelOpen, false);
  app.tracks = { '1': track };
  app.addToSet();
  assert.equal(app.setPanelOpen, false);
  app.selectedTrackIds = ['1'];
  app.addToSet();
  assert.equal(app.setPanelOpen, true);
  app.setPanelOpen = false;
  app.selectedTrackIds = ['1'];
  app.addToSet();
  assert.equal(app.setPanelOpen, true);

  const aside = dom.window.document.querySelector('aside[aria-label="Set builder"]');
  const toggles = [...aside.querySelectorAll('template')]
    .flatMap(t => [...t.content.querySelectorAll('button[aria-label]')])
    .map(b => b.getAttribute('aria-label'))
    .sort();
  assert.deepEqual(toggles, ['Collapse set builder', 'Expand set builder']);
});

test('preset buttons switch an entry between native and performance BPM', () => {
  const { app, dom } = setup();
  app.tracks = { '1': track };
  app.performanceBpm = 140;
  app.selectedTrackIds = ['1'];
  app.addToSet();
  assert.equal(app.setlist[0].playedBpm, 140);
  assert.equal(app.setDuration, 240 * 120 / 140);

  app.useNativeBpm(0);
  assert.equal(app.setlist[0].playedBpm, null);
  assert.equal(app.setDuration, 240);

  app.performanceBpm = 150;
  app.usePerformanceBpm(0);
  assert.equal(app.setlist[0].playedBpm, 150);
  assert.equal(app.setDuration, 240 * 120 / 150);

  app.usePerformanceBpm(999);
  assert.equal(app.setlist.length, 1);

  app.performanceBpm = 0;
  app.usePerformanceBpm(0);
  assert.equal(app.setlist[0].playedBpm, null);

  assert.equal(app.nativeBpmLabel({ avgBpm: 136 }), '136');
  assert.equal(app.nativeBpmLabel({ avgBpm: 130.12 }), '130.1');
  assert.equal(app.nativeBpmLabel({ avgBpm: 0 }), '—');

  const aside = dom.window.document.querySelector('aside[aria-label="Set builder"]');
  const markup = [...aside.querySelectorAll('template')].map(t => t.innerHTML).join('');
  assert.match(markup, /useNativeBpm\(item\.key\)/);
  assert.match(markup, /usePerformanceBpm\(item\.key\)/);
});

test('blank/invalid played BPM and missing source BPM use native duration', () => {
  const { app } = setup();
  app.tracks = { '1': track };
  app.selectedTrackIds = ['1'];
  app.addToSet();
  for (const value of ['', '-1', 'Infinity', 'invalid']) {
    app.setPlayedBpm(0, value);
    assert.equal(app.setDuration, 240);
  }
  app.setlist[0].track.avgBpm = 0;
  app.setPlayedBpm(0, '140');
  assert.equal(app.setDuration, 240);
});

test('CSV escapes quotes, newlines and formulas; text has cumulative timings', () => {
  const { app } = setup();
  app.tracks = { '1': track, '2': { ...track, id: '2', name: '=FORMULA\nTitle' } };
  app.selectedTrackIds = ['1', '2'];
  app.addToSet();
  const csv = app.buildSetExport('csv');
  assert.ok(csv.includes('"Track, ""One"""'));
  assert.ok(csv.includes('"\'=FORMULA\nTitle"'));
  assert.ok(csv.includes('"3:45","3:45"'));
  const txt = app.buildSetExport('txt');
  assert.ok(txt.includes('2. =FORMULA Title'));
  assert.ok(txt.includes('Total: 7:30 (2 tracks)'));
});

test('corrupt or unavailable storage is nonfatal', () => {
  const { app } = setup(new Map([['mixtime-set-v1', '{']]));
  assert.equal(app.setlist.length, 0);
  assert.ok(app.storageError);
  const failing = new Map();
  failing.set = () => { throw new Error('Quota'); };
  const second = setup(failing).app;
  second.saveSet();
  assert.ok(second.storageError);
});

test('existing XML parser and selection summaries still work without changing a saved set', () => {
  const { app } = setup();
  const xml = '<DJ_PLAYLISTS><COLLECTION><TRACK TrackID="1" Name="Example" TotalTime="300" AverageBpm="120"><POSITION_MARK Type="0" Num="-1" Start="30"/><POSITION_MARK Type="4" Num="-1" Start="270"/></TRACK></COLLECTION><PLAYLISTS><NODE Type="0" Name="ROOT"><NODE Type="1" Name="Playlist"><TRACK Key="1"/><TRACK Key="1"/></NODE></NODE></PLAYLISTS></DJ_PLAYLISTS>';
  app.parseXml(xml);
  app.selectPlaylist(app.flatTree[0]);
  assert.equal(app.currentTracks.length, 2);
  app.toggleSelectAll();
  assert.equal(app.nativeDuration, 240);
  assert.equal(app.perfDuration, 225);
  app.addToSet();
  app.parseXml(xml);
  assert.equal(app.setlist.length, 1);
  assert.equal(app.setDuration, 225);
});

test('export creates CSV and text downloads with the expected content', async () => {
  const { app, downloads } = setup();
  app.tracks = { '1': track };
  app.selectedTrackIds = ['1'];
  app.addToSet();
  for (const format of ['csv', 'txt']) {
    app.exportFormat = format;
    app.exportSet();
    const download = downloads.at(-1);
    assert.equal(download.filename, `mixtime-set.${format}`);
    assert.equal(await download.blob.text(), app.buildSetExport(format));
  }
});
