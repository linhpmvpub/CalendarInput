const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const code=fs.readFileSync(__dirname+'/../apps-script/Code.gs','utf8')+'\n'+fs.readFileSync(__dirname+'/../apps-script/Web.gs','utf8')+'\n'+fs.readFileSync(__dirname+'/../apps-script/WeeklyReport.gs','utf8');
const rows=[],cache=new Map(),props=new Map([['SHEET_ID','test']]);
let initialized=false;
const sheet={getMaxColumns:()=>100,insertColumnsAfter(){},getLastRow:()=>rows.length,getLastColumn:()=>rows[0]?.length||0,setFrozenRows:()=>{},getRange(r,c,n=1,m=1){return {setValues(v){v.forEach((line,i)=>{rows[r-1+i]??=[];line.forEach((v,j)=>rows[r-1+i][c-1+j]=v);});},getValues(){return Array.from({length:n},(_,i)=>Array.from({length:m},(_,j)=>rows[r-1+i]?.[c-1+j]??''));},setNumberFormat(){},setValue(v){rows[r-1]??=[];rows[r-1][c-1]=v;},createTextFinder(id){return {matchEntireCell(){return this;},findNext(){const idx=rows.findIndex((v,i)=>i>=r-1&&v[c-1]===id);return idx<0?null:{getRow:()=>idx+1};}};}};}};
const context={assert,clearDisplayCache:()=>{for(const k of cache.keys())if(k.startsWith('calendar-display:'))cache.delete(k);},console,ensureEditCode_:()=> 'private-edit-code',Calendar:{Events:{get(){throw Error('404 not found');},insert(){throw Error('Unexpected event creation');},list(){return {items:[]};}}},Utilities:{DigestAlgorithm:{SHA_256:'sha256'},getUuid:()=>crypto.randomUUID(),computeDigest:(a,s)=>[...crypto.createHash(a).update(s).digest()],formatDate:(d,tz,pattern)=>{const s=new Date(+d+7*3600000).toISOString();return pattern==='yyyy-MM-dd'?s.slice(0,10):s.slice(0,16);}},CacheService:{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v)})},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v)})},LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},SpreadsheetApp:{openById:()=>({getSheetByName:()=>initialized?sheet:null,insertSheet:()=>{initialized=true;return sheet;}}),flush(){}}};
vm.runInNewContext(code+`
CONFIG.province=['Nguyễn A'];CONFIG.office=['Trần B'];CONFIG.specialists=['Lê C'];
const data={province:['Nguyễn A'],office:[],specialists:[],start:'2026-12-01T08:00',end:'2026-12-01T09:00',title:'Họp',place:'Phòng họp',name:'Người đăng ký',mode:'fixed',timeNote:'',docs:'',website:''};
assert.equal(webDate_(data.start).toISOString(),'2026-12-01T01:00:00.000Z');
assert.throws(()=>webDate_('2026-02-30T08:00'));
assert.throws(()=>webDate_('2026-12-01T08:00Z'));
assert.throws(()=>webRecord_({...data,province:['Người lạ']}));
assert.throws(()=>webRecord_({...data,website:'spam'}));
assert.throws(()=>webRecord_({...data,end:data.start}));
assert.throws(()=>webRecord_({...data,title:'a'.repeat(5001)}));
assert.throws(()=>webRecord_({...data,docs:'javascript:alert(1)'}));
const boot=scheduleBootstrap(),key='web:'+boot.token;
CacheService.getScriptCache().put(key,JSON.stringify({created:Date.now()-5000,count:0}));
const actualProcess=processRow_;processRow_=function(s,r){const h=s.getRange(1,1,1,s.getLastColumn()).getValues()[0];s.getRange(r,h.indexOf(META[1])+1).setValues([['ĐÃ LÊN LỊCH']]);};
const first=scheduleSubmit(boot.token,'w'+'a'.repeat(32),data);
const second=scheduleSubmit(boot.token,'w'+'a'.repeat(32),data);
assert.equal(first.id,second.id);
assert.equal(first.status,'ĐÃ LÊN LỊCH');
assert.equal(SpreadsheetApp.openById('test').getSheetByName('x').getLastRow(),2);
const verifySheet=SpreadsheetApp.openById('test').getSheetByName('x'),verifyHeaders=verifySheet.getRange(1,1,1,verifySheet.getLastColumn()).getValues()[0];
const snapshot=JSON.parse(verifySheet.getRange(2,verifyHeaders.indexOf('Đăng ký ban đầu (JSON)')+1).getValues()[0][0]);
assert.equal(snapshot[Q.start],'2026-12-01T01:00:00.000Z');
const verifyRecord=webRecord_(data);verifyRecord['Dấu thời gian']=new Date(snapshot['Dấu thời gian']);
verifySheet.getRange(2,verifyHeaders.indexOf(Q.start)+1).setValue('');
webVerifyDates_(verifySheet,2,verifyHeaders,verifyRecord);
assert.equal(verifySheet.getRange(2,verifyHeaders.indexOf(Q.start)+1).getValues()[0][0].toISOString(),snapshot[Q.start]);
verifySheet.getRange(2,verifyHeaders.indexOf(Q.start)+1).setValue('unexpected nonempty date');
assert.throws(()=>webVerifyDates_(verifySheet,2,verifyHeaders,verifyRecord),/chưa xác minh/);
assert.equal(verifySheet.getRange(2,verifyHeaders.indexOf(Q.start)+1).getValues()[0][0],'unexpected nonempty date');
verifySheet.getRange(2,verifyHeaders.indexOf(Q.start)+1).setValue(verifyRecord[Q.start]);
assert.throws(()=>scheduleSubmit('x'.repeat(72),'w'+'b'.repeat(32),data));
assert.equal(SpreadsheetApp.openById('test').getSheetByName('x').getLastRow(),2);
processRow_=actualProcess;
const pending=scheduleSubmit(boot.token,'w'+'c'.repeat(32),{...data,mode:'flexible',start:'',end:'',timeNote:'Tuần tới'});
assert.equal(pending.status,'CHỜ XẾP NGÀY');
const saved=SpreadsheetApp.openById('test').getSheetByName('x').getRange(1,1,3,18).getValues();
assert.equal(saved[2][saved[0].indexOf('Người đăng ký')],'Người đăng ký');
assert.equal(saved[2][saved[0].indexOf(Q.start)],'');
assert.equal(saved[2][saved[0].indexOf(Q.end)],'');
assert.throws(()=>webRecord_({...data,name:''}));
assert.throws(()=>webRecord_({...data,mode:'other'}));
const entries=[
 {summary:'Họp giao ban',description:'Thông tin liên hệ không công khai',attendees:[{email:'private@example.test'}],start:{dateTime:'2026-12-01T08:00:00+07:00'},end:{dateTime:'2026-12-01T09:00:00+07:00'},extendedProperties:{private:{people:JSON.stringify(['province:Nguyễn A'])}}},
 {start:{dateTime:'2026-12-01T10:00:00+07:00'},end:{dateTime:'2026-12-01T11:00:00+07:00'},extendedProperties:{private:{people:JSON.stringify(['office:Trần B'])}}},
 {start:{dateTime:'2026-12-01T12:00:00+07:00'},end:{dateTime:'2026-12-01T13:00:00+07:00'},transparency:'transparent'},
 {start:{date:'2026-12-02'},end:{date:'2026-12-03'}}
];
let calls=0;Calendar.Events.list=(id,args)=>{calls++;return args.pageToken?{items:[entries[3]]}:{items:entries.slice(0,3),nextPageToken:'second'};};
const available=scheduleAvailability('2026-12-01',{province:['Nguyễn A'],office:[],specialists:[]});
assert.equal(calls,2);assert.equal(available.busy.length,2);
assert.equal(available.busy[0].start,'2026-12-01T01:00:00.000Z');
assert.equal(available.busy[1].end,'2026-12-02T17:00:00.000Z');
assert.equal(available.busy[0].title,'Họp giao ban');
assert.deepEqual(available.busy[0].province,['Nguyễn A']);
assert.ok(!JSON.stringify(available).includes('Thông tin liên hệ không công khai'));
assert.ok(!JSON.stringify(available).includes('private@example.test'));

const officeView=scheduleAvailability('2026-12-01',{province:[],office:['Trần B'],specialists:['Lê C']});
assert.equal(officeView.busy.length,3);assert.equal(officeView.filtered,false);assert.ok(officeView.busy.every(e=>e.blocksTime===false));
const generalView=scheduleAvailability('2026-12-01',{province:[],office:[],specialists:[]});
assert.equal(generalView.busy[0].blocksTime,true);assert.equal(generalView.busy[1].blocksTime,false);assert.equal(generalView.busy[2].blocksTime,true);
assert.ok(available.busy.every(e=>e.blocksTime===true));
assert.equal(provinceConflict_(['province:Nguyễn A','office:Trần B'],{description:'Lãnh đạo UBND tỉnh: Nguyễn B',extendedProperties:{private:{people:JSON.stringify(['province:Nguyễn A'])}}}),false);
assert.equal(provinceConflict_(['province:Nguyễn A'],{description:'Lãnh đạo Văn phòng UBND tỉnh: Trần B'}),false);
assert.equal(provinceConflict_(['office:Trần B'],{}),false);
const noEnd=webRecord_({...data,end:''});
assert.equal(noEnd[Q.end].toISOString(),'2026-12-01T04:30:00.000Z');
assert.equal(noEnd['Cách xác định giờ kết thúc'],'Mặc định hết buổi');
assert.throws(()=>webRecord_({...data,end:undefined}));
for(const start of ['11:30','12:00','14:00','17:29'])assert.equal(webRecord_({...data,start:'2026-12-01T'+start,end:''})[Q.end].toISOString(),'2026-12-01T10:30:00.000Z');
for(const start of ['17:30','18:00','23:30'])assert.throws(()=>webRecord_({...data,start:'2026-12-01T'+start,end:''}),/17h30/);
assert.equal(webRecord_({...data,start:'2026-12-01T18:00',end:'2026-12-01T19:00'})[Q.end].toISOString(),'2026-12-01T12:00:00.000Z');
assert.equal(webRecord_({...data,mode:'flexible',end:''})[Q.end],'');
clearDisplayCache();Calendar.Events.list=()=>({items:[{...entries[0],extendedProperties:{private:{people:JSON.stringify(['province:Nguyễn A']),endEstimated:'true'}}},{...entries[1],description:'Lãnh đạo UBND tỉnh: Nguyễn A',extendedProperties:undefined}]});
const details=scheduleAvailability('2026-12-01',{province:[],office:[],specialists:[]});
assert.equal(details.busy[0].endEstimated,true);
assert.deepEqual(details.busy[1].province,['Nguyễn A']);
assert.throws(()=>scheduleAvailability('2026-12-01',{province:['Unknown'],office:[],specialists:[]}));
// Full overview includes free events without reserving their time, and excludes cancelled events.
clearDisplayCache();Calendar.Events.list=()=>({items:[...entries,{...entries[0],status:'cancelled',summary:'Cancelled'}]});
const overview=scheduleOverview('2026-12-01');
assert.equal(overview.busy.length,4);
assert.ok(overview.busy.some(e=>e.transparent&&e.blocksTime===false));
assert.ok(!overview.busy.some(e=>e.title==='Cancelled'));
assert.ok(!JSON.stringify(overview).includes('private@example.test'));
assert.ok(!JSON.stringify(overview).includes('Thông tin liên hệ không công khai'));
assert.ok(!JSON.stringify(overview).includes('attendees'));
assert.throws(()=>scheduleOverview('2026-02-30'));
const detailed={...entries[0],location:'Phòng họp 3',description:[
  'Lãnh đạo UBND tỉnh: Nguyễn A','Lãnh đạo Văn phòng UBND tỉnh: Trần B','Chuyên viên: Lê C, CV D',
  'Chuyên viên chủ trì: CV D','Chuyên viên phối hợp: Lê C','Người đăng ký: Người thử',
  'Tài liệu: https://example.test/document','Mã đăng ký: do-not-return','Mã chỉnh sửa: secret-do-not-return',
  'Ghi chú riêng: do-not-return'].join('\\n')};
clearDisplayCache();Calendar.Events.list=()=>({items:[detailed]});
const full=scheduleOverview('2026-12-01').busy[0];
assert.deepEqual(full.office,['Trần B']);assert.deepEqual(full.specialists,['CV D','Lê C']);
assert.deepEqual(full.specialistLead,['CV D']);assert.deepEqual(full.specialistSupport,['Lê C']);assert.equal(full.specialistRolesKnown,true);
assert.equal(full.location,'Phòng họp 3');assert.equal(full.registrant,'Người thử');assert.equal(full.documents,'https://example.test/document');
assert.ok(!JSON.stringify(full).includes('do-not-return'));assert.ok(!JSON.stringify(full).includes('private@example.test'));
const legacy=overviewDetails_({...entries[0],description:'LĐVP: Trần B<br>CV: Lê C, CV D'});
assert.deepEqual(legacy.office,['Trần B']);assert.deepEqual(legacy.specialists,['Lê C','CV D']);assert.equal(legacy.specialistRolesKnown,false);assert.deepEqual(legacy.specialistLead,[]);
const rolesOnly=overviewDetails_({...entries[0],description:'Chuyên viên chủ trì: CV D\\nChuyên viên phối hợp: Lê C'});
assert.deepEqual(rolesOnly.specialists,['CV D','Lê C']);
const thin=scheduleAvailability('2026-12-01',{province:[],office:[],specialists:[]}).busy[0];assert.equal(thin.documents,undefined);assert.equal(thin.office,undefined);

clearDisplayCache();Calendar.Events.list=()=>{throw Error('API unavailable');};
assert.throws(()=>scheduleAvailability('2026-12-01',{province:[],office:[],specialists:[]}));
`,context);
console.log('Web API checks passed: optional end, morning/afternoon end defaults, meeting details, leader metadata, filtering, pagination, retries and privacy');

// Pure overview rendering rules: leader filter, unknown attendees, overlapping events and day boundaries.
const html=fs.readFileSync(__dirname+'/../apps-script/WebRegistration.html','utf8');
const script=html.split('<script>')[1].split('</script>')[0];new vm.Script(script);
const helpers=script.split('/* Weekly overview helpers */')[1].split('/* End weekly overview helpers */')[0];
const seg=script.split('\n').find(l=>l.startsWith('function segments('));
const ui={Date,Intl};vm.createContext(ui);
vm.runInContext(`const dayDate=d=>new Date(d+'T00:00:00+07:00');const vnDay=d=>new Date(+d+7*3600000).toISOString().slice(0,10);const clock=d=>new Date(+d+7*3600000).toISOString().slice(11,16);const addDays=(d,n)=>vnDay(new Date(+dayDate(d)+n*86400000));`+helpers+'\n'+seg,ui);
assert.equal(ui.overviewMonday('2026-12-06'),'2026-11-30');
const at=h=>'2026-12-01T'+h+':00+07:00';
const event=(name,start,end,province,extra={})=>({title:name,start:at(start),end:at(end),province,participantsKnown:true,blocksTime:true,...extra});
const ev=[event('A','08:00','09:00',['A']),event('B','08:30','10:00',['B']),event('unknown','10:00','11:00',[],{participantsKnown:false}),event('free','14:00','15:00',['A'],{transparent:true,blocksTime:false})];
let selected=ui.overviewEvents(ev,'2026-12-01','A');
assert.deepEqual(Array.from(selected,e=>e.title),['A','unknown','free']);
let ranges=ui.segments('2026-12-01',selected);assert.equal(ranges.filter(r=>r.busy).length,2);
assert.ok(ranges.some(r=>!r.busy&&r.start===+new Date(at('09:00'))&&r.end===+new Date(at('10:00'))));
ranges=ui.segments('2026-12-01',ui.overviewEvents(ev,'2026-12-01',''));assert.equal(ranges.filter(r=>r.busy).length,1);
assert.equal(ui.overviewEvents([{...ev[0],start:'2026-11-30T00:00:00+07:00',end:'2026-12-01T00:00:00+07:00',allDay:true}],'2026-12-01','').length,0);
assert.equal(ui.overviewTime({...ev[0],allDay:true},'2026-12-01'),'Cả ngày');
assert.equal(ui.overviewEvents(ev,'2026-12-02','').length,0);
console.log('Weekly overview checks passed: full/free/cancelled events, privacy, leader filters, unknown participants, overlap, date boundaries and frontend syntax.');
const spanning=event('cross noon','11:30','14:00',['A']);
let sessions=ui.overviewSessions([spanning,event('ends noon','08:00','12:00',['A'])],'2026-12-01');
assert.equal(sessions[0].label,'Sáng');assert.equal(sessions[0].events.length,2);
assert.equal(sessions[1].label,'Chiều');assert.equal(sessions[1].events.length,1);
assert.equal(sessions.length,2);
sessions=ui.overviewSessions([{...ev[0],allDay:true},event('evening','20:00','21:00',['A'])],'2026-12-01');
assert.equal(sessions[0].label,'Cả ngày');assert.equal(sessions[0].events.length,1);assert.equal(sessions[1].events.length,0);assert.equal(sessions[2].events.length,1);assert.equal(sessions[2].label,'Chiều');assert.equal(sessions.length,3);
console.log('Flat timeline checks passed: morning/afternoon including evening, noon boundaries, spanning meetings, all-day grouping and empty sessions.');

// Same-time meetings follow the explicit leader rank, irrespective of title/duration.
const rankEvents=Array.from({length:6},(_,i)=>({title:'Meeting '+(5-i),start:at('08:00'),end:at(i===0?'11:30':'09:00'),province:['L'+i],leaderRank:i,participantsKnown:true}));
const mixed=[...rankEvents].reverse().concat([{...rankEvents[0],title:'Unknown',province:[],leaderRank:6},{...rankEvents[0],title:'Earlier',start:at('07:00'),leaderRank:5}]);
assert.deepEqual(Array.from(ui.overviewEvents(mixed,'2026-12-01',''),e=>e.title),['Earlier',...rankEvents.map(e=>e.title),'Unknown']);
vm.runInContext("CONFIG.provinceTimelineOrder=['L0','L1','L2','L3','L4','L5'];",context);
assert.equal(context.timelineLeaderRank_(['L4','L0']),0);assert.equal(context.timelineLeaderRank_(['Unknown']),6);assert.equal(context.timelineLeaderRank_([]),6);
assert.deepEqual(Array.from(rankEvents.slice().reverse().sort(context.timelineEventCompare_),e=>e.leaderRank),[0,1,2,3,4,5]);
const mergedPeople={...rankEvents[0],province:['L5','L1']};assert.equal(context.timelineLeaderRank_(mergedPeople.province),1);
console.log('Timeline order passed: six ranks, multi-leader minimum, unknown last, chronological priority and equal starts with different end times.');
