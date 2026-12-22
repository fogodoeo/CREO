(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.CreoTransferWorkbook=api;
})(globalThis,function(){
  'use strict';
  // The same bundled browser engine as the settlement export. The register
  // comes from a fresh authorized request and never touches a server file.
  const tab='신고 자료';
  const widths=[2.71484375,15,16,21,20,18,40,20,18,40,20,19,11,29];
  const fields=p=>[p?.name??null,p?.phone??null,p?.address??null];
  const heading=role=>[role,role+' 연락처',role+' 주소'];
  function dateSerial(iso){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(iso))return null;
    const instant=Date.parse(iso+'T00:00:00Z');
    return Number.isFinite(instant)&&new Date(instant).toISOString().startsWith(iso)?instant/86400000+25569:null;
  }
  function table(register){
    const buyer=register.role==='buyer';
    const title=buyer?'양수 신고용 낙찰 내역':'양도 신고용 낙찰 내역';
    const data=[[],[null,title,...Array(widths.length-2).fill('')],[null,tab],[],
      [null,'개체번호','방송일','정보 등록',...heading(buyer?'양도인':'양수인'),...heading(buyer?'양수인':'양도인'),'출품업체','모프','수량','양도인 영업허가번호']];
    for(const row of register.rows){
      const status=!row.buyer&&!row.vendor?'양측 미등록':!row.vendor?'양도인 미등록':!row.buyer?'양수인 미등록':'양측 등록';
      data.push([null,String(row.name),dateSerial(row.broadcastDate),status,...fields(buyer?row.vendor:row.buyer),
        ...fields(buyer?row.buyer:row.vendor),row.vendorName||null,row.morph||null,1,row.vendor?.permitNumber||null]);
    }
    return data;
  }
  function styles(){
    const font=(size,color,bold=false)=>'<font>'+(bold?'<b/>':'')+'<sz val="'+size+'"/><color rgb="FF'+color+'"/><name val="Malgun Gothic"/><family val="2"/></font>';
    const fill=color=>'<fill><patternFill patternType="solid"><fgColor rgb="FF'+color+'"/><bgColor indexed="64"/></patternFill></fill>';
    const xf=(f,bg,border=0,n=0,h='left',wrap=true)=>'<xf xfId="0" fontId="'+f+'" fillId="'+bg+'" borderId="'+border+'" numFmtId="'+n+
      '" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="'+h+'" vertical="center" wrapText="'+Number(wrap)+'"/></xf>';
    const list=[xf(0,0,0,0,'general',false),xf(1,0,1,0,'left',false),xf(2,0,0,0,'left',false),xf(3,2,2,0,'center'),
      xf(3,3,2,0,'center'),xf(0,0),xf(0,0,0,164,'right',false),xf(0,0,0,49,'left',false),xf(0,0,0,1,'right',false),xf(2,0)];
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+
      '<numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy-mm-dd"/></numFmts>'+
      '<fonts count="4">'+font(10,'192735')+font(14,'233B50',true)+font(10,'233B50',true)+font(10,'FFFFFF',true)+'</fonts>'+
      '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+fill('233B50')+fill('336B87')+'</fills>'+
      '<borders count="3"><border/><border><bottom style="thin"><color rgb="FFC6D7E2"/></bottom></border>'+
      '<border><right style="thin"><color rgb="FFFFFFFF"/></right></border></borders>'+
      '<cellStyleXfs count="1"><xf fontId="0" fillId="0" borderId="0" numFmtId="0"/></cellStyleXfs>'+
      '<cellXfs count="'+list.length+'">'+list.join('')+'</cellXfs>'+
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  }
  function create(XLSX,register) {
    if(!['buyer','vendor'].includes(register?.role)||!register.rows?.length)throw new Error('내려받을 낙찰 내역이 없어요.');
    const rows=table(register);
    const book=XLSX.utils.book_new(),sheet=XLSX.utils.aoa_to_sheet(rows);
    sheet['!cols']=widths.map(width=>({width}));
    sheet['!rows']=rows.map((row,index)=>{
      if(index===0)return null;
      if(index<5)return {hpt:[0,24,16,6,21][index]};
      const lines=Math.max(1,...row.map((value,i)=>{
        if(typeof value!=='string'||i===5||i===8)return 1;
        const length=Array.from(value).reduce((n,c)=>n+(c.charCodeAt(0)<128?1:2),0);
        return Math.ceil(length/(widths[i]-3));
      }));
      return {hpt:Math.min(398,lines===1?14:lines*16+2)};
    });
    sheet['!autofilter']={ref:'B5:N'+rows.length};
    XLSX.utils.book_append_sheet(book,sheet,tab);
    const zip=XLSX.CFB.read(new Uint8Array(XLSX.write(book,{bookType:'xlsx',bookSST:true,type:'array'})),{type:'buffer'});
    const read=path=>new TextDecoder().decode(new Uint8Array(XLSX.CFB.find(zip,'/'+path).content));
    const write=(path,xml)=>XLSX.CFB.utils.cfb_add(zip,'/'+path,new TextEncoder().encode(xml));
    // Do not interpolate any user values in XML. SheetJS encodes each string
    // as literal cell text, including leading zeroes and formula-like names.
    write('xl/styles.xml',styles());
    const theme='xl/theme/theme1.xml';
    write(theme,read(theme).replace(/<a:latin typeface="[^"]*"/g,'<a:latin typeface="Malgun Gothic"'));
    const item='xl/worksheets/sheet1.xml';
    const xml=read(item)
      .replace('<dimension','<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension')
      .replace(/<sheetViews>.*?<\/sheetViews>/,'<sheetViews><sheetView workbookViewId="0" showGridLines="0">'+
        '<pane xSplit="2" ySplit="5" topLeftCell="C6" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>')
      .replace(/<c r="([B-N])(\d+)"/g,(cell,col,row)=>{
        const style=row==='2'?1:row==='3'?2:row==='5'?('EFG'.includes(col)?4:3):
          col==='C'?6:'FI'.includes(col)?7:col==='M'?8:col==='B'?9:5;
        return cell+' s="'+style+'"';
      })
      .replace(/<ignoredErrors>.*?<\/ignoredErrors>/,'')
      .replace('</worksheet>','<pageMargins left="0.25" right="0.25" top="0.25" bottom="0.25" header="0.1" footer="0.1"/>'+
        '<pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="0"/></worksheet>');
    write(item,xml);
    const file='xl/workbook.xml';
    write(file,read(file)
      .replace('</definedNames>', '<definedName name="_xlnm.Print_Titles" localSheetId="0">&apos;'+tab+'&apos;!$1:$5</definedName></definedNames>')
      .replace('</workbook>','<calcPr calcId="191029" calcMode="autoNoTable" iterate="1" iterateCount="100" iterateDelta="0.001"/></workbook>'));
    return new Uint8Array(XLSX.CFB.write(zip,{fileType:'zip',compression:true}));
  }
  function download(XLSX,register){
    const bytes=create(XLSX,register);
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    const name=register.role==='vendor'?'양도':'양수';
    const day=register.rows[0].broadcastDate;
    const link=document.createElement('a');
    link.download=name+'신고_낙찰내역'+(dateSerial(day)?'_'+day:'')+'.xlsx';
    link.href=url;
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  return {create,download};
});
