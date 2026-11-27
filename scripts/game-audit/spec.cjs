'use strict';

// Semantic names describe audited v0.31.2 entry points. They are used only to
// generate the committed baseline, never as names to search for in new files.
const bindings={
  IMPOSSIBLE_THRESHOLD_PERCENT:'wv',MINIGAMES:'K9',WHEEL_SOURCES:'a6',
  accumulatedBonus:'H9',applyBonus:'mb',cardById:'Ad',cardRandom:'Doe',
  chooseWheelSegment:'eoe',countRightSteps:'Zie',createChain:'pre',dealBonus:'doe',
  dealForFace:'coe',drawCard:'R8e',drawCardId:'E8e',duplicateTokens:'Q$',
  encodeSeed:'a8',filterWheelSegments:'rD',isEncodedSeed:'bd',isImpossibleProbability:'m2',
  isMinigameUnlocked:'Xoe',isWheelUnlocked:'Zoe',minigameRandom:'Loe',outcomeRandom:'Boe',
  payoutSource:'Nv',plinkoPathForFace:'Jie',readEventSeed:'zu',redMinusBlack:'ooe',
  refreshBoard:'Qoe',resolveCall:'gre',shinyPoolAtTier:'tF',shinyTier:'SD',
  slotBonus:'voe',slotEffect:'koe',slotGridForWin:'Coe',startOrResumeEvent:'hre',
  totalMegas:'o6',wheelEligibility:'w_',wheelRandom:'Ooe',
  allCards:'A8',cardSpeed:'ez',maxCardSpeed:'w8e',
  createEvent:'Sv',normalizeEvent:'cre',eventStatistics:'mre',
};
const groups={
  seed:['encodeSeed','isEncodedSeed','readEventSeed','outcomeRandom','minigameRandom','cardRandom','wheelRandom'],
  level:['IMPOSSIBLE_THRESHOLD_PERCENT','isImpossibleProbability','resolveCall'],
  megas:['accumulatedBonus','applyBonus','totalMegas'],
  minigames:['MINIGAMES','createChain','startOrResumeEvent','refreshBoard','dealForFace','dealBonus','redMinusBlack','plinkoPathForFace','countRightSteps','slotGridForWin','slotEffect','slotBonus'],
  cards:['allCards','cardById','drawCard','drawCardId','duplicateTokens','shinyPoolAtTier','shinyTier'],
  wheel:['WHEEL_SOURCES','chooseWheelSegment','filterWheelSegments','payoutSource','wheelEligibility'],
  unlocks:['isMinigameUnlocked','isWheelUnlocked','eventStatistics'],
  events:['createEvent','normalizeEvent'],
  cardEffects:['cardSpeed','maxCardSpeed'],
};
const actions=['startImpossibleChain','flipImpossibleChain','settleImpossibleChain','openImpossibleReward','spinImpossibleCurrency','claimImpossibleChain'];
const fields=['impossibleEvents','impossibleCards','impossibleSpinCurrency','activeImpossibleEvent','impossibleWheelProgress'];
const baselineIdentity={build:'index-D3Hxht5Z.js',gameVersion:'0.31.2',sha256:'69476b7585e4f42ead95305bf73638d9d5cd3a0dc9a7365e32645f42b81849e6'};
const predictorSha256='6db9cd3bc492b43df79bbb07e8cc4e83077b523687ba682b615d76ab98e1d04e';
module.exports={bindings,groups,actions,fields,baselineIdentity,predictorSha256};
