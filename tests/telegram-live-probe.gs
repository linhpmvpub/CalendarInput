/* Owner-only manual probe. Temporarily append to TelegramPortal.gs in the editor.
 * Queues one labelled test through the real outbox; never writes schedule records,
 * snapshots, cursor, bot credentials, recipient or triggers. Remove after the run.
 * A fixed test-run ID makes rerunning this probe idempotent.
 */
function testPortalTelegramRegistration() {
  const active=Session.getActiveUser().getEmail(),effective=Session.getEffectiveUser().getEmail();
  if(!active||active!==effective)throw Error('Chỉ chủ dự án được chạy kiểm thử.');
  const props=tgProps_(),lock=LockService.getScriptLock();lock.waitLock(10000);
  try {
    const c=tgConfig_();
    if(!c.portalEnabled||c.enabled||props.getProperty('TELEGRAM_PORTAL_READY')!=='1')throw Error('Luồng Telegram website chưa sẵn sàng.');
    const cursorBefore=props.getProperty('TELEGRAM_PORTAL_CURSOR');
    const page=portalTgFetch_(0);
    page.items.forEach(portalTgData_);
    const ss=SpreadsheetApp.openById(props.getProperty('SHEET_ID')),store=tgStore_(ss),stateRows=store.state.getLastRow();
    const sample={id:'KIEM-THU',version:1,title:'[KIỂM THỬ] Đăng ký lịch minh họa',
      start:'2026-12-07T08:00',end:'2026-12-07T09:00',place:'Phòng họp minh họa',
      province:['Lãnh đạo minh họa'],office:['LĐVP minh họa'],specialistLead:['CV tham mưu minh họa'],
      specialistSupport:['CV phối hợp minh họa'],name:'Hệ thống kiểm thử',docs:'',timeNote:'',status:'ĐÃ LÊN LỊCH'};
    const normal=portalTgMessage_('KIEM-THU-THUONG',1,null,portalTgData_(sample));
    const duplicate=portalTgMessage_('KIEM-THU-TRUNG',1,null,portalTgData_({...sample,
      title:'[KIỂM THỬ] Đăng ký trùng lịch minh họa',status:'CHỜ XỬ LÝ TRÙNG LỊCH'}));
    const text='KIỂM THỬ TELEGRAM — KHÔNG PHẢI LỊCH THẬT\nHai tình huống minh họa bên dưới không được tạo trong lịch công tác.\n\n'+normal+'\n\n———\n\n'+duplicate+'\n\nKẾT THÚC KIỂM THỬ · Dữ liệu lịch thật giữ nguyên.';
    if(text.length>3000)throw Error('Tin kiểm thử quá dài.');
    const id='portal:test:'+tgHash_([c.generation,'registration-retest-20261204-v1']);
    portalTgEnqueue_(store,c,id,text);
    if(props.getProperty('TELEGRAM_PORTAL_CURSOR')!==cursorBefore||store.state.getLastRow()!==stateRows)throw Error('Mốc theo dõi đã thay đổi ngoài dự kiến.');
    console.log(JSON.stringify({test:'registration-retest-20261204-v1',queuedId:id,
      sourceItems:page.items.length,sourceCursor:page.after,notificationCursor:cursorBefore,
      scheduleWrites:0,snapshotWrites:0,sending:'Tác vụ tự động mỗi phút'}));
  }finally{lock.releaseLock();}
}
