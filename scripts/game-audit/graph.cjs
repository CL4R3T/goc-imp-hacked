'use strict';

const FORMAT=1;

function effects(model,binding) {
  return binding.effects.map(entry=>({entry,name:'write to '+binding.name,scope:entry.scope,slot:-1,effects:[]}));
}

function buildBaseline(model,spec) {
  const projections=model.projections([...spec.actions,...spec.fields]);
  if(projections.error)throw Error(projections.error);
  const nodes=[], ids=new Map(), scopeIds=new Map();
  const scopeId=scope=>{
    if(!scope)return null;
    if(!scopeIds.has(scope)) {
      const parent=scopeId(scope.parent);
      scopeIds.set(scope,{id:scopeIds.size,kind:scope.kind,parent});
    }
    return scopeIds.get(scope).id;
  };
  // Reuse one pseudo binding per write expression. All graph identities are
  // explicit; repeated/symmetric dependencies cannot collapse onto one binding.
  const effectBindings=new Map();
  const writeBindings=b=>effects(model,b).map(p=>{
    if(!effectBindings.has(p.entry))effectBindings.set(p.entry,p);
    return effectBindings.get(p.entry);
  });
  function include(binding) {
    if(ids.has(binding))return ids.get(binding);
    if(nodes.length>=20000)throw Error('Baseline dependency graph exceeds 20,000 bindings');
    const id=nodes.length;
    ids.set(binding,id);
    const normalized=model.normalize(binding.entry);
    const node={id,...model.locate(binding),scope:scopeId(binding.scope),hash:normalized.hash,globals:normalized.globals,
      hazards:normalized.hazards,redeclared:!!binding.redeclared,dependencies:[],writes:[]};
    nodes.push(node);
    node.dependencies=normalized.dependencies.map(include);
    node.writes=writeBindings(binding).map(include);
    return id;
  }
  const roots={},anchors={};
  for(const [name,identifier]of Object.entries(spec.bindings)) {
    const binding=model.module.bindings.get(identifier);
    if(!binding)throw Error('Missing audited baseline binding: '+name+' ('+identifier+')');
    roots[name]=include(binding);
  }
  for(const name of [...spec.actions,...spec.fields]) anchors[name]=include(projections.roots[name]);
  return {format:FORMAT,identity:{...spec.baselineIdentity},groups:spec.groups,actions:spec.actions,fields:spec.fields,
    sourceBytes:Buffer.byteLength(model.source),roots,anchors,nodes,scopes:[...scopeIds.values()].sort((a,b)=>a.id-b.id),
    limits:{scope:'main-bundle-static',pageChunkVerified:false,behaviorExecuted:false},
    canonicalizer:'lexical-bindings-v1'};
}

class Checker {
  constructor(model,baseline,{includeWrites=true,predictionOnly=false}={}) {
    if(baseline.format!==FORMAT||baseline.canonicalizer!=='lexical-bindings-v1')throw Error('Unsupported audit baseline format');
    this.model=model;this.baseline=baseline;
    this.mapping=new Map();this.reverse=new Map();this.scopeMapping=new Map();this.scopeReverse=new Map();
    this.issues=[];this.steps=0;this.results=[];
    this.effects=new Map();
    this.verified=new Set();
    this.includeWrites=includeWrites;
    this.predictionOnly=predictionOnly;
    this.ruleNodes=new Set();
    const visit=id=>{
      if(this.ruleNodes.has(id))return;
      this.ruleNodes.add(id);
      baseline.nodes[id].dependencies.forEach(visit);
    };
    if(predictionOnly)Object.values(baseline.roots).forEach(visit);
    this.projectionNodes=new Set();
    for(const id of Object.values(baseline.anchors)){
      this.projectionNodes.add(id);
      baseline.nodes[id].dependencies.forEach(dep=>this.projectionNodes.add(dep));
    }
  }
  writeBindings(binding) {
    return effects(this.model,binding).map(p=>{
      if(!this.effects.has(p.entry))this.effects.set(p.entry,p);
      return this.effects.get(p.entry);
    });
  }
  scopeMatches(id,scope) {
    if(id===null||!scope)return id===null&&!scope;
    if(this.scopeMapping.has(id))return this.scopeMapping.get(id)===scope;
    if(this.scopeReverse.has(scope))return false;
    const old=this.baseline.scopes[id];
    if(old.kind!==scope.kind||!this.scopeMatches(old.parent,scope.parent))return false;
    this.scopeMapping.set(id,scope);this.scopeReverse.set(scope,id);
    return true;
  }
  issue(type,node,actual,path,message) {
    if(this.issues.length<100)this.issues.push({type,path,message,baseline:{name:node.name,line:node.line,offset:node.offset,snippet:node.snippet},
      actual:actual?this.model.locate(actual):null});
    return false;
  }
  compare(id,actual,path,seen=new Set()) {
    if(++this.steps>200000)return this.issue('UNKNOWN',this.baseline.nodes[id],actual,path,'Comparison work limit exceeded');
    const old=this.baseline.nodes[id];
    const known=this.mapping.get(id);
    if((known&&known!==actual)||(this.reverse.has(actual)&&this.reverse.get(actual)!==id))return this.issue('UNKNOWN',old,actual,path,'Inconsistent or non-bijective binding mapping');
    if(!this.scopeMatches(old.scope,actual.scope))return this.issue('UNKNOWN',old,actual,path,'Lexical scope correspondence differs');
    if(old.slot!==actual.slot || old.kind!==actual.entry.kind)return this.issue('CHANGED',old,actual,path,'Declaration kind or destructuring binding position changed');
    this.mapping.set(id,actual);this.reverse.set(actual,id);
    if(this.verified.has(id))return true;
    if(seen.has(id))return true;
    seen.add(id);
    if(old.redeclared||actual.redeclared)return this.issue('UNKNOWN',old,actual,path,'Multiple declarations require manual review');
    const current=this.model.normalize(actual.entry);
    if(current.hazards.length||old.hazards.length)return this.issue('UNKNOWN',old,actual,path,'Dynamic construct: '+[...old.hazards,...current.hazards].join(', '));
    if(old.hash!==current.hash)return this.issue('CHANGED',old,actual,path,'Code structure, literals, globals or local binding uses changed');
    if(old.dependencies.length!==current.dependencies.length)return this.issue('CHANGED',old,actual,path,'Dependency count changed');
    let ok=true;
    for(let i=0;i<old.dependencies.length;i++) {
      const dep=old.dependencies[i];
      // Check the published field and its initializer/callback, including call
      // arguments and order. Only expand helpers inside the prediction rules.
      if(this.predictionOnly && this.projectionNodes.has(id) && !this.ruleNodes.has(id)
        && !this.ruleNodes.has(dep) && !this.projectionNodes.has(dep))continue;
      if(!this.compare(old.dependencies[i],current.dependencies[i],path+' > '+this.baseline.nodes[old.dependencies[i]].name,seen))ok=false;
    }
    const checkWrites=this.includeWrites&&(!this.predictionOnly||this.ruleNodes.has(id));
    const writes=checkWrites?this.writeBindings(actual):[];
    const allowed=this.predictionOnly?this.baseline.predictionWrites[old.offset+':'+old.slot]:null;
    const oldWrites=this.predictionOnly?old.writes.filter(i=>allowed?.includes(this.baseline.nodes[i].offset)):old.writes;
    if(checkWrites&&oldWrites.length!==writes.length) {
      this.issue('CHANGED',old,actual,path,'External assignment/mutator count changed ('+oldWrites.length+' -> '+writes.length+')');
      const remaining=new Map();
      for(const id of oldWrites){const hash=this.baseline.nodes[id].hash;remaining.set(hash,(remaining.get(hash)||0)+1);}
      const changedWrites=[];
      for(const write of writes) {
        const hash=this.model.normalize(write.entry).hash;
        if(remaining.get(hash))remaining.set(hash,remaining.get(hash)-1);
        else changedWrites.push(this.model.locate(write));
      }
      if(this.issues.length)this.issues.at(-1).changedWrites=changedWrites.slice(0,8);
      ok=false;
    } else for(let i=0;i<writes.length;i++) {
      if(!this.compare(oldWrites[i],writes[i],path+' > write['+i+']',seen))ok=false;
    }
    return ok;
  }
  checkpoint() {
    return {mapping:new Map(this.mapping),reverse:new Map(this.reverse),scopeMapping:new Map(this.scopeMapping),scopeReverse:new Map(this.scopeReverse),issues:this.issues.length};
  }
  restore(s) {
    this.mapping=s.mapping;this.reverse=s.reverse;this.scopeMapping=s.scopeMapping;this.scopeReverse=s.scopeReverse;this.issues.length=s.issues;
  }
  checkRoot(name,id,actual) {
    this.issues=[];
    const before=0;
    const seen=new Set();
    const ok=this.compare(id,actual,name,seen);
    // Only a completely successful closure is cached. Caching a child while
    // its cyclic parent is still being checked could conceal a later failure.
    if(ok)for(const verified of seen)this.verified.add(verified);
    const details=this.issues.slice(before);
    const status=ok?'SAME':details.some(i=>i.type==='CHANGED')?'CHANGED':'UNKNOWN';
    this.results.push({name,status,baselineBinding:this.baseline.nodes[id].name,actualBinding:actual.name,details});
  }
  run() {
    const projections=this.model.projections([...this.baseline.actions,...this.baseline.fields]);
    // Start with real game consumers: an unchanged duplicate/unused helper is
    // insufficient evidence that the game is using the original rule.
    for(const [name,id]of Object.entries(this.baseline.anchors)) {
      if(projections.error) {
        this.results.push({name,status:'UNKNOWN',details:[{type:'UNKNOWN',message:projections.error}]});
      } else this.checkRoot(name,id,projections.roots[name]);
    }
    for(const [name,id]of Object.entries(this.baseline.roots)) {
      if(this.mapping.has(id)){this.checkRoot(name,id,this.mapping.get(id));continue;}
      const node=this.baseline.nodes[id];
      const candidates=this.model.candidates(node.hash,node.kind,node.slot);
      const successful=[];
      for(const candidate of candidates) {
        const state=this.checkpoint();
        const valid=this.compare(id,candidate,name);
        this.restore(state);
        if(valid)successful.push(candidate);
        if(successful.length>1)break;
      }
      if(successful.length===1)this.checkRoot(name,id,successful[0]);
      else this.results.push({name,status:'UNKNOWN',details:[{type:'UNKNOWN',message:successful.length>1?'Multiple equivalent candidates remain; no unique mapping':'Required rule could not be uniquely matched; it may have changed or moved',candidateCount:candidates.length}]});
    }
    const status=this.results.some(r=>r.status==='CHANGED')?'CHANGED':this.results.some(r=>r.status==='UNKNOWN')?'UNKNOWN':'SAME';
    const groups={};
    for(const [group,names]of Object.entries(this.baseline.groups)) {
      const items=this.results.filter(r=>names.includes(r.name));
      groups[group]={status:items.length!==names.length?'UNKNOWN':items.some(r=>r.status==='CHANGED')?'CHANGED':items.some(r=>r.status==='UNKNOWN')?'UNKNOWN':'SAME',checked:items.length,required:names.length};
    }
    return {status,scope:'main-bundle-static',fullCompatibility:false,groups,results:this.results,
      mappings:[...this.mapping].map(([id,b])=>({semanticNames:Object.keys(this.baseline.roots).filter(k=>this.baseline.roots[k]===id),baseline:this.baseline.nodes[id].name,actual:b.name,offset:b.entry.node.start})),
      statistics:{baselineBindings:this.baseline.nodes.length,mappedBindings:this.mapping.size,comparisonSteps:this.steps,parsedBindings:this.model.bindings.length,normalizedDeclarations:this.model.normCache.size}};
  }
}

module.exports={FORMAT,buildBaseline,Checker};
