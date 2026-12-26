// Comprobante térmico de la corrección. Usar únicamente los importes históricos.
const clean=value=>String(value??'').normalize('NFC').replace(/\s+/g,' ').trim()
  .replace(/[–—−]/g,'-').replace(/[“”]/g,'"').replace(/[‘’]/g,"'").replace(/[^\x20-\x7e\xa0-\xff]/gu,'?');
const clock=new Intl.DateTimeFormat('es-UY',{
  timeZone:'America/Montevideo',day:'2-digit',month:'2-digit',year:'numeric',
  hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
});
function format(value,quantity=false){
  const parts=/^(\d+)(?:\.(\d{1,4}))?$/.exec(String(value));
  if(!parts)throw Error('Importe o cantidad inválidos en el comprobante.');
  const whole=parts[1].replace(/\B(?=(\d{3})+(?!\d))/g,'.');
  const tail=(parts[2]||'').replace(/0+$/,'').padEnd(quantity?0:2,'0');
  return tail?whole+','+tail:whole;
}

export function refundPDF(w,op){
  const r=op.refund;
  const origin=w.operations?.find(o=>o.id===r.originalId);
  const scope=!r.full?'PARCIAL':origin&&format(origin.total)!==format(r.amount)?'DEL SALDO':'TOTAL';
  const title=(r.kind==='VOID'?'ANULACIÓN':'DEVOLUCIÓN')+' '+scope;
  const when=Object.fromEntries(clock.formatToParts(new Date(op.at)).map(v=>[v.type,v.value]));
  const date=when.day+'/'+when.month+'/'+when.year+' · '+when.hour+':'+when.minute+':'+when.second;
  const pdf=new window.jspdf.jsPDF({unit:'mm',format:[80,190],orientation:'portrait',compress:true});
  pdf.setProperties({title:'Tuki · '+title+' · '+op.id,creator:'Tuki'});
  const ink='#12241D',green='#08643D',grey='#42534D',left=5,right=75;
  function font(size,bold){
    pdf.setFont('helvetica',bold?'bold':'normal');
    pdf.setFontSize(size);
  }
  function print(value,x,y,size,color=ink,bold=false,align='left',limit=70){
    const text=clean(value);
    font(size,bold);
    pdf.setFontSize(size*Math.min(1,limit/pdf.getTextWidth(text)));
    pdf.setTextColor(color);
    pdf.text(text,x,y,{align});
  }
  function wrap(text,limit,size,bold=false){
    font(size,bold);
    return pdf.splitTextToSize(clean(text),limit);
  }
  function rule(y){
    pdf.setDrawColor('#AAC0B5');
    pdf.setLineWidth(.2);
    pdf.line(left,y,right,y);
  }
  function header(){
    pdf.setFillColor('#08783D');
    pdf.roundedRect(left,5,10,10,2.4,2.4,'F');
    pdf.setFillColor('#FFFFFF');
    pdf.lines([[5.6,0],[-.45,1.45],[-1.9,0],[-1.2,4.15],[-1.8,0],[1.2,-4.15],[-1.9,0]],7.75,7.2,[1,1],'F',true);
    print('Tuki',17,12.8,20,ink,true);
    print(title,right,8.6,9,green,true,'right',40);
    print(date,right,13.5,8.3,grey,false,'right',40);
    rule(18);
    print('Comprobante',left,23.5,8,grey);
    print(op.id,right,23.5,7.7,ink,false,'right',50);
    print('Venta original',left,28.5,8,grey);
    print(r.saleId,right,28.5,7.7,ink,false,'right',50);
  }

  // Planificar la altura antes de generar cada hoja. El importe, el destino
  // y la cantidad de un mismo artículo siempre se imprimen juntos.
  const pages=[];
  function next(){
    const page={height:32,blocks:[]};
    pages.push(page);
    return page;
  }
  let page=next();
  function block(height,draw,reserve=0){
    if(page.blocks.length&&page.height+height+reserve+12>190)page=next();
    page.blocks.push({y:page.height,draw});
    page.height+=height;
  }
  for(const line of wrap(w.event.name,69,11,true)){
    block(5,(y)=>print(line,left,y+4,11,ink,true));
  }
  const account=w.accounts?.find(a=>a.id===r.accountId)?.name;
  for(const [label,value] of [['Atendió',op.operator],['Caja',account],['Turno','#'+r.shiftId.slice(-8).toUpperCase()],['Motivo',r.reason]]){
    if(!value)continue;
    wrap(value,52,8.6).forEach((line,i)=>block(4.2,y=>{
      if(!i)print(label,left,y+3.6,8.3,grey);
      print(line,22,y+3.6,8.6);
    }));
  }

  r.items.forEach((item,i)=>{
    const amount=format(item.amount);
    const price=format(item.quantity,true)+' × '+format(item.price);
    const destination=item.restock?'Vuelve al stock':'Sin reposición';
    font(9.4,true);
    const priceWidth=Math.min(36,Math.max(15,pdf.getTextWidth(amount)+1));
    const nameWidth=68-priceWidth;
    const lines=wrap(item.name,nameWidth-1,9.4,true);
    const first=i===0;
    const heading=first?10:0;
    const height=heading+lines.length*4.2+8;
    block(height,y=>{
      if(first){
        pdf.setFillColor('#ECF2EE');
        pdf.roundedRect(left,y+3,70,7,1,1,'F');
        print('PRODUCTO',left+2,y+7.6,7.7,green,true);
        print('IMPORTE (UYU)',right-2,y+7.6,7.7,green,true,'right');
      }else rule(y);
      y+=heading+4.8;
      lines.forEach((line,j)=>print(line,left,y+4.2*j,9.4,ink,true,'left',nameWidth));
      print(amount,right,y,9.4,ink,true,'right',priceWidth);
      y+=lines.length*4.2;
      print(price,left,y,8.4,grey,false,'left',44);
      print(destination,right,y,8.4,item.restock?green:ink,true,'right',25);
    },i===r.items.length-1?18:0);
  });
  block(18,y=>{
    pdf.setFillColor('#E4F5EB');
    pdf.roundedRect(left,y+1,70,15,2,2,'F');
    print('REINTEGRO',left+3,y+7.5,8.5,green,true);
    print('En efectivo',left+3,y+11.8,8.3,ink);
    print('UYU '+format(r.amount),right-3,y+10.4,14,green,true,'right',43);
  });
  pages.forEach((part,i)=>{
    const height=Math.max(85,part.height+12);
    pdf.addPage([80,height],'portrait');
    if(!i)pdf.deletePage(1);
    header();
    part.blocks.forEach(({draw,y})=>draw(y));
    rule(height-10);
    print('Demostrativo · Sin valor fiscal',left,height-5,8,grey);
    print((i+1)+' / '+pages.length,right,height-5,8,grey,false,'right');
  });
  return pdf;
}
