'use strict';

// Maintenance command: only the SHA-256-pinned, previously audited v0.31.2
// source can create the shipped baseline. Never learn a baseline from input
// submitted for a normal check.
const fs=require('node:fs');
const path=require('node:path');
const {gzipSync}=require('node:zlib');
const {Model,digest}=require('./game-audit/model.cjs');
const {buildBaseline}=require('./game-audit/graph.cjs');
const spec=require('./game-audit/spec.cjs');
const {predictorFingerprint}=require('./game-audit/predictor.cjs');
const root=path.resolve(__dirname,'..');
const input=path.resolve(process.argv[2]||path.join(root,'artifacts',spec.baselineIdentity.build));
const source=fs.readFileSync(input,'utf8');
if(digest(source)!==spec.baselineIdentity.sha256)throw Error('Baseline source SHA-256 does not match the audited build');
const predictorSha256=predictorFingerprint(fs.readFileSync(path.join(root,'src/rules/impossible-rules.cjs'),'utf8'));
if(predictorSha256!==spec.predictorSha256)throw Error('Predictor rules changed: review and pin the new baseline explicitly before regenerating');
const started=performance.now();
const model=new Model(source,input);
const baseline=buildBaseline(model,spec);
baseline.predictorSha256=spec.predictorSha256;
const focused=buildBaseline(new Model(source,input,{includeConsumers:false}),spec);
baseline.predictionWrites=Object.fromEntries(focused.nodes.filter(n=>n.writes.length).map(n=>[n.offset+':'+n.slot,n.writes.map(id=>focused.nodes[id].offset)]));
const output=path.join(__dirname,'game-audit','baseline-v0312.json.gz');
fs.writeFileSync(output,gzipSync(JSON.stringify(baseline),{level:9}));
console.log(JSON.stringify({output,nodes:baseline.nodes.length,bytes:fs.statSync(output).size,elapsedMs:Math.round(performance.now()-started)}));
