const settingsKey = 'goc-impossible-predictor.strategy.v1';
let strategySettings = STRATEGY.settings();
let storageNotice = '';
try {
  strategySettings = STRATEGY.settings(JSON.parse(localStorage.getItem(settingsKey)));
} catch {
  storageNotice = '本地设置无法读取，已载入默认值。';
}
let panelPage = 'prediction', batchIds = null, running = null, displayedPlans = [];
let strategyStatus = '', completed = 0;
let candidatesKey = '', cachedCandidates = [];
let chosenImpId = null;
const excludedImpIds = new Set();
const openingLog = [];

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

function stopWithLog(message) {
  openingLog.push(message);
  stopStrategy(message);
}

function waitingEvents(state) {
  return state.events.filter(event => !event.chain);
}

function batchEvents(state) {
  return waitingEvents(state).filter(event => !batchIds || batchIds.has(event.id));
}

function chosenImp(state, events) {
  if (running?.eventId) return state.events.find(event => event.id === running.eventId);
  return events.find(event => event.id === chosenImpId) || events[0];
}

function rarityOrder(events) {
  const probability = event => Number.isFinite(event.probability) && event.probability > 0 ? event.probability : Infinity;
  return [...events].sort((a, b) => probability(a) - probability(b));
}

function roomPlans(state, event) {
  const counts = finalCounts(state.events);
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
  html += strategyGroup('转盘策略', 'wheel', [['target','指定币种'], ['weighted','按权重选择'], ['none','不进行转盘']]);
  if (s.wheel === 'target') {
    html += '<label class="setting-line">目标币种 <select data-pref="target"' + (running ? ' disabled' : '') + '>' +
      RULES.WHEEL_SOURCES.map(id => '<option value="' + id + '"' + (id === s.target ? ' selected' : '') + '>' + SOURCE_NAMES[id] + '</option>').join('') + '</select></label>';
  } else if (s.wheel === 'weighted') {
    html += '<details data-weights><summary>币种权重与 Token 成本</summary>' +
      numericSetting('每个 Token 成本', 'tokenCost', s.tokenCost, 'Mega') + '<div class="weights">' +
      RULES.WHEEL_SOURCES.map(id => numericSetting(SOURCE_NAMES[id], 'weight-' + id, s.weights[id])).join('') + '</div></details>';
  }
  if (s.wheel !== 'none') {
    html += numericSetting('Token 保留下限', 'reserve', s.reserve, 'Token', '1');
    if (Number.isFinite(state?.tokens)) html += '<div class="muted tiny">当前余额 ' + state.tokens +
      ' · 可花 ' + Math.max(0, state.tokens - s.reserve) + ' · 按实际开卡后余额判断</div>';
  }
  if (storageNotice) html += '<div class="warn">' + esc(storageNotice) + '</div>';
  return html;
}

function truncateImpContent(text) {
  const limit = 48;
  const characters = Array.from(text);
  return characters.length > limit ? characters.slice(0, limit).join('') + '…' : text;
}

function oneIn(probability) {
  if (!Number.isFinite(probability) || probability <= 0) return '未知';
  const denominator = 100 / probability;
  if (!Number.isFinite(denominator)) return '1/10^' + (2 - Math.log10(probability)).toFixed(2);
  const formatted = denominator < 1e12
    ? denominator.toLocaleString('en-US', {maximumFractionDigits: 0})
    : denominator.toExponential(3);
  return '1/' + formatted;
}

function automaticChecklist(state) {
  const events = state?.kind === 'live' ? rarityOrder(waitingEvents(state)) : [];
  if (!events.length) return {html: '', checked: 0};
  const checked = events.filter(event => !excludedImpIds.has(event.id)).length;
  const rows = events.map(event => {
    const content = String(event.label || event.id);
    return '<label class="imp-check-row"><input type="checkbox" data-control="auto-event" value="' + esc(event.id) + '"' +
      (excludedImpIds.has(event.id) ? '' : ' checked') + '>' +
      '<span class="imp-source">' + esc(SOURCE_NAMES[event.source] || event.source || '未知来源') + '</span>' +
      '<span class="imp-content" title="' + esc(content) + '">' + esc(truncateImpContent(content)) + '</span>' +
      '<span class="mono imp-probability">' + oneIn(event.probability) + '</span></label>';
  }).join('');
  return {checked, html: '<label class="row"><input type="checkbox" data-control="auto-all"' +
    (checked === events.length ? ' checked' : checked > 0 ? ' data-partial' : '') +
    '>全选待开 Imp</label><div class="imp-checklist">' + rows + '</div><div>已选 ' + checked + ' / ' + events.length + ' 只</div>'};
}

function openingLogHtml() {
  let html = '<section class="box opening-log" aria-label="开启日志"><strong>开启日志</strong>';
  if (!openingLog.length) return html + '<div class="tiny muted">暂无开启记录。</div></section>';
  const entries = openingLog.slice().reverse().map(entry => '<li>' + esc(entry) + '</li>');
  return html + '<ul class="opening-log-entries">' + entries.join('') + '</ul></section>';
}

function newCardLabel(cardId) {
  const card = RULES.cardById(cardId);
  return '新卡 ' + cardTargetName(card) + ' ' + card.percent + '%';
}

function planRoute(p) {
  return p.reason === 'forced_loss' ? '再玩 ' + p.afterTurns + ' 轮，自然失败后领取' :
    p.afterTurns ? '再赢 ' + p.afterTurns + ' 轮，主动结算' : '立即结算';
}

function runControls(state, event) {
  const s = strategySettings;
  displayedPlans = [];
  if (s.mode === 'manual') return '';
  const title = s.mode === 'auto' ? '自动模式' : '决策模式';
  let html = '<section class="run-main" aria-label="运行策略">' +
    '<strong class="run-title">' + title + '</strong><div aria-live="polite">';
  if (strategyStatus) html += '<div>' + esc(strategyStatus) + '</div>';
  if (running) return html + '<div>本批已完成 ' + completed + ' / ' + batchIds.size +
    '</div><button data-run="stop">停止自动处理</button></div></section>';
  const checklist = s.mode === 'auto' ? automaticChecklist(state) : null;
  if (checklist) html += checklist.html;
  try {
    const live = executionState(state, detectedBuild);
    if (live.activeId || previewEvent) return html + '请先退出当前 Imp，再开始处理 Waiting Room。</div></section>';
    if (checklist) {
      return html + (checklist.html ? '<button data-run="auto"' + (checklist.checked ? '' : ' disabled') +
        '>开始自动处理</button>' : '<p>没有待开的 Imp。</p>') + '</div></section>';
    }
    const plans = roomPlans(live, event);
    displayedPlans = plans;
    const waiting = batchEvents(live).length;
    html += '<div class="choose-summary"><strong>待开 ' + waiting + ' 只</strong>' +
      '<strong>可选方案 ' + plans.length + ' 个</strong></div>';
    displayedPlans.forEach((p, i) => {
      const route = planRoute(p);
      html += '<div class="candidate"><div><strong>' + number(p.megas) + ' Mega · ' +
        (p.isNew ? esc(newCardLabel(p.cardId)) : '无新卡') + '</strong>' +
        (s.ranking === 'value' ? ' · ' + number(p.megas + (p.isNew ? s.cardValue : 0)) + ' 分' : '') +
        '<div class="tiny muted break">' + GAME_NAMES[p.game] + ' · ' + route +
        '</div></div><button data-run="' + i + '">执行此方案</button></div>';
    });
    if (!plans.length) html += '<p>没有可执行的候选。</p>';
    if (s.mode === 'choose' && plans.length) html += '<small>同一新卡只保留 Mega 最高的方案，无新卡方案最多一个。</small>';
  } catch (error) {
    html += '<div class="amber">' + esc(error.message) + '</div>';
  }
  return html + '</div></section>';
}

async function runStrategy(selected, automaticIds = new Set()) {
  const mode = strategySettings.mode;
  if (running || mode === 'manual') return;
  const task = {};
  running = task;
  try {
    const live = executionState();
    if (live.activeId || previewEvent) throw new Error('当前已有打开的 Imp。');
    const waiting = batchEvents(live);
    let plan;
    if (mode === 'auto') {
      const events = rarityOrder(waiting.filter(event => automaticIds.has(event.id)));
      if (!events.length) throw new Error('请勾选要自动开启的 Imp。');
      batchIds = new Set(events.map(event => event.id));
      completed = 0;
      plan = roomPlans(live, events[0])[0];
    } else {
      plan = roomPlans(live, chosenImp(live, waiting)).find(p => JSON.stringify(p) === JSON.stringify(selected));
      if (!plan) throw new Error('候选结果已改变，请重新选择。');
    }
    if (!batchIds) {
      batchIds = new Set(waiting.map(event => event.id));
      completed = 0;
    }
    if (!plan) throw new Error('当前 Imp 没有可执行的方案。');
    const check = () => { if (disposed || running !== task) throw new Error('已停止。'); };
    while (plan) {
      task.eventId = plan.id;
      const label = plan.label;
      const result = await executePlan(plan, strategySettings, check, stage => {
        strategyStatus = label + ' · ' + stage;
        refresh(true);
      });
      check();
      const currency = SOURCE_NAMES[result.source] || result.source;
      openingLog.push(truncateImpContent(String(label)) + ' · 领取 ' + number(plan.megas) + ' Mega ' + currency +
        (plan.isNew ? ' · ' + newCardLabel(plan.cardId) : '') +
        (result.tokenCost ? ' · 消耗 ' + result.tokenCost + ' Token' : ''));
      // The claim closed our own event. Keep the panel open for the receipt or next choice.
      lastVisibleEventId = null;
      completed++;
      const state = executionState();
      const remaining = batchEvents(state);
      if (!remaining.length) {
        stopStrategy('本批已完成，共领取 ' + completed + ' 只 Imp。');
        break;
      }
      if (mode === 'choose') {
        running = null;
        strategyStatus = '已完成 ' + completed + ' 只，等待选择下一只。';
        break;
      }
      plan = roomPlans(state, rarityOrder(remaining)[0])[0];
      if (!plan) throw new Error('当前 Imp 没有可执行的方案。');
    }
  } catch (error) {
    if (!disposed && running === task) stopWithLog('已暂停：' + error.message);
  } finally {
    if (!disposed) refresh(true);
  }
}
