/* Portal notifications: reuse the existing bot, recipient and durable outbox.
 * Requires Telegram.gs and PortalSync.gs in the same Apps Script project.
 * No Calendar access and no schedule writes. Run installPortalTelegram_ once.
 * The private suffix prevents invocation through google.script.run.
 * Delivery is at least once: Telegram has no sendMessage idempotency key,
 * so an ambiguous network timeout after acceptance can still duplicate a send.
 */
function migrateTelegramPortal() {
  // Editor entry point; anonymous or delegated web-app callers cannot migrate.
  const active=Session.getActiveUser().getEmail(),effective=Session.getEffectiveUser().getEmail();
  if(!active||active!==effective)throw Error('Chỉ chủ dự án được chạy chuyển đổi trong Apps Script.');
  installPortalTelegram_();inspectPortalTelegram_();
}
function portalTgFetch_(after) {
  const page = portalSyncRequest_(after, []);
  if (!Number.isSafeInteger(page.after) || page.after < after ||
      (page.items.length && page.after === after)) throw Error('Mốc thông báo website không hợp lệ.');
  return page;
}
function portalTgData_(item) {
  if (!item.id || !Number.isSafeInteger(Number(item.version)) || Number(item.version) < 1)
    throw Error('Lịch website thiếu mã hoặc phiên bản.');
  const date = value => {
    if (!value) return '';
    const s = String(value).replace(' ', 'T');
    const d = new Date(/(?:Z|[+-]\d\d:\d\d)$/.test(s) ? s : s+'+07:00');
    if (!Number.isFinite(+d)) throw Error('Ngày giờ website không hợp lệ.');
    return d.toISOString();
  };
  const labels = {province:'Lãnh đạo UBND tỉnh',office:'LĐVP',specialistLead:'CV tham mưu',specialistSupport:'CV phối hợp'};
  const people = Object.entries(labels).map(([key,label]) => {
    if (!Array.isArray(item[key])) throw Error('Thành phần lịch website không hợp lệ.');
    return item[key].length ? label+': '+item[key].join(', ') : '';
  }).filter(Boolean).join('\n');
  return {title:tgText_(item.title),start:date(item.start),end:date(item.end),
    place:tgText_(item.place,600),people:tgText_(people),status:tgText_(item.status,150),
    name:tgText_(item.name,150),note:tgText_(item.timeNote,300),docs:tgText_(item.docs,1000)};
}
function portalTgKind_(before,after) {
  if (!before) return 'ĐĂNG KÝ MỚI';
  if (before.status !== after.status) {
    if (/XÓA|HỦY/.test(after.status)) return 'ĐÃ XÓA / HỦY LỊCH';
    if (after.status === 'ĐÃ LÊN LỊCH') return 'ĐÃ XẾP LỊCH';
    if (/CHỜ/.test(after.status)) return 'CHUYỂN VỀ CHỜ XẾP LỊCH';
  }
  if (before.start !== after.start || before.end !== after.end) return 'THAY ĐỔI THỜI GIAN LỊCH';
  return 'ĐIỀU CHỈNH LỊCH';
}
function portalTgMessage_(id,version,before,after) {
  const lines=[portalTgKind_(before,after),after.title||'(Chưa có nội dung)',
    'Bắt đầu: '+tgDisplayDate_(after.start),'Kết thúc: '+tgDisplayDate_(after.end),
    'Trạng thái: '+after.status];
  if(after.place)lines.push('Địa điểm: '+after.place);
  if(after.people)lines.push(after.people);
  if(after.name)lines.push('Đăng ký: '+after.name);
  if(after.note)lines.push('Gợi ý thời gian: '+after.note);
  if(before){
    const fields={title:'Nội dung',start:'Bắt đầu',end:'Kết thúc',place:'Địa điểm',people:'Thành phần',status:'Trạng thái',name:'Người đăng ký',note:'Gợi ý thời gian',docs:'Tài liệu'};
    const changes=Object.keys(fields).filter(k=>before[k]!==after[k]).map(k=>{
      const fmt=v=>k==='start'||k==='end'?tgDisplayDate_(v):String(v||'—');
      return fields[k]+': '+fmt(before[k]).slice(0,200)+' → '+fmt(after[k]).slice(0,200);
    });
    if(changes.length)lines.push('Thay đổi:\n'+changes.join('\n'));
  }
  return lines.join('\n').slice(0,2800)+'\nMã: '+id+' / '+version;
}
function portalTgEnqueue_(store,c,id,text) {
  if(store.ids.has(id))return;
  const row=[id,new Date(),text,'CHỜ GỬI',0,'','','',c.chatId,c.generation];
  store.outbox.getRange(store.outbox.getLastRow()+1,1,1,row.length).setValues([row.map(reverseCell_)]);
  SpreadsheetApp.flush();store.ids.add(id);
}
function portalTgObserve_(store,c,items,baseline) {
  for(const item of items){
    const key='p:'+item.id,old=store.states.get(key),version=Number(item.version),data=portalTgData_(item);
    if(old&&old.seq>=version)continue;
    if(!baseline&&(!old||tgHash_(old.data)!==tgHash_(data)))
      portalTgEnqueue_(store,c,'portal:'+tgHash_([c.generation,item.id,version]),portalTgMessage_(item.id,version,old?.data,data));
    // Persist the snapshot only after the outbox. A replay has a stable ID.
    const row=old?.row||store.state.getLastRow()+1;
    store.state.getRange(row,1,1,3).setValues([[key,JSON.stringify(data),version]]);
    store.states.set(key,{row,data,seq:version});
  }
}
function portalTgCapture_(store,c,props,baseline) {
  let after=Number(props.getProperty('TELEGRAM_PORTAL_CURSOR')||'0'),count=0;
  for(let n=0;n<8;n++){
    const page=portalTgFetch_(after);
    portalTgObserve_(store,c,page.items,baseline);SpreadsheetApp.flush();count+=page.items.length;
    if(page.after===after)return {count,complete:true};
    after=page.after;props.setProperty('TELEGRAM_PORTAL_CURSOR',String(after));
  }
  return {count,complete:false};
}
function portalTgSend_(ss,c,props) {
  const store=tgStore_(ss),batch=[];let length=0;
  for(let i=0;i<store.queue.length;i++){
    const r=store.queue[i];
    if(!String(r[0]).startsWith('portal:')||r[3]==='ĐÃ GỬI'||String(r[8])!==String(c.chatId)||r[9]!==c.generation||Number(r[5]||0)>Date.now())continue;
    const text=reverseText_(r[2]);if(batch.length>=10||length+text.length+10>3500)break;
    batch.push({row:i+2,text,attempts:Number(r[4])||0});length+=text.length+10;
  }
  if(!batch.length)return 0;
  let error,result;
  try{result=tgApi_(props.getProperty('TELEGRAM_BOT_TOKEN'),'sendMessage',{
    chat_id:c.chatId,text:batch.map(x=>x.text).join('\n\n———\n\n'),
    link_preview_options:{is_disabled:true},reply_markup:{inline_keyboard:[[{text:'Mở lịch tuần',url:TG.url}]]}
  });}catch(e){error=e;}
  for(const item of batch){
    const attempt=item.attempts+1,next=error?Date.now()+Math.max(Number(error.retryAfter||0)*1000,Math.min(3600000,60000*Math.pow(2,Math.min(attempt-1,6)))):0;
    store.outbox.getRange(item.row,4,1,5).setValues([[error?'CHỜ THỬ LẠI':'ĐÃ GỬI',attempt,next,error?'':new Date(),error?error.message:'Telegram message '+result.message_id]]);
  }
  SpreadsheetApp.flush();
  props.setProperty('TELEGRAM_PORTAL_SEND_HEALTH',error?error.message:'Đã gửi lúc '+Utilities.formatDate(new Date(),TG.tz,'dd/MM/yyyy HH:mm:ss'));
  if(error)throw error;
  return batch.length;
}
function portalTelegramWorker_() {
  const props=tgProps_(),lock=LockService.getScriptLock();
  if(!tgConfig_().portalEnabled||!lock.tryLock(1000))return;
  try{
    const c=tgConfig_();if(!c.portalEnabled||props.getProperty('TELEGRAM_PORTAL_READY')!=='1')return;
    if(c.enabled)throw Error('Tác vụ Telegram cũ chưa dừng.');
    const ss=SpreadsheetApp.openById(props.getProperty('SHEET_ID'));
    let captureError;
    try{
      const result=portalTgCapture_(tgStore_(ss),c,props,false);
      props.setProperty('TELEGRAM_PORTAL_CAPTURE_HEALTH','THÀNH CÔNG · '+result.count+' lịch cập nhật');
    }catch(e){captureError=e;props.setProperty('TELEGRAM_PORTAL_CAPTURE_HEALTH',e.message);}
    // Already queued messages remain deliverable even while the portal is unavailable.
    const sent=portalTgSend_(ss,c,props);
    props.setProperty('TELEGRAM_PORTAL_LAST_RUN',new Date().toISOString());
    console.log(JSON.stringify({source:'website',cursor:props.getProperty('TELEGRAM_PORTAL_CURSOR'),sent,capture:props.getProperty('TELEGRAM_PORTAL_CAPTURE_HEALTH')}));
    if(captureError)throw captureError;
  }finally{lock.releaseLock();}
}
function installPortalTelegram_() {
  const props=tgProps_(),lock=LockService.getScriptLock();lock.waitLock(10000);
  try{
    const c=tgConfig_();
    if(!c.chatId||!c.generation||!props.getProperty('TELEGRAM_BOT_TOKEN')||(!c.enabled&&!c.portalEnabled))throw Error('Chưa có kết nối Telegram đang hoạt động.');
    if(Number(props.getProperty('TELEGRAM_SEND_LEASE')||0)>Date.now())throw Error('Telegram đang gửi tin. Chạy lại sau ít phút.');
    const ss=SpreadsheetApp.openById(props.getProperty('SHEET_ID'));
    if(props.getProperty('TELEGRAM_PORTAL_READY')!=='1'){
      const result=portalTgCapture_(tgStore_(ss),c,props,true);
      if(!result.complete)throw Error('Đang lập mốc lịch cũ; chạy lại để hoàn tất.');
      props.setProperty('TELEGRAM_PORTAL_READY','1');
      props.setProperty('TELEGRAM_PORTAL_STARTED',new Date().toISOString());
    }
    if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='portalTelegramWorker_'))
      ScriptApp.newTrigger('portalTelegramWorker_').timeBased().everyMinutes(1).create();
    // Existing version-pinned worker reads this flag and exits before Calendar access.
    c.enabled=false;c.portalEnabled=true;tgSave_(c);
    portalTgEnqueue_(tgStore_(ss),c,'portal:'+tgHash_([c.generation,'connected-v1']),
      'Đã chuyển thông báo lịch công tác UBND tỉnh Quảng Trị sang cổng mới.\nKiểm tra thay đổi mỗi phút; không sử dụng Google Calendar.\nGiữ nguyên bot và nơi nhận; không gửi lại lịch cũ.');
    console.log('Đã chuyển nguồn Telegram sang website; lịch cũ chỉ làm mốc.');
  }finally{lock.releaseLock();}
  portalTelegramWorker_();
}
function inspectPortalTelegram_() {
  const props=tgProps_(),c=tgConfig_(),ss=SpreadsheetApp.openById(props.getProperty('SHEET_ID'));
  const store=tgStore_(ss),queue=store.queue.filter(r=>String(r[0]).startsWith('portal:'));
  console.log(JSON.stringify({enabled:!!c.portalEnabled,legacyEnabled:!!c.enabled,
    ready:props.getProperty('TELEGRAM_PORTAL_READY'),started:props.getProperty('TELEGRAM_PORTAL_STARTED'),
    lastRun:props.getProperty('TELEGRAM_PORTAL_LAST_RUN'),cursor:props.getProperty('TELEGRAM_PORTAL_CURSOR'),
    capture:props.getProperty('TELEGRAM_PORTAL_CAPTURE_HEALTH'),send:props.getProperty('TELEGRAM_PORTAL_SEND_HEALTH'),
    baseline: [...store.states.keys()].filter(k=>k.startsWith('p:')).length,
    sent:queue.filter(r=>r[3]==='ĐÃ GỬI').length,pending:queue.filter(r=>r[3]!=='ĐÃ GỬI').length,
    triggers:ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='portalTelegramWorker_').length}));
}
