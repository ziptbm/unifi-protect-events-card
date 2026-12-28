const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function load() {
  let Card;
  const context = {HTMLElement: class {}, window: {}, console: {info() {}},
    customElements: {define(name, cls) { if (name === 'camera-events-card') Card = cls; }},
    document: {createElement() { return {}; }}, encodeURIComponent};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'camera-events-card.js'), 'utf8'), context);
  return Card;
}
const Card = load();
test('renders punctuation literally in labels and event attributes', () => {
  const c = Object.create(Card.prototype);
  const id = 'A"B';
  c._thumbnailCache = new Map();
  c._personContextMap = new Map([[id, 'Sam & Alex']]);
  c._formatTime = () => '12:00';
  const html = c._renderEvent({event_id:id, camera_friendly:'Side <West>', detection_type:'person', status:'active'}, true, false, 2);
  assert.ok(html.includes('Side &lt;West&gt;'));
  assert.ok(html.includes('Sam &amp; Alex'));
  assert.ok(html.includes('data-id="A&quot;B"'));
});
