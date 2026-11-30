/* Private Calendar -> weekly publication view. Uses the existing 5-minute trigger.
   Calendar is authoritative; this module NEVER writes to Calendar or registration tabs. */
const WR={name:'Lịch công tác tuần',tz:'Asia/Ho_Chi_Minh',initialWeek:'2026-11-30',firstRow:7,version:'3',maxPages:10,maxMs:90000};
// Rank only explicit attendees; never infer attendance from the meeting title.
// The display order is configured privately, independently of the selection roster.
function timelineLeaderRank_(province){
  const order=CONFIG.provinceTimelineOrder||CONFIG.province;
  const ranks=(Array.isArray(province)?province:[]).map(name=>order.indexOf(name)).filter(i=>i>=0);
  return ranks.length?Math.min(...ranks):order.length;
}
function timelineEventCompare_(a,b){
  return +new Date(a.start)-new Date(b.start)||timelineLeaderRank_(a.province)-timelineLeaderRank_(b.province)||String(a.title||'').localeCompare(String(b.title||''),'vi')||String(a.end||'').localeCompare(String(b.end||''));
}
function weeklyDay_(date){return Utilities.formatDate(date,WR.tz,'yyyy-MM-dd');}
function weeklyMidnight_(day){const d=new Date(day+'T00:00:00+07:00');if(!Number.isFinite(+d))throw Error('Ngày không hợp lệ.');return d;}
function weeklyAddDay_(day,n){return weeklyDay_(new Date(+weeklyMidnight_(day)+n*86400000));}
function weeklyWeek_(value){
  let day;if(value instanceof Date&&Number.isFinite(+value))day=weeklyDay_(value);
  else{const s=String(value||'').trim(),m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);day=m?m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'):s;}
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||weeklyDay_(weeklyMidnight_(day))!==day)throw Error('Ô C3 cần là một ngày hợp lệ, ví dụ 30/11/2026.');
  const weekday=new Date(day+'T12:00:00Z').getUTCDay();return weeklyAddDay_(day,-((weekday+6)%7));
}
function weeklyPlain_(value){return String(value||'').replace(/<br\s*\/?\s*>|<\/p>|<\/div>/gi,'\n').replace(/<[^>]+>/g,'').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&#39;/g,"'").replace(/&quot;/gi,'"').trim();}
function weeklyPeople_(event){
  const clean={...event,description:weeklyPlain_(event.description)},base=colorParticipants_(clean)||{province:[],office:[],specialists:[]};
  const aliases={province:['Lãnh đạo UBND tỉnh','LĐ UBND tỉnh'],office:['Lãnh đạo Văn phòng UBND tỉnh','LĐVP','LĐ VP'],specialists:['Chuyên viên','CV']};
  const lines=clean.description.split(/\r?\n/);
  Object.keys(aliases).forEach(k=>{for(const alias of aliases[k]){const line=lines.find(l=>l.trim().toLocaleLowerCase('vi').startsWith(alias.toLocaleLowerCase('vi')+':'));if(line!==undefined){base[k]=parsePeople_(line.trim().slice(alias.length+1));break;}}});
  const roles=specialistRoles_({},clean,base.specialists);
  base.specialists=[...roles.specialistLead,...roles.specialistSupport];
  return base;
}
function weeklyFetch_(start,deadline){
  let pageToken,items=[],pages=0;
  do{
    if(Date.now()>deadline||++pages>WR.maxPages)throw Error('Chưa đọc hết lịch tuần; giữ bản đã cập nhật trước đó.');
    const result=Calendar.Events.list(CONFIG.calendarId,{timeMin:weeklyMidnight_(start).toISOString(),timeMax:weeklyMidnight_(weeklyAddDay_(start,7)).toISOString(),singleEvents:true,showDeleted:false,orderBy:'startTime',timeZone:WR.tz,maxResults:2500,...(pageToken?{pageToken}:{})});
    items=items.concat(result.items||[]);pageToken=result.nextPageToken;
  }while(pageToken);
  const unique=new Map();items.filter(e=>e.status!=='cancelled').forEach(e=>unique.set(e.id,e));return [...unique.values()];
}
function weeklyEvent_(event){
  const start=reverseDate_(event.start),end=reverseDate_(event.end);
  if(!(start instanceof Date)||!(end instanceof Date)||+end<=+start)throw Error('Lịch có thời gian không hợp lệ: '+String(event.summary||event.id).slice(0,120));
  const people=weeklyPeople_(event),title=String(event.summary||'(Chưa có nội dung)'),provincialTitle=/\bPCT(?:TT)?\b|Chủ tịch|Phó Chủ tịch/i.test(title);
  // Unknown manual events stay in the main section; only explicit office-only events are separated.
  return {event,start,end,people,title,allDay:!!event.start.date,officeOnly:people.office.length>0&&!people.province.length&&!provincialTitle};
}
function weeklyModel_(events,week){
  const rows=[],notes=[],merges=[],dayGroups=[],sectionRows=[];
  const normalized=events.filter(e=>e.status!=='cancelled').map(weeklyEvent_).sort((a,b)=>timelineEventCompare_({...a,province:a.people.province},{...b,province:b.people.province})||String(a.event.id).localeCompare(String(b.event.id)));
  const weekdays=['Thứ hai','Thứ ba','Thứ tư','Thứ năm','Thứ sáu','Thứ bảy','Chủ nhật'];
  const add=(r,n)=>{rows.push(r);notes.push(n||['','','','','']);};
  function section(items,office){
    if(office){sectionRows.push(rows.length);add(['Lịch riêng lãnh đạo Văn phòng UBND tỉnh','','','','']);merges.push({row:rows.length-1,col:0,rows:1,cols:5});}
    for(let d=0;d<7;d++){
      const day=weeklyAddDay_(week,d),from=+weeklyMidnight_(day),to=from+86400000,dayStart=rows.length;
      const todays=items.filter(e=>+e.start<to&&+e.end>from);
      if(office&&!todays.length)continue;
      const groups=[['Cả ngày',0,24,true],['Sáng',0,12,false],['Chiều',12,24,false]];
      groups.forEach(([label,a,b,allDay])=>{
        const list=todays.filter(e=>e.allDay===allDay&&(allDay||+e.start<from+b*3600000&&+e.end>from+a*3600000));
        if(!list.length&&(allDay||office))return;
        const groupStart=rows.length;
        if(!list.length)add(['',label,'—','','']);
        list.forEach((e,i)=>{
          // Publish exactly the meeting title, prefixed only with its start time.
          const time=e.allDay?'Cả ngày':Utilities.formatDate(e.start,WR.tz,"HH'h'mm");
          const content=time+': '+e.title;
          const attendees=[e.people.office.length?'LĐVP: '+e.people.office.join(', '):'',e.people.specialists.length?'CV: '+e.people.specialists.join(', '):''].filter(Boolean).join('\n');
          const note='Nguồn: Google Calendar\nMã sự kiện: '+e.event.id+(e.event.htmlLink?'\n'+e.event.htmlLink:'')+'\n'+(e.allDay?'Lịch cả ngày':Utilities.formatDate(e.start,WR.tz,'dd/MM/yyyy HH:mm')+' → '+Utilities.formatDate(e.end,WR.tz,'dd/MM/yyyy HH:mm'));
          add(['',i?'':label,content,weeklyPlain_(e.event.location),attendees],['','',note,'',attendees?'Thành phần đọc từ mô tả/metadata của Calendar.':'Calendar chưa ghi rõ LĐVP/Chuyên viên; không tự suy đoán.']);
        });
        if(rows.length-groupStart>1)merges.push({row:groupStart,col:1,rows:rows.length-groupStart,cols:1});
      });
      if(rows.length>dayStart){rows[dayStart][0]=weekdays[d]+'\n'+Utilities.formatDate(weeklyMidnight_(day),WR.tz,'dd/MM/yyyy');dayGroups.push({row:dayStart,rows:rows.length-dayStart,day:d});if(rows.length-dayStart>1)merges.push({row:dayStart,col:0,rows:rows.length-dayStart,cols:1});}
    }
  }
  section(normalized.filter(e=>!e.officeOnly),false);
  const office=normalized.filter(e=>e.officeOnly);if(office.length)section(office,true);
  return {rows,notes,merges,dayGroups,sectionRows,count:normalized.length,week};
}
function weeklySheet_(ss){
  const p=PropertiesService.getScriptProperties(),id=p.getProperty('WEEKLY_REPORT_SHEET_ID');
  let sheet=id?ss.getSheets().find(s=>String(s.getSheetId())===id):null;
  if(!sheet){
    if(ss.getSheetByName(WR.name))throw Error('Tab '+WR.name+' đã tồn tại nhưng chưa được nhận diện là tab tự đồng bộ.');
    sheet=ss.insertSheet(WR.name);p.setProperty('WEEKLY_REPORT_SHEET_ID',String(sheet.getSheetId()));['WEEKLY_REPORT_HASH','WEEKLY_REPORT_LAYOUT','WEEKLY_REPORT_ROWS','WEEKLY_REPORT_LAST_OK'].forEach(k=>p.deleteProperty(k));
  }
  if(p.getProperty('WEEKLY_REPORT_LAYOUT')!==WR.version){
    sheet.getRange('A1:E1').merge().setValue('LỊCH CÔNG TÁC CỦA LÃNH ĐẠO UBND TỈNH,\nLÃNH ĐẠO VĂN PHÒNG UBND TỈNH').setFontFamily('Times New Roman').setFontSize(15).setFontWeight('bold').setHorizontalAlignment('center').setVerticalAlignment('middle').setWrap(true).setBackground('#e7f2ef');
    sheet.getRange('A2:E2').merge().setHorizontalAlignment('center').setFontFamily('Times New Roman').setFontSize(12).setFontWeight('bold');
    sheet.getRange('A3:B3').merge().setValue('Tuần cần xem:').setFontWeight('bold');
    if(!sheet.getRange('C3').getValue())sheet.getRange('C3').setValue(weeklyMidnight_(WR.initialWeek));
    sheet.getRange('C3').setNumberFormat('dd/MM/yyyy').setBackground('#fff2cc').setFontColor('#174ea6').setFontWeight('bold').setNote('Nhập một ngày trong tuần muốn xem. Hệ thống tự tính từ thứ hai đến chủ nhật và làm mới mỗi 5 phút.').setDataValidation(SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(false).build());
    sheet.getRange('D3:E3').merge().setValue('← Đổi ngày để xem tuần khác').setFontColor('#52656c');
    sheet.getRange('A4:E4').merge().setFontSize(10).setWrap(true);
    sheet.getRange('A5:E5').merge().setValue('Tự cập nhật từ Calendar mỗi 5 phút • Sửa lịch trên Calendar; nội dung bảng này được tự làm mới.').setFontSize(10).setFontColor('#52656c').setWrap(true);
    sheet.getRange('A6:B6').merge();sheet.getRange('A6:E6').setValues([['Thời gian','','Nội dung','Địa điểm','LĐVP + CV']]).setBackground('#176b64').setFontColor('#ffffff').setFontWeight('bold').setHorizontalAlignment('center').setVerticalAlignment('middle').setFontFamily('Arial').setFontSize(11);
    [115,65,430,205,250].forEach((w,i)=>sheet.setColumnWidth(i+1,w));sheet.setRowHeight(1,56);sheet.setRowHeight(2,28);sheet.setRowHeight(3,30);sheet.setRowHeight(4,30);sheet.setRowHeight(5,30);sheet.setRowHeight(6,32);sheet.setFrozenRows(6);sheet.setHiddenGridlines(true);sheet.setTabColor('#176b64');
    p.setProperty('WEEKLY_REPORT_LAYOUT',WR.version);
  }
  return sheet;
}
function weeklyRender_(sheet,model){
  const p=PropertiesService.getScriptProperties(),old=Number(p.getProperty('WEEKLY_REPORT_ROWS')||0),n=model.rows.length,extent=Math.max(old,n);
  if(extent+WR.firstRow-1>sheet.getMaxRows())sheet.insertRowsAfter(sheet.getMaxRows(),extent+WR.firstRow-1-sheet.getMaxRows());
  if(extent){const area=sheet.getRange(WR.firstRow,1,extent,5);area.breakApart();area.clearContent();area.clearNote();area.clearFormat();}
  const body=sheet.getRange(WR.firstRow,1,n,5);body.setValues(model.rows.map(r=>r.map(reverseCell_))).setNotes(model.notes).setFontFamily('Times New Roman').setFontSize(12).setFontColor('#172a32').setWrap(true).setVerticalAlignment('top').setBorder(true,true,true,true,true,true,'#c1ccce',SpreadsheetApp.BorderStyle.SOLID);
  sheet.getRange(WR.firstRow,1,n,2).setHorizontalAlignment('center').setVerticalAlignment('middle').setFontWeight('bold');
  const backgrounds=model.rows.map(()=>Array(5).fill('#ffffff'));
  model.dayGroups.forEach(g=>{for(let i=g.row;i<g.row+g.rows;i++)backgrounds[i]=Array(5).fill(g.day%2?'#f2f7f6':'#ffffff');});body.setBackgrounds(backgrounds);
  model.sectionRows.forEach(r=>sheet.getRange(WR.firstRow+r,1,1,5).setBackground('#dcefe8').setFontWeight('bold'));
  // Explicit heights: Google auto-resize does not reliably expand rows containing merged cells.
  model.rows.forEach((row,i)=>{
    const lengths=[12,7,46,22,27],lines=row.map((v,j)=>String(v).split('\n').reduce((n,line)=>n+Math.max(1,Math.ceil(line.length/lengths[j])),0));
    sheet.setRowHeight(WR.firstRow+i,Math.max(48,Math.max(...lines)*20+14));
  });
  model.merges.forEach(m=>sheet.getRange(WR.firstRow+m.row,m.col+1,m.rows,m.cols).merge());
  sheet.getRange('A2').setValue('Từ ngày '+Utilities.formatDate(weeklyMidnight_(model.week),WR.tz,'dd/MM/yyyy')+' đến ngày '+Utilities.formatDate(weeklyMidnight_(weeklyAddDay_(model.week,6)),WR.tz,'dd/MM/yyyy'));
  SpreadsheetApp.flush();p.setProperty('WEEKLY_REPORT_ROWS',String(n));
}
function weeklyReportRefresh_(ss){
  const p=PropertiesService.getScriptProperties(),lock=LockService.getScriptLock(),lease=String(Date.now());
  if(!lock.tryLock(500))return {ok:false};
  let acquired=false;try{if(Date.now()-Number(p.getProperty('WEEKLY_REPORT_LEASE')||0)<180000)return {ok:false};p.setProperty('WEEKLY_REPORT_LEASE',lease);acquired=true;}finally{lock.releaseLock();}
  if(!acquired)return {ok:false};
  let sheet,publishLocked=false;const generation=p.getProperty('PUBLICATION_REVISION')||'';
  try{
    sheet=weeklySheet_(ss);const selected=sheet.getRange('C3').getValue(),week=weeklyWeek_(selected),events=weeklyFetch_(week,Date.now()+WR.maxMs),model=weeklyModel_(events,week);
    // Do not publish a stale week if the user changed the date during the API read.
    if(!lock.tryLock(1000))return {ok:false};publishLocked=true;
    if(weeklyWeek_(sheet.getRange('C3').getValue())!==week||generation!==(p.getProperty('PUBLICATION_REVISION')||''))return {ok:false};
    const hash=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,WR.version+JSON.stringify(model)).map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('');
    if(p.getProperty('WEEKLY_REPORT_HASH')!==hash){weeklyRender_(sheet,model);p.setProperty('WEEKLY_REPORT_HASH',hash);}
    const now=new Date();sheet.getRange('A4').setValue('Cập nhật thành công: '+Utilities.formatDate(now,WR.tz,'dd/MM/yyyy HH:mm:ss')+' • '+model.count+' sự kiện • Giờ Việt Nam').setFontColor('#176b64');p.setProperty('WEEKLY_REPORT_LAST_OK',now.toISOString());
    console.log('Weekly report: '+week+', '+model.count+' events');return {ok:true};
  }catch(e){
    console.error('Weekly report: '+String(e));
    if(sheet)try{const last=p.getProperty('WEEKLY_REPORT_LAST_OK');sheet.getRange('A4').setValue(reverseCell_('CHƯA CẬP NHẬT: '+String(e).slice(0,220)+(last?' • Thành công gần nhất: '+Utilities.formatDate(new Date(last),WR.tz,'dd/MM HH:mm'):''))).setFontColor('#b3261e');}catch(ignore){}
      return {ok:false};
  }finally{if(publishLocked)lock.releaseLock();if(p.getProperty('WEEKLY_REPORT_LEASE')===lease)p.deleteProperty('WEEKLY_REPORT_LEASE');}
}


function weeklyExportDays_(week,events){
  return Array.from({length:7},(_,d)=>{
    const day=weeklyAddDay_(week,d),lo=+weeklyMidnight_(day),hi=lo+86400000;
    const list=events.filter(e=>+new Date(e.start)<hi&&+new Date(e.end)>lo).sort(timelineEventCompare_);
    // Keep each day's rowspans in its own row group. Group sessions before merging.
    const sessions=['Cả ngày','Sáng','Chiều'].map(label=>({label,items:[]}));
    for(const event of list){
      const time=Utilities.formatDate(new Date(Math.max(lo,+new Date(event.start))),WR.tz,'HH:mm');
      const label=event.allDay?'Cả ngày':time<'12:00'?'Sáng':'Chiều';
      sessions.find(group=>group.label===label).items.push({event,time});
    }
    return {d,day,list,sessions};
  });
}

function weeklyPdfHtml_(week,leader,events){
  const esc=v=>String(v||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const text=v=>esc(v).replace(/\r?\n/g,'<br>'),date=day=>day.split('-').reverse().join('/');
  const weekdays=['Thứ hai','Thứ ba','Thứ tư','Thứ năm','Thứ sáu','Thứ bảy','Chủ nhật'];
  let rows='';
  for(const {d,day,list,sessions} of weeklyExportDays_(week,events)){
    if(!list.length)continue;
    rows+='<tbody>';let firstDay=true;
    for(const group of sessions){let firstSession=true;for(const {event,time} of group.items){
      const parts=[];const add=(label,names)=>{if(names&&names.length)parts.push('<b>'+esc(label)+':</b> '+text(names.join(', ')));};
      add('LĐVP',event.office);
      if(event.specialistRolesKnown){add('CV tham mưu',event.specialistLead);add('CV phối hợp',event.specialistSupport);}else add('CV',event.specialists);
      rows+='<tr>'+(firstDay?'<td class="day" rowspan="'+list.length+'">'+weekdays[d]+'<br>'+date(day)+'</td>':'')+(firstSession?'<td class="session" rowspan="'+group.items.length+'">'+group.label+'</td>':'')+'<td><b>'+(event.allDay?'':time.replace(':','h')+': ')+'</b>'+text(event.title)+'</td><td>'+text(event.location)+'</td><td>'+parts.join('<br>')+'</td></tr>';
      firstDay=false;firstSession=false;
    }}
    rows+='</tbody>';
  }
  return '<!doctype html><html lang="vi"><head><meta charset="utf-8"><style>@page{size:A4 portrait;margin:12mm}body{font-family:"Times New Roman","Liberation Serif",serif;font-size:10.5pt;color:#111}h1{text-align:center;font-size:15pt;margin:0 0 5pt}p{text-align:center;margin:0 0 5pt}table{width:100%;border-collapse:collapse;table-layout:fixed;margin-top:12pt}thead{display:table-header-group}th,td{border:1px solid #666;padding:5pt;vertical-align:middle;overflow-wrap:anywhere;word-wrap:break-word}th{background:#eee;text-align:center;font-weight:bold}tbody,tr{page-break-inside:avoid;break-inside:avoid}.day,.session{text-align:center}.day{font-weight:bold}</style></head><body><h1>LỊCH CÔNG TÁC TUẦN UBND TỈNH QUẢNG TRỊ</h1><p>Từ ngày '+date(week)+' đến ngày '+date(weeklyAddDay_(week,6))+'</p>'+(leader?'<p><b>'+esc(leader)+'</b></p>':'')+'<table><colgroup><col style="width:12%"><col style="width:7%"><col style="width:36%"><col style="width:16%"><col style="width:29%"></colgroup><thead><tr><th>Thứ / ngày</th><th>Buổi</th><th>Nội dung công việc</th><th>Địa điểm</th><th>LĐVP + CV</th></tr></thead>'+rows+'</table></body></html>';
}

// Called only after the mutation lock is released. A partial publication is visible,
// and the existing five-minute worker will retry without duplicating the mutation.
function syncPublication_(result){
  try{
    const ss=SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
    const publication=weeklyReportRefresh_(ss);
    return {...result,sync:{ok:publication?.ok===true,message:publication?.ok===true?'Đã cập nhật Sheet, Calendar và lịch tuần.':'Thao tác đã lưu. Sheet Lịch công tác tuần đang chờ cập nhật; hệ thống sẽ kiểm tra lại trong 5 phút.'}};
  }catch(e){console.error('Publication: '+String(e));return {...result,sync:{ok:false,message:'Thao tác đã lưu. Chưa hoàn tất cập nhật lịch tuần; hệ thống sẽ kiểm tra lại trong 5 phút.'}};}
}

// Native XLSX; inline text prevents spreadsheet formulas from meeting content.
function weeklyXlsx_(week,leader,events){
  const xml=v=>String(v??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  const date=d=>d.split('-').reverse().join('/'),rows=[],merges=[],widths=[14,9,45,20,36];let rn=0;
  const addRow=(values,styles,height)=>{rn++;rows.push('<row r="'+rn+'" ht="'+height+'" customHeight="1">'+values.map((v,c)=>'<c r="'+String.fromCharCode(65+c)+rn+'" s="'+styles[c]+'" t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is></c>').join('')+'</row>');return rn;};
  const title=(text,style,height)=>{const r=addRow([text,'','','',''],[style,style,style,style,style],height);merges.push('A'+r+':E'+r);};
  title('LỊCH CÔNG TÁC TUẦN UBND TỈNH QUẢNG TRỊ',1,30);
  title('Từ ngày '+date(week)+' đến ngày '+date(weeklyAddDay_(week,6)),2,22);
  if(leader)title(leader,2,25);
  const header=addRow(['Thứ / ngày','Buổi','Nội dung công việc','Địa điểm','LĐVP + CV'],[3,3,3,3,3],28);
  const weekdays=['Thứ hai','Thứ ba','Thứ tư','Thứ năm','Thứ sáu','Thứ bảy','Chủ nhật'];
  for(const {d,day,list,sessions} of weeklyExportDays_(week,events)){
    if(!list.length)continue;const dayStart=rn+1;
    for(const group of sessions){if(!group.items.length)continue;const sessionStart=rn+1;
      for(const {event,time} of group.items){
        const parts=[],add=(label,names)=>{if(names?.length)parts.push(label+': '+names.join(', '));};
        add('LĐVP',event.office);if(event.specialistRolesKnown){add('CV tham mưu',event.specialistLead);add('CV phối hợp',event.specialistSupport);}else add('CV',event.specialists);
        const values=[rn+1===dayStart?weekdays[d]+'\n'+date(day):'',rn+1===sessionStart?group.label:'',(event.allDay?'':time.replace(':','h')+': ')+(event.title||''),event.location||'',parts.join('\n')];
        const lines=values.map((v,i)=>String(v).split('\n').reduce((n,line)=>n+Math.max(1,Math.ceil(line.length/(widths[i]*.9))),0));
        addRow(values,[5,6,4,4,4],Math.min(409,Math.max(48,Math.max(...lines)*15+14)));
      }if(rn>sessionStart)merges.push('B'+sessionStart+':B'+rn);
    }if(rn>dayStart)merges.push('A'+dayStart+':A'+rn);
  }
  const pre='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/package/2006/relationships',office='http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  const fonts=[['',11],['<b/>',15],['<b/>',11]].map(([b,n])=>'<font>'+b+'<sz val="'+n+'"/><name val="Times New Roman"/></font>').join('');
  const border='<border>'+['left','right','top','bottom'].map(x=>'<'+x+' style="thin"><color rgb="FF666666"/></'+x+'>').join('')+'<diagonal/></border>';
  const styles='<styleSheet xmlns="'+ns+'"><fonts count="3">'+fonts+'</fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEEEEEE"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>'+border+'</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7">'+[[0,0,0,'left'],[1,0,0,'center'],[0,0,0,'center'],[2,2,1,'center'],[0,0,1,'left'],[2,0,1,'center'],[0,0,1,'center']].map(([f,fill,b,a])=>'<xf numFmtId="0" fontId="'+f+'" fillId="'+fill+'" borderId="'+b+'" xfId="0" applyAlignment="1"><alignment horizontal="'+a+'" vertical="center" wrapText="1"/></xf>').join('')+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  const sheet='<worksheet xmlns="'+ns+'"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:E'+rn+'"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="'+header+'" topLeftCell="A'+(header+1)+'" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols>'+widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('')+'</cols><sheetData>'+rows.join('')+'</sheetData><mergeCells count="'+merges.length+'">'+merges.map(ref=>'<mergeCell ref="'+ref+'"/>').join('')+'</mergeCells><printOptions horizontalCentered="1"/><pageMargins left="0.47244" right="0.47244" top="0.47244" bottom="0.47244" header="0" footer="0"/><pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/></worksheet>';
  const files={
    '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+[['workbook.xml','sheet.main'],['worksheets/sheet1.xml','worksheet'],['styles.xml','styles']].map(([p,t])=>'<Override PartName="/xl/'+p+'" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.'+t+'+xml"/>').join('')+'</Types>',
    '_rels/.rels':'<Relationships xmlns="'+rel+'"><Relationship Id="rId1" Type="'+office+'officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml':'<workbook xmlns="'+ns+'" xmlns:r="'+office.slice(0,-1)+'"><sheets><sheet name="Lịch công tác tuần" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">\'Lịch công tác tuần\'!$A$1:$E$'+rn+'</definedName><definedName name="_xlnm.Print_Titles" localSheetId="0">\'Lịch công tác tuần\'!$'+header+':$'+header+'</definedName></definedNames></workbook>',
    'xl/_rels/workbook.xml.rels':'<Relationships xmlns="'+rel+'"><Relationship Id="rId1" Type="'+office+'worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'+office+'styles" Target="styles.xml"/></Relationships>',
    'xl/styles.xml':styles,'xl/worksheets/sheet1.xml':sheet
  };
  if(sheet.length>1500000)throw Error('Lịch tuần quá lớn để xuất một file. Hãy lọc theo từng lãnh đạo.');
  return Utilities.zip(Object.entries(files).map(([name,body])=>Utilities.newBlob(pre+body,'application/xml',name)),'lich-tuan.xlsx');
}
