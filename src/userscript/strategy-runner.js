const actionNames = ['startImpossibleChain', 'flipImpossibleChain', 'settleImpossibleChain',
  'openImpossibleReward', 'spinImpossibleCurrency', 'claimImpossibleChain'];
const executionBuilds = ['index-e-AVHZ57.js', 'index-D3Hxht5Z.js'];

function executionState(state = findLive(), build = findBuild()) {
  if (manual || !executionBuilds.includes(build) || state?.kind !== 'live' ||
      actionNames.some(name => typeof state.actions[name] !== 'function')) {
    throw new Error('执行需要已核对的 v0.31.2 或 v0.31.6 游戏实时状态。');
  }
  if (!state.cards || !Number.isSafeInteger(state.tokens) || !Array.isArray(state.progress)) {
    throw new Error('等待游戏提供收藏、Token 余额和转盘状态。');
  }
  return state;
}

async function executePlan(plan, config, checkRunning, update) {
  const read = () => {
    checkRunning();
    const state = executionState();
    if (previewEvent && previewEvent.id !== plan.id) throw new Error('玩家已打开其他 Imp。');
    const event = state.events.find(item => item.id === plan.id);
    if (!event || RULES.readEventSeed(event) !== plan.seed || event.source !== plan.source) {
      throw new Error('事件已改变。');
    }
    return {state, event, chain: event.chain};
  };
  const stamp = frame => JSON.stringify([frame.state.activeId, frame.chain]);
  let current = read();
  if (current.state.activeId || current.chain) throw new Error('已有进行中的 Imp。');

  // Each action is issued once. Wait for the committed React state before advancing.
  async function step(label, action, args, confirmed) {
    const previous = stamp(current);
    update(label);
    current = read();
    if (stamp(current) !== previous) throw new Error('玩家已改变事件进度。');
    current.state.actions[action](...args);
    const until = Date.now() + 5000;
    do {
      await new Promise(resolve => setTimeout(resolve, 90));
      current = read();
      if (confirmed(current)) return;
      if (stamp(current) !== previous) throw new Error('游戏实际结果与计划不同。');
    } while (Date.now() < until);
    throw new Error('等待游戏确认超时，已停止发送动作。');
  }
  const active = ({state, chain}) => state.activeId === plan.id && chain?.game === plan.game && !chain.claimed;
  await step('开始 ' + GAME_NAMES[plan.game], 'startImpossibleChain', [plan.id, plan.game],
    frame => active(frame) && !frame.chain.settled && frame.chain.flips.length === 0);
  for (const turn of plan.turns) {
    await step('小游戏 · 第 ' + turn.turnNumber + ' 轮', 'flipImpossibleChain', [turn.call], frame => {
      const c = frame.chain;
      return active(frame) && c.flips.length === turn.turnNumber && c.flips.at(-1) === turn.won &&
        c.level === turn.toLevel && RULES.totalMegas(c) === turn.afterMegas && !!c.settled === !turn.won;
    });
  }
  const atTarget = frame => active(frame) && frame.chain.level === plan.level &&
    frame.chain.flips.length === plan.afterTurns && RULES.totalMegas(frame.chain) === plan.megas;
  if (!atTarget(current)) throw new Error('结算点已改变。');
  if (plan.reason !== 'forced_loss') {
    await step('主动结算', 'settleImpossibleChain', [], frame => atTarget(frame) && frame.chain.settled && !frame.chain.card);
  }
  const draw = RULES.drawCard(current.state.cards, plan.game, plan.level, RULES.cardRandom(plan.seed));
  if (draw.card.id !== plan.cardId || draw.isNew !== plan.isNew) throw new Error('收藏已改变，请重新选择。');
  const drawn = frame => atTarget(frame) && frame.chain.settled && frame.chain.card === plan.cardId &&
    frame.chain.cardWasNew === plan.isNew;
  await step('开卡', 'openImpossibleReward', [], frame => drawn(frame) && !frame.chain.spun);
  const {state} = current;
  const route = STRATEGY.wheelPlan({
    source: plan.source, seed: plan.seed, megas: plan.megas, tokens: state.tokens,
    available: state.progress.filter(p => p.eligible).map(p => p.source),
    unlocked: RULES.isWheelUnlocked(finalCounts(state.events)),
  }, config);
  const description = route.reason + ' · ' + SOURCE_NAMES[route.source] + ' · ' + route.cost + ' Token';
  if (route.spin) {
    const indices = route.removedSources.map(source => RULES.WHEEL_SOURCES.indexOf(source));
    await step(description, 'spinImpossibleCurrency', [indices], frame => drawn(frame) && frame.chain.spun &&
      RULES.payoutSource(frame.chain) === route.source && frame.state.tokens === state.tokens - route.cost);
  }
  await step('领取 Mega · ' + description, 'claimImpossibleChain', [], frame => !frame.state.activeId &&
    frame.chain?.claimed && frame.chain.card === plan.cardId && RULES.payoutSource(frame.chain) === route.source &&
    RULES.totalMegas(frame.chain) === plan.megas);
  return plan.label + ' · ' + (plan.isNew ? plan.cardName : '重复卡') + ' · 实领 ' +
    number(plan.megas) + ' Mega ' + SOURCE_NAMES[route.source] + ' · ' + description;
}
