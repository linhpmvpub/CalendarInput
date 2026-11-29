const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
function formatDate(d,tz,pattern){const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(d).map(p=>[p.type,p.value]));return pattern.replace(/yyyy|MM|dd|HH|mm|ss|'h'/g,x=>({'yyyy':parts.year,MM:parts.month,dd:parts.day,HH:parts.hour,mm:parts.minute,ss:parts.second,"'h'":'h'}[x]));}
const props=new Map(),ctx={console,Date,Map,Set,JSON,Utilities:{formatDate,DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(a,s)=>[...crypto.createHash(a).update(s).digest()]},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v),deleteProperty:k=>props.delete(k)})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})}};
vm.createContext(ctx);for(const f of ['Code.gs','ReverseSync.gs','WeeklyReport.gs'])vm.runInContext(fs.readFileSync('apps-script/'+f,'utf8'),ctx);
const run=s=>vm.runInContext(s,ctx),event=(id,start,end,extra={})=>({id,summary:'Họp '+id,start:{dateTime:start},end:{dateTime:end},...extra});
assert.equal(run("weeklyWeek_('06/12/2026')"),'2026-11-30');assert.equal(run("weeklyWeek_('2026-11-30')"),'2026-11-30');assert.throws(()=>run("weeklyWeek_('31/02/2026')"));
ctx.events=[event('parallelA','2026-11-30T08:00:00+07:00','2026-11-30T11:30:00+07:00'),event('parallelB','2026-11-30T08:00:00+07:00','2026-11-30T11:30:00+07:00'),event('full','2026-12-01T08:00:00+07:00','2026-12-01T17:30:00+07:00'),event('evening','2026-12-04T20:00:00+07:00','2026-12-04T21:00:00+07:00'),event('overnight','2026-12-05T23:00:00+07:00','2026-12-06T02:00:00+07:00'),event('cancelled',null,null,{status:'cancelled'}),{id:'allDay',summary:'Họp cả ngày',start:{date:'2026-12-02'},end:{date:'2026-12-04'}},event('office','2026-12-03T09:00:00+07:00','2026-12-03T10:00:00+07:00',{description:'<p>LĐVP: Ông A</p><p>CV: Bà B</p>'})];
let m=run("weeklyModel_(events,'2026-11-30')");assert.equal(m.count,7);assert.equal(m.rows.filter(r=>r[2].includes('parallel')).length,2);assert.equal(m.rows.filter(r=>r[2].includes('Họp full')).length,2);assert.equal(m.rows.filter(r=>r[2].includes('Họp cả ngày')).length,2);assert.equal(m.rows.filter(r=>r[2].includes('Họp overnight')).length,2);assert.equal(m.rows.find(r=>r[2].includes('Họp evening'))[1],'Chiều');assert.equal(m.sectionRows.length,1);assert.equal(m.rows.find(r=>r[2].includes('Họp office'))[4],'LĐVP: Ông A\nCV: Bà B');
const matches=m.rows.filter(r=>r[2].includes('Họp overnight'));assert.ok(matches.every(r=>r[2]==='23h00: Họp overnight'));
ctx.events=[{id:'endsAtStart',summary:'Không thuộc tuần',start:{date:'2026-11-29'},end:{date:'2026-11-30'}}];m=run("weeklyModel_(events,'2026-11-30')");assert.equal(m.rows.some(r=>r[2].includes('Không thuộc')),false);
ctx.events=[event('people','2026-11-30T08:00:00+07:00','2026-11-30T09:00:00+07:00',{description:'Lãnh đạo UBND tỉnh: Ông C\nLĐVP: Ông A\nCV: Bà B'})];m=run("weeklyModel_(events,'2026-11-30')");assert.equal(m.sectionRows.length,0);assert.equal(m.rows[0][2],'08h00: Họp people');assert.equal(m.rows[0][4],'LĐVP: Ông A\nCV: Bà B');assert.ok(!m.rows[0][2].includes('Lãnh đạo UBND tỉnh:'));assert.ok(m.notes[0][2].includes('people'));
// The title is literal registration/Calendar text, without added participant lines or HTML stripping.
const originalTitle=ctx.events[0].summary;ctx.events[0].summary='Nội dung <dự án> & nguyên văn\nDòng thứ hai';
m=run("weeklyModel_(events,'2026-11-30')");assert.equal(m.rows[0][2],'08h00: '+ctx.events[0].summary);ctx.events[0].summary=originalTitle;
// API pagination and recurring instance expansion; no Calendar write API is provided.
let queries=[];ctx.Calendar={Events:{list(id,q){queries.push(q);return q.pageToken?{items:[ctx.events[0]]}:{items:[],nextPageToken:'next'};}}};let fetched=run("weeklyFetch_('2026-11-30',Date.now()+90000)");assert.equal(fetched.length,1);assert.equal(queries.length,2);assert.equal(queries[0].singleEvents,true);assert.equal(queries[0].showDeleted,false);assert.equal(queries[0].timeMin,'2026-11-29T17:00:00.000Z');assert.equal(queries[0].timeMax,'2026-12-06T17:00:00.000Z');
ctx.Calendar.Events.list=()=>({nextPageToken:'infinite'});assert.throws(()=>run("weeklyFetch_('2026-11-30',Date.now()+90000)"),/Chưa đọc hết/);
// Failed reads preserve last successful render and never commit a new digest.
let selected=new Date('2026-11-30T00:00:00+07:00'),status='',renders=0;
ctx.testSheet={getRange(a){return {getValue:()=>selected,setValue(v){status=v;return this;},setFontColor(){return this;}};}};
ctx.captureRender=()=>renders++;run('weeklySheet_=()=>testSheet;weeklyRender_=(sheet,model)=>captureRender(model);');ctx.Calendar.Events.list=()=>({items:ctx.events});run('weeklyReportRefresh_({})');assert.equal(renders,1);assert.match(status,/Cập nhật thành công/);const digest=props.get('WEEKLY_REPORT_HASH');run('weeklyReportRefresh_({})');assert.equal(renders,1);
ctx.Calendar.Events.list=()=>{throw Error('503 unavailable');};run('weeklyReportRefresh_({})');assert.equal(renders,1);assert.equal(props.get('WEEKLY_REPORT_HASH'),digest);assert.match(status,/CHƯA CẬP NHẬT/);assert.equal(props.has('WEEKLY_REPORT_LEASE'),false);
ctx.Calendar.Events.list=()=>{selected=new Date('2026-12-07T00:00:00+07:00');return {items:[]};};run('weeklyReportRefresh_({})');assert.equal(renders,1);assert.equal(props.get('WEEKLY_REPORT_HASH'),digest);
// All administrative/report helpers are private to Apps Script, inaccessible via google.script.run.
const src=fs.readFileSync('apps-script/WeeklyReport.gs','utf8');for(const match of src.matchAll(/function\s+(\w+)\(/g))if(match[1]!=='section')assert.ok(match[1].endsWith('_'),match[1]);
console.log('Weekly report checks passed: parallel events, 24-hour times, multiple sessions/days, all-day end exclusion, office group, participants, pagination, recurrence expansion, errors, unchanged data, changed week and private handlers.');

// A mutation while Calendar is being read cannot publish the old weekly view.
selected=new Date('2026-11-30T00:00:00+07:00');const beforeRace=renders;
ctx.Calendar.Events.list=()=>{props.set('PUBLICATION_REVISION','new-generation');return {items:ctx.events};};
assert.equal(run('weeklyReportRefresh_({})').ok,false);assert.equal(renders,beforeRace);
ctx.Calendar.Events.list=()=>({items:ctx.events});assert.equal(run('weeklyReportRefresh_({})').ok,true);
ctx.SpreadsheetApp={openById:()=>({})};const oldRefresh=ctx.weeklyReportRefresh_;
ctx.weeklyReportRefresh_=()=>({ok:false});const partial=ctx.syncPublication_({id:'r',status:'ĐÃ LÊN LỊCH'});assert.equal(partial.status,'ĐÃ LÊN LỊCH');assert.equal(partial.sync.ok,false);assert.match(partial.sync.message,/5 phút/);
ctx.weeklyReportRefresh_=()=>({ok:true});assert.equal(ctx.syncPublication_({id:'r'}).sync.ok,true);ctx.weeklyReportRefresh_=oldRefresh;
console.log('Publication consistency passed: stale generation refused, lock release, success reporting and explicit partial-sync status.');
