const r = require('../rules/impossible-rules.cjs');
const predictor = require('./predict-event.cjs');
const summary = require('./prediction-summary.cjs');

function settings(input = {}) {
  input = input || {};
  const choice = (value, choices) => choices.includes(value) ? value : choices[0];
  const number = (value, fallback) => Number.isFinite(value) && value >= 0 ? value : fallback;
  return {
    mode: choice(input.mode, ['manual', 'auto', 'choose']),
    ranking: choice(input.ranking, ['value', 'card', 'mega']),
    cardValue: number(input.cardValue, 100),
    wheel: choice(input.wheel, ['weighted', 'target']),
    target: choice(input.target, r.WHEEL_SOURCES),
    reserve: Math.floor(number(input.reserve, 0)),
    tokenCost: number(input.tokenCost, 1),
    weights: Object.fromEntries(r.WHEEL_SOURCES.map(id => [id, number(input.weights?.[id], 1)])),
  };
}

function tie(a, b) {
  return a.afterTurns - b.afterTurns || a.timestamp - b.timestamp ||
    String(a.id).localeCompare(String(b.id)) ||
    r.MINIGAMES.findIndex(g => g.id === a.game) - r.MINIGAMES.findIndex(g => g.id === b.game);
}

function rank(plans, config) {
  const best = new Map();
  for (const plan of plans) {
    const key = plan.isNew ? plan.cardId : null;
    const previous = best.get(key);
    if (!previous || plan.megas > previous.megas || (plan.megas === previous.megas && tie(plan, previous) < 0)) {
      best.set(key, plan);
    }
  }
  const score = p => p.megas + (p.isNew ? config.cardValue : 0);
  return [...best.values()].sort((a, b) => {
    if (config.ranking === 'card') return b.isNew - a.isNew || b.megas - a.megas || tie(a, b);
    if (config.ranking === 'mega') return b.megas - a.megas || b.isNew - a.isNew || tie(a, b);
    return score(b) - score(a) || tie(a, b);
  }).slice(0, 5);
}

function candidates(events, cards, counts, config) {
  const plans = [];
  for (const event of events) {
    if (event.chain) continue;
    const result = predictor.predict({event, heldCards: cards});
    for (const branch of result.branches) {
      if (!r.isMinigameUnlocked(branch.game, counts)) continue;
      for (const point of branch.stopOptions) {
        plans.push({
          id: event.id, label: event.label || event.id, timestamp: Number(event.timestamp) || 0,
          seed: result.storedSeed, source: event.source, game: branch.game, reason: point.reason,
          level: point.level, megas: point.megas, afterTurns: point.afterTurns,
          cardId: point.card.id, cardName: point.card.name, isNew: point.card.isNew,
          turns: branch.turns.slice(0, point.afterTurns),
        });
      }
    }
  }
  return rank(plans, config);
}

function wheelPlan({source, seed, megas, available, unlocked, tokens}, config) {
  const direct = {source, spin: false, cost: 0, removedSources: [],
    value: megas * config.weights[source], reason: '直接领取'};
  if (tokens < config.reserve) return {...direct, reason: '余额低于 Token 下限'};
  if (config.wheel === 'target' && config.target === source) return {...direct, reason: '原币种即目标'};
  if (!unlocked || !available.length) return {...direct, reason: '转盘未解锁或没有可用扇区'};
  const targets = config.wheel === 'target' ? [config.target] : available;
  let bestRoll = null;
  for (const target of targets) {
    if (target === source) continue;
    const route = summary.minimumWheelRemoval(seed, available, target);
    if (!route || route.cost > tokens - config.reserve) continue;
    const value = megas * config.weights[target] - route.cost * config.tokenCost;
    const comparison = bestRoll ? compareValues(value, bestRoll.value) : 1;
    if (comparison > 0 || (comparison === 0 && route.cost < bestRoll.cost)) {
      bestRoll = {...route, source: target, spin: true, value, reason: '转盘领取'};
    }
  }
  if (config.wheel === 'target') return bestRoll || {...direct, reason: '目标不可达或可花 Token 不足'};
  if (!bestRoll) return {...direct, reason: '没有预算内的其他币种'};
  const comparison = '直接领取 ' + direct.value + ' 分，最佳 Roll ' + bestRoll.value + ' 分';
  return {...(compareValues(bestRoll.value, direct.value) > 0 ? bestRoll : direct), reason: comparison};
}

// Equivalent decimal weights can differ by a rounding unit after multiplication.
function compareValues(a, b) {
  if (Math.abs(a - b) <= Number.EPSILON * Math.max(Math.abs(a), Math.abs(b))) return 0;
  return Math.sign(a - b);
}

module.exports = {settings, rank, candidates, wheelPlan};
