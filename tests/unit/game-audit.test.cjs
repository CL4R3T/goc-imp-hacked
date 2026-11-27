'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {gunzipSync}=require('node:zlib');
const {spawnSync}=require('node:child_process');
const {Model,digest}=require('../../scripts/game-audit/model.cjs');
const {buildBaseline,Checker}=require('../../scripts/game-audit/graph.cjs');
const {auditFile,markdown}=require('../../scripts/audit-game-build.cjs');
const {predictorFingerprint}=require('../../scripts/game-audit/predictor.cjs');
const ROOT=path.resolve(__dirname,'../..');
const fixture=`
const salt = 17;
const pool = ['coin', 'dice', 'card'];
const rule = (a, b) => (a - b + salt);
const draw = u => pool[Math.floor(u * pool.length)];
function provider(saved, statistics) {
  const cache = {current: saved};
  const flip = call => rule(cache.current.seed, cache.current.flips.length);
  return {flipImpossibleChain: flip, impossibleEvents: cache.current.events};
}
`;
const spec={bindings:{rule:'rule',pool:'pool',draw:'draw'},groups:{rules:['rule','pool','draw']},
  actions:['flipImpossibleChain'],fields:['impossibleEvents'],baselineIdentity:{sha256:digest(fixture),build:'fixture.js',gameVersion:'test'}};
const base=buildBaseline(new Model(fixture),spec);
const run=(source,baseline=base)=>new Checker(new Model(source),baseline).run();
let checks=0;
function check(name,fn) {
  try{fn();checks++;}catch(e){e.message=name+': '+e.message;throw e;}
}
function differs(source) {
  const result=run(source);
  assert.notEqual(result.status,'SAME');
  assert.ok(result.results.some(r=>r.status!=='SAME'));
}
check('identity',()=>assert.equal(run(fixture).status,'SAME'));
check('alpha renaming',()=>{
  const renamed=fixture.replace(/\b(salt|pool|rule|draw|provider|saved|statistics|cache|flip|call|a|b|u)\b/g,n=>'renamed_'+n);
  const result=run(renamed);
  assert.equal(result.status,'SAME');
  assert.ok(result.mappings.some(m=>m.baseline==='rule'&&m.actual==='renamed_rule'));
});
check('comments, formatting and quote style',()=>assert.equal(run(fixture.replace("['coin', 'dice', 'card']",'["coin", /* irrelevant */ "dice", "card"]')).status,'SAME'));
check('unrelated declaration',()=>assert.equal(run('const unrelated = 123;\n'+fixture).status,'SAME'));
check('reordered unrelated declarations',()=>assert.equal(run(fixture.replace('const salt = 17;','').replace('function provider','const salt = 17;\nfunction provider')).status,'SAME'));
check('parameter swap',()=>differs(fixture.replace('a - b','b - a')));
check('global method swap',()=>differs(fixture.replace('Math.floor','Math.ceil')));
check('constant changed through dependency',()=>differs(fixture.replace('salt = 17','salt = 18')));
check('array ordering',()=>differs(fixture.replace("['coin', 'dice', 'card']","['dice', 'coin', 'card']")));
check('caller step changed',()=>differs(fixture.replace('cache.current.flips.length)','cache.current.flips.length + 1)')));
check('caller parameter changed',()=>differs(fixture.replace('rule(cache.current.seed','rule(call')));
check('provider field changed',()=>differs(fixture.replace('impossibleEvents: cache.current.events','impossibleEvents: cache.current.otherEvents')));
check('missing context',()=>assert.equal(run(fixture.replace('flipImpossibleChain:','differentField:')).status,'UNKNOWN'));
check('missing required root',()=>differs(fixture.replace("const draw = u => pool[Math.floor(u * pool.length)];",'')));
check('old unused helper cannot hide changed consumer',()=>differs(fixture.replace('rule(cache.current.seed','replacement(cache.current.seed')+'\nconst replacement=(a,b)=>a+b+salt;'));
check('direct mutation outside declaration',()=>differs(fixture+'\npool.reverse();'));
check('conditional mutation outside declaration',()=>differs(fixture+'\nif (Date.now() > 0) pool[0] = "fossil";'));
check('alias mutation',()=>differs(fixture+'\nconst alias=pool; alias.reverse();'));
check('alias chain mutation',()=>differs(fixture+'\nconst alias=pool; const second=alias; second[0]="fossil";'));
check('helper mutation via call argument',()=>differs(fixture+'\nfunction mutate(x){x.reverse();} mutate(pool);'));
check('Object.assign mutation',()=>differs(fixture+'\nObject.assign(pool,{0:"fossil"});'));
check('Reflect.set mutation',()=>differs(fixture+'\nReflect.set(pool,0,"fossil");'));
check('destructuring assignment mutation',()=>differs(fixture+'\n([pool[0]] = ["fossil"]);'));
check('loop assignment mutation',()=>differs(fixture+'\nfor (pool[0] of ["fossil"]) {}'));
check('syntax error',()=>assert.throws(()=>run('const = ;')));
check('duplicate context is unresolved',()=>assert.equal(run(fixture+'\nconst other={flipImpossibleChain: rule,impossibleEvents: []};').status,'UNKNOWN'));
check('duplicate unused root is unresolved',()=>{
  const s=fixture+'\nconst hidden=(a,b)=>a+b;';
  const b=buildBaseline(new Model(s),{...spec,bindings:{...spec.bindings,hidden:'hidden'},groups:{rules:['rule','pool','draw','hidden']}});
  const r=run(s+'\nconst duplicate=(a,b)=>a+b;',b);
  assert.equal(r.results.find(r=>r.name==='hidden').status,'UNKNOWN');
});
check('lexical shadowing',()=>{
  const s=fixture.replace('(a - b + salt)','(() => { const nested = a => a - b; return nested(a) + salt; })()');
  const b=buildBaseline(new Model(s),spec);
  assert.equal(run(s.replace('nested = a => a - b','nested = x => x - b'),b).status,'SAME');
  assert.notEqual(run(s.replace('nested = a => a - b','nested = a => a - a'),b).status,'SAME');
});
check('capture outer parameter position',()=>{
  const s=fixture.replace('cache.current.seed, cache.current.flips.length','saved, statistics');
  const b=buildBaseline(new Model(s),spec);
  assert.notEqual(run(s.replace('rule(saved, statistics)','rule(statistics, saved)'),b).status,'SAME');
});
check('destructured local binding position',()=>{
  const s=fixture.replace('(a - b + salt)','(() => { const [first, second] = [a,b]; return first-second+salt; })()');
  const b=buildBaseline(new Model(s),spec);
  assert.notEqual(run(s.replace('return first-second','return second-first'),b).status,'SAME');
});
check('multiple references must remain distinct',()=>{
  const s=fixture.replace('(a - b + salt)','(() => { const first = a; const second = b; return first-second+salt; })()');
  const b=buildBaseline(new Model(s),spec);
  assert.notEqual(run(s.replace('return first-second','return first-first'),b).status,'SAME');
});
check('eval blocks automatic confirmation',()=>{
  const s=fixture.replace('(a - b + salt)','eval("a-b+salt")');
  const b=buildBaseline(new Model(s),spec);
  assert.equal(run(s,b).status,'UNKNOWN');
});
check('template literal content is semantic',()=>{
  const s=fixture.replace('a - b + salt','`${a}:${b}:${salt}`');
  const b=buildBaseline(new Model(s),spec);
  assert.notEqual(run(s.replace('${a}:${b}','${a}-${b}'),b).status,'SAME');
});
check('default parameter closures cannot see body var declarations',()=>{
  const s=fixture.replace('const rule = (a, b) => (a - b + salt);','const rule = (a = () => salt, b = 1) => { var salt = 3; return a() - b; };');
  const b=buildBaseline(new Model(s),spec);
  assert.equal(run(s.replace('var salt = 3','var localSalt = 3'),b).status,'SAME');
  assert.notEqual(run(s.replace('salt = 17','salt = 18'),b).status,'SAME');
});
check('switch discriminant resolves outside the case block',()=>{
  const s=fixture.replace('const rule = (a, b) => (a - b + salt);','const rule = (a,b) => { switch(salt) { case 17: let salt=a; return salt-b; default: return 0; } };');
  const b=buildBaseline(new Model(s),spec);
  assert.equal(run(s.replace('let salt=a; return salt-b','let localSalt=a; return localSalt-b'),b).status,'SAME');
  assert.notEqual(run(s.replace('salt = 17','salt = 18'),b).status,'SAME');
});
check('no execution of supplied code',()=>{
  delete globalThis.__GAME_AUDIT_EXECUTED__;
  run('globalThis.__GAME_AUDIT_EXECUTED__=true; throw Error("must not execute");\n'+fixture);
  assert.equal(globalThis.__GAME_AUDIT_EXECUTED__,undefined);
});
check('all issues retain classification after diagnostics limit',()=>{
  const changed=fixture.replace('a - b','a + b');
  const r=run(changed);
  assert.equal(r.results.find(r=>r.name==='rule').status,'CHANGED');
  assert.ok(markdown({...r,input:{path:'fixture',sha256:'test'},baseline:{build:'test'}}).includes('发现相关代码变化'));
});
check('shipped compressed baseline is internally consistent',()=>{
  const b=JSON.parse(gunzipSync(fs.readFileSync(path.join(ROOT,'scripts/game-audit/baseline-v0312.json.gz'))));
  assert.equal(b.predictorSha256,predictorFingerprint(fs.readFileSync(path.join(ROOT,'src/rules/impossible-rules.cjs'),'utf8')));
  assert.equal(b.predictorSha256,require('../../scripts/game-audit/spec.cjs').predictorSha256);
  assert.equal(Object.keys(b.anchors).length,11);
  for(const n of b.nodes)for(const id of [...n.dependencies,...n.writes])assert.ok(b.nodes[id]);
});
check('allowlist metadata does not invalidate numerical rules fingerprint',()=>{
  const s=fs.readFileSync(path.join(ROOT,'src/rules/impossible-rules.cjs'),'utf8');
  assert.equal(predictorFingerprint(s),predictorFingerprint(s.replace(/const SUPPORTED_BUILDS = .*;/,'const SUPPORTED_BUILDS = Object.freeze(["index-new.js"]);')));
  assert.notEqual(predictorFingerprint(s),predictorFingerprint(s+'\nthrow new Error("changed");'));
  assert.notEqual(predictorFingerprint(s),predictorFingerprint(s.replace(/const SUPPORTED_BUILDS = .*;/,'const SUPPORTED_BUILDS = Object.freeze([]); Math.random = () => 1;')));
});
check('successful memoization cannot conceal a cyclic dependency change',()=>{
  const s=fixture.replace('const rule = (a, b) => (a - b + salt);','const rule = (a,b) => a ? peer(a-1,b) : salt; const peer=(a,b)=>rule(a,b);');
  const b=buildBaseline(new Model(s),spec);
  assert.equal(run(s,b).status,'SAME');
  assert.notEqual(run(s.replace('peer=(a,b)=>rule(a,b)','peer=(a,b)=>rule(a,b+1)'),b).status,'SAME');
});
check('CLI help',()=>{
  const p=spawnSync(process.execPath,['scripts/audit-game-build.cjs','--help'],{cwd:ROOT,encoding:'utf8'});
  assert.equal(p.status,0);assert.match(p.stdout,/audit:game/);
});
check('CLI error yields report and exit 2',()=>{
  const directory=path.join(ROOT,'artifacts/audit-test');fs.mkdirSync(directory,{recursive:true});
  const input=path.join(directory,'invalid.js');fs.writeFileSync(input,'const = ;');
  const output=path.join(directory,'invalid.json');
  const p=spawnSync(process.execPath,['scripts/audit-game-build.cjs',input,'--json',output,'--report',path.join(directory,'invalid.md')],{cwd:ROOT,encoding:'utf8'});
  assert.equal(p.status,2);assert.equal(JSON.parse(fs.readFileSync(output)).status,'UNKNOWN');
});
check('CLI cannot overwrite input',()=>{
  const input=path.join(ROOT,'artifacts/audit-test/invalid.js');
  const before=fs.readFileSync(input,'utf8');
  const p=spawnSync(process.execPath,['scripts/audit-game-build.cjs',input,'--json',input],{cwd:ROOT,encoding:'utf8'});
  assert.equal(p.status,2);assert.equal(fs.readFileSync(input,'utf8'),before);
});

// Optional local corpus: no downloaded game bundles are checked into git.
if(process.argv.includes('--builds')) {
  for(const file of ['index-D3Hxht5Z.js','index-C0JM9mVX.js','index-BljK5PRK.js','index-7yX3ACUS.js']) {
    const input=path.join(ROOT,'artifacts',file);
    if(!fs.existsSync(input)){console.log('SKIP missing local corpus: '+file);continue;}
    const r=auditFile(input);
    if(file==='index-7yX3ACUS.js')assert.notEqual(r.coreRulesStatus,'SAME');
    else assert.equal(r.coreRulesStatus,'SAME');
    console.log(JSON.stringify({file,status:r.status,core:r.coreRulesStatus,flows:r.gameFlowStatus,performance:r.performance}));
    checks++;
  }
  const input=path.join(ROOT,'artifacts/index-D3Hxht5Z.js');
  if(fs.existsSync(input)) {
    const source=fs.readFileSync(input,'utf8');
    let model=new Model(source);
    const output=path.join(ROOT,'artifacts/audit-test/changed-build.js');
    const cases=[{name:'parse renamed build with unchanged code',source:source+'\n// force the structural check, not the SHA fast path',expected:'SAME'},
      {name:'external alias mutation',source:source+'\nconst auditAlias=a6; auditAlias.reverse();',expected:'CHANGED'}];
    const rng=model.module.bindings.get('Boe').entry.node.init.body.arguments[1];
    cases.push({name:'real random stream step change',source:source.slice(0,rng.start)+'('+source.slice(rng.start,rng.end)+'+1)'+source.slice(rng.end),expected:'CHANGED'});
    model=null;
    for(const item of cases) {
      fs.writeFileSync(output,item.source);
      const report=auditFile(output);
      assert.equal(report.status,item.expected,item.name);
      if(item.expected==='SAME')assert.equal(report.statistics.hashFastPath,undefined);
      if(item.name==='external alias mutation')assert.equal(report.coreRulesStatus,'SAME');
      if(item.name==='real random stream step change')assert.equal(report.coreRulesStatus,'CHANGED');
      console.log(JSON.stringify({case:item.name,status:report.status,core:report.coreRulesStatus,performance:report.performance}));
      checks++;
    }
  }
}
console.log(JSON.stringify({auditChecks:checks,status:'PASS'}));
