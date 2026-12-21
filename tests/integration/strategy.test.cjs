const assert = require('node:assert/strict');
const fs = require('node:fs');
const {loadPlaywright, browserLaunchOptions, rootPath} = require('../helpers/browser.cjs');
const r = require('../../src/rules/impossible-rules.cjs');
const {seed} = require('../../examples/event.json');
const {chromium} = loadPlaywright();
const file = name => fs.readFileSync(rootPath(name), 'utf8');
const fixture = file('tests/fixtures/game-page.html');
const userscript = file('dist/goc-impossible-predictor.user.js');
const event = {id:'first', label:'First', seed, seedVersion:1, probability:r.IMPOSSIBLE_THRESHOLD_PERCENT/32, source:'coin'};
const waiting = [event, {...event,id:'second',label:'Second',probability:event.probability/32}];
const trophies = [3,4,5,6].map(level => ({id:'trophy'+level,chain:{level,settled:true,claimed:true}}));

async function attach(page, events, balances = {}) {
  await page.addScriptTag({content:'window.rules=(()=>{const module={};' + file('src/rules/impossible-rules.cjs') +
    ';return module.exports})();window.replay=(()=>{const module={};const require=()=>rules;' +
    file('src/core/predict-event.cjs') + ';return module.exports.replayTurn})();'});
  await page.evaluate(({events,balances}) => {
    const rules = window.rules;
    const log = window.actionLog = [];
    const state = window.game = {
      impossibleEvents:events, impossibleCards:balances.cards || {}, impossibleSpinCurrency:balances.tokens || 0,
      impossibleWheelProgress:rules.WHEEL_SOURCES.map(source => ({source,eligible:true})),
      activeImpossibleEvent:null,
      startImpossibleChain(id, game) {
        log.push(['start',id,game]);
        const e = state.impossibleEvents.find(e => e.id === id);
        e.chain = rules.startOrResumeEvent(e,game).chain;
        state.activeImpossibleEvent = e;
      },
      flipImpossibleChain(call) {
        log.push(['flip',call]);
        const e = state.activeImpossibleEvent;
        e.chain = window.replay(e.chain,call).chain;
      },
      settleImpossibleChain() {
        log.push(['settle']);
        state.activeImpossibleEvent.chain.settled = true;
      },
      openImpossibleReward() {
        log.push(['card']);
        const c = state.activeImpossibleEvent.chain;
        const draw = rules.drawCard(state.impossibleCards,c.game,c.level,rules.cardRandom(c.seed));
        c.card = draw.id;
        c.cardWasNew = draw.isNew;
        state.impossibleCards[draw.id] = (state.impossibleCards[draw.id] || 0) + 1;
        state.impossibleSpinCurrency += draw.spin;
      },
      spinImpossibleCurrency(indices) {
        log.push(['spin',indices,state.impossibleSpinCurrency]);
        const c = state.activeImpossibleEvent.chain;
        c.spunSegment = rules.chooseWheelSegment(indices,rules.wheelRandom(c.seed),
          state.impossibleWheelProgress.filter(x => x.eligible).map(x => rules.WHEEL_SOURCES.indexOf(x.source)));
        c.spun = true;
        c.payoutSource = rules.WHEEL_SOURCES[c.spunSegment];
        state.impossibleSpinCurrency -= indices.length;
      },
      claimImpossibleChain() {
        const c = state.activeImpossibleEvent.chain;
        log.push(['claim',c.cardWasNew,rules.payoutSource(c),rules.totalMegas(c)]);
        c.claimed = true;
        state.activeImpossibleEvent = null;
        if (!state.impossibleEvents.some(e => e.id === 'arrival')) {
          state.impossibleEvents.push({...events[0],id:'arrival',chain:null});
        }
      },
    };
    const provider = {memoizedProps:{value:state}};
    const root = {child:provider}; root.stateNode={current:root};
    document.querySelector('#root').__reactContainer$fixture=root;
  }, {events,balances});
  await page.addScriptTag({content:userscript});
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions(chromium));
  try {
    const page = await browser.newPage({viewport:{width:390,height:844}});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', route => route.fulfill({contentType:'text/html',body:fixture}));
    await page.goto('https://gameofchance.xyz/');
    const room = [...waiting,...trophies];
    await attach(page, room);
    const panel = page.locator('#goc-impossible-predictor');
    const button = (field,value) => panel.locator('[data-setting="'+field+'"][value="'+value+'"]');
    const pref = field => panel.locator('[data-pref="'+field+'"]');
    const open = () => panel.locator('.launcher').click();
    const strategyTab = panel.locator('header [data-page="strategy"]');
    const predictionTab = panel.locator('header [data-page="prediction"]');
    const picker = panel.getByLabel('选择 Imp');
    const detailsEvent = panel.locator('.event');
    const openingLog = panel.getByRole('region',{name:'开启日志'});
    const logEntries = openingLog.locator('li');
    await open();
    assert.equal(await panel.locator('.game-summary').isVisible(),true);
    assert.equal(await panel.locator('.run-main').count(),0);
    assert.equal(await openingLog.count(),0);
    assert.deepEqual(await panel.locator('[data-setting="mode"]').evaluateAll(els => els.map(el => el.value)),
      ['manual','choose','auto']);
    await picker.selectOption('first');
    assert.equal(await detailsEvent.getAttribute('data-event-id'),'first');
    await picker.selectOption('second');
    assert.equal(await detailsEvent.getAttribute('data-event-id'),'second');
    assert.deepEqual(await page.evaluate(() => window.actionLog),[]);
    assert.equal(await panel.locator('.body > :first-child > legend').innerText(),'决策模式');
    assert.equal(await button('mode','manual').getAttribute('aria-pressed'),'true');
    await button('mode','choose').click();
    assert.equal(await panel.locator('.run-main .run-title').innerText(),'决策模式');
    assert.match(await openingLog.innerText(),/暂无开启记录/);
    await strategyTab.click();
    assert.equal(await panel.locator('[data-setting="mode"]').count(),0);
    assert.equal(await panel.locator('.run-main').count(),0);
    await button('ranking','mega').click();
    await panel.locator('[data-weights] summary').click();
    for (const [field,value] of [['tokenCost','2.5'],['weight-fossil','1.75'],['reserve','3']]) {
      await pref(field).fill(value); await pref(field).press('Tab');
    }
    await button('wheel','target').click();
    await pref('target').selectOption('dart');
    await button('ranking','value').click();
    await pref('cardValue').fill('125'); // Reload while the edited field still has focus.
    await page.reload();
    await attach(page, room);
    await open();
    assert.equal(await button('mode','choose').getAttribute('aria-pressed'),'true');
    await strategyTab.click();
    assert.equal(await pref('target').inputValue(),'dart');
    assert.equal(await pref('reserve').inputValue(),'3');
    assert.equal(await pref('cardValue').inputValue(),'125');
    await button('wheel','weighted').click();
    await panel.locator('[data-weights] summary').click();
    assert.equal(await pref('weight-fossil').inputValue(),'1.75');
    assert.equal(await pref('tokenCost').inputValue(),'2.5');
    assert.equal(await panel.locator('.body').evaluate(el => el.scrollWidth<=el.clientWidth),true);
    assert.deepEqual(await page.evaluate(() => window.actionLog),[]);
    await button('wheel','target').click();
    await button('ranking','mega').click();
    await predictionTab.click();
    const details = panel.locator('[data-prediction-details]');
    assert.equal(await picker.inputValue(),'first');
    assert.equal(await panel.locator('.game-summary').isVisible(),false);
    await details.locator('summary').first().click();
    assert.equal(await panel.locator('.game-summary').isVisible(),true);
    await panel.locator('[data-action="refresh"]').click();
    assert.equal(await panel.locator('.game-summary').isVisible(),true);
    const rows = panel.locator('.candidate');
    assert.ok(await rows.count() > 1 && await rows.count() <= 5);
    const cardsShown = await rows.locator('strong').allInnerTexts();
    assert.ok(cardsShown.some(text => text.includes('新卡 Darts 5%')));
    assert.ok(cardsShown.some(text => text.includes('新卡 全模式 1%')));
    assert.deepEqual(await panel.locator('.choose-summary > strong').allInnerTexts(),
      ['待开 2 只','可选方案 ' + await rows.count() + ' 个']);
    assert.equal(await panel.locator('.run-main.box').count(),0);
    await picker.selectOption('second');
    assert.equal(await detailsEvent.getAttribute('data-event-id'),'second');
    assert.ok(await rows.count() > 0);
    assert.ok((await rows.allInnerTexts()).every(text => !/second/i.test(text)));
    await rows.first().getByRole('button').click();
    assert.equal(await picker.isEnabled(),false);
    assert.equal(await detailsEvent.getAttribute('data-event-id'),'second');
    await panel.getByText(/等待选择下一只/).waitFor();
    assert.deepEqual(await page.evaluate(() => window.actionLog.filter(x=>x[0]==='start').map(x=>x[1])),['second']);
    assert.match(await logEntries.first().innerText(),/^Second · 领取 .+ Mega .+ · 新卡 全模式 1%$/);
    assert.equal(await detailsEvent.getAttribute('data-event-id'),'first');
    assert.equal(await picker.inputValue(),'first');
    assert.ok(!(await rows.allInnerTexts()).some(text => text.includes('arrival')));
    await rows.first().getByRole('button').click();
    await panel.getByText(/本批已完成，共领取 2 只/).waitFor();
    assert.deepEqual((await logEntries.allInnerTexts()).map(line => line.split(' · ')[0]),['First','Second']);
    // A fresh batch after reload, with duplicate rewards funding a paid Roll.
    const cards = Object.fromEntries(require('../helpers/cards.cjs').map(card => [card.id,1]));
    await page.reload();
    const longLabel = 'A Fossil Dig event with a long description that should be shortened in the list';
    const excluded = {...event,id:'excluded',source:'fossil',label:longLabel,probability:event.probability/64};
    await attach(page,[...room,excluded],{cards,tokens:2});
    await open();
    await button('mode','auto').click();
    assert.deepEqual(await page.evaluate(() => window.actionLog),[]);
    assert.equal(await panel.locator('.run-main .run-title').innerText(),'自动模式');
    assert.equal(await panel.locator('.run-main.box').count(),0);
    assert.equal(await details.count(),0);
    assert.equal(await picker.count(),0);
    const toggles = panel.locator('[data-control="auto-event"]');
    assert.deepEqual(await toggles.evaluateAll(els => els.map(el => [el.value,el.checked])),
      [['excluded',true],['second',true],['first',true]]);
    const excludedRow = panel.locator('.imp-check-row').first();
    assert.equal(await excludedRow.locator('.imp-source').innerText(),'Fossil Dig');
    assert.equal(await excludedRow.locator('.imp-content').getAttribute('title'),longLabel);
    assert.match(await excludedRow.locator('.imp-content').innerText(),/…$/);
    assert.equal(await excludedRow.locator('.imp-probability').innerText(),
      '1/' + (100 / excluded.probability).toLocaleString('en-US', {maximumFractionDigits:0}));
    const all = panel.getByLabel('全选待开 Imp');
    await all.click();
    assert.equal(await panel.getByRole('button',{name:'开始自动处理'}).isEnabled(),false);
    await all.click();
    await toggles.first().click();
    assert.equal(await all.evaluate(input => input.indeterminate),true);
    await panel.getByRole('button',{name:'开始自动处理'}).click();
    await panel.getByText(/本批已完成，共领取 2 只/).waitFor();
    const log = await page.evaluate(() => window.actionLog);
    assert.deepEqual(log.filter(x=>x[0]==='start').map(x=>x[1]),['second','first']);
    assert.equal(log.filter(x=>x[0]==='card').length,2);
    assert.equal(log.filter(x=>x[0]==='spin').length,2);
    assert.ok(log.filter(x=>x[0]==='spin').every(x => x[1].length === 1 && x[2]-1>=3));
    assert.ok(log.filter(x=>x[0]==='claim').every(x => !x[1] && x[2]==='dart'));
    const autoEntries = await logEntries.allInnerTexts();
    assert.deepEqual(autoEntries.map(line => line.split(' · ')[0]),['First','Second']);
    assert.ok(autoEntries.every(line => /Mega Darts · 消耗 1 Token$/.test(line)));
    // Interrupt after start. A different active event must never receive the next action.
    await page.evaluate(() => {
      const original=window.game.startImpossibleChain;
      window.game.startImpossibleChain=(...args)=>{
        original(...args);
        window.game.activeImpossibleEvent=window.game.impossibleEvents[0];
      };
    });
    await panel.getByRole('button',{name:'开始自动处理'}).click();
    await panel.locator('.run-main').getByText(/已暂停/).waitFor();
    assert.match(await logEntries.first().innerText(),/^已暂停/);
    assert.deepEqual(await page.evaluate(() => window.actionLog.at(-1).slice(0,2)),['start','arrival']);
    // The first event naturally loses on turn one. Its new card changes the best
    // route for an identical second event under the new-card-first preference.
    await page.reload();
    const twins = waiting.map(e => ({...e,probability:event.probability,seed:r.encodeSeed(3)}));
    await attach(page,[...twins,...trophies],{tokens:12});
    await open();
    await strategyTab.click();
    await button('ranking','card').click();
    await button('wheel','none').click();
    assert.equal(await pref('reserve').count(),0);
    assert.equal(await pref('target').count(),0);
    await predictionTab.click();
    await panel.getByRole('button',{name:'开始自动处理'}).click();
    await panel.getByText(/本批已完成，共领取 2 只/).waitFor();
    const twinsLog = await page.evaluate(() => window.actionLog);
    assert.deepEqual(twinsLog.slice(0,4).map(x=>x[0]),['start','flip','card','claim']);
    assert.deepEqual(twinsLog.filter(x=>x[0]==='claim').map(x=>x[1]),[true,true]);
    assert.equal(twinsLog.filter(x=>x[0]==='spin').length,0);
    assert.ok(twinsLog.filter(x=>x[0]==='claim').every(x => x[2]==='coin'));
    assert.equal(await page.evaluate(() => window.game.impossibleSpinCurrency),12);
    // Return control to the player between two actions.
    await page.evaluate(() => {
      const original=window.game.startImpossibleChain;
      window.game.startImpossibleChain=(...args)=>{
        original(...args);
        setTimeout(()=>document.querySelector('#goc-impossible-predictor').shadowRoot
          .querySelector('[data-setting="mode"][value="manual"]').click(),0);
      };
    });
    await panel.getByRole('button',{name:'开始自动处理'}).click();
    await panel.locator('[data-setting="mode"][value="manual"][aria-pressed="true"]').waitFor();
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(()=>window.actionLog.at(-1)[0]),'start');
    // The zero filter can preview an off-page card without starting a chain.
    await page.reload();
    const zero = {...event, id:'zero',label:'Zero <test>',probability:r.IMPOSSIBLE_THRESHOLD_PERCENT,seed:r.encodeSeed(149)};
    await attach(page, [zero, {...zero,id:'third',seed:r.encodeSeed(3626)},
      {...zero,id:'ordinary',seed:r.encodeSeed(1)}, {...zero,id:'started',chain:{level:0}},
      {...zero,id:'higher',probability:zero.probability/2}, ...trophies]);
    await open();
    await panel.locator('[data-page="zero"]').click();
    const zeroRows = panel.locator('[data-zero-id]');
    assert.equal(await zeroRows.count(),2);
    assert.match(await zeroRows.first().locator('summary').innerText(),/Zero <test>.*\s+1\//);
    await zeroRows.first().locator('summary').click();
    const info = await zeroRows.first().innerText();
    for (const part of ['Coins','第 2 轮自然失败','策略首选','最高 Mega','新卡']) assert.ok(info.includes(part), info);
    assert.match(await zeroRows.last().textContent(),/第 3 轮自然失败/);
    assert.equal(await panel.locator('[data-run]').count(),0);
    await page.evaluate(() => {
      window.addEventListener('goc-open-impossible', () => {
        const provider = document.querySelector('#root').__reactContainer$fixture.child;
        provider.child = {memoizedProps:{event:window.game.impossibleEvents[1],
          onToggleTurn(){}, registerNode(){}, onOpen(event){
            window.actionLog.push(['preview',event.id]);
            provider.child.child = {memoizedProps:{event,onStart(){},onDismiss(){}}};
          }}};
      }, {once:true});
    });
    await zeroRows.first().locator('button').click();
    await panel.locator('.launcher').waitFor();
    assert.deepEqual(await page.evaluate(()=>window.actionLog),[['preview','zero']]);
    await open();
    assert.equal(await zeroRows.first().locator('button').isDisabled(),true);
    await page.evaluate(() => {
      window.game.impossibleEvents[0].chain={level:0};
      window.__GOC_IMPOSSIBLE_PREDICTOR_V1__.refresh();
    });
    assert.equal(await zeroRows.count(),1);
    assert.equal(await zeroRows.first().getAttribute('data-zero-id'),'third');
    // Unsupported builds cannot trigger actions even with a saved automatic mode.
    await page.reload();
    await attach(page,room);
    await page.evaluate(()=>{document.scripts[0].src='/assets/index-unknown.js';});
    await open();
    await strategyTab.click();
    assert.equal(await button('wheel','none').getAttribute('aria-pressed'),'true');
    await predictionTab.click();
    await button('mode','auto').click();
    await panel.getByText(/当前游戏版本不支持自动化 Imp/).waitFor();
    assert.equal(await panel.locator('[data-run]').count(),0);
    assert.deepEqual(await page.evaluate(()=>window.actionLog),[]);
    await panel.locator('[data-page="zero"]').click();
    assert.match(await panel.locator('.body').innerText(),/游戏版本未核对/);
    assert.equal(await panel.locator('[data-action="zero-preview"]').count(),0);
    assert.deepEqual(errors,[]);
    console.log('Strategy browser tests passed: persistence, Imp selection, synchronized details, batch checklist, paid Roll, reserve and interruption.');
  } finally {
    await browser.close();
  }
})().catch(error => {console.error(error);process.exitCode=1;});
