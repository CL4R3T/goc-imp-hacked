'use strict';

const {createHash} = require('node:crypto');
const path = require('node:path');
const {playwrightDirectory} = require('../../tests/helpers/browser.cjs');
let parser;
function syntax() {
  return parser ||= require(path.join(playwrightDirectory(), 'lib/transform/babelBundle.js'));
}
const digest = text => createHash('sha256').update(text).digest('hex');
const FUNCTIONS = new Set(['FunctionDeclaration','FunctionExpression','ArrowFunctionExpression','ObjectMethod','ClassMethod','ClassPrivateMethod']);
const SCOPES = new Set(['BlockStatement','CatchClause','ForStatement','ForInStatement','ForOfStatement','SwitchStatement','ClassDeclaration','ClassExpression','StaticBlock']);
const MUTATORS = new Set(['push','pop','shift','unshift','splice','sort','reverse','fill','copyWithin','set','add','delete','clear']);
const IGNORED = new Set(['start','end','loc','extra','leadingComments','trailingComments','innerComments','comments','tokens','errors','shorthand']);
function propertyName(node) {
  if (!node.computed && node.key?.type === 'Identifier') return node.key.name;
  if (node.key?.type === 'StringLiteral') return node.key.value;
  return null;
}
function memberName(node) {
  return !node.computed && node.property?.type === 'Identifier' ? node.property.name : node.property?.value;
}
function rootObject(node) {
  while (node && ['MemberExpression','OptionalMemberExpression'].includes(node.type)) node = node.object;
  return node?.type === 'Identifier' ? node : null;
}

// Only the parser creates the full AST. No NodePath/Babel scope graph, formatting,
// VM, game execution, network, or browser is needed for a check.
class Model {
  constructor(source, filename = 'input.js', {includeConsumers=true}={}) {
    this.includeConsumers=includeConsumers;
    this.source = source;
    this.filename = filename;
    const {babelParse, types} = syntax();
    this.keys = types.VISITOR_KEYS;
    this.ast = babelParse(source, filename, true);
    this.scopes = [];
    this.bindings = [];
    this.entries = [];
    this.scopeAt = new WeakMap();
    this.parent = new WeakMap();
    this.declared = new WeakMap();
    this.normCache = new Map();
    this.pendingEffects = [];
    this.objects = [];
    this.unsupported = [];
    this.module = this.scope('module', null, this.ast.program);
    this.scan(this.ast.program, this.module, null, null);
    this.indexEffects();
  }
  scope(kind, parent, owner) {
    const scope = {id:this.scopes.length,kind,parent,owner,bindings:new Map()};
    this.scopes.push(scope);
    this.scopeAt.set(owner, scope);
    return scope;
  }
  resolve(scope, name) {
    for (let s=scope;s;s=s.parent) if (s.bindings.has(name)) return s.bindings.get(name);
    return null;
  }
  entry(node, scope, kind = node.type) {
    const entry = {id:this.entries.length,node,scope,kind,bindings:[],effects:[]};
    this.entries.push(entry);
    return entry;
  }
  declare(pattern, scope, entry) {
    if (!pattern) return;
    if (pattern.type === 'Identifier') {
      let binding = scope.bindings.get(pattern.name);
      if (binding) {
        // Multiple var declarations/redeclarations are legal but cannot be
        // represented as a single immutable initializer: never silently pass.
        if (binding.entry !== entry) binding.redeclared = true;
      } else {
        binding = {id:this.bindings.length,name:pattern.name,scope,entry,slot:entry.bindings.length,identifier:pattern,effects:[]};
        scope.bindings.set(binding.name, binding);
        entry.bindings.push(binding);
        this.bindings.push(binding);
      }
      this.declared.set(pattern,binding);
      return;
    }
    if (pattern.type === 'AssignmentPattern') return this.declare(pattern.left,scope,entry);
    if (pattern.type === 'RestElement') return this.declare(pattern.argument,scope,entry);
    if (pattern.type === 'ArrayPattern') return pattern.elements.forEach(p=>this.declare(p,scope,entry));
    if (pattern.type === 'ObjectPattern') return pattern.properties.forEach(p=>this.declare(p.type==='RestElement'?p.argument:p.value,scope,entry));
    this.unsupported.push('Unsupported binding pattern: '+pattern.type);
  }
  scan(node, scope, parent, key) {
    if (!node?.type) return;
    if (parent) this.parent.set(node,{node:parent,key,scope});
    if (node.type === 'FunctionDeclaration' && node.id) {
      const e=this.entry(node,scope,'function'); this.declare(node.id,scope,e);
    }
    if (node.type === 'ClassDeclaration' && node.id) {
      const e=this.entry(node,scope,'class'); this.declare(node.id,scope,e);
    }
    if (FUNCTIONS.has(node.type)) {
      scope=this.scope('function',scope,node);
      if (node.type === 'FunctionExpression' && node.id) {
        const e=this.entry(node,scope,'function-name'); this.declare(node.id,scope,e);
      }
      for (const [index,p] of node.params.entries()) {
        const e=this.entry(p,scope,'parameter:'+index); this.declare(p,scope,e);
      }
    } else if (SCOPES.has(node.type)) {
      const parameterEnvironment=node.type==='BlockStatement'&&key==='body'&&FUNCTIONS.has(parent?.type)&&parent.params.some(p=>p.type!=='Identifier');
      scope=this.scope(parameterEnvironment?'function-body':node.type,scope,node);
      if (node.type==='CatchClause' && node.param) {
        const e=this.entry(node.param,scope,'catch'); this.declare(node.param,scope,e);
      }
      if (node.type==='ClassExpression' && node.id) {
        const e=this.entry(node,scope,'class-name'); this.declare(node.id,scope,e);
      }
    }
    if (node.type === 'VariableDeclarator') {
      const kind=parent.kind;
      let target=scope;
      if (kind==='var') while(target.parent && !['function','function-body','module'].includes(target.kind)) target=target.parent;
      const e=this.entry(node,scope,kind); this.declare(node.id,target,e);
    }
    if (['ImportSpecifier','ImportDefaultSpecifier','ImportNamespaceSpecifier'].includes(node.type)) {
      const e=this.entry(node,scope,'import');
      e.importSource=parent.source.value;
      this.declare(node.local,scope,e);
    }
    if (node.type === 'ObjectExpression') this.objects.push({node,scope});
    if (['AssignmentExpression','UpdateExpression','UnaryExpression','CallExpression','OptionalCallExpression','ForInStatement','ForOfStatement'].includes(node.type)) {
      this.pendingEffects.push({node,scope});
    }
    for (const childKey of this.keys[node.type] || []) {
      const value=node[childKey];
      const childScope=node.type==='SwitchStatement'&&childKey==='discriminant'?scope.parent:scope;
      if (Array.isArray(value)) { for(const child of value) this.scan(child,childScope,node,childKey); }
      else this.scan(value,childScope,node,childKey);
    }
  }
  effectOwner(node) {
    // Include surrounding conditions/order, without pulling an entire unrelated
    // provider into the graph for a single ref.current assignment.
    let child=node;
    for (let info=this.parent.get(child);info;info=this.parent.get(child)) {
      if (info.node.type==='Program') return child;
      if (FUNCTIONS.has(info.node.type)) return info.node;
      if (info.node.type==='BlockStatement' && this.parent.get(info.node)?.key==='body' && FUNCTIONS.has(this.parent.get(info.node)?.node.type)) return child;
      child=info.node;
    }
    return node;
  }
  indexEffects() {
    const owners=new Map();
    for (const {node,scope} of this.pendingEffects) {
      let targets=[];
      const assigned=target=>{
        if(target?.type==='ArrayPattern')return target.elements.flatMap(assigned);
        if(target?.type==='ObjectPattern')return target.properties.flatMap(p=>assigned(p.value||p.argument));
        if(target?.type==='AssignmentPattern')return assigned(target.left);
        if(target?.type==='RestElement')return assigned(target.argument);
        return [rootObject(target)];
      };
      if(node.type==='AssignmentExpression') targets=assigned(node.left);
      if(['ForInStatement','ForOfStatement'].includes(node.type)&&node.left.type!=='VariableDeclaration')targets=assigned(node.left);
      if(node.type==='UpdateExpression' || (node.type==='UnaryExpression'&&node.operator==='delete')) targets=[rootObject(node.argument)];
      if(['CallExpression','OptionalCallExpression'].includes(node.type) && ['MemberExpression','OptionalMemberExpression'].includes(node.callee.type)) {
        if(MUTATORS.has(memberName(node.callee))) targets.push(rootObject(node.callee.object));
        if(node.callee.object.type==='Identifier' && ['Object','Reflect'].includes(node.callee.object.name) && ['assign','defineProperty','defineProperties','set'].includes(memberName(node.callee))) targets.push(rootObject(node.arguments[0]));
      }
      // Passing a mutable module constant to a helper can mutate it even when
      // no .push/.set is visible at this call site. Include that consumer too.
      if(['CallExpression','OptionalCallExpression'].includes(node.type)) {
        const inspect=arg=>{
          if(arg?.type==='Identifier') {
            const b=this.resolve(scope,arg.name), init=b?.entry.node.init;
            const data=init && (['ArrayExpression','ObjectExpression','NewExpression'].includes(init.type)
              || (init.type==='CallExpression'&&init.callee.type==='MemberExpression'&&['keys','values','entries','map','filter'].includes(memberName(init.callee))));
            if(b?.scope===this.module && data)targets.push(arg);
          } else if(arg?.type==='ObjectExpression')arg.properties.forEach(p=>inspect(p.value||p.argument));
          else if(arg?.type==='ArrayExpression')arg.elements.forEach(inspect);
          else if(arg?.type==='SpreadElement')inspect(arg.argument);
        };
        if(this.includeConsumers)node.arguments.forEach(inspect);
      }
      for (const id of targets.filter(Boolean)) {
        const b=this.resolve(scope,id.name);
        if(!b)continue;
        const owner=this.effectOwner(node);
        // Internal mutations are already represented inside the declaration.
        if(owner.start>=b.entry.node.start && owner.end<=b.entry.node.end)continue;
        let e=owners.get(owner);
        if(!e) {
          const outer=this.parent.get(owner)?.scope || this.module;
          e=this.entry(owner,outer,'effect'); owners.set(owner,e);
        }
        if(!b.effects.includes(e))b.effects.push(e);
      }
    }
    // Follow direct aliases (including aliases of object members), so a new
    // alias.reverse() cannot evade the guard on the original array/object.
    const aliases=[];
    for(const b of this.bindings) {
      if(b.entry.node.type!=='VariableDeclarator')continue;
      const id=rootObject(b.entry.node.init), target=id&&this.resolve(b.entry.scope,id.name);
      if(target&&target!==b)aliases.push([b,target]);
    }
    let changed=true;
    for(let round=0;changed&&round<=aliases.length;round++) {
      changed=false;
      for(const [alias,target]of aliases)if(alias.effects.length) {
        for(const e of [alias.entry,...alias.effects])if(!target.effects.includes(e)) {
          target.effects.push(e);changed=true;
        }
      }
    }
    for(const b of this.bindings)b.effects.sort((a,b)=>a.node.start-b.node.start);
    this.pendingEffects=null;
    this.parent=null;
  }
  normalize(entry) {
    if(this.normCache.has(entry))return this.normCache.get(entry);
    const root=entry.node, locals=new Map(), dependencies=[], depIds=new Map(), globals=new Set(), hazards=[];
    // Assign local IDs in declaration order, before references (including hoists).
    const collect=(node)=>{
      if(!node?.type)return;
      const b=this.declared.get(node);
      if(b && b.identifier===node && node.start>=root.start && node.end<=root.end && !locals.has(b))locals.set(b,locals.size);
      for(const k of this.keys[node.type]||[]) {
        const v=node[k]; if(Array.isArray(v))v.forEach(collect);else collect(v);
      }
    };
    collect(root);
    const external=b=>{
      if(!depIds.has(b)){depIds.set(b,dependencies.length);dependencies.push(b);}
      return ['external',depIds.get(b)];
    };
    const visit=(node,scope,parent,key)=>{
      if(node==null)return null;
      if(Array.isArray(node))return node.map(n=>visit(n,scope,parent,key));
      if(typeof node!=='object')return node;
      if(!node.type)return null;
      scope=this.scopeAt.get(node)||scope;
      if(node.type==='Identifier') {
        const literal=(['MemberExpression','OptionalMemberExpression'].includes(parent?.type)&&key==='property'&&!parent.computed)
          || (['ObjectProperty','ObjectMethod','ClassMethod','ClassProperty','ClassPrivateMethod'].includes(parent?.type)&&key==='key'&&!parent.computed)
          || (['ImportSpecifier','ExportSpecifier'].includes(parent?.type)&&['imported','exported'].includes(key))
          || ['label','meta'].includes(key) || parent?.type==='PrivateName';
        if(literal)return ['name',node.name];
        const binding=this.declared.get(node)||this.resolve(scope,node.name);
        if(binding)return locals.has(binding)?['local',locals.get(binding)]:external(binding);
        globals.add(node.name);
        return ['global',node.name];
      }
      if(node.type==='WithStatement' || node.type==='ImportExpression' || (node.type==='CallExpression'&&node.callee.type==='Import'))hazards.push(node.type);
      if(node.type==='CallExpression'&&node.callee.type==='Identifier'&&node.callee.name==='eval'&&!this.resolve(scope,'eval'))hazards.push('eval');
      if(['CallExpression','NewExpression'].includes(node.type)&&node.callee.type==='Identifier'&&node.callee.name==='Function'&&!this.resolve(scope,'Function'))hazards.push('Function constructor');
      const childKeys=this.keys[node.type]||[];
      const attrs={};
      for(const k of Object.keys(node).sort()) {
        if(k==='type'||IGNORED.has(k)||childKeys.includes(k))continue;
        const v=node[k];
        if(v===null||['string','number','boolean'].includes(typeof v))attrs[k]=v;
        else if(node.type==='TemplateElement'&&k==='value')attrs.value={raw:v.raw,cooked:v.cooked};
      }
      return [node.type,attrs,...childKeys.map(k=>[k,visit(node[k],node.type==='SwitchStatement'&&k==='discriminant'?scope.parent:scope,node,k)])];
    };
    const tree=[entry.kind,entry.importSource||null,visit(root,entry.scope,null,null)];
    const serialized=JSON.stringify(tree);
    const result={hash:digest(serialized),dependencies,globals:[...globals].sort(),hazards:[...new Set(hazards)],localSlots:locals,bytes:serialized.length};
    this.normCache.set(entry,result);
    return result;
  }
  locate(binding) {
    const node=binding.entry.node;
    return {name:binding.name,offset:node.start,line:node.loc?.start.line,column:node.loc?.start.column,
      snippet:this.source.slice(node.start,Math.min(node.end,node.start+260)),kind:binding.entry.kind,slot:binding.slot};
  }
  projections(required) {
    const objects=this.objects.filter(({node})=>{
      const fields=new Set(node.properties.filter(p=>p.type==='ObjectProperty').map(propertyName));
      return required.every(k=>fields.has(k));
    });
    if(objects.length!==1)return {error:'Expected one Impossible context, found '+objects.length,roots:{}};
    const {node,scope}=objects[0], roots={};
    for(const p of node.properties) {
      const key=propertyName(p);
      if(!required.includes(key))continue;
      if(roots[key])return {error:'Duplicate context field: '+key,roots:{}};
      const e=this.entry(p.value,scope,'projection');
      roots[key]={entry:e,name:key,slot:-1,scope,identifier:p.value,effects:[]};
    }
    return {roots};
  }
  candidates(hash, kind, slot) {
    this.candidateIndex ||= new Map();
    const indexKey=kind+':'+slot;
    if(!this.candidateIndex.has(indexKey)) {
      const index=new Map();
      // Core entry points in the audited build are module declarations. Nested
      // controllers are resolved from stable context fields, not guessed by name.
      for(const b of this.module.bindings.values()) {
        if(b.entry.kind!==kind || b.slot!==slot)continue;
        const h=this.normalize(b.entry).hash;
        if(!index.has(h))index.set(h,[]);
        index.get(h).push(b);
      }
      this.candidateIndex.set(indexKey,index);
    }
    return this.candidateIndex.get(indexKey).get(hash)||[];
  }
}

module.exports={Model,digest,propertyName};
