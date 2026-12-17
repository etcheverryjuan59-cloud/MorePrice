// Escenario opcional de prueba. No utiliza la API ni guarda ventas en una cuenta.
(() => {
  'use strict';
  if (new URL(location.href).searchParams.get('bebidas') !== '1') return;
  const catalog = globalThis.TukiBebidas;
  const art = globalThis.tukiDrinkArt;
  if (!catalog?.products?.length || !art) {
    $('loginError').textContent = 'No se pudo cargar el catálogo de bebidas. Volvé a intentar.';
    $('loginError').classList.remove('hidden');
    return;
  }
  document.body.classList.add('drink-demo');
  companyConfig.ivaIncluido = true;
  const { customers } = catalog;
  const normalize = value => String(value || '').toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[-\s]+/g, ' ').trim();
  const matches = (query, ...values) => normalize(values.join(' ')).includes(normalize(query));
  const amount = n => 'UYU ' + Number(n).toLocaleString('es-UY', {maximumFractionDigits:2});
  const compact = url => url ? `<img class="drink-mini" loading="lazy" src="${escapeText(url)}" alt="">` : '';
  const fieldOptions = (field, rows) => rows.forEach(([id, label]) => field.add(new Option(label, id)));
  const vendorById = new Map(catalog.suppliers.map((row, index) => [row.id, {
    id:index+1, name:row.name, address:row.city, contact:row.email, representative:row.contact,
    desc:row.days, catalog:[]
  }]));
  proveedores = [...vendorById.values()];
  products = catalog.products.map((p, index) => {
    const supplier = vendorById.get(p.supplierId);
    const thumb = art({...p, compact:true}), hero = art(p);
    supplier.catalog.push({sku:p.sku, name:p.name, category:p.category, price:p.cost, salePrice:p.price, hero, thumb});
    return {...p, id:index+1, thumb, hero, desc:supplier.name};
  });
  const productBySku = new Map(products.map(p=>[p.sku,p]));
  const categories = [...new Set(products.map(p=>p.category))];
  for (const id of ['posCategory','prodCategory']) {
    $(id).replaceChildren();
    if (id==='posCategory') $(id).add(new Option('Todas las bebidas', ''));
    fieldOptions($(id), categories.map(c=>[c,c]));
  }
  // Reconstruir las compras iniciales a partir del stock de prueba y los artículos vendidos.
  // Las compras por transferencia no generan salidas de efectivo.
  const received = new Map(products.map(p=>[p.sku,p.stock]));
  ventas = [];
  const now = new Date();
  const sellable = products.filter(p=>p.stock>0);
  for (const daysAgo of [7, 2, 1, 0]) {
    const day = stamp(new Date(now - daysAgo * 86400000)).slice(0,10);
    const lastHour = daysAgo ? 23 : Number(stamp(now).slice(11,13));
    for (let hour=0;hour<=lastHour;hour+=2){
      const index = ventas.length;
      const product = sellable[(index*7+daysAgo)%sellable.length];
      const qty = 1+index%3;
      const items = [{name:product.name, sku:product.sku, price:product.price, qty}];
      const client = customers[index%customers.length];
      ventas.unshift({
        id:'V-'+String(index+1).padStart(3,'0'), date:day+' '+String(hour).padStart(2,'0')+':00',
        items, customer:client.name, customerId:client.id, method:'efectivo', rate:IVA, ...cartAmounts(items)
      });
      received.set(product.sku, received.get(product.sku)+qty);
    }
  }
  compras = proveedores.map((provider,index)=>{
    const rows=provider.catalog.filter(item=>received.get(item.sku)>0);
    return {
      id:'C-'+String(index+1).padStart(3,'0'), date:stamp(new Date(now-8*86400000)),
      proveedor:provider.name, tipo:'inventario', pago:'transferencia',items:rows.length,
      total:Number(rows.reduce((sum,row)=>sum+row.price*received.get(row.sku),0).toFixed(2))
    };
  }).filter(c=>c.items);
  Object.assign(nextIds,{product:products.length+1,prov:proveedores.length+1,venta:ventas.length+1,compra:proveedores.length+1});
  const cashMovements = cashRows;
  cashRows=()=>cashMovements().filter(row=>row.kind==='Egreso'||row.method==='efectivo');
  const refreshAll=refresh;
  refresh=()=>{
    refreshAll();
    const today=ventas.filter(v=>v.method==='efectivo' && v.date.startsWith(stamp().slice(0,10)));
    const income=total(today);
    stats('caja',['Efectivo en caja','Ingresos de hoy','Tickets de hoy','Ticket promedio'],
      [money(total(cashRows())),money(income),today.length,money(today.length?income/today.length:0)]);
  };
  $('paymentMethod').querySelector('[value="consignacion"]').remove();

  // Los números de cliente del archivo son externos. Los controles usan un índice local.
  document.querySelector('[data-section="proveedores"]').insertAdjacentHTML('afterend',
    `<a class="sidebar-item flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-medium" data-section="clientes"
        data-click="showSection('clientes')" href="#"><i class="fas fa-address-book w-5 text-center"></i> Clientes</a>`);
  $('section-proveedores').insertAdjacentHTML('afterend',`
    <section id="section-clientes" class="section hidden">
      <div class="banner"><h1>Clientes</h1></div>
      <div class="drink-tools">
        <input id="drinkCustomerSearch" type="search" placeholder="Buscar nombre, ciudad o correo" aria-label="Buscar clientes">
        <select id="drinkCustomerFilter" aria-label="Tipo de cliente"><option value="">Todos los tipos</option></select>
        <button class="action" id="drinkCustomerExport" type="button">Exportar Excel</button>
      </div>
      <p class="drink-caption" id="drinkCustomerCount" role="status"></p>
      <div class="drink-contacts" id="drinkCustomers"></div>
    </section>`);
  $('section-dashboard').querySelector('.banner').insertAdjacentHTML('afterend',`
    <div class="drink-intro glass"><div><b>Bar de prueba · ${products.length} bebidas</b>
      <p>${proveedores.length} proveedores y ${customers.length} clientes ficticios. Importes simulados en UYU.
      Las operaciones de esta demo se reinician al recargar.</p></div>
      <button class="btn-primary" data-click="showSection('pos')">Abrir punto de venta</button></div>`);
  $('section-inventory').querySelector('.banner').insertAdjacentHTML('afterend',`
    <div class="drink-intro glass">
      <div><b>Reposición de prueba</b>
        <p>Descargá los Excel o probá la carga de stock. La caja queda igual.</p>
        <div class="drink-files">
          <a href="assets/Catalogo-Bebidas.xlsx" download>Catálogo completo</a>
          <a href="assets/Reposicion-Bebidas.xlsx" download>Planilla de stock</a>
        </div>
      </div>
      <button type="button" class="btn-primary" id="drink-receive">Simular importación</button>
    </div>`);
  const receive=$('drink-receive');
  // Solo se procesa la planilla incluida en esta demo, nunca archivos arbitrarios.
  if (location.protocol==='file:') receive.remove();
  let applied=false;
  receive.onclick=async()=>{
    if(applied||receive.disabled)return;
    receive.disabled=true;
    try {
      const response=await fetch('assets/Reposicion-Bebidas.xlsx');
      if(!response.ok)throw Error('Planilla no disponible');
      const book=XLSX.read(new Uint8Array(await response.arrayBuffer()),{type:'array'});
      const seen=new Set();
      const lines=XLSX.utils.sheet_to_json(book.Sheets.Stock).map(({Codigo,Cantidad})=>{
        const product=inventoryBySku(Codigo);
        if(!product||seen.has(product)||!Number.isSafeInteger(Cantidad)||Cantidad<1)throw Error('Fila inválida');
        seen.add(product);
        return {product,qty:Cantidad,before:product.stock};
      });
      if(!lines.length)throw Error('Planilla vacía');
      const count=lines.reduce((n,line)=>n+line.qty,0);
      if($('detail').open || $('section-inventory').classList.contains('hidden'))return;
      $('detailBody').innerHTML=`
        <h3>Revisá la reposición</h3>
        <p>${lines.length} productos · +${count} unidades</p>
        <div class="drink-catalog">${lines.map(({product,qty,before})=>`
          <div>${compact(product.thumb)}<div><strong>${escapeText(product.name)}</strong>
          <p>${before} → ${before+qty} unidades (+${qty})</p></div></div>`).join('')}</div>
        <p>Solo cambia el stock de esta demo hasta que recargues la página.</p>
        <button class="btn-primary" id="drink-apply">Confirmar reposición</button>`;
      $('drink-apply').onclick=()=>{
        if(applied)return;
        closeDetail();
        if(lines.some(({product,before})=>inventoryBySku(product.sku)!==product||product.stock!==before)){
          return showToast('Cambió el stock. Volvé a revisar la planilla.', 'error');
        }
        applied=true;
        receive.disabled=true;
        receive.textContent='Reposición aplicada';
        for (const {product,qty} of lines) product.stock+=qty;
        renderInventory();
        renderPOSProducts();
        refresh();
        showToast('Se sumaron '+count+' unidades a la demo.');
      };
      $('detail').showModal();
    }catch{
      showToast('No se pudo leer la planilla de prueba. Revisá la conexión e intentá otra vez.', 'error');
    }finally{
      receive.disabled=applied;
    }
  };
  $('cartItems').insertAdjacentHTML('beforebegin',`
    <label class="drink-customer">Cliente
      <select id="demoCustomer"><option value="">Consumidor final</option></select>
    </label>`);
  fieldOptions($('demoCustomer'),customers.map(c=>[c.id,c.name]));
  fieldOptions($('drinkCustomerFilter'),[...new Set(customers.map(c=>c.type))].map(type=>[type,type]));
  const selectedCustomers = () => customers.filter(c=>
    (!$('drinkCustomerFilter').value||$('drinkCustomerFilter').value===c.type) &&
    matches($('drinkCustomerSearch').value,c.id,c.name,c.email,c.city));
  function renderCustomers(){
    const rows=selectedCustomers();
    $('drinkCustomerCount').textContent=rows.length+' de '+customers.length+' clientes de prueba';
    $('drinkCustomerExport').disabled=!rows.length;
    $('drinkCustomers').innerHTML=rows.map(c=>{
      const history=ventas.filter(v=>v.customerId===c.id);
      const index=customers.indexOf(c);
      return `<article class="glass drink-contact">
        <div><span class="tag">${escapeText(c.type)}</span><h3>${escapeText(c.name)}</h3>
        <p>${escapeText(c.city)} · ${escapeText(c.id)}</p><p>${escapeText(c.email)}</p></div>
        <strong>${amount(total(history))} · ${history.length} ${history.length===1?'compra':'compras'}</strong>
        <div class="actions"><button class="action" data-history="${index}" ${history.length?'':'disabled'}>Ver ventas</button>
        <button class="btn-primary" data-sell="${index}">Vender</button></div>
      </article>`;
    }).join('')||'<p>Sin clientes para esta búsqueda.</p>';
  }
  $('drinkCustomerSearch').addEventListener('input', renderCustomers);
  $('drinkCustomerFilter').addEventListener('change', renderCustomers);
  $('drinkCustomerExport').addEventListener('click',()=>reportRows('Clientes',selectedCustomers().map(c=>({
    Código:c.id,Nombre:c.name,Tipo:c.type,Ciudad:c.city,Correo:c.email,
    'Total vendido (UYU)':total(ventas.filter(v=>v.customerId===c.id))
  }))));
  $('drinkCustomers').addEventListener('click',event=>{
    const sell=event.target.closest('[data-sell]'), history=event.target.closest('[data-history]');
    if(sell){
      $('demoCustomer').value=customers[Number(sell.dataset.sell)].id;
      showSection('pos');
      updateCustomerHint();
    } else if(history){
      $('ventasSearch').value=customers[Number(history.dataset.history)].name;
      renderVentas();showSection('ventas');
    }
  });
  const baseGlobalSearch=handleGlobalSearch;
  handleGlobalSearch=function(query){
    baseGlobalSearch(query);
    if(query.trim().length<2)return;
    const results=customers.filter(c=>matches(query,c.id,c.name,c.city,c.email)).slice(0,3);
    if(!results.length)return;
    if(!$('searchResults').querySelector('[data-click]'))$('searchResults').replaceChildren();
    $('searchResults').insertAdjacentHTML('beforeend',results.map(c=>
      `<button type="button" class="drink-find" data-find="${customers.indexOf(c)}">${escapeText(c.name)} · Cliente</button>`).join(''));
  };
  $('searchResults').addEventListener('click',event=>{
    const button=event.target.closest('[data-find]');
    if(!button)return;
    $('drinkCustomerSearch').value=customers[Number(button.dataset.find)].name;
    $('drinkCustomerFilter').value='';
    showSection('clientes');$('searchResults').classList.add('hidden');
  });

  // Las fichas del proveedor muestran el costo unitario de compra y el precio al público.
  renderProveedores=function(){
    const rows=proveedores.filter(p=>matches($('provSearch').value,p.name,p.contact,p.address,p.representative,
      ...p.catalog.map(item=>item.name)) && (!$('supplierFilter').value || Boolean(p.catalog.length)===($('supplierFilter').value==='catalog')));
    const grid=$('proveedoresGrid');
    grid.className='drink-contacts';
    grid.innerHTML=rows.map(p=>`
      <article class="glass drink-contact">
        <div><div class="drink-samples">${p.catalog.slice(0,4).map(item=>compact(item.thumb)).join('')}</div>
        <h3>${escapeText(p.name)}</h3><p>${[p.representative,p.address].filter(Boolean).map(escapeText).join(' · ')}</p>
        <p>${escapeText(p.contact)}</p><p>${escapeText(p.desc)}</p></div>
        <strong>${p.catalog.length} productos</strong>
        <div class="actions">
          <button class="action" data-catalog="${p.id}" ${p.catalog.length?'':'disabled'}>Catálogo</button>
          ${btn('Editar','editProveedor('+p.id+')')}
          <button class="btn-primary" data-click="buyFrom(${p.id})" ${p.catalog.length?'':'disabled'}>Comprar</button>
        </div>
      </article>`).join('')||'<p>Sin proveedores para esta búsqueda.</p>';
  };
  $('provSearch').placeholder='Buscar proveedor o bebida';
  $('proveedoresGrid').addEventListener('click',event=>{
    const button=event.target.closest('[data-catalog]');
    if(!button)return;
    const provider=proveedores.find(p=>p.id===Number(button.dataset.catalog));
    const missing=provider.catalog.filter(item=>!inventoryBySku(item.sku));
    $('detailBody').innerHTML=`
      <h3>${escapeText(provider.name)}</h3>
      <p>${provider.catalog.length} productos · ${missing.length} por importar</p>
      <div class="drink-catalog">${provider.catalog.map(item=>{
        const product=inventoryBySku(item.sku);
        return `<div>${compact(item.thumb)}<div><strong>${escapeText(item.name)}</strong>
          <p>${escapeText(item.sku)} · ${product?product.stock+' en stock':'Sin importar'}</p>
          <p>Compra ${amount(item.price)} · Venta ${amount(product?.price??item.salePrice??Math.round(item.price*1.8))}</p>
          </div></div>`;
      }).join('')}</div>
      <div class="actions"><button class="action" id="drinkImport" ${missing.length?'':'disabled'}>Importar faltantes</button>
      <button class="btn-primary" id="drinkPurchase">Comprar</button></div>`;
    $('drinkImport').onclick=()=>{closeDetail();importToInventory(provider.id)};
    $('drinkPurchase').onclick=()=>{closeDetail();buyFrom(provider.id)};
    $('detail').showModal();
  });

  // Búsqueda y selección por unidad en el catálogo.
  $('posSearch').placeholder='Buscar bebida o código';
  $('posSearch').parentElement.classList.add('drink-tools');
  $('posProductsGrid').insertAdjacentHTML('beforebegin',
    '<div class="drink-caption"><span id="drinkMatches"></span><span id="drinkCustomerHint"></span></div>');
  function updateCustomerHint(){
    $('drinkCustomerHint').textContent=$('demoCustomer').value?$('demoCustomer').selectedOptions[0].textContent:'';
  }
  $('demoCustomer').onchange=updateCustomerHint;
  function updateQuantities(){
    const units=new Map(cart.map(item=>[item.id,item.qty]));
    for(const row of $('posProductsGrid').querySelectorAll('[data-count]')){
      const n=units.get(Number(row.dataset.count))||0;
      row.querySelector('output').textContent=n;
      row.querySelector('[data-less]').disabled=n===0;
      row.querySelector('[data-more]').disabled=n>=Number(row.dataset.stock);
      row.classList.toggle('drink-added',n>0);
    }
  }
  renderPOSProducts=function(filter=$('posSearch').value){
    const cat=$('posCategory').value;
    const rows=products.filter(p=>p.stock>0 && (!cat||cat===p.category) && matches(filter,p.name,p.sku,p.brand,p.variant));
    $('drinkMatches').textContent=rows.length+' disponibles · IVA incluido';
    $('posProductsGrid').innerHTML=rows.map(p=>`
      <article class="product-card glass" data-count="${p.id}" data-stock="${p.stock}">
        <button type="button" class="drink-card" data-click="addToCart(${p.id})">
          ${p.image||p.hero?`<img loading="lazy" alt="" src="${escapeText(p.image||p.hero)}">`:''}
          <span>${escapeText(p.name)}</span>
          <small>${escapeText(p.sku)} · ${p.stock} ud.</small>
          <b>${amount(p.price)}</b>
        </button>
        <div class="drink-stepper">
          <button aria-label="Quitar una unidad de ${escapeText(p.name)}" data-less data-click="changeQty(${p.id},-1)">−</button>
          <output>0</output>
          <button aria-label="Agregar una unidad de ${escapeText(p.name)}" data-more data-click="addToCart(${p.id})">+</button>
        </div>
      </article>`).join('')||'<p>No hay bebidas para esta búsqueda.</p>';
    updateQuantities();
  };
  const show=showSection,cartView=renderCart,reset=clearCart,complete=finalizeSale;
  showSection=name=>{
    show(name);
    if(name==='clientes')renderCustomers();
    if(name==='proveedores')renderProveedores();
  };
  renderCart=()=>{cartView();updateQuantities()};
  clearCart=()=>{reset();$('demoCustomer').value='';updateCustomerHint()};
  // El mismo pedido se traslada al panel inferior en vertical, conservando el catálogo.
  const order=$('cartItems').parentElement, parent=order.parentElement;
  order.classList.add('drink-order');
  const sheet=document.createElement('dialog');
  sheet.id='drinkSheet';
  sheet.setAttribute('aria-label','Pedido actual');
  sheet.innerHTML='<button type="button" class="action">Cerrar</button>';
  document.body.append(sheet);
  sheet.querySelector('button').onclick=()=>sheet.close();
  let scroll=0;
  sheet.addEventListener('close',()=>{parent.append(order);window.scrollTo(0,scroll)});
  compactChart.addEventListener('change',()=>{if(sheet.open&&!compactChart.matches)sheet.close()});
  viewOrder=()=>{
    if(!compactChart.matches){order.scrollIntoView();return;}
    scroll=window.scrollY;
    sheet.append(order);sheet.showModal();
    sheet.scrollTop=0;
  };
  finalizeSale=()=>{
    const count=ventas.length;
    complete();
    if(count===ventas.length)return;
    if(sheet.open)sheet.close();
    const sale=ventas[0];
    preview(sale.id);
    $('detailBody').insertAdjacentHTML('beforeend',`
      <button type="button" class="btn-primary" data-click="downloadInvoicePDF('${sale.id}')">Descargar ticket PDF</button>`);
  };
  renderCart();
})();
