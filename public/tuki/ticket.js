// Los importes son los de la venta confirmada. No reconstruir el IVA con las tasas actuales.
function downloadTukiTicket(sale) {
  const {jsPDF} = window.jspdf;
  const pdf = new jsPDF({unit:'mm',format:[80,190],orientation:'portrait',compress:true});
  const ink='#12241D', green='#08643D', grey='#42534D', line='#A5B8AF';
  const left=5, right=75;
  const number=new Intl.NumberFormat('es-UY',{minimumFractionDigits:2,maximumFractionDigits:4});
  const amount=value=>number.format(value);
  const clean=value=>String(value??'').replace(/\s+/g,' ').trim();
  const methods={efectivo:'Efectivo',cash:'Efectivo',debito:'Débito',debit:'Débito',credito:'Crédito',
    credit:'Crédito',transferencia:'Transferencia',transfer:'Transferencia',mercadopago:'Mercado Pago',qr:'QR'};
  const method=clean(sale.method).split(',').map(s=>methods[s.trim().toLowerCase()]||s.trim()).join(', ');
  const date=clean(sale.date).replace(/^(\d{4})-(\d\d)-(\d\d) /,'$3/$2/$1 · ').replace(', ',' · ');
  const name=clean(sale.name);
  const reference=clean(sale.id);
  pdf.setProperties({title:'Tuki · Ticket de venta '+reference,creator:'Tuki'});

  function font(size,bold=false) {
    pdf.setFont('helvetica',bold?'bold':'normal');
    pdf.setFontSize(size);
  }
  function width(value,size,bold=false) {
    font(size,bold);
    return pdf.getTextWidth(value);
  }
  function wrap(value,limit,size,bold=false) {
    font(size,bold);
    // Conservar cada medida junto a su unidad, incluso al pasar de línea.
    const text=clean(value);
    if(pdf.getTextWidth(text)<=limit)return [text];
    return pdf.splitTextToSize(text.replace(/(\d) (ml|cl|l|kg|g)\b/gi,'$1\u00a0$2'),limit);
  }
  function print(value,x,y,size,color=ink,bold=false,align='left',maxWidth) {
    font(size,bold);
    if(maxWidth)pdf.setFontSize(size*Math.min(1,maxWidth/pdf.getTextWidth(value)));
    pdf.setTextColor(color);
    pdf.text(value,x,y,{align});
  }
  function rule(y,dashed=false) {
    pdf.setDrawColor(line);
    pdf.setLineWidth(.21);
    if(dashed)pdf.setLineDashPattern([.75,.75],0);
    pdf.line(left,y,right,y);
    if(dashed)pdf.setLineDashPattern([],0);
  }
  function brand() {
    pdf.setFillColor('#08783D');
    pdf.roundedRect(left,5,10,10,2.4,2.4,'F');
    pdf.setFillColor('#FFFFFF');
    pdf.lines([[5.6,0],[-.45,1.45],[-1.9,0],[-1.2,4.15],[-1.8,0],[1.2,-4.15],[-1.9,0]],7.75,7.2,[1,1],'F',true);
    print('Tuki',17,12.8,20,ink,true);
    print('TICKET DE VENTA',right,8.6,8.2,green,true,'right');
    print(date,right,13.4,8.2,grey,false,'right',39);
  }

  const venue=name && name.toLowerCase()!=='tuki'?wrap(name,69,12,true):[];
  const parties=[['Cliente',sale.customer],['Atendió',sale.operator]]
    .filter(([,v])=>typeof v==='string'&&clean(v))
    .map(([label,v])=>({label,lines:wrap(v,51,9)}));
  const ref=wrap('N.º '+reference,69,8.3);
  const infoHeight=venue.length*5.1 + ref.length*4 + parties.reduce((sum,p)=>sum+p.lines.length*4.2,0);
  const isTaxed=sale.subtotal!=null&&sale.iva!=null;
  const payments=method?wrap(method,43,9,true):[];
  const totalsHeight=(isTaxed?14:3)+18+payments.length*4.4+10;
  const footerHeight=12;
  const qtyWidth=Math.min(17,Math.max(10,...sale.items.map(i=>width(clean(i.qty),9,true)+2)));
  const nameX=left+qtyWidth;
  const rows=sale.items.map(item=>{
    const sum=amount(item.amount);
    const sumWidth=Math.min(30,Math.max(14,width(sum,9.5,true)+2.5));
    const product=wrap(item.name,right-sumWidth-nameX,9.5,true);
    return {product,qty:clean(item.qty),unit:amount(item.price)+' c/u',sum,sumWidth,
      height:product.length*4.25+7.5};
  });
  // Dimensionar el rollo según el contenido. No separar los precios del nombre ni el total del último artículo.
  const pages=[];
  const nextPage=()=>{
    const page={rows:[],height:31+infoHeight};
    pages.push(page);
    return page;
  };
  let page=nextPage();
  rows.forEach((row,i)=>{
    const finalBlock=i===rows.length-1?totalsHeight:0;
    if(page.rows.length && page.height+row.height+finalBlock+footerHeight>190)page=nextPage();
    page.rows.push(row);
    page.height+=row.height;
  });
  page.height+=totalsHeight;

  function heading() {
    brand();
    rule(18.5);
    let y=24.2;
    for(const text of venue){print(text,left,y,12,ink,true);y+=5.1;}
    for(const text of ref){print(text,left,y,8.3,grey);y+=4;}
    for(const person of parties){
      print(person.label,left,y,8.6,grey);
      for(const text of person.lines){print(text,right,y,9,ink,false,'right');y+=4.2;}
    }
    pdf.setFillColor('#ECF2EE');
    pdf.roundedRect(left,y,70,6.8,1,1,'F');
    print('UD.',left+qtyWidth/2,y+4.4,7.2,green,true,'center');
    print('PRODUCTO',nameX,y+4.4,7.2,green,true);
    print('IMPORTE',right-1,y+4.4,7.2,green,true,'right');
    return y+6.8;
  }
  function totals(y) {
    rule(y);
    if(isTaxed) {
      const rate=Number(sale.rate);
      const label=clean(sale.rate)&&Number.isFinite(rate)?'IVA '+Math.round(rate<=1?rate*100:rate)+' %':'IVA registrado';
      print('Subtotal',left,y+5.3,9,grey);
      print(amount(sale.subtotal),right,y+5.3,9,ink,false,'right',40);
      print(label,left,y+10.2,9,grey);
      print(amount(sale.iva),right,y+10.2,9,ink,false,'right',40);
      y+=14;
    } else y+=3;
    pdf.setFillColor('#E4F5EB');
    pdf.roundedRect(left,y,70,14,2,2,'F');
    print('TOTAL',left+3,y+8.5,10,green,true);
    print(clean(sale.currency)+' '+amount(sale.total),right-3,y+9.1,15,green,true,'right',48);
    y+=18;
    if(payments.length) {
      print('Forma de pago',left,y+1.6,8.6,grey);
      for(const text of payments){print(text,right,y+1.6,9,ink,true,'right');y+=4.4;}
    }
    print('¡Gracias por tu compra!',40,y+6,10,green,true,'center');
  }
  pages.forEach((part,index)=>{
    const height=Math.max(85,part.height+footerHeight);
    pdf.addPage([80,height],'portrait');
    if(index===0)pdf.deletePage(1);
    let y=heading();
    for(const [i,row] of part.rows.entries()) {
      if(i)rule(y,true);
      print(row.qty,left+qtyWidth/2,y+4.7,9,ink,true,'center',qtyWidth-1.5);
      row.product.forEach((text,k)=>print(text,nameX,y+4.7+k*4.25,9.5,ink,true));
      print(row.sum,right,y+4.7,9.5,ink,true,'right',row.sumWidth-1);
      print(row.unit,nameX,y+4.7+row.product.length*4.25,8.4,grey,false,'left',right-nameX);
      y+=row.height;
    }
    if(index===pages.length-1)totals(y);
    rule(height-10,true);
    print('Demostrativo · Sin valor fiscal',left,height-5,8,grey);
    print((index+1)+' / '+pages.length,right,height-5,8,grey,true,'right');
  });
  pdf.save('Tuki_Ticket_'+sale.id+'.pdf');
}
