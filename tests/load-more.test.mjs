'use strict';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const registry = new Map();
const storage = new Map();

function makeRoot() {
  return {
    innerHTML: '',
    querySelector() { return null; },
    querySelectorAll() { return []; },
  };
}

global.HTMLElement = class {
  attachShadow() { this.shadowRoot = makeRoot(); }
};
global.window = { addEventListener: () => {}, removeEventListener: () => {}, customCards: [] };
global.document = { createElement: () => ({}) };
global.requestAnimationFrame = (callback) => callback();
global.localStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
};
global.customElements = { define: (name, constructor) => registry.set(name, constructor) };

const source = fs.readFileSync(new URL('../camera-events-card.js', import.meta.url), 'utf8');
vm.runInThisContext(source, { filename: 'camera-events-card.js' });
const CameraEventsCard = registry.get('camera-events-card');

function calendarEvent(timestamp, eventId) {
  return {
    start: { dateTime: timestamp },
    end: { dateTime: timestamp },
    summary: 'Person',
    description: `Status: LEAD\nCamera: Driveway\nDetection: person\nTime: ${timestamp.slice(11, 19)}\nPath: driveway\nLeadTime: ${timestamp}`,
    location: `/api/unifiprotect/thumbnail/nvr/${eventId},Driveway`,
    uid: eventId,
  };
}

// Leads spaced far apart so each is its own group.
function events(count) {
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const d = new Date(Date.UTC(2026, 11, 5, 23, 0, 0) - i * 30 * 60000);
    out.push(calendarEvent(d.toISOString().replace('.000Z', '+00:00'), `lead-${i}`));
  }
  return out;
}

async function cardWith(maxEvents, count, extra = {}) {
  storage.clear();
  const card = new CameraEventsCard();
  card.setConfig({ calendar_entity: 'calendar.camera_events', max_events: maxEvents, default_view_mode: 'alerts', ...extra });
  const list = events(count);
  card._hass = {
    callApi: async () => ({ service_response: { 'calendar.camera_events': { events: list } } }),
    states: {},
  };
  card._fetchPersonHistory = async () => [];
  card._computePersonContexts = () => {};
  await card._loadEvents();
  return card;
}

function hasLoadMore(card) {
  return card.shadowRoot.innerHTML.includes('class="load-more"');
}

async function main() {
  // A preview card capped at 3 must not offer a Load More that can never add anything.
  const preview = await cardWith(3, 10);
  assert.equal(preview._getDisplayedGroups().length, 3);
  assert.equal(hasLoadMore(preview), false, 'Load More shown on a card already at max_events');
  console.log('PASS: no dead Load More when max_events is reached');

  // A card below its cap shows Load More, and one click adds the next 50.
  const full = await cardWith(200, 120);
  assert.equal(full._getDisplayedGroups().length, 50);
  assert.equal(hasLoadMore(full), true);
  full._displayLimit += 50; full._render();
  assert.equal(full._getDisplayedGroups().length, 100);
  assert.equal(hasLoadMore(full), true);
  full._displayLimit += 50; full._render();
  assert.equal(full._getDisplayedGroups().length, 120);
  assert.equal(hasLoadMore(full), false, 'Load More must hide once every group is shown');
  console.log('PASS: Load More pages by 50 and hides when all are shown');

  // More groups than the cap: stop offering Load More at the cap.
  const capped = await cardWith(100, 150);
  capped._displayLimit += 50; capped._render();
  assert.equal(capped._getDisplayedGroups().length, 100);
  assert.equal(hasLoadMore(capped), false, 'Load More shown after reaching max_events');
  console.log('PASS: Load More hides at max_events');

  // Home preview: 3 first, Load More adds page_size, up to max_events.
  const home = await cardWith(100, 40, { initial_events: 3, page_size: 20 });
  assert.equal(home._getDisplayedGroups().length, 3);
  assert.equal(hasLoadMore(home), true);
  home._displayLimit += home._pageSize(); home._render();
  assert.equal(home._getDisplayedGroups().length, 23);
  home._displayLimit += home._pageSize(); home._render();
  assert.equal(home._getDisplayedGroups().length, 40);
  assert.equal(hasLoadMore(home), false);
  await home._loadEvents();
  assert.equal(home._getDisplayedGroups().length, 3, 'Manual refresh returns to initial_events');
  console.log('PASS: initial_events and page_size');
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
