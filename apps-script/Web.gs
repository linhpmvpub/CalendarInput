/* Public registration API. Availability exposes meeting titles and provincial leaders.
   Deploy as owner, access Anyone. Administrative functions must end with underscore. */
function doGet() {
  return HtmlService.createHtmlOutputFromFile('WebRegistration').setTitle('Cổng đăng ký lịch công tác tuần UBND tỉnh Quảng Trị')
    .addMetaTag('viewport','width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}
function scheduleBootstrap() {
  const token=Utilities.getUuid()+Utilities.getUuid();
  CacheService.getScriptCache().put('web:'+token,JSON.stringify({created:Date.now(),count:0}),21600);
  return {token,colorLegend:colorLegend_(),...(typeof rosterPublic_==='function'?rosterPublic_():{province:CONFIG.province,office:CONFIG.office,specialists:CONFIG.specialists}),today:Utilities.formatDate(new Date(),'Asia/Ho_Chi_Minh','yyyy-MM-dd')};
}
function webDate_(value) {
  if(typeof value!=='string'||!/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))throw Error('Ngày giờ không hợp lệ.');
  const date=new Date(value+':00+07:00');
  if(!Number.isFinite(+date)||Utilities.formatDate(date,'Asia/Ho_Chi_Minh',"yyyy-MM-dd'T'HH:mm")!==value)throw Error('Ngày giờ không hợp lệ.');
  return date;
}
function defaultEnd_(start){
  const day=Utilities.formatDate(start,'Asia/Ho_Chi_Minh','yyyy-MM-dd');
  const morning=webDate_(day+'T11:30'),afternoon=webDate_(day+'T17:30');
  if(start<morning)return morning;
  if(start<afternoon)return afternoon;
  throw Error('Lịch bắt đầu từ 17h30 trở đi cần nhập giờ kết thúc.');
}
function webRecord_(data) {
  if(!data||typeof data!=='object'||data.website)throw Error('Không thể tiếp nhận đăng ký.');
  if(typeof rosterData_==='function')data=rosterData_(data);
  const record={};
  const hasRoles=Object.keys(SPECIALIST_ROLES).some(k=>Object.prototype.hasOwnProperty.call(data,k));
  if(hasRoles){
    for(const [key,label] of Object.entries(SPECIALIST_ROLES)){
      const names=data[key];
      if(!Array.isArray(names)||names.length>(key==='specialistLead'?1:CONFIG.specialists.length)||names.some(n=>typeof n!=='string'||!CONFIG.specialists.includes(n)))throw Error('Lựa chọn '+label.toLowerCase()+' không hợp lệ.');
      record[label]=[...new Set(names)].join(', ');
    }
    if(data.specialistLead.some(n=>data.specialistSupport.includes(n)))throw Error('CV tham mưu không được chọn đồng thời là chuyên viên phối hợp.');
    data={...data,specialists:[...new Set([...data.specialistLead,...data.specialistSupport])]};
  }
  ['province','office','specialists'].forEach(k=>{
    if(!Array.isArray(data[k])||data[k].length>CONFIG[k].length||data[k].some(n=>typeof n!=='string'||!CONFIG[k].includes(n)))throw Error('Thành phần không hợp lệ.');
    record[Q[k]]=[...new Set(data[k])].join(', ');
  });
  ['place','title','docs'].forEach(k=>{
    if(typeof data[k]!=='string'||data[k].length>(k==='title'?5000:k==='docs'?2000:300))throw Error('Thông tin quá dài hoặc không hợp lệ.');
    record[Q[k]]=data[k].trim();
  });
  if(typeof data.name!=='string'||!data.name.trim()||data.name.length>120)throw Error('Vui lòng ghi tên người đăng ký (tối đa 120 ký tự).');
  if(!['fixed','flexible'].includes(data.mode))throw Error('Vui lòng chọn loại thời gian.');
  if(typeof data.timeNote!=='string'||data.timeNote.length>500)throw Error('Gợi ý thời gian tối đa 500 ký tự.');
  record['Người đăng ký']=data.name.trim();record[Q.contact]=data.name.trim();record[Q.unit]='';
  record['Loại thời gian']=data.mode==='flexible'?'Chưa cố định ngày':'Ngày giờ cụ thể';
  record['Gợi ý thời gian']=data.timeNote.trim();
  record[Q.start]=data.mode==='flexible'?'':webDate_(data.start);
  if(data.mode==='fixed'&&typeof data.end!=='string')throw Error('Giờ kết thúc không hợp lệ.');
  const estimated=data.mode==='fixed'&&data.end==='';
  record[Q.end]=data.mode==='flexible'?'':estimated?defaultEnd_(record[Q.start]):webDate_(data.end);
  record['Cách xác định giờ kết thúc']=estimated?'Mặc định hết buổi':data.mode==='flexible'?'':'Đã xác định';
  validate_(record);return record;
}
function scheduleSubmit(token,requestId,data) {
  if(typeof token!=='string'||token.length!==72||typeof requestId!=='string'||!/^w[a-f0-9]{32}$/.test(requestId))throw Error('Phiên đăng ký không hợp lệ. Hãy tải lại trang.');
  if(typeof rosterValidateSelection_==='function')rosterValidateSelection_(data);
  const record=webRecord_(data);
  const cache=CacheService.getScriptCache(),key='web:'+token;
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  let sheet,row,editCode;
  try {
    const session=JSON.parse(cache.get(key)||'null');
    if(!session||Date.now()-session.created<1500)throw Error('Phiên đã hết hạn hoặc chưa sẵn sàng. Hãy tải lại trang.');
    const ss=SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
    sheet=ss.getSheetByName('Đăng ký từ website');
    const required=['Dấu thời gian',...Object.values(Q),...META,...Object.values(SPECIALIST_ROLES),'Người đăng ký','Loại thời gian','Gợi ý thời gian','Cách xác định giờ kết thúc','Đăng ký ban đầu (JSON)'];
    if(!sheet){sheet=ss.insertSheet('Đăng ký từ website');sheet.setFrozenRows(1);}
    let headers=specialistHeaders_(sheet,sheet.getLastRow()?sheet.getRange(1,1,1,sheet.getLastColumn()).getValues()[0]:[]);
    required.forEach(h=>{if(!headers.includes(h))headers.push(h);});
    if(headers.length>sheet.getMaxColumns())sheet.insertColumnsAfter(sheet.getMaxColumns(),headers.length-sheet.getMaxColumns());
    sheet.getRange(1,1,1,headers.length).setValues([headers]);
    // Include the server-issued token in the ID; clients cannot guess another session's registration ID.
    const id='a'+Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,token+requestId).map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('').slice(0,40);
    const idColumn=headers.indexOf(META[0])+1;
    const match=sheet.getLastRow()>1?sheet.getRange(2,idColumn,sheet.getLastRow()-1,1).createTextFinder(id).matchEntireCell(true).findNext():null;
    if(match)row=match.getRow();
    else {
      if(session.count>=20)throw Error('Đã đạt giới hạn đăng ký trong phiên. Vui lòng thử lại sau.');
      const p=PropertiesService.getScriptProperties(),day=Utilities.formatDate(new Date(),'Asia/Ho_Chi_Minh','yyyy-MM-dd');
      const budget=JSON.parse(p.getProperty('WEB_DAILY_COUNT')||'{}');
      const count=budget.day===day?Number(budget.count)||0:0;
      if(count>=300)throw Error('Hệ thống đã đạt giới hạn 300 đăng ký hôm nay. Vui lòng liên hệ bộ phận tổng hợp.');
      session.count++;cache.put(key,JSON.stringify(session),21600);
      p.setProperty('WEB_DAILY_COUNT',JSON.stringify({day,count:count+1}));
      record['Dấu thời gian']=new Date();record[META[0]]=id;record[META[1]]='ĐANG XỬ LÝ';
      // Keep an independent ISO-date snapshot before writing native Sheet dates.
      record['Đăng ký ban đầu (JSON)']=JSON.stringify(record);
      row=sheet.getLastRow()+1;
      sheet.getRange(row,1,1,headers.length).setValues([headers.map(h=>record[h] instanceof Date?record[h]:safe_(record[h]||''))]);
      [Q.start,Q.end,'Dấu thời gian'].forEach(h=>sheet.getRange(row,headers.indexOf(h)+1).setNumberFormat('dd/MM/yyyy HH:mm'));
      SpreadsheetApp.flush();
      webVerifyDates_(sheet,row,headers,record);
    }
    editCode=ensureEditCode_(sheet,row);
  } finally {lock.releaseLock();}
  try {processRow_(sheet,row);}catch(e){console.error('Web submission processing failed: '+String(e));}
  const h=sheet.getRange(1,1,1,sheet.getLastColumn()).getValues()[0],v=sheet.getRange(row,1,1,h.length).getValues()[0];
  if(typeof adminInvalidate_==='function')adminInvalidate_();
  if(typeof tgCaptureSafe_==='function')tgCaptureSafe_();
  const response={id:String(v[h.indexOf(META[0])]),status:String(v[h.indexOf(META[1])]),message:String(v[h.indexOf(META[3])]||''),sheetRow:row,editCode};return typeof syncPublication_==='function'?syncPublication_(response):response;
}

function webVerifyDates_(sheet,row,headers,record){
  const keys=['Dấu thời gian',Q.start,Q.end].filter(k=>record[k] instanceof Date);
  let values=sheet.getRange(row,1,1,headers.length).getValues()[0];
  for(const k of keys){
    const col=headers.indexOf(k),saved=values[col];
    if(saved===''||saved===null)sheet.getRange(row,col+1).setValue(record[k]);
  }
  SpreadsheetApp.flush();values=sheet.getRange(row,1,1,headers.length).getValues()[0];
  for(const k of keys){
    const saved=values[headers.indexOf(k)];
    if(!(saved instanceof Date)||Math.abs(+saved-+record[k])>1000){
      sheet.getRange(row,headers.indexOf(META[1])+1).setValue('LỖI ĐỒNG BỘ');
      sheet.getRange(row,headers.indexOf(META[3])+1).setValue('Chưa xác minh được ngày giờ sau khi ghi Sheet. Bản đăng ký gốc đã được lưu để khôi phục.');
      throw Error('Đăng ký đã được lưu trong Sheet, nhưng chưa xác minh được ngày giờ. Vui lòng báo bộ phận tổng hợp; không cần tạo đăng ký khác.');
    }
  }
}

function scheduleAvailability(day,selection,fresh) {return calendarView_(day,selection,false,fresh===true);}
// Public week overview includes explicit meeting fields; never return raw descriptions or private metadata.
function scheduleOverview(day,fresh) {return calendarView_(day,{province:[],office:[],specialists:[]},true,fresh===true);}
function overviewDetails_(event){
  const clean={...event,description:specialistLabelText_(weeklyPlain_(event.description))},people=weeklyPeople_(clean);
  const lines=clean.description.split(/\r?\n/).map(line=>line.trim());
  const field=(labels,limit)=>{
    for(const label of labels){const line=lines.find(s=>s.toLocaleLowerCase('vi').startsWith(label.toLocaleLowerCase('vi')+':'));if(line!==undefined)return line.slice(label.length+1).trim().slice(0,limit);}
    return '';
  };
  // Legacy lists have no inferred lead. Explicit roles supplement Calendar imports.
  const lead=parsePeople_(field([SPECIALIST_ROLES.specialistLead],2000));
  const support=parsePeople_(field([SPECIALIST_ROLES.specialistSupport],4000));
  const specialists=[...new Set([...lead,...people.specialists,...support])];
  const roles=specialistRoles_({},clean,specialists);
  const rolesKnown=Object.values(SPECIALIST_ROLES).some(label=>lines.some(s=>s.startsWith(label+':')));
  return {office:people.office,specialists:[...roles.specialistLead,...roles.specialistSupport],
    specialistLead:roles.specialistLead,specialistSupport:roles.specialistSupport,specialistRolesKnown:rolesKnown,
    location:weeklyPlain_(event.location).slice(0,2000),registrant:field(['Người đăng ký'],120),
    unit:field([Q.unit],300),documents:field(['Tài liệu',Q.docs],2000)};
}
// Read-only display cache. Never used by conflict checks, mutations or exports.
// Immutable chunks plus a manifest avoid partial/mixed snapshots; eviction is a miss.
function calendarDisplaySnapshot_(day,start,end,fresh){
  const p=PropertiesService.getScriptProperties(),generation=p.getProperty('PUBLICATION_REVISION')||'';
  const key='calendar-display:v1:'+Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify([CONFIG.calendarId,day,generation,p.getProperty('ROSTER_VERSION')||''])).map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('');
  let cache;
  try{
    cache=CacheService.getScriptCache();
    if(!fresh){
      const m=JSON.parse(cache.get(key)||'null');
      if(m&&Number.isInteger(m.parts)&&m.parts>=1&&m.parts<=50&&Date.now()-m.at<60000){
        const keys=Array.from({length:m.parts},(_,i)=>key+':'+m.id+':'+i),parts=cache.getAll?cache.getAll(keys):Object.fromEntries(keys.map(k=>[k,cache.get(k)]));
        if(keys.every(k=>typeof parts[k]==='string')){const hit=JSON.parse(keys.map(k=>parts[k]).join(''));if(Array.isArray(hit.items))return hit;}
      }
    }
  }catch(ignore){} // Cache availability must never prevent displaying the calendar.
  const items=[];let pageToken,pages=0;
  do{
    const result=Calendar.Events.list(CONFIG.calendarId,{timeMin:start.toISOString(),timeMax:end.toISOString(),singleEvents:true,showDeleted:false,maxResults:2500,timeZone:'Asia/Ho_Chi_Minh',...(pageToken?{pageToken}:{})});
    (result.items||[]).forEach(e=>items.push(Object.fromEntries(['status','summary','description','location','start','end','transparency','extendedProperties','colorId'].filter(k=>e[k]!==undefined).map(k=>[k,e[k]]))));
    pageToken=result.nextPageToken;if(pageToken&&++pages>=4)throw Error('Lịch có quá nhiều sự kiện. Vui lòng liên hệ bộ phận tổng hợp.');
  }while(pageToken);
  const result={items,updatedAt:new Date().toISOString()};
  try{
    const json=JSON.stringify(result),parts=Math.ceil(json.length/20000),id=Utilities.getUuid();
    if(cache&&parts<=50&&generation===(p.getProperty('PUBLICATION_REVISION')||'')){
      const values={};for(let i=0;i<parts;i++)values[key+':'+id+':'+i]=json.slice(i*20000,(i+1)*20000);
      if(cache.putAll)cache.putAll(values,60);else Object.entries(values).forEach(([k,v])=>cache.put(k,v,60));
      cache.put(key,JSON.stringify({id,parts,at:Date.now()}),60);
    }
  }catch(ignore){}
  return result;
}
function calendarView_(day,selection,includeFree,fresh) {
  const start=webDate_(day+'T00:00'),end=new Date(+start+7*86400000);
  if(!selection||typeof selection!=='object')throw Error('Thành phần không hợp lệ.');
  const people=[];
  ['province','office','specialists'].forEach(k=>{
    if(!Array.isArray(selection[k])||selection[k].length>CONFIG[k].length||selection[k].some(n=>!CONFIG[k].includes(n)))throw Error('Thành phần không hợp lệ.');
    [...new Set(selection[k])].forEach(n=>people.push(k+':'+n));
  });
  const snapshot=calendarDisplaySnapshot_(day,start,end,fresh),busy=[];
  for(const e of snapshot.items){
      if(e.status==='cancelled'||(!includeFree&&e.transparency==='transparent'))continue;
      const currentPeople=colorParticipants_(e),others=currentPeople?Object.entries(currentPeople).flatMap(([k,names])=>names.map(n=>k+':'+n)):null;
      if(selection.province.length&&!provinceConflict_(people,e))continue;
      const blocksTime=e.transparency!=='transparent'&&(selection.province.length>0||(!people.length&&(!currentPeople||currentPeople.province.length>0)));
      const a=e.start.dateTime?new Date(e.start.dateTime):webDate_(e.start.date+'T00:00');
      const b=e.end.dateTime?new Date(e.end.dateTime):webDate_(e.end.date+'T00:00');
      if(!Number.isFinite(+a)||!Number.isFinite(+b)||b<=a)throw Error('Chưa đọc đủ dữ liệu lịch. Vui lòng thử lại.');
      const props=e.extendedProperties&&e.extendedProperties.private||{};
      const province=Array.isArray(others)?CONFIG.province.filter(n=>others.includes('province:'+n)):[];
      // Legacy/manual events: only read the explicit provincial-leaders line.
      if(!others){
        const line=String(e.description||'').split(/\r?\n/).find(s=>s.startsWith(Q.province+':'));
        if(line){const names=parsePeople_(line.slice(Q.province.length+1));CONFIG.province.forEach(n=>{if(names.includes(n))province.push(n);});}
      }
      const color=colorEvent_(e);
      busy.push({...(includeFree?overviewDetails_(e):{}),blocksTime,transparent:e.transparency==='transparent',color:color?{...color,...COLOR_STYLE[color.id]}:null,start:a.toISOString(),end:b.toISOString(),title:String(e.summary||'(Chưa có nội dung)').slice(0,5000),province,leaderRank:timelineLeaderRank_(province),participantsKnown:Array.isArray(others)||province.length>0,endEstimated:props.endEstimated==='true',allDay:!e.start.dateTime});
    }
  return {day,busy,updatedAt:snapshot.updatedAt,filtered:selection.province.length>0,conflictScope:'province'};
}
