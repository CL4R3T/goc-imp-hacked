const settingsKey = 'goc-impossible-predictor.strategy.v1';
let strategySettings = STRATEGY.settings();
let storageNotice = '';
try {
  strategySettings = STRATEGY.settings(JSON.parse(localStorage.getItem(settingsKey)));
} catch {
  storageNotice = '本地设置无法读取，已载入默认值。';
}
let panelPage = 'prediction', batchIds = null, running = null, displayedPlans = [];
let strategyStatus = '', lastReceipt = '', completed = 0;
let candidatesKey = '', cachedCandidates = [];

function saveStrategy(changes) {
  strategySettings = STRATEGY.settings({...strategySettings, ...changes});
  try {
    localStorage.setItem(settingsKey, JSON.stringify(strategySettings));
    storageNotice = '';
  } catch {
    storageNotice = '设置仅在本页生效，浏览器未能保存。';
  }
}

function stopStrategy(message) {
  running = null;
  batchIds = null;
  strategyStatus = message;
}

function roomPlans(state) {
  const counts = finalCounts(state.events);
  const event = state.events.find(e => !e.chain && (!batchIds || batchIds.has(e.id)));
  const {ranking, cardValue} = strategySettings;
  const key = JSON.stringify([event, state.cards, counts, ranking, cardValue]);
  if (key !== candidatesKey) {
    cachedCandidates = STRATEGY.candidates(event, state.cards, counts, strategySettings);
    candidatesKey = key;
  }
  return cachedCandidates;
}

function strategyGroup(title, field, choices) {
  return '<fieldset><legend>' + title + '</legend><div class="segments">' + choices.map(([value, label]) => {
    const selected = strategySettings[field] === value;
    return '<button data-setting="' + field + '" value="' + value + '" aria-pressed="' + selected + '"' +
      (running && field !== 'mode' ? ' disabled' : '') + '>' + (selected ? '✓ ' : '') + label + '</button>';
  }).join('') + '</div></fieldset>';
}

function numericSetting(label, field, value, unit = '', step = 'any') {
  return '<label class="setting-line">' + esc(label) + ' <input type="number" min="0" step="' + step +
    '" data-pref="' + field + '" value="' + value + '"' + (running ? ' disabled' : '') + '> ' + unit + '</label>';
}

function strategyView(state) {
  const s = strategySettings;
  let html = strategyGroup('结算策略', 'ranking', [['value','折算价值'], ['card','新卡优先'], ['mega','Mega 数优先']]);
  if (s.ranking === 'value') html += numericSetting('每张新卡折合', 'cardValue', s.cardValue, 'Mega');
  html += strategyGroup('转盘策略', 'wheel', [['target','指定币种'], ['weighted','按权重选择']]);
  if (s.wheel === 'target') {
    html += '<label class="setting-line">目标币种 <select data-pref="target"' + (running ? ' disabled' : '') + '>' +
      RULES.WHEEL_SOURCES.map(id => '<option value="' + id + '"' + (id === s.target ? ' selected' : '') + '>' + SOURCE_NAMES[id] + '</option>').join('') + '</select></label>';
  } else {
    html += '<details data-weights><summary>币种权重与 Token 成本</summary>' +
      numericSetting('每个 Token 成本', 'tokenCost', s.tokenCost, 'Mega') + '<div class="weights">' +
      RULES.WHEEL_SOURCES.map(id => numericSetting(SOURCE_NAMES[id], 'weight-' + id, s.weights[id])).join('') + '</div></details>';
  }
  html += numericSetting('Token 保留下限', 'reserve', s.reserve, 'Token', '1');
  if (Number.isFinite(state?.tokens)) html += '<div class="muted tiny">当前余额 ' + state.tokens +
    ' · 可花 ' + Math.max(0, state.tokens - s.reserve) + ' · 按实际开卡后余额判断</div>';
  if (storageNotice) html += '<div class="warn">' + esc(storageNotice) + '</div>';
  return strategyGroup('决策模式', 'mode', [['manual','默认模式（手动）'], ['auto','帮我决定'], ['choose','亲自决定']]) + runControls(state) + html;
}

function runControls(state, primary = false) {
  const s = strategySettings;
  const title = primary ? (s.mode === 'auto' ? '帮我决定' : '亲自决定') : '运行策略';
  let html = '<section class="box' + (primary ? ' run-main' : '') + '" aria-label="运行策略">' +
    '<strong class="run-title">' + title + '</strong><div aria-live="polite">';
  if (strategyStatus) html += '<div>' + esc(strategyStatus) + '</div>';
  if (lastReceipt) html += '<div class="tiny good">' + esc(lastReceipt) + '</div>';
  displayedPlans = [];
  if (running) return html + '<div>本批已完成 ' + completed + ' / ' + batchIds.size +
    '</div><button data-run="stop">停止自动处理</button></div></section>';
  if (s.mode === 'manual') return html + '<div>当前为手动模式。</div>选择「帮我决定」或「亲自决定」即可查看可执行方案。' +
    (panelPage === 'prediction' ? '<div><button data-page="strategy">选择运行模式</button></div>' : '') + '</div></section>';
  try {
    const live = executionState(state, detectedBuild);
    if (live.activeId || previewEvent) return html + '请先退出当前 Imp，再开始处理 Waiting Room。</div></section>';
    const plans = roomPlans(live);
    displayedPlans = s.mode === 'auto' ? plans.slice(0, 1) : plans;
    const waiting = live.events.filter(e => !e.chain && (!batchIds || batchIds.has(e.id))).length;
    html += '<strong>待开 ' + waiting + ' 只' + (plans.length ? ' · 当前 Imp：' + esc(plans[0].id) + (s.mode === 'auto' ? ' · 推荐方案' : ' · 可选结算方案 ' + plans.length + ' 个') : '') + '</strong>';
    displayedPlans.forEach((p, i) => {
      const route = p.reason === 'forced_loss' ? '再玩 ' + p.afterTurns + ' 轮，自然失败后领取' :
        p.afterTurns ? '再赢 ' + p.afterTurns + ' 轮，主动结算' : '立即结算';
      html += '<div class="candidate"><div><strong>' + number(p.megas) + ' Mega · ' +
        (p.isNew ? '新卡 ' + esc(p.cardName) : '无新卡') + '</strong>' +
        (s.ranking === 'value' ? ' · ' + number(p.megas + (p.isNew ? s.cardValue : 0)) + ' 分' : '') +
        '<div class="tiny muted break">' + esc(p.label) + ' · ' + esc(p.id) + ' · ' + GAME_NAMES[p.game] + ' · ' + route +
        '</div></div><button data-run="' + i + '">' + (s.mode === 'auto' ? '开始自动处理' : '执行此方案') + '</button></div>';
    });
    if (!plans.length) html += '<p>没有可执行的候选。</p>';
    if (s.mode === 'choose' && plans.length) html += '<small>同一新卡只保留 Mega 最高的方案，无新卡方案最多一个。</small>';
  } catch (error) {
    html += '<div class="amber">' + esc(error.message) + '</div>';
  }
  return html + '</div></section>';
}

async function runStrategy(selected) {
  if (running || strategySettings.mode === 'manual' || !selected) return;
  const task = {};
  running = task;
  try {
    const live = executionState();
    if (live.activeId || previewEvent) throw new Error('当前已有打开的 Imp。');
    const plans = roomPlans(live);
    let plan = (strategySettings.mode === 'auto' ? plans.slice(0, 1) : plans)
      .find(p => JSON.stringify(p) === JSON.stringify(selected));
    if (!plan) throw new Error('候选结果已改变，请重新选择。');
    if (!batchIds) {
      batchIds = new Set(live.events.filter(e => !e.chain).map(e => e.id));
      completed = 0;
    }
    const check = () => { if (disposed || running !== task) throw new Error('已停止。'); };
    while (plan) {
      const label = plan.label;
      const receipt = await executePlan(plan, strategySettings, check, stage => {
        strategyStatus = label + ' · ' + stage;
        refresh(true);
      });
      check();
      lastReceipt = receipt;
      // The claim closed our own event. Keep the panel open for the receipt or next choice.
      lastVisibleEventId = null;
      completed++;
      const next = roomPlans(executionState())[0];
      if (!next) {
        stopStrategy('本批已完成，共领取 ' + completed + ' 只 Imp。');
        break;
      }
      if (strategySettings.mode === 'choose') {
        running = null;
        strategyStatus = '已完成 ' + completed + ' 只，等待选择下一只。';
        break;
      }
      plan = next;
    }
  } catch (error) {
    if (!disposed && running === task) stopStrategy('已暂停：' + error.message);
  } finally {
    if (!disposed) refresh(true);
  }
}
