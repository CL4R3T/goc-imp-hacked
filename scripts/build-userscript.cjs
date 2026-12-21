const fs=require('node:fs');
const path=require('node:path');
const rootPath=(...parts)=>path.join(__dirname,'..',...parts);
const {version}=require(rootPath('package.json'));
const read=file=>fs.readFileSync(rootPath(file),'utf8');
function browserModule(file){
  const source=read(file);
  const dependency=/const r\s*=\s*require\((['"])\.\.\/rules\/impossible-rules\.cjs\1\);/g;
  if([...source.matchAll(dependency)].length!==1)throw new Error('Rule import needs review: '+file);
  return source.replace(dependency,'const r=RULES;');
}
const rules=read('src/rules/impossible-rules.cjs');
const predictor=browserModule('src/core/predict-event.cjs');
const summary=browserModule('src/core/prediction-summary.cjs');
const strategy=browserModule('src/core/strategy.cjs')
  .replace("require('./predict-event.cjs')",'PREDICTOR')
  .replace("require('./prediction-summary.cjs')",'SUMMARY');
const strategyPanel=read('src/userscript/strategy-panel.js')+'\n'+read('src/userscript/zero-mega.js');
const runner=read('src/userscript/strategy-runner.js');
const ui=read('src/userscript/ui.js');
const header=`// ==UserScript==
// @name         Game of Chance · Impossible 预测面板
// @namespace    https://github.com/CL4R3T
// @author       CL4R3T
// @version      ${version}
// @description  预测 Impossible 收益，按本地保存的策略完成小游戏、开卡、转盘及领取。
// @license      MIT
// @match        https://gameofchance.xyz/*
// @match        https://*.gameofchance.xyz/*
// @match        https://gameofchance.pages.dev/*
// @run-at       document-idle
// @grant        none
// @sandbox      raw
// @noframes
// @updateURL    https://github.com/CL4R3T/goc-imp-hacked/releases/latest/download/goc-impossible-predictor.user.js
// @downloadURL  https://github.com/CL4R3T/goc-imp-hacked/releases/latest/download/goc-impossible-predictor.user.js
// ==/UserScript==

`;
const wrap=(name,source)=>`const ${name}=(()=>{const module={exports:{}};\n${source}\nreturn module.exports;})();\n`;
fs.mkdirSync(rootPath('dist'),{recursive:true});
const script=header+"(()=>{'use strict';\n"+'const USERSCRIPT_VERSION='+JSON.stringify(version)+';\n'+wrap('RULES',rules)+wrap('PREDICTOR',predictor)+wrap('SUMMARY',summary)+wrap('STRATEGY',strategy)+runner+'\n'+strategyPanel+'\n'+ui+'\n})();\n';
fs.writeFileSync(rootPath('dist/goc-impossible-predictor.user.js'),script);
console.log('Built dist/goc-impossible-predictor.user.js');
