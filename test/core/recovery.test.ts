// @ts-nocheck: compact scenario harness for the queue and executor.
import {PGlite} from "@electric-sql/pglite"; import {readFileSync} from "fs"; import {StepExecutor} from "../../src/execution/executor"; class StaleLease extends Error {}; import assert from "node:assert/strict"; import {test} from "node:test";
const Q=readFileSync("src/db/claim.sql","utf8"),S=readFileSync("src/db/schema.sql","utf8"),U="00000000-0000-0000-0000-000000000001";
async function go(name:string,want:string,w:any){const db=new PGlite();
 await db.exec(""+S);
 await db.exec(`insert into cases(id,leaver,successor,created_by) values('${U}','{}','{}','test');
 insert into plans(id,case_id,version,plan_hash,approved_at) values('${U}','${U}',1,'hash',${w.unapproved?"null":"now()"});
 insert into resources values('${U}','${U}','github','membership','x','{}');
 insert into steps(id,plan_id,resource_id,action_id,position,target_state) values('${U}','${U}','${U}','GH1',1,'{}')`);
 let o=0,a=0,ticks=0,resumes=0;
 const store:any={beginAttempt:async(s:any)=>{const r=await db.query("update steps set attempts=attempts+1,check_failures=0,lease_until=now()+interval '60 s' where id=$1 and lease_version=$2 and state='running' and lease_until>now() returning id",[s.id,s.leaseVersion]);if(!r.rows.length)throw new StaleLease()},
  move:async(s:any,to:string,d:any={})=>{if(w.crashAfterWrite&&a===1&&!w.c){w.c=1;throw Error("crash")}const r=await db.query("update steps set state=$1,reason=$2,check_failures=check_failures+$3,lease_until=null where id=$4 and lease_version=$5 returning id",[to,d.reason??null,d.checkFailed?1:0,s.id,s.leaseVersion]);if(!r.rows.length)throw new StaleLease();return to}};
 const ex=new StepExecutor({observe:async()=>{if(w.zombie&&!o){o++;await db.exec("update steps set lease_until=now()-interval '1s'");return{kind:"not_at_target",evidence:""}}return w.observe(++o)}},{apply:async()=>w.apply(++a)},store,{delayMs:()=>0});
 for(;ticks<200;ticks++){const r:any=(await db.query(Q,[60])).rows[0];
  if(!r){const st:any=(await db.query("select state from steps")).rows[0];if(st.state==="paused"&&w.resume&&!resumes){resumes++;await db.exec("update steps set state='needs_check',reason=null,attempts=0,check_failures=0");continue}break}
  try{await ex.handle({id:r.id,target:{},state:r.state,attempts:r.attempts,checkFailures:r.check_failures,leaseVersion:r.lease_version,reason:r.reason??undefined})}catch(e){await db.exec("update steps set lease_until=now()-interval '1s'")}}
 const st:any=(await db.query("select state,reason from steps")).rows[0];
 console.log(name.padEnd(34),`final=${st.state}/${st.reason} ticks=${ticks} reads=${o} writes=${a}`);await db.close();assert.equal(st.state,want);assert(ticks<200)}
const no={kind:"not_at_target",evidence:""},yes={kind:"at_target",evidence:""},inc={kind:"inconclusive",reason:"429"},ok={kind:"accepted"};
test("10 recovery scenarios",async()=>{
 await go("A unapproved","pending",{unapproved:1,observe:()=>no,apply:()=>ok});
 await go("B 429 on read","done",{observe:(n:number)=>n<=2?inc:no,apply:()=>ok});
 await go("B2 401 on read, resume","done",{resume:1,observe:(n:number)=>n===1?{kind:"needs_person",reason:"reconnect"}:no,apply:()=>ok});
 await go("C always uncertain","failed",{observe:()=>no,apply:()=>({kind:"uncertain"})});
 await go("D flapping","done",{observe:(n:number)=>n%2?inc:no,apply:()=>ok});
 await go("D2 flapping+uncertain","failed",{observe:(n:number)=>n%2?inc:no,apply:()=>({kind:"uncertain"})});
 await go("E conflict+resume","done",{resume:1,observe:()=>no,apply:(n:number)=>n===1?{kind:"conflict"}:ok});
 await go("F reader throws","paused",{observe:()=>{throw Error()},apply:()=>ok});
 await go("G crash after write","done",{crashAfterWrite:1,observe:(n:number)=>n===1?no:yes,apply:()=>ok});
 await go("H lease lost before write","done",{zombie:1,observe:()=>no,apply:()=>ok});
});
