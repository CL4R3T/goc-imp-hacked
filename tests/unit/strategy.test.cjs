const assert = require('node:assert/strict');
const {settings, rank, candidates, wheelPlan} = require('../../src/core/strategy.cjs');
const r = require('../../src/rules/impossible-rules.cjs');
const {seed} = require('../../examples/event.json');
const base = settings();
assert.equal(base.mode, 'manual');
assert.equal(base.cardValue, 100);
assert.deepEqual(settings({weights:{coin:-2}, reserve:-1, tokenCost:null, mode:'unknown'}), base);
assert.deepEqual(settings(JSON.parse(JSON.stringify(base))), base);
const make = (id, cardId, megas, afterTurns = 1) => ({
  id, cardId, isNew:!!cardId, megas, afterTurns, timestamp:0, game:'coin',
});
const plans = [make('A','a',120), make('A2','a',110), make('B','b',70), make('C',null,200), make('D',null,130)];
const order = overrides => rank(plans, settings(overrides)).map(p => p.id).join('');
assert.equal(order({}), 'ACB');
assert.equal(order({ranking:'card'}), 'ABC');
assert.equal(order({ranking:'mega'}), 'CAB');
assert.equal(order({cardValue:0}), 'CAB');
const tie = [make('duplicated',null,200,0),make('new','n',200,1)];
assert.equal(rank(tie, settings({cardValue:0}))[0].id,'duplicated');
assert.equal(rank(tie, settings({ranking:'mega'}))[0].id,'new');
assert.equal(rank(Array.from({length:8}, (_, i) => make(i,'card'+i,i)), base).length, 5);
const event = {id:'e', seed, seedVersion:1, probability:r.IMPOSSIBLE_THRESHOLD_PERCENT/32, source:'coin'};
assert.ok(candidates(event, {}, {}, base).every(p => p.game === 'coin'));
assert.deepEqual(candidates({...event,chain:{claimed:true}}, {}, {}, base), []);

const state = {source:'coin', seed, megas:200, available:r.WHEEL_SOURCES, unlocked:true, tokens:12};
const choose = (changes, s = {}) => wheelPlan({...state,...s}, settings(changes));
assert.equal(choose({}).spin, false);
assert.equal(choose({wheel:'target',target:'coin'}).spin, false);
assert.equal(choose({wheel:'target',target:'dart',reserve:12}).spin, false);
assert.equal(choose({wheel:'target',target:'lottery',reserve:12}).spin, true); // Free at floor
assert.equal(choose({wheel:'target',target:'lottery',reserve:13}).spin, false); // Even free is forbidden
assert.equal(choose({wheel:'target',target:'dart',reserve:11}).cost, 1);
assert.deepEqual(choose({wheel:'none',target:'dart',weights:{dart:10},tokenCost:0}),
  {source:'coin',spin:false,cost:0,removedSources:[],value:200,reason:'直接领取'});
assert.equal(choose({wheel:'target',target:'dart'}, {unlocked:false}).spin, false);
assert.equal(choose({wheel:'target',target:'dart'}, {available:['coin']}).spin, false);
assert.equal(choose({weights:{dart:1.25},tokenCost:50}).spin, false); // Direct wins ties
assert.equal(choose({weights:{dart:1.25},tokenCost:49}).source, 'dart');
assert.equal(choose({weights:{dart:2,lottery:2},tokenCost:0}).source, 'lottery'); // Cheaper Roll wins
assert.equal(choose({weights:{dart:4,lottery:2},reserve:12}).source, 'lottery');
console.log('Strategy settings, settlement ranking and wheel decisions passed.');
