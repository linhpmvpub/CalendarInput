const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
class Range{constructor(s,r,c,n=1,m=1){Object.assign(this,{s,r,c,n,m});}getValues(){return Array.from({length:this.n},(_,i)=>Array.from({length:this.m},(_,j)=>this.s.rows[this.r-1+i]?.[this.c-1+j]??''));}setValues(v){v.forEach((line,i)=>{this.s.rows[this.r-1+i]??=[];line.forEach((x,j)=>this.s.rows[this.r-1+i][this.c-1+j]=x);});return this;}setValue(v){return this.setValues([[v]]);}setNumberFormat(){return this;}setFontWeight(){return this;}setBackground(){return this;}setWrap(){return this;}}
class Sheet{constructor(name,rows=[]){this.name=name;this.rows=rows;this.maxColumns=26;}getName(){return this.name;}getLastRow(){return this.rows.length;}getLastColumn(){return Math.max(0,...this.rows.map(r=>r.length));}getMaxRows(){return 1000;}getMaxColumns(){return this.maxColumns;}insertColumnsAfter(c,n){this.maxColumns+=n;}getRange(...a){return new Range(this,...a);}getDataRange(){return this.getRange(1,1,this.getLastRow(),this.getLastColumn());}setFrozenRows(){}setColumnWidth(){}}
const sheets=[],props=new Map([['SHEET_ID','test']]),triggers=[];let listMode='full',calls=[],fetchMissing=false,changedEvent=null;
const ss={getSheets:()=>sheets,getSheetByName:n=>sheets.find(s=>s.name===n),insertSheet:n=>{const s=new Sheet(n);sheets.push(s);return s;}};
const context={assert,console:{log(){},error(){}},Date,Map,Set,JSON,Utilities:{DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(a,s)=>[...crypto.createHash(a).update(s).digest()]},SpreadsheetApp:{openById:()=>ss,flush(){}},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v)})},LockService:{getScriptLock:()=>({tryLock:()=>true,waitLock(){},releaseLock(){}})},ScriptApp:{getProjectTriggers:()=>triggers,deleteTrigger:t=>triggers.splice(triggers.indexOf(t),1),newTrigger:n=>({timeBased(){return this;},everyMinutes(m){assert.equal(m,5);return this;},create(){const t={getHandlerFunction:()=>n};triggers.push(t);return t;}})},Calendar:{Events:{list(id,args){calls.push(args);if(listMode==='failure')throw Error('503 API temporarily unavailable');if(listMode==='expired'&&args.syncToken)throw Error('410 fullSyncRequired');if(listMode==='pagination'&&!args.pageToken)return {items:[],nextPageToken:'page2'};return {items:changedEvent?[changedEvent]:[],nextSyncToken:'token-'+calls.length};},get(id,eventId){if(fetchMissing)throw Error('404 Not Found');return {...changedEvent,id:eventId};},insert(){throw Error('MUST NEVER CREATE EVENT');}}}};
const code=fs.readFileSync('apps-script/Code.gs','utf8')+'\n'+fs.readFileSync('apps-script/ReverseSync.gs','utf8');
vm.createContext(context);vm.runInContext(code,context);
function run(code){return vm.runInContext(code,context);}
const headers=run('[...Object.values(Q),...META]');
const row=Array(headers.length).fill(''),set=(n,v)=>row[headers.indexOf(n)]=v;
set('Lãnh đạo UBND tỉnh','Nguyễn A');set('Nội dung','Họp');set('Địa điểm','Phòng A');set('Bắt đầu',new Date('2026-12-01T01:00:00Z'));set('Kết thúc',new Date('2026-12-01T04:30:00Z'));set('Người liên hệ','Linh');set('Mã đăng ký','registration');set('Calendar Event ID','event1');set('Trạng thái xử lý','ĐÃ LÊN LỊCH');
const sheet=new Sheet('Đăng ký từ website',[headers,row]);sheets.push(sheet);
const get=n=>sheet.rows[1][sheet.rows[0].indexOf(n)];
const original={summary:'Họp',location:'Phòng A',start:{dateTime:'2026-12-01T08:00:00+07:00'},end:{dateTime:'2026-12-01T11:30:00+07:00'},id:'event1',status:'confirmed',updated:'2026-11-26T00:00:00Z',htmlLink:'https://calendar.google.com/test',description:'Lãnh đạo UBND tỉnh: Nguyễn A'};
changedEvent=original;let r=run('installReverseSync_()');assert.equal(r.ok,true);assert.equal(triggers.length,1);assert.equal(get('Trạng thái Calendar'),'ĐÃ LÊN LỊCH');assert.equal(get('Nội dung trên Calendar'),'Họp');assert.ok(sheet.maxColumns>=sheet.getLastColumn());
const log=ss.getSheetByName('Nhật ký đồng bộ lịch');const logCount=log.rows.length;changedEvent=null;r=run('installReverseSync_()');assert.equal(triggers.length,1);assert.equal(log.rows.length,logCount);assert.equal(calls.at(-1).syncToken,'token-1');
changedEvent={...original,summary:'=nội dung mới',location:'Phòng B',start:{dateTime:'2026-12-01T09:00:00+07:00'},description:'Lãnh đạo UBND tỉnh: Nguyễn B',updated:'2026-11-26T01:00:00Z'};run('syncCalendarToSheet_()');assert.equal(get('Nội dung'),"'=nội dung mới");assert.equal(JSON.parse(get('Đăng ký ban đầu (JSON)'))['Nội dung'],'Họp');assert.equal(get('Địa điểm'),'Phòng B');assert.equal(get('Lãnh đạo UBND tỉnh'),'Nguyễn B');assert.equal(get('Nội dung trên Calendar'),"'=nội dung mới");assert.equal(get('Địa điểm trên Calendar'),'Phòng B');assert.equal(get('Trạng thái Calendar'),'ĐÃ THAY ĐỔI TRÊN CALENDAR');assert.ok(get('Thành phần trên Calendar').includes('Nguyễn B'));assert.ok(get('Phát hiện thay đổi lúc') instanceof Date);
changedEvent={id:'event1',status:'cancelled'};run('syncCalendarToSheet_()');assert.equal(get('Trạng thái xử lý'),'ĐÃ HỦY TRÊN CALENDAR');assert.ok(get('Phát hiện xóa lúc') instanceof Date);assert.equal(get('Nội dung trên Calendar'),"'=nội dung mới");const deletedAt=+get('Phát hiện xóa lúc');run('syncCalendarToSheet_()');assert.equal(+get('Phát hiện xóa lúc'),deletedAt);
changedEvent=original;run('syncCalendarToSheet_()');assert.equal(get('Trạng thái xử lý'),'ĐÃ LÊN LỊCH');assert.equal(log.rows.at(-1)[4],'ĐÃ KHÔI PHỤC');
const token=props.get('REVERSE_SYNC_TOKEN'),checked=+get('Lần kiểm tra Calendar');listMode='failure';assert.throws(()=>run('syncCalendarToSheet_()'));assert.equal(props.get('REVERSE_SYNC_TOKEN'),token);assert.equal(+get('Lần kiểm tra Calendar'),checked);assert.equal(get('Trạng thái Calendar'),'ĐÃ LÊN LỊCH');
listMode='expired';run('syncCalendarToSheet_()');assert.ok(!calls.at(-1).syncToken);assert.notEqual(props.get('REVERSE_SYNC_TOKEN'),token);
listMode='pagination';run('syncCalendarToSheet_()');assert.equal(calls.at(-1).pageToken,'page2');assert.equal(calls.at(-1).syncToken,calls.at(-2).syncToken);
// Newly linked event not present in delta: fetch by ID, then mark missing distinctly.
listMode='full';changedEvent=null;fetchMissing=true;sheet.rows[1][sheet.rows[0].indexOf('Dấu đồng bộ Calendar')]='';run('syncCalendarToSheet_()');assert.equal(get('Trạng thái Calendar'),'KHÔNG TÌM THẤY TRÊN CALENDAR');assert.equal(get('Nội dung trên Calendar'),'Họp');
// Pending and cleaned test registrations must not be interpreted as deletions.
const pending=sheet.rows[1].slice();pending[sheet.rows[0].indexOf('Calendar Event ID')]='';pending[sheet.rows[0].indexOf('Trạng thái xử lý')]='CHỜ XẾP NGÀY';sheet.rows.push(pending);const test=sheet.rows[1].slice();test[sheet.rows[0].indexOf('Trạng thái xử lý')]='KIỂM THỬ ĐÃ DỌN';sheet.rows.push(test);r=run('syncCalendarToSheet_()');assert.equal(r.tracked,1);assert.equal(sheet.rows[2][sheet.rows[0].indexOf('Trạng thái xử lý')],'CHỜ XẾP NGÀY');
// A manual retry of a linked but missing event must not recreate it.
context.testSheet=sheet;run('processRow_(testSheet,2)');assert.equal(get('Trạng thái xử lý'),'KHÔNG TÌM THẤY TRÊN CALENDAR');
console.log('Reverse sync checks passed: 5-minute trigger, idempotency, deltas, edits, deletion, restoration, pagination, expired cursor, API failures, formula safety, pending rows and no recreation.');

// Retiring colors forces a complete pass, then resumes incremental polling.
props.delete('PARTICIPANT_COLORS_REMOVED');listMode='full';changedEvent=original;fetchMissing=false;
r=run('syncCalendarToSheet_()');assert.equal(calls.at(-1).syncToken,undefined);assert.equal(props.get('PARTICIPANT_COLORS_REMOVED'),'1');
changedEvent=null;r=run('syncCalendarToSheet_()');assert.ok(calls.at(-1).syncToken);
console.log('Initial color backfill and incremental polling checks passed.');

// Rename historical role headers in place, preserving row contents and column order.
const roleSheet=new Sheet('Vai trò cũ',[['Mã đăng ký','Chuyên viên chủ trì','Chuyên viên phối hợp'],['r1','CV A','CV B']]);
context.roleSheet=roleSheet;run('specialistHeaders_(roleSheet,roleSheet.rows[0])');
assert.deepEqual(roleSheet.rows,[['Mã đăng ký','CV tham mưu','Chuyên viên phối hợp'],['r1','CV A','CV B']]);
run('specialistHeaders_(roleSheet,roleSheet.rows[0])');assert.equal(roleSheet.rows[0].length,3);
let labelPatches=[];
context.Calendar.Events.patch=(body,id,eventId,opts,headers)=>{labelPatches.push({body,eventId,opts,headers});return {...changedEvent,...body,etag:'new'};};
changedEvent={...original,etag:'old',description:'Chuyên viên: CV B, CV A\nChuyên viên chủ trì: CV A\nChuyên viên phối hợp: CV B'};
props.delete('SPECIALIST_LABEL_MIGRATED');
r=run('syncCalendarToSheet_()');assert.equal(r.ok,true);assert.equal(calls.at(-1).syncToken,undefined);
assert.equal(labelPatches.length,1);assert.equal(labelPatches[0].opts.sendUpdates,'none');assert.equal(labelPatches[0].headers['If-Match'],'old');
assert.deepEqual(Object.keys(labelPatches[0].body),['description']);assert.match(labelPatches[0].body.description,/CV tham mưu: CV A/);
assert.equal(props.get('SPECIALIST_LABEL_MIGRATED'),'1');
changedEvent={...changedEvent,...labelPatches[0].body};run('syncCalendarToSheet_()');assert.equal(labelPatches.length,1);
console.log('Role rename migration passed: in-place header, exact description patch, ETag, no invitations, idempotent full scan.');

// Current inputs and mirrors must agree, including roles and documents; retain history.
changedEvent={...original,summary:'Nội dung hiện hành',location:'Phòng mới',description:'Lãnh đạo UBND tỉnh: Nguyễn B\nLãnh đạo Văn phòng UBND tỉnh: VP mới\nChuyên viên: CV phụ, CV chính\nCV tham mưu: CV chính\nChuyên viên phối hợp: CV phụ\nTài liệu: https://example.test/new\nNgười đăng ký: Người mới'};
run('syncCalendarToSheet_()');
for(const [a,b] of [['Nội dung','Nội dung trên Calendar'],['Địa điểm','Địa điểm trên Calendar'],['Bắt đầu','Bắt đầu trên Calendar'],['Kết thúc','Kết thúc trên Calendar']])assert.deepEqual(get(a),get(b));
assert.equal(get('CV tham mưu'),'CV chính');assert.equal(get('Chuyên viên'),'CV chính, CV phụ');assert.equal(get('Người đăng ký'),'Người mới');
assert.equal(JSON.parse(get('Đăng ký ban đầu (JSON)'))['Nội dung'],'Họp');
const originalSnapshot=get('Đăng ký ban đầu (JSON)');changedEvent={...changedEvent,summary:'Thay đổi tiếp'};run('syncCalendarToSheet_()');assert.equal(get('Đăng ký ban đầu (JSON)'),originalSnapshot);
// A pending web/scheduling transaction cannot be overwritten by reverse sync.
const pendingCol=sheet.rows[0].length;sheet.rows[0].push('Giao dịch chỉnh sửa');sheet.rows[1][pendingCol]='pending';changedEvent={...changedEvent,summary:'Không ghi đè giao dịch'};run('syncCalendarToSheet_()');assert.equal(get('Nội dung'),'Thay đổi tiếp');assert.equal(props.get('REVERSE_SYNC_TOKEN'),'');sheet.rows[1][pendingCol]='';run('syncCalendarToSheet_()');assert.equal(get('Nội dung'),'Không ghi đè giao dịch');
console.log('Current content consistency passed: inputs/mirrors, role ordering, original history, repeated sync and pending-transaction isolation.');

// Large unrelated report/log tabs must never have their data loaded by reverse sync.
const unrelated=new Sheet('Nhật ký lớn',[['Thời điểm','Nội dung'],['now','log']]);unrelated.getDataRange=()=>{throw Error('Read unrelated data');};sheets.push(unrelated);
changedEvent=null;listMode='full';assert.equal(run('syncCalendarToSheet_()').ok,true);
console.log('Performance: unrelated tabs read headers only.');
