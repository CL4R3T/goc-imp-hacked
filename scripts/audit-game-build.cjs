#!/usr/bin/env node
'use strict';

const fs=require('node:fs');
const path=require('node:path');
const {gunzipSync}=require('node:zlib');
const {performance}=require('node:perf_hooks');
const {Model,digest}=require('./game-audit/model.cjs');
const {Checker}=require('./game-audit/graph.cjs');
const {predictorFingerprint}=require('./game-audit/predictor.cjs');
const ROOT=path.resolve(__dirname,'..');
const BASELINE=path.join(__dirname,'game-audit/baseline-v0312.json.gz');
const labels={SAME:'未发现变化',CHANGED:'发现相关代码变化，需复核',UNKNOWN:'无法确认，需人工核对'};
const groupLabels={seed:'seed 与随机流',level:'初始等级与胜负',megas:'Mega 与 bonus',minigames:'四种小游戏与棋盘',cards:'卡牌及卡池',wheel:'来源与转盘',unlocks:'精确等级解锁与统计',events:'事件创建与恢复',cardEffects:'卡牌加成'};
const combined=items=>items.some(x=>x==='CHANGED')?'CHANGED':items.some(x=>x!=='SAME')?'UNKNOWN':'SAME';
function fastResult(base) {
  return {status:'SAME',scope:'main-bundle-static',fullCompatibility:false,
    groups:Object.fromEntries(Object.entries(base.groups).map(([k,v])=>[k,{status:'SAME',checked:v.length,required:v.length}])),
    results:[...Object.entries(base.anchors),...Object.entries(base.roots)].map(([name,id])=>({name,status:'SAME',baselineBinding:base.nodes[id].name,actualBinding:base.nodes[id].name,details:[]})),
    mappings:Object.entries(base.roots).map(([name,id])=>({semanticNames:[name],baseline:base.nodes[id].name,actual:base.nodes[id].name,offset:base.nodes[id].offset})),
    statistics:{baselineBindings:base.nodes.length,mappedBindings:base.nodes.length,comparisonSteps:0,parsedBindings:0,normalizedDeclarations:0,hashFastPath:true}};
}
function auditFile(input,{full=false}={}) {
  const started=performance.now();
  const stat=fs.statSync(input);
  if(!stat.isFile()||stat.size>64*1024*1024)throw Error('请选择不超过 64 MiB 的游戏主包文件。');
  const raw=fs.readFileSync(input);
  if(raw.length>64*1024*1024)throw Error('输入超过 64 MiB，请检查是否选中了游戏主包。');
  const sha256=digest(raw);
  const base=JSON.parse(gunzipSync(fs.readFileSync(BASELINE)));
  const parseStarted=performance.now();
  let result,parseMs=0,compareMs=0;
  if(sha256===base.identity.sha256)result=fastResult(base);
  else {
    const model=new Model(raw.toString('utf8'),input,{includeConsumers:full});
    parseMs=performance.now()-parseStarted;
    const compared=performance.now();
    result=new Checker(model,base,{predictionOnly:!full}).run();
    const definitions=new Checker(model,base,{includeWrites:false,predictionOnly:!full}).run();
    result.guardGroups=result.groups;
    result.groups=definitions.groups;
    result.ruleDefinitions=definitions.results.filter(r=>Object.hasOwn(base.roots,r.name));
    result.statistics.definitionComparisonSteps=definitions.statistics.comparisonSteps;
    compareMs=performance.now()-compared;
  }
  result.auditMode=full?"full":"prediction";
  result.coreRulesStatus=combined(Object.values(result.groups).map(g=>g.status));
  result.status=combined([result.status,result.coreRulesStatus]);
  result.externalGuardsStatus=combined(Object.values(result.guardGroups||result.groups).map(g=>g.status));
  result.gameFlowStatus=combined(result.results.filter(r=>base.actions.includes(r.name)).map(r=>r.status));
  result.stateProjectionStatus=combined(result.results.filter(r=>base.fields.includes(r.name)).map(r=>r.status));
  const predictorSha256=predictorFingerprint(fs.readFileSync(path.join(ROOT,'src/rules/impossible-rules.cjs'),'utf8'));
  if(base.predictorSha256!==predictorSha256) {
    result.status=combined([result.status,'UNKNOWN']);
    result.predictorBaselineMismatch=true;
  }
  result.schemaVersion=1;
  result.checkerVersion='1.0.0';
  result.input={path:path.resolve(input),name:path.basename(input),bytes:raw.length,sha256};
  result.baseline={...base.identity,predictorSha256:base.predictorSha256};
  result.predictorSha256=predictorSha256;
  result.checkedAt=new Date().toISOString();
  result.boundaries=[
    '仅对单个主包进行静态结构、词法绑定、依赖和可识别写入路径核对；相关结构不同不等于已证明结果不同。',
    '未执行目标游戏代码，未访问游戏或存档，也未运行穷举/抽样行为重放。',
    '独立 ImpossiblePage 分块、真实页面、IndexedDB 实际连接及外部 vendor 模块未验证；不自动放行。',
    '动态计算的修改、复杂别名/反射和运行环境变更可能超出静态分析能力；SAME 仅限报告列明范围。',
    '状态操作沿捕获状态继续检查，可能包含存储或普通玩法依赖；这类差异会保守地要求复核。',
    '核心规则分项只比较声明及其依赖；外部写入和可识别的可变对象传递另列为外部修改/消费检查，不能单看核心规则一项放行。',
  ];
  if(!full)result.boundaries=["静态核对预测规则、规则依赖的可识别直接写入、Impossible 操作和输入字段。","未执行游戏或验证真实页面取数。间接修改及其他消费路径可用 --full 进一步检查。"];
  result.performance={parseAndIndexMs:Math.round(parseMs),compareMs:Math.round(compareMs),totalMs:Math.round(performance.now()-started),peakRssMiB:Math.round(process.resourceUsage().maxRSS/1024)};
  return result;
}
const safe=text=>String(text??'').replace(/[\r\n|`]/g,' ').slice(0,1000);
function explain(message) {
  const translations={
    'Code structure, literals, globals or local binding uses changed':'代码结构、常量、全局引用或局部变量对应关系发生变化。',
    'Declaration kind or destructuring binding position changed':'声明类型或解构绑定的位置发生变化。',
    'Dependency count changed':'直接依赖数量发生变化。',
    'Inconsistent or non-bijective binding mapping':'变量对应关系冲突，无法建立一一对应。',
    'Lexical scope correspondence differs':'变量所属作用域无法与基准对应。',
    'Multiple declarations require manual review':'变量存在重复声明，需要人工核对。',
    'Multiple equivalent candidates remain; no unique mapping':'仍有多个等价候选，无法唯一确认。',
    'Required rule could not be uniquely matched; it may have changed or moved':'必要规则未能唯一匹配，可能已经修改、移动或缺失。',
    'Comparison work limit exceeded':'比较达到工作量上限，无法完成确认。',
  };
  return translations[message]||message.replace('External assignment/mutator count changed','外部修改或消费路径数量发生变化').replace('Dynamic construct:','相关代码含动态结构，无法自动确认：').replace('Expected one Impossible context, found','应找到唯一的 Impossible 状态对象，实际找到');
}
function markdown(report) {
  const lines=['# 游戏主包规则核对结果','',`结论：**${labels[report.status]}**。`,'',
    `- 文件：${safe(report.input.path)}`,`- SHA-256：\`${report.input.sha256||'未读取'}\``,
    `- 基准：${safe(report.baseline?.build||'未加载')}（${report.baseline?.gameVersion||'未知'}）`,
    `- 耗时：${report.performance?.totalMs??0} ms`,''];
  if(report.auditMode)lines.push(report.auditMode==="full"?"范围：全依赖核对。":"范围：Impossible 预测规则、操作回调和页面输入字段。","");
  if(report.error)lines.push('错误：'+safe(report.error),'');
  if(report.predictorBaselineMismatch)lines.push('当前预测规则源码与随附基准不匹配，不能用此基准建议放行。','');
  if(report.groups) {
    lines.push('## 分项结论','','| 范围 | 结果 |','| --- | --- |');
    for(const [key,g]of Object.entries(report.groups))lines.push(`| ${groupLabels[key]||key} | ${labels[g.status]} |`);
    lines.push(`| 规则外部写入 | ${labels[report.externalGuardsStatus]} |`,`| 游戏状态操作及捕获依赖 | ${labels[report.gameFlowStatus]} |`,`| 实时状态字段投影及依赖 | ${labels[report.stateProjectionStatus]} |`,'');
  }
  const seen=new Set(),details=[];
  for(const r of [...(report.ruleDefinitions||[]),...(report.results||[])])for(const d of r.details||[]) {
    const key=JSON.stringify([d.type,d.message,d.baseline?.offset,d.actual?.offset]);
    if(!seen.has(key)){seen.add(key);details.push({root:r.name,...d});}
  }
  if(details.length) {
    lines.push('## 需复核内容','');
    for(const d of details.slice(0,40)) {
      lines.push(`### ${safe(d.root)}`,'',safe(explain(d.message)),'');
      if(d.path)lines.push('依赖路径：'+safe(d.path),'');
      if(d.baseline)lines.push(`基准：${safe(d.baseline.name)}，行 ${d.baseline.line}，字符偏移 ${d.baseline.offset}。`,'','```js',d.baseline.snippet.replace(/```/g,'~~~'),'```','');
      if(d.actual)lines.push(`目标：${safe(d.actual.name)}，行 ${d.actual.line}，列 ${d.actual.column}，字符偏移 ${d.actual.offset}。`,'','```js',d.actual.snippet.replace(/```/g,'~~~'),'```','');
      for(const write of d.changedWrites||[])lines.push(`新增或改变的写入/消费：行 ${write.line}，字符偏移 ${write.offset}。`,'','```js',write.snippet.replace(/```/g,'~~~'),'```','');
    }
    if(details.length>40)lines.push('更多差异见 JSON 报告。','');
  }
  lines.push('## 核对边界','',...(report.boundaries||[]).map(b=>'- '+b),'');
  return lines.join('\n');
}
function help() {
  console.log('用法：npm run audit:game -- "新版 index-xxx.js 的路径" [--full] [--json 报告.json] [--report 报告.md]\n\n默认把 JSON 和可读报告写入 artifacts/reports/。\n退出码：0=所列主包范围一致；1=发现变化；2=无法确认或输入错误。\n程序不会执行游戏、联网或修改兼容白名单。');
}
function main(args) {
  if(!args.length||args.includes('--help')||args.includes('-h')){help();return args.length?0:2;}
  let input, jsonPath, reportPath, full=false;
  try {
    for(let i=0;i<args.length;i++) {
      if(args[i]==='--full'){full=true;continue;}
      if(args[i]==='--json'||args[i]==='--report') {
        const key=args[i],value=args[++i];
        if(!value||value.startsWith('--'))throw Error('选项缺少输出路径：'+key);
        if(key==='--json')jsonPath=value;else reportPath=value;
      } else if(args[i].startsWith('-'))throw Error('未知选项：'+args[i]);
      else if(input)throw Error('一次只能核对一个主包。');
      else input=args[i];
    }
    if(!input)throw Error('请提供 index-xxx.js 文件路径。');
    input=path.resolve(input);
    let report;
    try{report=auditFile(input,{full});}catch(error){
      report={status:'UNKNOWN',input:{path:input,name:path.basename(input),sha256:null},error:error.message,fullCompatibility:false,boundaries:['输入或解析未完成，不能判定规则一致。']};
    }
    const stem=path.basename(input,path.extname(input)).replace(/[^\w.-]/g,'_');
    const outputStem=path.join(ROOT,'artifacts/reports',`game-audit-${stem}-${(report.input.sha256||'error').slice(0,12)}${full?'-full':''}`);
    jsonPath=path.resolve(jsonPath||outputStem+'.json');reportPath=path.resolve(reportPath||outputStem+'.md');
    if(path.extname(jsonPath).toLowerCase()!=='.json'||path.extname(reportPath).toLowerCase()!=='.md')throw Error('JSON 报告请使用 .json 扩展名，可读报告请使用 .md 扩展名。');
    const forbidden=[input,BASELINE,path.join(__dirname,'game-audit/spec.cjs'),path.join(ROOT,'src/rules/impossible-rules.cjs')].map(p=>p.toLowerCase());
    if(jsonPath.toLowerCase()===reportPath.toLowerCase()||[jsonPath,reportPath].some(p=>forbidden.includes(p.toLowerCase())))throw Error('报告路径不得覆盖输入、基准或规则源码，两个输出也不能相同。');
    for(const output of [jsonPath,reportPath])fs.mkdirSync(path.dirname(output),{recursive:true});
    fs.writeFileSync(jsonPath,JSON.stringify(report,null,2)+'\n');
    fs.writeFileSync(reportPath,markdown(report));
    console.log(`主包核对：${labels[report.status]}`);
    if(report.coreRulesStatus)console.log(`规则定义及依赖：${labels[report.coreRulesStatus]}；规则外部写入：${labels[report.externalGuardsStatus]}；游戏流程：${labels[report.gameFlowStatus]}；状态接入：${labels[report.stateProjectionStatus]}`);
    if(report.performance)console.log(`耗时 ${report.performance.totalMs} ms，匹配 ${report.statistics.mappedBindings} 个绑定${report.statistics.hashFastPath?'（文件内容哈希命中）':''}。`);
    if(report.error)console.error(report.error);
    console.log(`报告：${reportPath}\nJSON：${jsonPath}\n结论限于所列主包检查范围，不代表完整页面兼容；未修改白名单。`);
    return report.status==='SAME'?0:report.status==='CHANGED'?1:2;
  }catch(error){console.error(error.message);return 2;}
}
if(require.main===module)process.exitCode=main(process.argv.slice(2));
module.exports={auditFile,markdown,main};
