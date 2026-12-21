let zeroPending = false;
let zeroMessage = '';

function zeroFinish(event) {
  if (event.chain || !RULES.isImpossibleProbability(event.probability)) return null;
  let chain = RULES.startOrResumeEvent(event, 'plinko').chain;
  if (!chain || chain.startLevel !== 0) return null;
  // A third win adds 11 before the bucket. Future losses can take at most 9.
  for (let turn = 1; turn <= 3; turn++) {
    chain = PREDICTOR.replayTurn(chain).chain;
    if (chain.settled) return RULES.totalMegas(chain) === 0 ? turn : null;
  }
  return null;
}

function zeroRow(state, event, counts, turn, blocked, expanded) {
  const plans = STRATEGY.candidates(event, state.cards, counts, strategySettings);
  const max = Math.max(...plans.map(p => p.megas));
  const options = plans.map((p, index) => {
    if (index && !p.isNew && p.megas < max) return '';
    const tags = [index === 0 && '策略首选', p.megas === max && '最高 Mega'].filter(Boolean);
    return '<div class="candidate">' +
      (tags.length ? '<strong class="amber">' + tags.join(' · ') + '</strong> · ' : '') +
      '<strong>' + number(p.megas) + ' Mega</strong> · ' +
      (p.isNew ? '<span class="good">' + esc(newCardLabel(p.cardId)) + '</span>' : '无新卡') +
      '<div class="muted">' + GAME_NAMES[p.game] + ' · ' + planRoute(p) + '</div></div>';
  }).join('');
  const name = esc(event.label || event.id);
  return '<details class="zero-row" data-zero-id="' + esc(event.id) + '"' + (expanded ? ' open' : '') + '>' +
    '<summary><span class="imp-content" title="' + name + '">' + name + '</span>' +
    '<span class="mono imp-probability">' + oneIn(event.probability) + '</span></summary>' +
    '<div class="box">来源模式 · ' + esc(SOURCE_NAMES[event.source] || event.source || '未知') +
    '<div>Plinko · 第 ' + turn + ' 轮自然失败 → <strong>0 Mega</strong></div>' +
    options + '<button data-action="zero-preview" data-id="' + esc(event.id) +
    '" data-seed="' + RULES.readEventSeed(event) + '"' + (blocked ? ' disabled' : '') +
    '>跳转到小游戏选择</button></div></details>';
}

function renderZeroMega(state, force) {
  const events = state ? waitingEvents(state) : [];
  const counts = state ? finalCounts(state.events) : {};
  const supported = RULES.SUPPORTED_BUILDS.includes(detectedBuild);
  const signature = JSON.stringify(['zero', detectedBuild, allowUnknown, events.map(e =>
    [e.id,e.label,e.source,e.probability,e.seed,e.seedVersion,e.boards]), counts, state?.cards,
    state?.activeId, previewEvent?.id, !!running, zeroPending, zeroMessage, !!state]);
  if (!force && signature === lastSignature) return;
  lastSignature = signature;
  const expanded = new Set([...body.querySelectorAll('[data-zero-id][open]')].map(el => el.dataset.zeroId));
  if (!state?.cards || (!supported && !allowUnknown) || !RULES.isMinigameUnlocked('plinko', counts)) {
    body.innerHTML = '<div class="empty">' + (!state?.cards ? '等待读取实时事件和卡片收藏。' :
      !supported && !allowUnknown ? '游戏版本未核对，请先在预测页确认规则。' : 'Plinko 尚未解锁。') + '</div>';
    return;
  }
  const blocked = !executionBuilds.includes(detectedBuild) ? '当前版本仅供预测，无法跳转。' :
    running ? '请先停止自动处理。' : zeroPending ? '正在打开小游戏选择…' :
    state.activeId || previewEvent ? '请先退出当前 Imp。' : '';
  const rows = [];
  let invalid = 0;
  for (const event of rarityOrder(events)) {
    try {
      if (RULES.readEventSeed(event) === null || !RULES.isImpossibleProbability(event.probability)) {
        invalid++;
        continue;
      }
      const turn = zeroFinish(event);
      if (turn) rows.push(zeroRow(state, event, counts, turn, blocked, expanded.has(String(event.id))));
    } catch { invalid++; }
  }
  body.innerHTML = '<div class="choose-summary"><strong>可归零 ' + rows.length + ' / 待开 ' + events.length +
    '</strong><span class="muted">Imp 触发概率</span></div>' +
    (blocked || zeroMessage ? '<div class="warn" role="status">' + esc(blocked || zeroMessage) + '</div>' : '') +
    (invalid ? '<div class="amber">' + invalid + ' 个事件无法预测，已跳过。</div>' : '') +
    (rows.join('') || '<div class="empty">没有筛到可在 Plinko 获得 0 Mega 的待开 Imp。</div>');
}

async function previewZeroMega(id, seed) {
  if (zeroPending) return;
  zeroPending = true;
  zeroMessage = '';
  refresh(true);
  try {
    const deadline = Date.now() + 5000;
    let requested = false, opened = false;
    while (!disposed && !collapsed && panelPage === 'zero') {
      const room = {};
      const state = findLive(room);
      const event = state?.events.find(e => String(e.id) === id);
      if (running || !executionBuilds.includes(findBuild()) || !event || state.activeId ||
          RULES.readEventSeed(event) !== seed || !zeroFinish(event) ||
          !RULES.isMinigameUnlocked('plinko', finalCounts(state.events))) {
        throw new Error('事件或游戏状态已变化，请重新筛选。');
      }
      if (previewEvent) {
        if (previewEvent.id === event.id) setPanelOpen(false);
        return;
      }
      if (Date.now() >= deadline) throw new Error('未找到小游戏选择界面，请打开 Waiting Room 后重试。');
      if (!opened && room.open) {
        // Only open the waiting card. Never start a chain or choose a game.
        opened = true;
        room.open(event);
      } else if (!opened && !requested) {
        window.dispatchEvent(new Event('goc-open-impossible'));
        requested = true;
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  } catch (error) {
    zeroMessage = error.message;
  } finally {
    zeroPending = false;
    refresh(true);
  }
}
