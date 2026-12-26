// El informe es una instantánea del turno cerrado. Los totales vienen del
// servidor, sin recalcularlos con el saldo actual ni convertirlos a Number.
const clock=new Intl.DateTimeFormat('es-UY',{
  timeZone:'America/Montevideo',day:'2-digit',month:'2-digit',year:'numeric',
  hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
});
function localTime(instant){
  const p=Object.fromEntries(clock.formatToParts(new Date(instant)).map(v=>[v.type,v.value]));
  return [p.day+'/'+p.month+'/'+p.year,p.hour+':'+p.minute+':'+p.second];
}
function units(value){
  const m=/^([+-]?)(\d+)(?:\.(\d{1,4}))?$/.exec(String(value));
  if(!m)throw new Error('Importe de cierre inválido');
  return BigInt(m[2]+(m[3]||'').padEnd(4,'0'))*(m[1]==='-'?-1n:1n);
}
function amount(n,signed=false){
  const digits=(n<0n?-n:n).toString().padStart(5,'0');
  const whole=digits.slice(0,-4).replace(/\B(?=(\d{3})+(?!\d))/g,'.');
  const fraction=digits.slice(-4).replace(/0+$/,'').padEnd(2,'0');
  return (n<0n?'-':signed&&n>0n?'+':'')+whole+','+fraction;
}
// Helvetica de jsPDF utiliza el repertorio occidental.
const clean=value=>String(value??'').normalize('NFC').replace(/\s+/g,' ').trim()
  .replace(/[–—−]/g,'-').replace(/[“”]/g,'"').replace(/[‘’]/g,"'").replace(/[^\x20-\x7e\xa0-\xff]/gu,'?');

export function shiftPDF(report){
  const pdf=new window.jspdf.jsPDF({unit:'mm',format:'a4',orientation:'portrait',compress:true});
  const ink='#122B21',green='#08623E',grey='#4D6359',red='#913B27',line='#CDDBD3',tint='#EAF4EE';
  const left=16,right=194,bottom=258;
  const ref='Turno '+clean(report.shiftId),currency=clean(report.currency);
  const movements=report.movements;
  pdf.setProperties({title:'Tuki · Cierre de caja · '+ref,creator:'Tuki'});

  function font(size,bold){
    pdf.setFont('helvetica',bold?'bold':'normal');
    pdf.setFontSize(size);
  }
  function print(value,x,y,size,color=ink,bold=false,width=0,align='left'){
    const text=clean(value);
    if(!text)return;
    font(size,bold);
    if(width)pdf.setFontSize(size*Math.min(1,width/pdf.getTextWidth(text)));
    pdf.setTextColor(color);
    pdf.text(text,x,y,{align});
  }
  function wrap(value,width,size,bold=false){
    font(size,bold);
    return pdf.splitTextToSize(clean(value),width);
  }
  function rule(y,x1=left,x2=right){
    pdf.setDrawColor(line);
    pdf.setLineWidth(.23);
    pdf.line(x1,y,x2,y);
  }
  function panel(x,y,w,h,color=tint){
    pdf.setFillColor(color);
    pdf.roundedRect(x,y,w,h,1.8,1.8,'F');
  }

  const venue=wrap(report.event,104,12,true),account=wrap(report.account,68,10,true);
  let y;
  function header(next=false){
    if(next)pdf.addPage();
    panel(left,12,11,11,'#08783D');
    pdf.setFillColor('#FFFFFF');
    pdf.lines([[5.6,0],[-.45,1.45],[-1.9,0],[-1.2,4.15],[-1.8,0],[1.2,-4.15],[-1.9,0]],19,14.6,[1.07,1.07],'F',true);
    print('Tuki',30,20.4,21,ink,true);
    print('CIERRE DE CAJA',right,16,12,green,true,120,'right');
    print(ref,right,22,8.5,grey,false,120,'right');
    rule(27);
    venue.forEach((v,i)=>print(v,left,35+i*5.2,12,ink,true,104));
    account.forEach((v,i)=>print(v,right,35+i*5.2,10,grey,true,68,'right'));
    y=35+Math.max(venue.length,account.length)*5.2;
  }
  function reserve(height){
    if(y+height>bottom)header(true);
  }
  header();
  function who(label,at,operator,x){
    print(label,x,y+2,8,green,true);
    print(localTime(at).join(' · '),x+23,y+2,9.5,ink,false,60);
    const lines=wrap(operator,83,10,true);
    lines.forEach((v,i)=>print(v,x,y+8+i*4.5,10,ink,true,83));
    return lines.length;
  }
  const opened=who('APERTURA',report.openedAt,report.openedBy,left);
  const closed=who('CIERRE',report.closedAt,report.closedBy,110);
  y+=11+Math.max(opened,closed)*4.5;

  const activity=[
    ['Fondo de apertura',units(report.opening)],
    ['Ventas en efectivo',units(report.sales)],
    ...(report.refunds&&units(report.refunds)?[['Reintegros',-units(report.refunds)]]:[]),
    ['Otros ingresos',units(report.income)],
    ['Compras en efectivo',-units(report.purchases)],
    ['Pagos a proveedores',-units(report.supplierPayments)],
    ['Retiros',-units(report.withdrawals)],
    ['Otros movimientos',units(report.other)]
  ];
  const diff=units(report.difference),tone=diff<0n?red:green;
  print('Actividad del turno',left,y+6,11,ink,true);
  print(currency,100,y+6,9,grey,true,15,'right');
  activity.forEach(([label,n],i)=>{
    const top=y+9+i*(activity.length>7?6.5:7.4);
    rule(top,left,100);
    print(label,left,top+5.1,9.5,grey,false,40);
    print(amount(n,i>0),100,top+5.1,10,ink,true,42,'right');
  });
  panel(109,y,85,61);
  print('Arqueo de efectivo',115,y+8,11,green,true);
  print(currency,188,y+8,9,green,true,15,'right');
  for(const [label,value,dy] of [['Esperado',report.expected,20],['Contado',report.counted,31]]){
    print(label,115,y+dy,10);
    print(amount(units(value)),188,y+dy,12,ink,true,51,'right');
  }
  rule(y+37,115,188);
  print('Diferencia',115,y+47,10,tone,true);
  print(amount(diff,true),188,y+47,15,tone,true,51,'right');
  print(diff<0n?'Faltante':diff>0n?'Sobrante':'Caja cuadrada',115,y+55,9,tone,true);
  y+=66;

  const reason=clean(report.reason);
  if(reason){
    const lines=wrap(reason,138,9.5);
    for(let i=0;i<lines.length;){
      reserve(10);
      print(i?'Motivo (cont.)':'Motivo',left,y+4,9.5,grey,true);
      while(i<lines.length&&y+5<=bottom){
        print(lines[i++],55,y+4,9.5,ink,false,138);
        y+=4.7;
      }
    }
    y+=4;
  }

  const cash=Object.entries(report.denominations??{}).filter(([,count])=>count>0)
    .sort(([a],[b])=>Number(b)-Number(a));
  if(cash.length){
    const rows=Math.ceil(cash.length/2);
    reserve(23+rows*6.5);
    print('Billetes y monedas',left,y+5,11,ink,true);
    print('Importes en '+currency,right,y+5,8.5,grey,false,70,'right');
    for(const x of rows===cash.length?[left]:[left,109]){
      panel(x,y+8,85,7,'#F0F4F1');
      print('Valor',x+3,y+12.8,8,green,true);
      print('Cantidad',x+43,y+12.8,8,green,true,23,'right');
      print('Subtotal',x+82,y+12.8,8,green,true,35,'right');
    }
    cash.forEach(([value,count],i)=>{
      const x=i<rows?left:109,top=y+15+i%rows*6.5;
      print(amount(units(value)),x+3,top+4.7,9,ink,false,21);
      print(count,x+43,top+4.7,9,ink,false,17,'right');
      print(amount(units(value)*BigInt(count)),x+82,top+4.7,9,ink,true,36,'right');
      rule(top+6.5,x,x+85);
    });
    y+=20+rows*6.5;
  }

  function table(){
    print('Movimientos del turno · '+movements.length,left,y+5,11,ink,true);
    print('Hora de Uruguay · '+currency,right,y+5,8.5,grey,false,65,'right');
    panel(left,y+8,178,8);
    print('N.º',28,y+13.3,8,green,true,10,'right');
    print('Fecha y hora',32,y+13.3,8,green,true);
    print('Concepto y responsable',59,y+13.3,8,green,true);
    print('Importe',157,y+13.3,8,green,true,32,'right');
    print('Saldo',191,y+13.3,8,green,true,32,'right');
    y+=16;
  }
  if(!movements.length){
    reserve(10);
    print('Sin movimientos en el turno.',left,y+6,10,grey);
  }
  for(const [index,m] of movements.entries()){
    const [date,time]=localTime(m.at),delta=units(m.delta);
    const concept=wrap(m.reason||'Movimiento de caja',62,9,true);
    const lines=concept.concat(wrap(m.operator,62,8.5));
    // Mantener juntas las filas habituales. Las descripciones de más de una
    // página continúan sin volver a imprimir los importes.
    if(y+(index===0?16:0)+4+Math.max(2,lines.length)*4.3>bottom){
      header(true);
      table();
    }else if(index===0)table();
    for(let i=0;i<lines.length;){
      const first=i===0;
      const count=Math.min(lines.length-i,Math.floor((bottom-y-4)/4.3));
      print(m.sequence,28,y+5,8.5,grey,false,10,'right');
      if(first){
        print(date,32,y+5,8.5,ink,false,25);
        print(time,32,y+9.3,8.5,grey);
        print(amount(delta,true),157,y+5,9,delta<0n?red:green,true,32,'right');
        print(amount(units(m.balance)),191,y+5,9,ink,false,31,'right');
      }else print('Cont.',32,y+5,8.5,grey);
      for(let j=0;j<count;i++,j++){
        const main=i<concept.length;
        print(lines[i],59,y+5+j*4.3,main?9:8.5,main?ink:grey,main,62);
      }
      y+=4+Math.max(2,count)*4.3;
      rule(y);
      if(i<lines.length){header(true);table();}
    }
  }

  const pages=pdf.getNumberOfPages();
  for(let i=1;i<=pages;i++){
    pdf.setPage(i);
    if(i===pages){
      rule(272,left,95);
      rule(272,115,right);
      print('Firma de quien cierra la caja',left,277,8.5,grey);
      print('Firma de control',115,277,8.5,grey);
    }
    rule(282);
    print('Demostrativo · Sin valor fiscal',left,288,8.5,grey);
    print('Hora de Uruguay',105,288,8.5,grey,false,50,'center');
    print(i+' / '+pages,right,288,8.5,grey,true,25,'right');
  }
  return pdf;
}
