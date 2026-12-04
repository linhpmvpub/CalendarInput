const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
class Range{constructor(s,r,c,n=1,m=1){Object.assign(this,{s,r,c,n,m});}getValues(){return Array.from({length:this.n},(_,i)=>Array.from({length:this.m},(_,j)=>this.s.rows[this.r-1+i]?.[this.c-1+j]??''));}setValues(v){v.forEach((r,i)=>{this.s.rows[this.r-1+i]??=[];r.forEach((x,j)=>this.s.rows[this.r-1+i][this.c-1+j]=x);});return this;}}
class Sheet{constructor(name,rows=[]){this.name=name;this.rows=rows;}getName(){return this.name;}getLastRow(){return this.rows.length;}getDataRange(){return this.getRange(1,1,this.rows.length,Math.max(0,...this.rows.map(r=>r.length)));}getRange(...a){return new Range(this,...a);}setFrozenRows(){}}
const sheets=[],props=new Map([['SHEET_ID','sheet']]),triggers=[],sent=[];let updates=[],apiError=null,calendarEvents=[],calendarFailure=false,fetchCount=0;
const ss={getSheets:()=>sheets,getSheetByName:n=>sheets.find(s=>s.name===n),insertSheet:n=>{const s=new Sheet(n);sheets.push(s);return s;}};
const Q={title:'Nội dung',place:'Địa điểm',start:'Bắt đầu',end:'Kết thúc',province:'Lãnh đạo tỉnh',office:'LĐVP',specialists:'CV',contact:'Liên hệ'},META=['Mã','Trạng thái','Event ID','Ghi chú'];
const h=[...Object.values(Q),...META,'Người đăng ký','Giao dịch chỉnh sửa','Giao dịch xếp lịch (JSON)','Lịch sử Event ID','Dấu đồng bộ Calendar','Nội dung trên Calendar','Bắt đầu trên Calendar','Kết thúc trên Calendar','Địa điểm trên Calendar','Thành phần trên Calendar'];
const input=new Sheet('Đăng ký từ website',[h]);sheets.push(input);
function row(id,status='CHỜ XẾP NGÀY',event=''){const data={'Mã':id,'Trạng thái':status,'Event ID':event,'Nội dung':'Cuộc họp '+id,'Địa điểm':'Phòng A','Lãnh đạo tỉnh':'Ông A','CV':'Bà B','Người đăng ký':'Linh','Bắt đầu':new Date('2026-12-01T01:00:00Z'),'Kết thúc':new Date('2026-12-01T04:30:00Z')};return h.map(k=>data[k]||'');}
input.rows.push(row('old','ĐÃ LÊN LỊCH','linked'));
const ctx={console,Date,JSON,Map,Set,Q,META,CONFIG:{calendarId:'calendar'},adminSession_(token,ticket){if(token!=='session'||ticket!=='admin')throw Error('Unauthorized');},reverseText_:v=>String(v??'').replace(/^'(?=[=+@-])/,'') ,reverseCell_:v=>typeof v==='string'&&/^[=+@-]/.test(v)?"'"+v:v,reverseParticipants_:e=>e.description||'',PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v),deleteProperty:k=>props.delete(k)})},SpreadsheetApp:{openById:()=>ss,flush(){}},LockService:{getScriptLock:()=>({tryLock:()=>true,waitLock(){},releaseLock(){}})},Utilities:{getUuid:()=>crypto.randomUUID(),DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(a,s)=>[...crypto.createHash(a).update(s).digest()],formatDate:d=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Ho_Chi_Minh',dateStyle:'short',timeStyle:'short'}).format(d)},ScriptApp:{getProjectTriggers:()=>triggers,newTrigger:name=>({timeBased(){return this;},everyMinutes(n){assert.equal(n,1);return this;},create(){triggers.push({getHandlerFunction:()=>name});}})},UrlFetchApp:{fetch(url,args){fetchCount++;const method=url.split('/').at(-1),payload=JSON.parse(args.payload||'{}');if(apiError==='throw')throw Error(url+' secret');if(apiError)return {getResponseCode:()=>apiError,getContentText:()=>JSON.stringify({ok:false,error_code:apiError,parameters:{retry_after:120}})};let result=method==='getMe'?{username:'test_schedule_bot'}:method==='getWebhookInfo'?{url:''}:method==='getUpdates'?updates:{message_id:sent.length+1};if(method==='sendMessage')sent.push(payload);return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({ok:true,result})};}},Calendar:{Events:{list(){if(calendarFailure)throw Error('503');return {items:calendarEvents,nextSyncToken:'cursor'};}}}};

let events=[],sourceFailure=false,calendarCalls=0;
ctx.Calendar.Events.list=()=>{calendarCalls++;throw Error('Calendar must never be called');};
ctx.portalSyncRequest_=(after,commands)=>{assert.equal(commands.length,0,'Read-only portal fetch');if(sourceFailure)throw Error('Website unavailable');const items=events.filter(e=>e.version>after);return {items,results:[],after:items.at(-1)?.version||after};};
vm.createContext(ctx);
for(const file of ['Telegram.gs','TelegramPortal.gs'])vm.runInContext(fs.readFileSync('apps-script/'+file,'utf8'),ctx);
const token='123456789:'+('X'.repeat(35)),config=()=>JSON.parse(props.get('TELEGRAM_CONFIG')),out=()=>ss.getSheetByName('Nhật ký thông báo Telegram').rows;
props.set('TELEGRAM_CONFIG',JSON.stringify({enabled:true,chatId:'42',generation:'same-generation',username:'existing_bot'}));props.set('TELEGRAM_BOT_TOKEN',token);
const event={id:'existing',version:1,status:'ĐÃ LÊN LỊCH',title:'Họp',start:'2026-12-04T08:00',end:'2026-12-04T09:00',province:['LĐ tỉnh'],office:['LĐVP'],specialistLead:['CV A'],specialistSupport:['CV B'],place:'Phòng A',name:'Linh',docs:'',timeNote:''};events=[event];
ctx.installPortalTelegram_();assert.equal(config().enabled,false);assert.equal(config().portalEnabled,true);assert.equal(config().chatId,'42');assert.equal(props.get('TELEGRAM_BOT_TOKEN'),token);assert.equal(sent.length,1);assert.match(sent[0].text,/Đã chuyển thông báo/);assert.equal(out().length,2,'Only confirmation, no history');assert.equal(props.get('TELEGRAM_PORTAL_CURSOR'),'1');assert.equal(triggers.length,1);assert.equal(calendarCalls,0);
assert.equal(ctx.portalTgData_(event).start,'2026-12-04T01:00:00.000Z');
ctx.installPortalTelegram_();ctx.portalTelegramWorker_();ctx.telegramWorker_();assert.equal(sent.length,1);assert.equal(triggers.length,1);assert.equal(calendarCalls,0);
function change(patch){events=[{...events[0],...patch,version:events[0].version+1}];ctx.portalTelegramWorker_();}
change({title:'Họp cập nhật'});assert.match(sent.at(-1).text,/ĐIỀU CHỈNH LỊCH/);assert.match(sent.at(-1).text,/Họp → Họp cập nhật/);
change({start:'2026-12-04T10:00',end:'2026-12-04T11:00'});assert.match(sent.at(-1).text,/THAY ĐỔI THỜI GIAN/);
change({status:'CHỜ XẾP LỊCH'});assert.match(sent.at(-1).text,/CHUYỂN VỀ CHỜ/);
change({status:'ĐÃ LÊN LỊCH'});assert.match(sent.at(-1).text,/ĐÃ XẾP LỊCH/);assert.ok(!sent.at(-1).text.includes('CALENDAR'));
change({status:'ĐÃ XÓA'});assert.match(sent.at(-1).text,/ĐÃ XÓA/);
change({id:'new-registration',start:'',end:'',status:'CHỜ XẾP NGÀY'});assert.match(sent.at(-1).text,/ĐĂNG KÝ MỚI/);assert.match(sent.at(-1).text,/Chưa cố định/);
let n=sent.length;change({});assert.equal(sent.length,n,'Version-only bump produces no notification');
apiError=429;assert.throws(()=>change({title:'Retry content'}),/429/);assert.equal(out().at(-1)[3],'CHỜ THỬ LẠI');assert.ok(out().at(-1)[5]>Date.now()+110000);n=out().length;
ctx.portalTelegramWorker_();assert.equal(out().length,n,'Replay does not append another message');
apiError=null;out().at(-1)[5]=0;sourceFailure=true;assert.throws(()=>ctx.portalTelegramWorker_(),/Website unavailable/);assert.equal(out().at(-1)[3],'ĐÃ GỬI','Queued notification sends during portal outage');sourceFailure=false;
n=sent.length;ctx.portalTelegramWorker_();assert.equal(sent.length,n,'Sent notification not retried');
// Simulate a crash after durable outbox insertion, before state snapshot commit.
events=[{...events[0],version:events[0].version+1,title:'Crash replay'}];
const state=ss.getSheetByName('Trạng thái thông báo'),original=state.getRange.bind(state);let fail=true;
state.getRange=(...args)=>{const range=original(...args),write=range.setValues.bind(range);range.setValues=(values)=>{if(fail){fail=false;throw Error('simulated state failure');}return write(values);};return range;};
assert.throws(()=>ctx.portalTelegramWorker_(),/simulated state failure/);const cursor=props.get('TELEGRAM_PORTAL_CURSOR'),rows=out().length,messages=sent.length;
ctx.portalTelegramWorker_();assert.equal(out().length,rows);assert.equal(sent.length,messages);assert.ok(Number(props.get('TELEGRAM_PORTAL_CURSOR'))>Number(cursor));
assert.equal(calendarCalls,0);assert.ok(!JSON.stringify(sent).includes(token));assert.ok(sent.every(x=>String(x.chat_id)==='42'));
console.log('PASS: baseline/no history, same bot/recipient, minute trigger, no Calendar, Vietnamese timezone, edits/time/status/delete/new, no-op suppression, retries, source outage, durable crash replay, private helper names.');

ctx.Session={getActiveUser:()=>({getEmail:()=>''}),getEffectiveUser:()=>({getEmail:()=>'owner'})};
assert.throws(()=>ctx.migrateTelegramPortal(),/Chỉ chủ dự án/);
ctx.Session.getActiveUser=()=>({getEmail:()=>'other'});assert.throws(()=>ctx.migrateTelegramPortal(),/Chỉ chủ dự án/);
ctx.Session.getActiveUser=()=>({getEmail:()=>'owner'});ctx.migrateTelegramPortal();assert.equal(triggers.length,1);
console.log('PASS: owner-only editor migration entry point.');

// The live probe must only add one marked outbox entry, without touching source state.
vm.runInContext(fs.readFileSync('tests/telegram-live-probe.gs','utf8'),ctx);
const probeCursor=props.get('TELEGRAM_PORTAL_CURSOR'),probeState=JSON.stringify(ss.getSheetByName('Trạng thái thông báo').rows),probeSent=sent.length,probeRows=out().length;
ctx.testPortalTelegramRegistration();ctx.testPortalTelegramRegistration();
assert.equal(out().length,probeRows+1);assert.equal(sent.length,probeSent);
assert.equal(props.get('TELEGRAM_PORTAL_CURSOR'),probeCursor);assert.equal(JSON.stringify(ss.getSheetByName('Trạng thái thông báo').rows),probeState);
ctx.portalTelegramWorker_();assert.equal(sent.length,probeSent+1);assert.match(sent.at(-1).text,/KHÔNG PHẢI LỊCH THẬT/);assert.match(sent.at(-1).text,/CHỜ XỬ LÝ TRÙNG LỊCH/);
ctx.portalTelegramWorker_();assert.equal(sent.length,probeSent+1);console.log('PASS: live probe uses automatic sender once, normal/conflict templates, no schedule or snapshot/cursor writes.');
