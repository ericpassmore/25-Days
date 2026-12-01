const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname,'..');
const context = {window:{},Date};
vm.runInNewContext(fs.readFileSync(path.join(root,'content.js'),'utf8'), context);
const {isOpen,unlockTime} = context.window.AdventureSchedule;
assert.equal(context.window.ADVENTURE_DAYS.length,25);
for(let day=1;day<=25;day++){
  const expected=Date.UTC(2026,11,day,8);
  assert.equal(unlockTime(day),expected);
  assert.equal(isOpen(day,expected-1),false);
  assert.equal(isOpen(day,expected),true);
  assert.equal(isOpen(day,Date.UTC(2027,0,1)),true);
  assert.ok(fs.existsSync(path.join(root,`day-${String(day).padStart(2,'0')}.html`)));
}
assert.equal(context.window.RACES.length,12);
assert.equal(context.window.RACES[3][0],'Lizard');
assert.equal(context.window.CLASSES.length,8);
assert.equal(context.window.ADVENTURE_DAYS[1].intro.includes('inspiration, not rules'),true);
console.log('All 25 unlock boundaries, day files, and character choices passed.');
