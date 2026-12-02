// Run the shipped frontend and its real login/list/edit/save callbacks with an
// in-memory DOM/RPC adapter. No production credentials or appointments are used.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const html=fs.readFileSync('apps-script/WebRegistration.html','utf8'),script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const nodes=new Map(),all=[];
class Element{
 constructor(tag='div'){this.tagName=tag;this.children=[];this.dataset={};this.value='';this.hidden=false;this.disabled=false;this.checked=false;this.textContent='';this.classList={add(){},toggle(){}};all.push(this);}
 set id(id){this._id=id;nodes.set(id,this);}get id(){return this._id;}
 append(...nodes){this.children.push(...nodes);}replaceChildren(...nodes){this.children=nodes;}
 setAttribute(k,v){this[k]=v;}removeAttribute(k){delete this[k];}addEventListener(){}scrollIntoView(){}focus(){}select(){}
 querySelectorAll(sel){if(sel==='.option')return all.filter(n=>n.className==='option');if(sel==='input[name=mode]')return modes;
  if(sel.startsWith('input[data-group')){const group=sel.match(/data-group="([^"]+)"/)?.[1];return all.filter(n=>n.dataset.group&&(!group||n.dataset.group===group)&&(!sel.includes(':checked')||n.checked));}return [];}
 reset(){for(const e of Object.values(this.elements||{}))e.value='';this.elements.mode.value='fixed';all.filter(n=>n.dataset.group).forEach(n=>n.checked=false);}
 reportValidity(){return true;}
}
for(const m of html.matchAll(/\bid="([^"]+)"/g)){const n=new Element();n.id=m[1];}
const form=nodes.get('registration');form.elements={};for(const k of ['title','place','docs','name','timeNote','mode'])form.elements[k]=new Element('input');form.elements.mode.value='fixed';const modes=[new Element('input'),new Element('input')];modes[0].value='fixed';modes[1].value='flexible';
nodes.get('admin-scope').value='current';nodes.get('duration').value='60';const codeBox=new Element();
const document={getElementById:id=>nodes.get(id),createElement:t=>new Element(t),querySelector:sel=>sel==='.receipt-code-box'?codeBox:null,hidden:false};
const intervals=[],pending=[],timers=new Map();let timerId=0;
function runner(ok,fail){return new Proxy({}, {get(t,k){if(k==='withSuccessHandler')return fn=>runner(fn,fail);if(k==='withFailureHandler')return fn=>runner(ok,fn);return (...args)=>pending.push({name:k,args,ok,fail});}});}
class MockFormData{*[Symbol.iterator](){for(const [k,e] of Object.entries(form.elements))yield [k,e.value];yield ['website',''];yield ['date',nodes.get('date').value];yield ['startTime',nodes.get('start').value];yield ['endTime',nodes.get('end').value];}}
const ctx={URL,Blob,atob,Uint8Array,document,google:{script:{get run(){return runner();}}},crypto,console,Intl,Date,Map,Set,FormData:MockFormData,setTimeout:(fn,ms)=>{const id=++timerId;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id),setInterval(fn,ms){intervals.push({fn,ms});},navigator:{}};
vm.createContext(ctx);vm.runInContext(script,ctx);
function take(name){const i=pending.findIndex(p=>p.name===name);assert.ok(i>=0,'Expected RPC '+name);return pending.splice(i,1)[0];}
function done(name,data){take(name).ok(data);}const submit={preventDefault(){}};
const day=new Date(Date.now()+86400000).toISOString().slice(0,10);
done('scheduleBootstrap',{token:'t'.repeat(72),today:day,province:['Lãnh đạo thử'],office:[],specialists:[]});
const item={id:'a'.repeat(32),title:'Họp kiểm thử giao diện',start:day+'T08:00',end:day+'T09:00',province:'Lãnh đạo thử',status:'ĐÃ LÊN LỊCH',scheduled:true,removed:false,sheet:'Đăng ký từ website'};
nodes.get('portal-admin').onclick();nodes.get('admin-password').value='fixture-password';nodes.get('admin-login').onsubmit(submit);
done('scheduleAdminLogin',{ticket:'s'.repeat(72),expires:Date.now()+1800000,index:{items:[item,{...item,id:'b'.repeat(32),start:'',end:'',title:'Chờ xếp lịch',scheduled:false,status:'CHỜ XẾP LỊCH'}],at:Date.now()}});
assert.equal(nodes.get('admin-list').children.length,2);assert.match(nodes.get('admin-status').textContent,/2 \/ 2/);
const beforeSearch=pending.length;nodes.get('admin-query').value='hop kiem thu';nodes.get('admin-query').oninput();assert.equal(nodes.get('admin-list').children.length,1);assert.equal(pending.length,beforeSearch);
const row=nodes.get('admin-list').children[0];assert.match(row.children[0].children[0].textContent,/08:00/);row.children.at(-1).children[0].onclick();
const data={title:item.title,start:item.start,end:item.end,province:['Lãnh đạo thử'],office:[],specialistLead:[],specialistSupport:[],specialists:[],place:'Phòng thử',name:'Người thử',docs:'',timeNote:'',mode:'fixed'};
done('scheduleAdminLoad',{id:item.id,status:item.status,data,revision:'rev1',scheduled:true,admin:true});
assert.equal(form.elements.title.value,item.title);assert.equal(nodes.get('edit-code').value,'');assert.equal(nodes.get('submit').textContent,'Lưu thay đổi');
form.elements.title.value='Nội dung sau chỉnh sửa';form.onsubmit(submit);const save=take('scheduleAdminUpdate');assert.equal(save.args[2],item.id);assert.equal(save.args[5].title,'Nội dung sau chỉnh sửa');
save.ok({id:item.id,status:item.status,updated:true,admin:true,item:{...item,title:'Nội dung sau chỉnh sửa'}});
assert.equal(nodes.get('receipt').hidden,false);assert.equal(codeBox.hidden,true);nodes.get('admin-query').value='';nodes.get('admin-back').onclick();assert.match(nodes.get('admin-list').children[0].children[1].children[0].textContent,/sau chỉnh sửa/);
nodes.get('admin-scope').value='waiting';nodes.get('admin-scope').onchange();assert.equal(nodes.get('admin-list').children.length,1);assert.match(nodes.get('admin-list').children[0].children[0].children[0].textContent,/Chưa cố định/);
nodes.get('admin-logout').onclick();assert.equal(nodes.get('admin-list').children.length,0);assert.equal(nodes.get('admin-login').hidden,false);
console.log('Admin UI passed: real login callback, dated/flexible lists, accent-free search without RPC, click-to-edit, save payload, refreshed summary and logout.');
// A slow server cannot strand the screen indefinitely or let late data reopen a timed-out login.
nodes.get('admin-password').value='fixture-password';nodes.get('admin-login').onsubmit(submit);const slow=take('scheduleAdminLogin');
const wait=[...timers.entries()].find(([id,t])=>t.ms===25000);assert.ok(wait);wait[1].fn();assert.equal(nodes.get('admin-login-button').disabled,false);assert.match(nodes.get('admin-status').textContent,/25 giây/);
slow.ok({ticket:'late',expires:Date.now()+1800000,index:{items:[item],at:Date.now()}});assert.equal(nodes.get('admin-content').hidden,true);assert.equal(nodes.get('admin-list').children.length,0);
// Errors in success-handler rendering are surfaced, not left at “loading”.
nodes.get('admin-password').value='fixture-password';nodes.get('admin-login').onsubmit(submit);const malformed=take('scheduleAdminLogin');malformed.ok({ticket:'s'.repeat(72),expires:Date.now()+1800000,index:{items:null,at:Date.now()}});assert.match(nodes.get('admin-status').textContent,/Không hiển thị được dữ liệu/);
console.log('Admin UI failure handling passed: timed-out reads unlock controls, stale responses ignored, rendering failures visible.');

// Render the real weekly timeline with the enriched API contract.
const meeting={title:'Họp <script>không chạy</script>',start:day+'T08:00:00+07:00',end:day+'T09:00:00+07:00',province:['Lãnh đạo thử'],office:['VP thử'],specialists:['CV tham mưu thử','CV phối hợp thử'],specialistLead:['CV tham mưu thử'],specialistSupport:['CV phối hợp thử'],specialistRolesKnown:true,location:'Phòng thử',registrant:'Người thử',documents:'https://example.test/doc',participantsKnown:true,blocksTime:true};
nodes.get('portal-overview').onclick();done('scheduleOverview',{busy:[meeting],updatedAt:new Date().toISOString()});
const descend=n=>[n,...n.children.flatMap(descend)];
const timeline=descend(nodes.get('overview-days'));const meetingDetail=timeline.find(n=>n.tagName==='details');assert.ok(meetingDetail);
assert.equal(meetingDetail.children[0].tagName,'summary');assert.equal(meetingDetail.children[0].children[0].textContent,meeting.title);
const texts=descend(meetingDetail).map(n=>n.textContent).join(' ');for(const text of ['Phòng thử','VP thử','CV tham mưu thử','CV phối hợp thử','Người thử'])assert.ok(texts.includes(text));
const people=timeline.find(n=>n.className==='timeline-people');assert.ok(descend(people).some(n=>n.textContent==='VP thử'));
const link=descend(meetingDetail).find(n=>n.tagName==='a');assert.equal(link.href,'https://example.test/doc');assert.equal(link.rel,'noopener noreferrer');
const beforeDetails=pending.length;const unsafe=ctx.overviewMeetingDetails({...meeting,documents:'javascript:alert(1)'},day);assert.ok(!descend(unsafe).some(n=>n.tagName==='a'));assert.equal(pending.length,beforeDetails);
const old=ctx.overviewPeopleBlock({...meeting,specialistRolesKnown:false});assert.ok(descend(old).some(n=>n.textContent==='Chuyên viên'));assert.ok(!descend(old).some(n=>n.textContent==='CV tham mưu'));
console.log('Weekly UI passed: full timeline render, office/staff roles, inline native details, safe links/text, legacy roles and no detail RPC.');

// Export requires admin login and freezes the chosen week/leader at click time.
nodes.get('admin-logout').onclick();nodes.get('overview-leader').value='Lãnh đạo thử';nodes.get('overview-pdf').onclick();assert.equal(nodes.get('pdf-auth').hidden,false);assert.ok(!pending.some(p=>p.name==='scheduleAdminExportPdf'));
nodes.get('pdf-password').value='fixture-password';nodes.get('pdf-auth').onsubmit(submit);const loginPdf=take('scheduleAdminLogin');assert.equal(loginPdf.args[2],true);assert.equal(nodes.get('pdf-password').value,'');
nodes.get('overview-leader').value='';loginPdf.ok({ticket:'p'.repeat(72),expires:Date.now()+1800000});const exportPdf=take('scheduleAdminExportPdf');assert.equal(exportPdf.args[3],'Lãnh đạo thử');assert.equal(exportPdf.args[1],'p'.repeat(72));
exportPdf.ok({filename:'fixture.pdf',mime:'application/pdf',base64:Buffer.from('%PDF-1.4 fixture').toString('base64')});assert.equal(nodes.get('pdf-download').hidden,false);assert.equal(nodes.get('pdf-download').download,'fixture.pdf');assert.match(nodes.get('pdf-download').href,/^blob:/);
nodes.get('admin-logout').onclick();assert.equal(nodes.get('pdf-download').hidden,true);assert.equal(nodes.get('pdf-download').href,undefined);
nodes.get('overview-pdf').onclick();nodes.get('pdf-password').value='wrong';nodes.get('pdf-auth').onsubmit(submit);take('scheduleAdminLogin').fail({message:'Mã quản trị không đúng.'});assert.match(nodes.get('pdf-status').textContent,/không đúng/);assert.equal(nodes.get('overview-pdf').disabled,false);assert.ok(!pending.some(p=>p.name==='scheduleAdminExportPdf'));
console.log('PDF UI passed: login gate, password clearing, filter snapshot, direct download, logout cleanup and wrong-password handling.');

// Telegram configuration uses the existing admin session and clears the credential immediately.
vm.runInContext("adminTicket='test-ticket';adminExpires=Date.now()+60000",ctx);
nodes.get('tg-token').value='fake-token-for-ui-test';nodes.get('tg-setup').onsubmit({preventDefault(){}});
const setupTelegram=take('scheduleTelegramSetup');assert.equal(setupTelegram.args[1],'test-ticket');assert.equal(setupTelegram.args[2],'fake-token-for-ui-test');assert.equal(nodes.get('tg-token').value,'');
setupTelegram.ok({configured:true,enabled:false,username:'schedule_bot',pairUrl:'https://t.me/schedule_bot?start=abc123'});assert.equal(nodes.get('tg-pair').hidden,false);assert.equal(nodes.get('tg-link').href,'https://t.me/schedule_bot?start=abc123');
nodes.get('tg-connect').onclick();take('scheduleTelegramConnect').ok({configured:true,enabled:true,recipient:'Linh',username:'schedule_bot'});assert.equal(nodes.get('tg-pair').hidden,true);assert.equal(nodes.get('tg-stop').hidden,false);
vm.runInContext("clearAdmin('Done')",ctx);assert.equal(nodes.get('tg-token').value,'');assert.equal(nodes.get('tg-pair').hidden,true);
console.log('Telegram UI passed: admin ticket, credential clearing, private pairing link, connect state and logout cleanup.');

// Scheduling controls are admin-only, act on saved data and refresh receipts/list.
vm.runInContext("adminTicket='test-ticket';adminExpires=Date.now()+60000",ctx);
ctx.openRegistration('',item.id);done('scheduleAdminLoad',{id:item.id,status:item.status,data,revision:'plan-rev',scheduled:true,canForce:true,admin:true});
assert.equal(nodes.get('admin-plan').hidden,false);assert.equal(nodes.get('plan-hold').hidden,false);assert.equal(nodes.get('plan-push').hidden,true);
form.elements.title.value='Unsaved';nodes.get('plan-hold').onclick();assert.ok(!pending.some(p=>p.name==='scheduleAdminPlan'));assert.match(nodes.get('plan-status').textContent,/chưa lưu/);
form.elements.title.value=data.title;nodes.get('plan-hold').onclick();const holdRpc=take('scheduleAdminPlan');assert.equal(holdRpc.args[5],'hold');assert.equal(holdRpc.args[3],'plan-rev');assert.equal(form.inert,true);
holdRpc.ok({id:item.id,status:'CHỜ XẾP LỊCH',planAction:'hold',message:'Đã rút lịch',admin:true,item:{...item,status:'CHỜ XẾP LỊCH',scheduled:false},sync:{ok:false,message:'Lịch tuần chờ đồng bộ'}});
assert.equal(form.inert,false);assert.match(nodes.get('receipt-title').textContent,/rút về lịch chờ.*Còn bước đồng bộ/);assert.match(nodes.get('receipt-body').textContent,/chờ đồng bộ/);assert.equal(nodes.get('pdf-download').hidden,true);
nodes.get('admin-back').onclick();ctx.openRegistration('',item.id);done('scheduleAdminLoad',{id:item.id,status:'CHỜ XẾP LỊCH',data,revision:'wait-rev',scheduled:false,canForce:true,admin:true});
assert.equal(nodes.get('plan-hold').hidden,true);assert.equal(nodes.get('plan-push').hidden,false);assert.equal(nodes.get('plan-force').hidden,false);
nodes.get('plan-force').onclick();const forceRpc=take('scheduleAdminPlan');assert.equal(forceRpc.args[5],'force');forceRpc.fail({message:'Timeout'});
nodes.get('plan-push').onclick();assert.ok(!pending.some(p=>p.name==='scheduleAdminPlan'));nodes.get('plan-force').onclick();const retryRpc=take('scheduleAdminPlan');assert.equal(retryRpc.args[4],forceRpc.args[4]);retryRpc.ok({id:item.id,status:'ĐÃ LÊN LỊCH',planAction:'force',admin:true,item});
ctx.resetRegistration();ctx.openRegistration('private-code');done('scheduleEditLoad',{id:item.id,status:item.status,data,revision:'public-rev',scheduled:true});assert.equal(nodes.get('admin-plan').hidden,true);
console.log('Admin scheduling UI passed: admin visibility, state buttons, unsaved guard, payload, mutation lock, retry IDs and partial-sync receipt.');

vm.runInContext("adminTicket='test-ticket';adminExpires=Date.now()+60000",ctx);
nodes.get('roster-load').onclick();const rosterFixture={version:'v1',groups:{province:[{id:'p1',name:'Lãnh đạo thử',active:true}],office:[],specialists:[{id:'s1',name:'CV thử',active:true}]}};done('scheduleAdminRosterLoad',rosterFixture);
assert.equal(nodes.get('roster-save').hidden,false);const rosterRoot=nodes.get('roster-groups'),firstRosterRow=rosterRoot.children[0].children[1];firstRosterRow.children[0].value='Lãnh đạo sửa tên';firstRosterRow.children[0].oninput();nodes.get('roster-save').onclick();const rosterRpc=take('scheduleAdminRosterSave');assert.equal(rosterRpc.args[2],'v1');assert.equal(rosterRpc.args[3].province[0].name,'Lãnh đạo sửa tên');assert.equal(rosterRoot.inert,true);
rosterRpc.ok({...rosterFixture,version:'v2',public:{province:['Lãnh đạo sửa tên'],office:[],specialists:['CV thử'],retired:{province:[],office:[],specialists:[]}},message:'Đã lưu danh mục'});assert.equal(rosterRoot.inert,false);assert.match(nodes.get('roster-status').textContent,/Đã lưu/);assert.equal(nodes.get('overview-leader').children[1].value,'Lãnh đạo sửa tên');ctx.clearAdmin('Done');assert.equal(nodes.get('roster-groups').children.length,0);
console.log('Roster UI passed: load/edit/save payload, busy state, immediate picker/filter refresh, admin logout cleanup.');
// Excel requires the same authentication and freezes week/leader selection.
nodes.get('overview-leader').value='Lãnh đạo thử';nodes.get('overview-excel').onclick();assert.equal(nodes.get('pdf-auth').hidden,false);assert.match(nodes.get('pdf-login').textContent,/Excel/);
nodes.get('pdf-password').value='fixture-password';nodes.get('pdf-auth').onsubmit(submit);done('scheduleAdminLogin',{ticket:'x'.repeat(72),expires:Date.now()+1800000});const excelRpc=take('scheduleAdminExportExcel');assert.equal(excelRpc.args[3],'Lãnh đạo thử');assert.equal(nodes.get('overview-excel').disabled,true);
excelRpc.ok({filename:'Lich.xlsx',base64:Buffer.from('PK\x03\x04fixture').toString('base64')});assert.equal(nodes.get('pdf-download').download,'Lich.xlsx');assert.equal(nodes.get('pdf-download').textContent,'Tải file Excel');assert.equal(nodes.get('overview-excel').disabled,false);ctx.clearAdmin();assert.equal(nodes.get('pdf-download').hidden,true);
console.log('Excel UI passed: admin gate, shared filter, correct RPC/file type and download cleanup.');
// Admin-only force-save uses the edited form and preserves operation ID after conflict.
vm.runInContext("adminTicket='test-ticket';adminExpires=Date.now()+60000",ctx);
ctx.openRegistration('',item.id);done('scheduleAdminLoad',{id:item.id,status:item.status,data,revision:'force-rev',scheduled:true,admin:true});
assert.equal(nodes.get('admin-force-save').hidden,false);form.elements.title.value='Forced updated title';form.onsubmit(submit);const normalSave=take('scheduleAdminUpdate');assert.equal(normalSave.args[6],false);normalSave.fail({message:'Thời gian mới bị trùng lịch'});
nodes.get('admin-force-save').onclick();const forcedSave=take('scheduleAdminUpdate');assert.equal(forcedSave.args[6],true);assert.equal(forcedSave.args[4],normalSave.args[4]);assert.equal(forcedSave.args[5].title,'Forced updated title');assert.equal(nodes.get('admin-force-save').disabled,true);forcedSave.ok({id:item.id,status:item.status,updated:true,admin:true,item});
ctx.resetRegistration();assert.equal(nodes.get('admin-force-save').hidden,true);ctx.openRegistration('private-code');done('scheduleEditLoad',{id:item.id,status:item.status,data,revision:'user-rev',scheduled:true});assert.equal(nodes.get('admin-force-save').hidden,true);const rpcCount=pending.length;nodes.get('admin-force-save').onclick();assert.equal(pending.length,rpcCount);
console.log('Force-save UI passed: admin-only button, conflict retry, edited payload, explicit override and busy lock.');

// Read traffic: five-minute polling, selection deduplication, and explicit fresh reads.
assert.equal(intervals.length,2);assert.ok(intervals.every(t=>t.ms===300000));
pending.length=0;timers.clear();vm.runInContext("availabilitySelectionKey='';availabilityPendingKey=''",ctx);
let selection={province:['Lãnh đạo thử'],office:[],specialistLead:[],specialistSupport:[],specialists:[]};
ctx.chosen=()=>selection;ctx.updateSelection();
const debounce=[...timers.values()].find(t=>t.ms===450);assert.ok(debounce);debounce.fn();
const availabilityRpc=take('scheduleAvailability');ctx.loadAvailability();assert.ok(!pending.some(p=>p.name==='scheduleAvailability'));
availabilityRpc.ok({busy:[],updatedAt:new Date().toISOString()});timers.clear();
selection={...selection,office:['Văn phòng thử'],specialists:['CV thử'],specialistSupport:['CV thử']};ctx.updateSelection();
assert.ok(![...timers.values()].some(t=>t.ms===450),'office/staff selection with the same leaders must not fetch Calendar again');
nodes.get('refresh').onclick();assert.equal(take('scheduleAvailability').args[2],true);
nodes.get('overview-refresh').onclick();assert.equal(take('scheduleOverview').args[1],true);
console.log('Read traffic passed: five-minute polling, irrelevant selection reuse, duplicate read suppression, fresh manual refresh.');

// Delete requires opening a specific admin record and a separate inline confirmation.
vm.runInContext("adminTicket='test-ticket';adminExpires=Date.now()+60000",ctx);pending.length=0;
ctx.openRegistration('',item.id);done('scheduleAdminLoad',{id:item.id,status:item.status,data,revision:'delete-rev',scheduled:true,canForce:true,admin:true});
nodes.get('plan-delete').onclick();assert.equal(nodes.get('delete-confirm').hidden,false);assert.match(nodes.get('delete-summary').textContent,/./);assert.ok(!pending.some(p=>p.name==='scheduleAdminPlan'));
nodes.get('delete-cancel').onclick();assert.equal(nodes.get('delete-confirm').hidden,true);nodes.get('delete-accept').onclick();assert.ok(!pending.some(p=>p.name==='scheduleAdminPlan'));
nodes.get('plan-delete').onclick();nodes.get('delete-accept').onclick();const deleteRpc=take('scheduleAdminPlan');assert.equal(deleteRpc.args[5],'delete');assert.equal(nodes.get('plan-delete').disabled,true);
deleteRpc.ok({id:item.id,status:'ĐÃ XÓA BỞI QUẢN TRỊ',planAction:'delete',admin:true,item:{...item,removed:true,scheduled:false,status:'ĐÃ XÓA BỞI QUẢN TRỊ'}});assert.match(nodes.get('receipt-title').textContent,/Đã xóa lịch/);
nodes.get('admin-back').onclick();nodes.get('admin-scope').value='current';nodes.get('admin-scope').onchange();assert.ok(!nodes.get('admin-list').children.some(r=>r.children[1].children[0].textContent===item.title));
ctx.resetRegistration();ctx.openRegistration('private-code');done('scheduleEditLoad',{id:item.id,status:item.status,data,revision:'public',scheduled:true});nodes.get('plan-delete').onclick();assert.equal(nodes.get('delete-confirm').hidden,true);
console.log('Delete UI passed: specific record, two-step confirmation, cancel, admin-only controls, busy lock, receipt and active-list removal.');

// Direct list deletion never opens the edit form, checks a fresh revision and
// preserves the operation across retries. A cancelled read cannot reactivate it.
ctx.resetRegistration();ctx.clearAdmin();pending.length=0;
vm.runInContext("adminTicket='test-ticket';adminExpires=Date.now()+60000",ctx);
nodes.get('admin-query').value='';nodes.get('admin-scope').value='current';
ctx.applyAdminIndex({items:[item],at:Date.now()});ctx.showPortal('admin');
const listActions=nodes.get('admin-list').children[0].children.at(-1);
assert.equal(listActions.children[1].textContent,'Xóa lịch');
listActions.children[1].onclick();const cancelledRead=take('scheduleAdminLoad');
assert.equal(nodes.get('registration-panel').hidden,true);assert.equal(nodes.get('admin-delete-accept').disabled,true);
assert.ok(!pending.some(p=>p.name==='scheduleAdminPlan'));
nodes.get('admin-delete-cancel').onclick();cancelledRead.ok({data,revision:'cancelled'});
assert.equal(nodes.get('admin-delete-box').hidden,true);
nodes.get('admin-delete-accept').onclick();assert.ok(!pending.some(p=>p.name==='scheduleAdminPlan'));
ctx.openListDelete(item);done('scheduleAdminLoad',{data,revision:'fresh-delete-rev'});
assert.equal(nodes.get('admin-delete-accept').disabled,false);assert.match(nodes.get('admin-delete-summary').textContent,/08:00/);
ctx.loadAdminList(true);const staleList=take('scheduleAdminSnapshot');
nodes.get('admin-delete-accept').onclick();const directDelete=take('scheduleAdminPlan');
assert.equal(directDelete.args[2],item.id);assert.equal(directDelete.args[3],'fresh-delete-rev');assert.equal(directDelete.args[5],'delete');
assert.equal(nodes.get('admin-delete-cancel').disabled,true);
directDelete.fail({message:'Timeout'});nodes.get('admin-delete-accept').onclick();const directRetry=take('scheduleAdminPlan');
assert.equal(directRetry.args[4],directDelete.args[4]);
directRetry.ok({item:{...item,removed:true,scheduled:false,status:'ĐÃ XÓA BỞI QUẢN TRỊ'},sync:{ok:true}});
assert.equal(nodes.get('admin-delete-box').hidden,true);assert.match(nodes.get('admin-status').textContent,/Đã xóa lịch/);
assert.equal(nodes.get('registration-panel').hidden,true);assert.equal(nodes.get('admin-list').children.length,0);
staleList.ok({items:[item],at:Date.now()});assert.equal(nodes.get('admin-list').children.length,0);
assert.equal(take('scheduleAvailability').args[2],true);
nodes.get('admin-scope').value='all';ctx.renderAdminList();
assert.ok(nodes.get('admin-list').children[0].children.at(-1).children.every(b=>b.disabled));
ctx.clearAdmin();const beforeAnonymousDelete=pending.length;ctx.openListDelete(item);assert.equal(pending.length,beforeAnonymousDelete);
console.log('Direct list delete passed: no edit navigation, fresh revision, confirmation/cancel, retry identity, stale-list suppression, availability refresh and admin gate.');
