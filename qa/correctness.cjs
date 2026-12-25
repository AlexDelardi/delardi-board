// Deterministic tests of actual source functions with synthetic delayed responses.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const deferred=()=>{let resolve,reject; const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
module.exports=async function run(){
  let checks=0;
  const ok=(v,label)=>{assert.ok(v,label);checks++;};
  const cat=read('catalogue/src/app.js');
  const route=cat.slice(cat.indexOf('async function route()'),cat.indexOf('/* --------------------------------------------------------- recently opened */'));
  function fixture(v2=true){
    const pending=[], remembered=[], scrolls=[], renders=[];
    const S={locked:false,session:{token:'synthetic'},list:null,model:null,ref:v2?{capabilities:{filter_version:2}}:null};
    const location={hash:'#/model/A'};
    const context=vm.createContext({S,location,JSON,PAGE:60,
      // the real v2on is run in below (it reads S.ref); the v2 helpers hand the same deferred answers back in the v2 shape
      filtersFromV2:p=>({q:p.get('q')||''}),v2Req:o=>o,
      v2List:()=>{const d=deferred();pending.push(d);return d.promise.then(x=>({rows:x.rows,ids:x.rows,total:x.total,pref:{}}));},
      parseHash:()=>({view:location.hash.split('?')[0].split('/')[1],arg:location.hash.split('?')[0].split('/')[2],params:new URLSearchParams(location.hash.split('?')[1]||'')}),
      emptyV2:()=>({q:''}),isOldAddress:()=>false,keepAddress:()=>{},pieceUnask:()=>{},   // the address as client view shows it: catalogue/src/qa/areas/client.js
      render:()=>{renders.push(location.hash);},rememberModel:id=>remembered.push(id),
      window:{scrollY:0,scrollTo:(...args)=>scrolls.push(args)},
      call:()=>{const d=deferred();pending.push(d);return d.promise;}
    });
    vm.runInContext(cat.match(/function v2on\(\)[^\n]*/)[0],context);
    vm.runInContext(route,context);
    return {S,location,pending,remembered,scrolls,renders,route:()=>vm.runInContext('route()',context)};
  }
  for(const rejectOld of [false,true]){
    const f=fixture(); const a=f.route(); f.location.hash='#/model/B';const b=f.route();
    f.pending[1].resolve({id:'B'});await b;
    if(rejectOld) f.pending[0].reject(new Error('old failure'));else f.pending[0].resolve({id:'A'});
    await a;
    ok(f.S.model.id==='B' && f.S.model.data.id==='B' && !f.S.model.error,'old model response cannot overwrite B');
    ok(f.remembered.join(',')==='B','stale model does not alter recently opened');
  }
  for(const lock of [true,false]){
    const f=fixture();const a=f.route();
    if(lock){f.S.locked=true;f.S.model=null;}else f.S.session={token:'replacement'};
    f.pending[0].resolve({id:'A'});await a;
    ok(!f.S.model?.data,'lock/session switch discards product response');
    ok(f.remembered.length===0,'lock/session switch does not retain recent product');
  }
  // one list engine since clean-up wave 3: the list is always the server-filtered one
  for(const v2 of [true]){
    const ok2=(v,l)=>ok(v,l+(v2?' [v2 list]':' [list]'));
  {
    // an answer that FAILS late: nothing is written onto any list, nothing is drawn or scrolled
    const f=fixture(v2);f.location.hash='#/list?q=A';const a=f.route();const listA=f.S.list;
    f.location.hash='#/list?q=B';const b=f.route();
    f.pending[1].resolve({rows:['B'],total:1});await b;
    const scrolled=f.scrolls.length, drawn=f.renders.length;
    f.pending[0].reject(new Error('old failure'));await a;
    ok2(f.S.list.rows[0]==='B' && !f.S.list.error && !f.S.list.loading,'list A then B, A fails late: B has no error and is not loading again');
    ok2(!listA.error,'list A then B, A fails late: nothing is written onto the old list');
    ok2(f.scrolls.length===scrolled && f.renders.length===drawn,'list A then B, A fails late: nothing is redrawn or scrolled');
  }
  {
    // a list request that fails after a lock (list object left in place) or a session switch
    for(const how of ['lock','session']){
      const f=fixture(v2);f.location.hash='#/list?q=A';const a=f.route();
      const list=f.S.list;
      if(how==='lock')f.S.locked=true;else f.S.session={token:'replacement'};
      const drawn=f.renders.length,scrolled=f.scrolls.length;
      f.pending[0].reject(new Error('failure after '+how));
      let threw=false;try{await a;}catch(e){threw=true;}
      ok2(!threw,'a list failure after a '+how+' does not throw');
      ok2(!list.error && list.loading && f.renders.length===drawn && f.scrolls.length===scrolled,'a list failure after a '+how+' writes nothing, draws nothing, scrolls nothing');
    }
  }
  {
    // A-B-A: the first A fails after the second A was requested: the second A is unaffected
    const f=fixture(v2);f.location.hash='#/list?q=A';const a=f.route();const listA1=f.S.list;
    f.location.hash='#/list?q=B';const b=f.route();
    f.location.hash='#/list?q=A';const a2=f.route();const listA2=f.S.list;
    const drawn=f.renders.length;
    f.pending[0].reject(new Error('first A failed'));await a;
    ok2(f.S.list===listA2 && !listA2.error && listA2.loading && !listA1.error && f.renders.length===drawn,'A-B-A: the first A failing does not touch the second A request');
    f.pending[2].resolve({rows:['new A'],total:1});await a2;
    f.pending[1].reject(new Error('B failed'));await b;
    ok2(f.S.list.rows[0]==='new A' && !f.S.list.error,'A-B-A: the second A request still fills the list');
  }
  {
    const f=fixture(v2);f.location.hash='#/list?q=A';const a=f.route();
    f.location.hash='#/list?q=B';const b=f.route();
    f.location.hash='#/list?q=A';const a2=f.route();
    f.pending[2].resolve({rows:['new A'],total:1});await a2;
    f.pending[0].resolve({rows:['old A'],total:1});await a;
    f.pending[1].resolve({rows:['B'],total:1});await b;
    ok2(f.S.list.rows[0]==='new A','A-B-A list requests use request identity, not just equal keys');
  }
  {
    // list A, list B; B answers first, then A: A must not replace B and must not move the scroll
    const f=fixture(v2);f.location.hash='#/list?q=A';const a=f.route();const listA=f.S.list;
    f.location.hash='#/list?q=B';const b=f.route();
    f.pending[1].resolve({rows:['B'],total:1});await b;
    const scrolled=f.scrolls.length, drawn=f.renders.length;
    f.pending[0].resolve({rows:['A'],total:1});await a;
    ok2(listA.rows===null,'list A then B, B first: the late A answer is not stored on the old list either');
    ok2(f.S.list.rows[0]==='B' && f.S.list.key.includes('B'),'list A then B, B first: the late A answer does not replace B');
    ok2(f.scrolls.length===scrolled && f.renders.length===drawn,'list A then B, B first: the late A answer neither redraws nor moves the scroll');
  }
  {
    // A-B-A where the first A answer arrives after the second A request but before its answer
    const f=fixture(v2);f.location.hash='#/list?q=A';const a=f.route();
    f.location.hash='#/list?q=B';const b=f.route();
    f.location.hash='#/list?q=A';const a2=f.route();
    f.pending[0].resolve({rows:['old A'],total:1});await a;
    ok2(f.S.list.rows===null && f.S.list.loading,'A-B-A: the first A answer is not taken for the second A request');
    f.pending[2].resolve({rows:['new A'],total:1});await a2;
    f.pending[1].resolve({rows:['B'],total:1});await b;
    ok2(f.S.list.rows[0]==='new A','A-B-A: the second A request fills the list');
  }
  {
    // a list answer after the person left the page for another view: nothing is drawn or scrolled
    const f=fixture(v2);f.location.hash='#/list?q=A';const a=f.route();
    f.location.hash='#/start';const drawn=f.renders.length,scrolled=f.scrolls.length;
    f.pending[0].resolve({rows:['A'],total:1});await a;
    ok2(f.renders.length===drawn && f.scrolls.length===scrolled,'a list answer after leaving the list does not redraw or scroll');
  }
  {
    // a list answer after a lock that left the list object in place, and after a session switch
    for(const how of ['lock','session']){
      const f=fixture(v2);f.location.hash='#/list?q=A';const a=f.route();
      const list=f.S.list;
      if(how==='lock')f.S.locked=true;else f.S.session={token:'replacement'};
      const drawn=f.renders.length;
      f.pending[0].resolve({rows:['A private'],total:1});await a;
      ok2(list.rows===null && f.renders.length===drawn,'a list answer after a '+how+' is not stored or drawn');
    }
  }
  }
  {
    const f=fixture();const a=f.route(); f.location.hash='#/list?q=X';const list=f.route();
    f.pending[1].resolve({rows:['X'],total:1});await list;
    const before=f.scrolls.length;f.pending[0].resolve({id:'A'});await a;
    ok(f.scrolls.length===before,'late detail response does not reset new route scroll');
  }
  const crm=read('crm/src/list.js');
  const load=crm.slice(crm.indexOf('let listSeq = 0;'),crm.indexOf('function setFilter('));
  for(const rejectOld of [false,true]){
    const d=deferred();const S={locked:false,session:{token:'old'},rows:['placeholder']};
    const context=vm.createContext({S,call:()=>d.promise,listParams:()=>({}),renderListHost:()=>{},renderScoreboard:()=>{}});
    vm.runInContext(load,context);const running=vm.runInContext('loadList()',context);
    S.locked=true;
    if(rejectOld)d.reject(new Error('old failure'));else d.resolve({rows:['private old data'],total:1});
    await running;
    ok(S.rows[0]==='placeholder' && !S.error,'CRM ignores pending success/error after lock');
  }
  {
    const d=deferred();const S={locked:false,session:{token:'old'},rows:[]};
    const context=vm.createContext({S,call:()=>d.promise,listParams:()=>({}),renderListHost:()=>{},renderScoreboard:()=>{}});
    vm.runInContext(load,context);const running=vm.runInContext('loadList()',context);
    S.session={token:'new'};d.resolve({rows:['old session data'],total:1});await running;
    ok(S.rows.length===0,'CRM ignores response after session replacement');
  }
  const api=read('crm/src/api/index.ts');
  const expression=api.match(/median_spend:\s*([\s\S]*?),\s*top_decile_share:/)[1];
  for(const [values,expected] of [[[],0],[[10],10],[[100,20],60],[[100,70,20],70],[[100,80,30,10],55],[[1,0],.5]]){
    const actual=vm.runInNewContext(expression,{spend:values,Math});
    ok(actual===expected,'median for '+JSON.stringify(values));
  }
  return checks;
};
if(require.main===module)module.exports().then(n=>console.log(n+' correctness checks passed')).catch(e=>{console.error(e);process.exitCode=1;});
