// Node >=22.13: execute the actual edge source with Deno/fetch stubs; no network.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
// stripTypeScriptTypes is marked experimental in Node 22; its one-line warning is not a finding of ours.
// Only the ExperimentalWarning is dropped; any other warning is still printed.
process.removeAllListeners('warning');
process.on('warning', w => { if (w.name !== 'ExperimentalWarning') console.error(w.stack || String(w)); });
const {stripTypeScriptTypes} = require('node:module');
module.exports = async function run() {
  let checks = 0;
  const ok = (v,label) => {assert.ok(v,label); checks++;};
  for (const tool of ['crm','catalogue']) {
    const source = fs.readFileSync(path.join(__dirname,'..',tool,'src/api/index.ts'),'utf8');
    const js = stripTypeScriptTypes(source.replace(/^import .*;\s*$/gm,''));
    let handler;
    // The session check is now the database's (ses_check); the test plays the database's answer.
    const state={ mode:'success', dbCalls:0, session:{ok:true,name:'Synthetic',expires_at:'2099-01-01T00:00:00Z'}, allowed:true, active:true };
    const context = vm.createContext({
      Request,Response,TextEncoder,URL,Date,Number,
      // the catalogue imports its filter helpers from a neighbouring file; neither is reached by these checks
      FilterInputError:class FilterInputError extends Error {},normaliseFilterRequest:()=>{throw new Error('not used here');},AbortSignal,Array,JSON,Error,
      console:{error:()=>{}},
      Deno:{env:{get:()=> 'https://synthetic.invalid'},serve:fn=>{handler=fn;}},
      fetch:async (url,init)=>{
        state.dbCalls++;
        let data;
        if(String(url).includes('/rpc/ses_check')) {
          // the service must name its own tool to the database
          const sent=JSON.parse(init.body);
          if(sent.p_tool!==tool) throw new Error('ses_check was asked for '+sent.p_tool+', not '+tool);
          data=state.session;
        } else if(String(url).includes('board_users?')) {
          data=state.active ? [{can_view_crm:state.allowed,can_edit_crm:true,can_view_catalogue:state.allowed,can_manage_catalogue:false}] : [];
        } else {throw new Error('Unexpected database request');}
        return new Response(JSON.stringify(data),{status:200});
      }
    });
    vm.runInContext(js,context,{filename:tool+'/api/index.ts'});
    vm.runInContext('globalThis.checkSession = requireSession; globalThis.originalHandle = handle; globalThis.HttpError = HttpErr;',context);
    // Stub business dispatch only; request parsing, responses and errors remain real.
    context.dispatch = async () => {
      if(state.mode==='internal') throw new Error('PRIVATE_DATABASE_DETAIL');
      if(state.mode==='conflict') throw new context.HttpError(409,'Expected conflict.');
      return {ok:true};
    };
    vm.runInContext('handle = globalThis.dispatch;',context);
    const send=body=>handler(new Request('https://synthetic.invalid',{method:'POST',body}));
    for(const body of ['null','[]','"text"','123','true','{']) {
      const res=await send(body);
      ok(res.status===400,tool+' rejects invalid request shape '+body);
      ok(res.headers.get('cache-control')==='no-store',tool+' no-store on validation');
    }
    let res=await send('{}');
    ok(res.status===200,tool+' accepts object');
    ok(res.headers.get('cache-control')==='no-store',tool+' no-store on success');
    state.mode='internal'; res=await send('{}');
    ok(res.status===500,tool+' server failure status');
    ok(!(await res.text()).includes('PRIVATE_DATABASE_DETAIL'),tool+' hides internal detail');
    state.mode='conflict'; res=await send('{}');
    ok(res.status===409 && (await res.json()).error==='Expected conflict.',tool+' preserves expected conflict');
    res=await handler(new Request('https://synthetic.invalid',{method:'GET'}));
    ok(res.status===405,tool+' rejects wrong method');
    res=await handler(new Request('https://synthetic.invalid',{method:'POST',body:'{}',headers:{origin:'https://foreign.invalid'}}));
    ok(res.status===403 && (await res.json()).error==='Open the tools from the Delardi tools page.',tool+' answers a foreign page with a refusal');
    const NOT_VALID='That session is not valid. Enter your passcode again.', EXPIRED='Your session has expired. Enter your passcode again.';
    const refused=async(msg,label)=>{
      let err; try { await context.checkSession('synthetic-session-token-long'); } catch(e) { err=e; }
      ok(err && err.status===401 && err.message===msg,tool+' '+label);
    };
    for(const [answer,msg,label] of [
      [{ok:false,reason:'expired'},EXPIRED,'refuses an expired session'],
      [{ok:false,reason:'idle'},EXPIRED,'refuses an idle session'],
      [{ok:false,reason:'unknown'},NOT_VALID,'refuses an unknown session'],
      [null,NOT_VALID,'refuses an empty answer'],
      [{ok:true},NOT_VALID,'refuses an answer with no name'],
    ]) {
      state.session=answer; state.dbCalls=0;
      await refused(msg,label);
      ok(state.dbCalls===1,tool+' asks the database once and stops before the user lookup ('+label+')');
    }
    state.dbCalls=0;
    try { await context.checkSession('short'); ok(false,tool+' refuses a short token'); } catch(e) { ok(e.status===401 && state.dbCalls===0,tool+' refuses a short token without asking the database'); }
    state.session={ok:true,name:'Synthetic',expires_at:'2099-01-01T00:00:00Z'};
    ok((await context.checkSession('synthetic-session-token-long')).name==='Synthetic',tool+' accepts valid session');
    state.allowed=false;
    await assert.rejects(()=>context.checkSession('synthetic-session-token-long'),e=>e.status===403); checks++;
    state.allowed=true; state.active=false;
    await assert.rejects(()=>context.checkSession('synthetic-session-token-long'),e=>e.status===403); checks++;
  }
  return checks;
};
if(require.main===module) module.exports().then(n=>console.log(n+' API boundary checks passed')).catch(e=>{console.error(e);process.exitCode=1;});
