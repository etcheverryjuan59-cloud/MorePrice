// Los importes de la venta ya están confirmados. No recalcular el impuesto histórico.
function downloadTukiTicket(sale) {
  const {jsPDF} = window.jspdf;
  const pdf = new jsPDF({unit:'mm', format:[80,124], orientation:'portrait'});
  const green = '#087541';
  const ink = '#16281F';
  const muted = '#50675C';
  const amount = value => new Intl.NumberFormat('es-UY', {
    minimumFractionDigits:2, maximumFractionDigits:4
  }).format(Number(value));
  const print = (value,x,y,size=9,color=ink,bold=false,align='left') => {
    pdf.setFont('helvetica',bold?'bold':'normal');
    pdf.setFontSize(size);
    pdf.setTextColor(color);
    pdf.text(String(value),x,y,{align});
  };
  const rule = y => {
    pdf.setDrawColor('#C7D7CE');
    pdf.line(5,y,75,y);
  };
  function heading() {
    pdf.setFillColor(green);
    pdf.roundedRect(5,5,9,9,2,2,'F');
    print('T',9.5,11.6,15,'#FFFFFF',true,'center');
    print('Tuki',16,12,19,ink,true);
    print('TICKET DE VENTA',75,11,8,green,true,'right');
    print(sale.date,5,21,9,muted);
    print(sale.currency,75,21,9,muted,true,'right');
    print(sale.id,5,26,7,muted);
    rule(30);
    return 36;
  }
  let y = heading();
  function reserve(height) {
    if(y+height<=110)return;
    pdf.addPage([80,124],'portrait');
    y=heading();
  }
  function wrapped(text,size,bold) {
    pdf.setFont('helvetica',bold?'bold':'normal');
    pdf.setFontSize(size);
    for(const line of pdf.splitTextToSize(String(text),69)){
      reserve(6);
      print(line,5,y,size,ink,bold);
      y+=5;
    }
  }
  wrapped(sale.name,11,true);
  y+=3;
  for(const item of sale.items){
    reserve(15);
    wrapped(item.name,9,true);
    reserve(7);
    print(item.qty+' x '+amount(item.price),5,y,8,muted);
    print(amount(item.amount),75,y,10,ink,true,'right');
    y+=7;
  }
  reserve(40);
  rule(y-2);
  y+=4;
  if(sale.iva!=null && sale.subtotal!=null){
    print('Subtotal',5,y);
    print(amount(sale.subtotal),75,y,9,ink,false,'right');
    y+=5;
    print(sale.rate!=null?'IVA '+Math.round(sale.rate*100)+' %':'IVA registrado',5,y);
    print(amount(sale.iva),75,y,9,ink,false,'right');
    y+=5;
  }
  pdf.setFillColor('#E4F6EA');
  pdf.roundedRect(5,y,70,13,2,2,'F');
  print('TOTAL',8,y+8.5,10,green,true);
  const total=sale.currency+' '+amount(sale.total);
  print(total,72,y+8.5,Math.min(13,13*45/(pdf.getTextWidth(total)*1.3)),green,true,'right');
  y+=20;
  wrapped('Pago: '+sale.method,9,false);
  const pages=pdf.getNumberOfPages();
  for(let page=1;page<=pages;page++){
    pdf.setPage(page);
    rule(113);
    print('Demostrativo · Sin valor fiscal',5,119,8,muted);
    print(page+' / '+pages,75,119,8,muted,false,'right');
  }
  pdf.save('Tuki_Ticket_'+sale.id+'.pdf');
}
