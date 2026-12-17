
    // ==================== DATA ====================
    const IVA = 0.22;
    let products = [
      { id: 1, sku: 'BEB-001', name: 'Coca-Cola 500ml', desc: 'Gaseosa clásica', category: 'bebidas', cost: 180, price: 350, stock: 120, image: '' },
      { id: 2, sku: 'BEB-002', name: 'Agua Mineral 500ml', desc: 'Agua sin gas', category: 'bebidas', cost: 80, price: 200, stock: 85, image: '' },
      { id: 3, sku: 'SNK-001', name: 'Papas Lays Clásicas', desc: 'Snack salado', category: 'snacks', cost: 220, price: 450, stock: 40, image: '' },
      { id: 4, sku: 'SNK-002', name: 'Chocolate KitKat', desc: 'Barra de chocolate', category: 'snacks', cost: 150, price: 320, stock: 0, image: '' },
      { id: 5, sku: 'MRC-001', name: 'Remera Evento', desc: 'Remera oficial del festival', category: 'merch', cost: 1200, price: 2500, stock: 25, image: '' },
      { id: 6, sku: 'MRC-002', name: 'Gorra Tuki', desc: 'Gorra bordada', category: 'merch', cost: 800, price: 1800, stock: 15, image: '' },
      { id: 7, sku: 'BEB-003', name: 'Cerveza Quilmes 473ml', desc: 'Cerveza nacional', category: 'bebidas', cost: 280, price: 550, stock: 60, image: '' },
      { id: 8, sku: 'SNK-003', name: 'Maní Salado 100g', desc: 'Maní tostado', category: 'snacks', cost: 100, price: 250, stock: 8, image: '' },
    ];
    
    let users = [
      { id: 1, name: 'Admin Principal', email: 'admin@tuki.example', role: 'admin', address: 'CABA', company: 'Tuki', photo: '' },
      { id: 2, name: 'María González', email: 'maria@tuki.example', role: 'cajero', address: 'Palermo', company: 'Tuki', photo: '' },
      { id: 3, name: 'Carlos López', email: 'carlos@tuki.example', role: 'supervisor', address: 'Belgrano', company: 'Tuki', photo: '' },
    ];
    
    let proveedores = [
      { id: 1, name: 'Coca-Cola FEMSA', address: 'Parque Industrial Pilar', desc: 'Distribuidor oficial de bebidas Coca-Cola', contact: 'ventas@cocacola.com', catalog: [
        { sku: 'CC-500', name: 'Coca-Cola 500ml', price: 180 },
        { sku: 'CC-15L', name: 'Coca-Cola 1.5L', price: 320 },
        { sku: 'SP-500', name: 'Sprite 500ml', price: 170 },
      ]},
      { id: 2, name: 'PepsiCo Argentina', address: 'Av. del Libertador 7200', desc: 'Snacks y bebidas Pepsi', contact: 'comercial@pepsico.com.ar', catalog: [
        { sku: 'LAYS-C', name: 'Lays Clásicas 150g', price: 220 },
        { sku: 'DOR-N', name: 'Doritos Nacho 150g', price: 240 },
      ]},
    ];
    
    let ventas = [
      { id: 'V-001', date: '2025-12-09 14:32', items: [{name:'Coca-Cola 500ml', qty:2, price:350}, {name:'Papas Lays', qty:1, price:450}], method: 'efectivo', total: 1150 },
      { id: 'V-002', date: '2025-12-09 15:10', items: [{name:'Remera Evento', qty:1, price:2500}], method: 'mercadopago', total: 2500 },
      { id: 'V-003', date: '2025-12-09 16:45', items: [{name:'Cerveza Quilmes', qty:3, price:550}, {name:'Maní Salado', qty:2, price:250}], method: 'debito', total: 2150 },
    ];
    
    let compras = [
      { id: 'C-001', date: '2025-12-08', proveedor: 'Coca-Cola FEMSA', tipo: 'inventario', pago: 'credito', total: 18500, items: 3 },
      { id: 'C-002', date: '2025-12-07', proveedor: 'PepsiCo Argentina', tipo: 'surtido', pago: 'efectivo', total: 9200, items: 2 },
      { id: 'C-003', date: '2025-12-05', proveedor: 'Sponsor Evento', tipo: 'sponsor', pago: 'sin_pago', total: 0, items: 5 },
    ];
    
    let cart = [];
    let nextIds = { product: 9, user: 4, prov: 3, venta: 4, compra: 4 };
    let companyConfig = {
      name: 'Tuki',
      title: 'Sistema de Gestión de Eventos & POS',
      address: '',
      cuit: '',
      contact: '',
      logo: ''
    };

    // ==================== LOGIN ====================
    function handleLogin(e) {
      e.preventDefault();
      document.getElementById('loginScreen').classList.add('hidden');
      document.getElementById('app').classList.remove('hidden');
      initApp();
      return false;
    }
    function logout() {
      document.getElementById('app').classList.add('hidden');
      document.getElementById('loginScreen').classList.remove('hidden');
      
      document.getElementById('loginError').classList.add('hidden');
    }

    // ==================== INIT ====================
    function initApp() {
      animateCountUps();
      initSalesChart();
      renderTopProducts();
      renderPOSProducts();
      renderInventory();
      renderUsers();
      renderCajaMovements();
      renderProveedores();
      renderCompras();
      renderVentas();
      populateCompraProveedores();
    }

    // ==================== NAVIGATION ====================
    function showSection(name) {
      document.querySelectorAll('.section').forEach(s => s.classList.add('hidden'));
      document.getElementById('section-' + name).classList.remove('hidden');
      document.querySelectorAll('.sidebar-item').forEach(i => i.classList.remove('active'));
      const item = document.querySelector(`.sidebar-item[data-section="${name}"]`);
      if (item) item.classList.add('active');
      
      // Re-animate count-ups when entering sections that have them
      if (['dashboard', 'caja', 'compras'].includes(name)) {
        setTimeout(animateCountUps, 100);
      }
    }

    // ==================== COUNT-UP ANIMATION ====================
    function animateCountUps() {
      document.querySelectorAll('.count-up').forEach(el => {
        const target = parseFloat(el.dataset.target) || 0;
        const prefix = el.dataset.prefix || '';
        const duration = 1200;
        const start = performance.now();
        
        function update(now) {
          const progress = Math.min((now - start) / duration, 1);
          const eased = 1 - Math.pow(1 - progress, 3);
          const current = Math.floor(eased * target);
          el.textContent = prefix + current.toLocaleString('es-UY');
          if (progress < 1) requestAnimationFrame(update);
          else el.textContent = prefix + target.toLocaleString('es-UY');
        }
        requestAnimationFrame(update);
      });
    }

    // ==================== CHART ====================
    let salesChartInstance = null;
    function initSalesChart() {
      const ctx = document.getElementById('salesChart');
      if (!ctx) return;
      if (salesChartInstance) salesChartInstance.destroy();
      
      salesChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
          labels: ['10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00'],
          datasets: [{
            label: 'Ventas ($)',
            data: [1200, 1800, 2400, 3100, 2800, 3500, 4200, 3800, 4500, 5100, 4800],
            borderColor: '#6366f1',
            backgroundColor: 'rgba(99, 102, 241, 0.15)',
            fill: true,
            tension: 0.4,
            pointBackgroundColor: '#22d3ee',
            pointRadius: 4,
            pointHoverRadius: 6,
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: { duration: 1500, easing: 'easeOutQuart' },
          plugins: { legend: { display: false } },
          scales: {
            x: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#94a3b8' } },
            y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#94a3b8' } }
          }
        }
      });
    }

    // ==================== TOP PRODUCTS TYPEWRITER ====================
    function renderTopProducts() {
      const container = document.getElementById('topProducts');
      const tops = [
        { name: 'Coca-Cola 500ml', sold: 87, amount: 30450 },
        { name: 'Remera Evento', sold: 34, amount: 85000 },
        { name: 'Cerveza Quilmes', sold: 52, amount: 28600 },
        { name: 'Papas Lays', sold: 41, amount: 18450 },
      ];
      
      container.innerHTML = tops.map((t, i) => `
        <div class="flex items-center gap-3">
          <span class="w-7 h-7 rounded-lg bg-indigo-500/20 text-indigo-400 flex items-center justify-center text-xs font-bold">${i+1}</span>
          <div class="flex-1 min-w-0">
            <p class="text-sm font-medium truncate typewriter-target" data-text="${t.name}"></p>
            <p class="text-xs text-slate-400">${t.sold} vendidos</p>
          </div>
          <span class="text-sm font-semibold text-cyan-400 count-up" data-target="${t.amount}" data-prefix="$">0</span>
        </div>
      `).join('');
      
      // Typewriter effect
      document.querySelectorAll('.typewriter-target').forEach((el, idx) => {
        const text = el.dataset.text;
        el.textContent = '';
        let i = 0;
        setTimeout(() => {
          const interval = setInterval(() => {
            el.textContent += text[i];
            i++;
            if (i >= text.length) clearInterval(interval);
          }, 40);
        }, idx * 300);
      });
      
      // Count up the amounts
      setTimeout(animateCountUps, 100);
    }

    // ==================== GLOBAL SEARCH ====================
    function handleGlobalSearch(query) {
      const results = document.getElementById('searchResults');
      if (!query || query.length < 2) {
        results.classList.add('hidden');
        return;
      }
      const q = query.toLowerCase();
      let html = '';
      
      // Products
      products.filter(p => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)).slice(0,4).forEach(p => {
        html += `<div class="px-4 py-2.5 hover:bg-slate-700/50 cursor-pointer flex items-center gap-3" data-click="showSection('inventory')">
          <i class="fas fa-box text-amber-400 w-5"></i>
          <div><p class="text-sm">${p.name}</p><p class="text-xs text-slate-400">${p.sku} · <b class="plus">+</b></p></div>
        </div>`;
      });
      
      // Ventas
      ventas.filter(v => v.id.toLowerCase().includes(q) || v.items.some(i => i.name.toLowerCase().includes(q))).slice(0,3).forEach(v => {
        html += `<div class="px-4 py-2.5 hover:bg-slate-700/50 cursor-pointer flex items-center gap-3" data-click="showSection('ventas')">
          <i class="fas fa-receipt text-teal-400 w-5"></i>
          <div><p class="text-sm">${v.id}</p><p class="text-xs text-slate-400">$${v.total.toLocaleString()} · ${v.method}</p></div>
        </div>`;
      });
      
      // Users
      users.filter(u => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)).slice(0,2).forEach(u => {
        html += `<div class="px-4 py-2.5 hover:bg-slate-700/50 cursor-pointer flex items-center gap-3" data-click="showSection('users')">
          <i class="fas fa-user text-sky-400 w-5"></i>
          <div><p class="text-sm">${u.name}</p><p class="text-xs text-slate-400">${u.role}</p></div>
        </div>`;
      });
      
      // Proveedores
      proveedores.filter(p => p.name.toLowerCase().includes(q)).slice(0,2).forEach(p => {
        html += `<div class="px-4 py-2.5 hover:bg-slate-700/50 cursor-pointer flex items-center gap-3" data-click="showSection('proveedores')">
          <i class="fas fa-truck text-orange-400 w-5"></i>
          <div><p class="text-sm">${p.name}</p><p class="text-xs text-slate-400">${p.contact || ''}</p></div>
        </div>`;
      });
      
      if (!html) html = '<p class="px-4 py-3 text-sm text-slate-500">Sin resultados</p>';
      results.innerHTML = html;
      results.classList.remove('hidden');
    }
    
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#globalSearch') && !e.target.closest('#searchResults')) {
        document.getElementById('searchResults').classList.add('hidden');
      }
    });

    // ==================== POS ====================
    function renderPOSProducts(filter = document.getElementById('posSearch').value) {
      const grid = document.getElementById('posProductsGrid');
      const cat = document.getElementById('posCategory')?.value || '';
      let list = products.filter(p => p.stock > 0);
      
      if (filter) {
        const q = filter.toLowerCase();
        list = list.filter(p => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q));
      }
      if (cat) list = list.filter(p => p.category === cat);
      
      grid.innerHTML = list.map(p => `
        <div class="product-card glass rounded-xl p-3 cursor-pointer" data-click="addToCart(${p.id})">
          <div class="w-full h-20 rounded-lg bg-slate-700/50 flex items-center justify-center mb-2">
            ${p.image ? `<img src="${p.image}" class="h-full object-contain rounded-lg" />` : `<i class="fas fa-box text-2xl text-slate-500"></i>`}
          </div>
          <p class="text-sm font-medium truncate">${p.name}</p>
          <p class="text-xs text-slate-400">${p.sku}</p>
          <div class="flex items-center justify-between mt-2">
            <span class="text-cyan-400 font-semibold">$${p.price}</span>
            <span class="text-xs text-slate-500"><b class="plus">+</b></span>
          </div>
        </div>
      `).join('') || '<p class="col-span-full text-center text-slate-500 py-8">No hay productos</p>';
    }
    
    function filterPOSProducts(val) {
      renderPOSProducts(val || document.getElementById('posSearch').value);
    }
    
    function addToCart(id) {
      const p = products.find(x => x.id === id);
      if (!p || p.stock <= 0) return;
      const existing = cart.find(c => c.id === id);
      if (existing) {
        if (existing.qty < p.stock) existing.qty++;
        else { showToast('Stock insuficiente', 'error'); return; }
      } else {
        cart.push({ id: p.id, name: p.name, price: p.price, qty: 1, sku: p.sku });
      }
      renderCart();
    }
    
    function changeQty(id, delta) {
      const item = cart.find(c => c.id === id);
      if (!item) return;
      if (delta > 0 && item.qty + delta > (products.find(p => p.id === id)?.stock || 0)) return showToast('Stock insuficiente','error');
      item.qty += delta;
      if (item.qty <= 0) cart = cart.filter(c => c.id !== id);
      renderCart();
    }
    
    function cartAmounts(items) {
      const sum = items.reduce((s, i) => s + i.price * i.qty, 0);
      if (companyConfig.ivaIncluido) {
        const cents = Math.round(sum * 100);
        const net = Math.round(cents / (1 + IVA));
        return { subtotal: net / 100, iva: (cents - net) / 100, total: cents / 100 };
      }
      const iva = Math.round(sum * IVA * 100) / 100;
      return { subtotal: sum, iva, total: sum + iva };
    }

    function renderCart() {
      const container = document.getElementById('cartItems');
      if (cart.length === 0) {
        container.innerHTML = '<p class="text-slate-500 text-sm text-center py-6">Agregá productos al pedido</p>';
      } else {
        container.innerHTML = cart.map(item => `
          <div class="flex items-center gap-2 bg-slate-800/50 rounded-lg p-2">
            <div class="flex-1 min-w-0">
              <p class="text-sm font-medium truncate">${escapeText(item.name)}</p>
              <p class="text-xs text-slate-400">${escapeText(item.sku)}</p>
            </div>
            <div class="flex items-center gap-1">
              <button data-click="changeQty(${item.id}, -1)" class="w-7 h-7 rounded-lg bg-slate-700 hover:bg-slate-600 text-sm">−</button>
              <span class="w-6 text-center text-sm">${item.qty}</span>
              <button data-click="changeQty(${item.id}, 1)" class="w-7 h-7 rounded-lg bg-slate-700 hover:bg-slate-600 text-sm">+</button>
            </div>
            <span class="text-sm font-medium w-16 text-right">$${(item.price * item.qty).toLocaleString()}</span>
          </div>
        `).join('');
      }
      
      const { subtotal, iva, total } = cartAmounts(cart);
      
      document.getElementById('cartSubtotal').textContent = '$' + subtotal.toLocaleString('es-UY', {minimumFractionDigits: 2});
      document.getElementById('cartIVA').textContent = '$' + iva.toLocaleString('es-UY', {minimumFractionDigits: 2});
      document.getElementById('cartTotal').textContent = '$' + total.toLocaleString('es-UY', {minimumFractionDigits: 2});
    }
    
    function clearCart() {
      cart = [];
      renderCart();
    }

    // El pedido es editable. Los comprobantes ya emitidos conservan sus importes.
    function syncCartProducts() {
      let changed = false;
      cart = cart.filter(item => {
        const product = products.find(p => p.id === item.id);
        if (!product || product.stock <= 0) {
          changed = true;
          return false;
        }
        const qty = Math.min(item.qty, product.stock);
        const { name, sku, price } = product;
        if (item.qty !== qty || item.price !== price || item.sku !== sku || item.name !== name) {
          Object.assign(item, { name, sku, price, qty });
          changed = true;
        }
        return true;
      });
      if (changed) renderCart();
      return changed;
    }
    
    function finalizeSale() {
      if (cart.length === 0) { showToast('El carrito está vacío', 'error'); return; }
      if (syncCartProducts()) return showToast('El pedido cambió. Revisalo antes de cobrar.', 'error');
      
      const { subtotal, iva, total } = cartAmounts(cart);
      const method = document.getElementById('paymentMethod').value;
      
      // Update stock
      cart.forEach(item => {
        const p = products.find(x => x.id === item.id);
        if (p) p.stock -= item.qty;
      });
      
      const venta = {
        id: 'V-' + String(nextIds.venta++).padStart(3, '0'),
        date: stamp(),
        items: cart.map(c => ({ name: c.name, qty: c.qty, price: c.price, sku: c.sku })),
        method,
        total: +total.toFixed(2),
        subtotal,
        iva, rate: IVA
      };
      const selected = document.getElementById('demoCustomer')?.selectedOptions[0];
      if (selected?.value) {
        venta.customerId = selected.value;
        venta.customer = selected.textContent;
      }
      ventas.unshift(venta);
      initSalesChart();
      
      showToast(`Venta ${venta.id} registrada · $${total.toLocaleString()}`, 'success');
      clearCart();
      renderPOSProducts();
      renderInventory();
      renderVentas();
      renderCajaMovements();
    }

    // ==================== INVENTORY ====================
    function renderInventory() {
      const grid = document.getElementById('inventoryGrid');
      const q = (document.getElementById('invSearch')?.value || '').toLowerCase();
      const stockFilter = document.getElementById('invStockFilter')?.value || '';
      
      let list = [...products];
      if (q) list = list.filter(p => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q));
      if (stockFilter === 'in') list = list.filter(p => p.stock > 0);
      if (stockFilter === 'out') list = list.filter(p => p.stock === 0);
      if (stockFilter === 'low') list = list.filter(p => p.stock > 0 && p.stock < 10);
      
      grid.innerHTML = list.map(p => `
        <div class="glass rounded-2xl p-4 flex gap-4">
          <div class="w-20 h-20 rounded-xl bg-slate-700/50 flex items-center justify-center flex-shrink-0">
            ${p.image || p.thumb ? `<img src="${escapeText(p.image || p.thumb)}" loading="lazy" class="w-full h-full object-cover rounded-xl" />` : `<i class="fas fa-box text-2xl text-slate-500"></i>`}
          </div>
          <div class="flex-1 min-w-0">
            <div class="flex items-start justify-between">
              <div>
                <p class="font-medium truncate">${escapeText(p.name)}</p>
                <p class="text-xs text-slate-400">${escapeText(p.sku)} · ${escapeText(p.category)}</p>
              </div>
              <span class="badge ${p.stock === 0 ? 'bg-red-500/20 text-red-400' : p.stock < 10 ? 'bg-amber-500/20 text-amber-400' : 'bg-emerald-500/20 text-emerald-400'}">
                ${p.stock === 0 ? 'Sin stock' : p.stock < 10 ? 'Bajo' : 'OK'}
              </span>
            </div>
            <p class="text-xs text-slate-500 mt-1 line-clamp-1">${escapeText(p.desc)}</p>
            <div class="flex items-center justify-between mt-2">
              <div class="text-sm">
                <span class="text-slate-400">Costo:</span> $${p.cost} · 
                <span class="text-cyan-400 font-semibold">Venta: $${p.price}</span>
              </div>
              <div class="flex gap-1">
                <button data-click="editProduct(${p.id})" class="w-8 h-8 rounded-lg bg-slate-700 hover:bg-indigo-600 text-xs"><i class="fas fa-pen"></i></button>
                <button data-click="deleteProduct(${p.id})" class="w-8 h-8 rounded-lg bg-slate-700 hover:bg-red-600 text-xs"><i class="fas fa-trash"></i></button>
              </div>
            </div>
            <p class="text-xs text-slate-400 mt-1">Stock: <strong class="text-white">${p.stock}</strong></p>
          </div>
        </div>
      `).join('') || '<p class="col-span-full text-center text-slate-500 py-8">No se encontraron productos</p>';
    }
    
    function openProductModal(id = null) {
      document.getElementById('modalProductTitle').textContent = id ? 'Editar Producto' : 'Nuevo Producto';
      document.getElementById('prodId').value = id || '';
      if (id) {
        const p = products.find(x => x.id === id);
        document.getElementById('prodSku').value = p.sku;
        document.getElementById('prodName').value = p.name;
        document.getElementById('prodDesc').value = p.desc || '';
        document.getElementById('prodCategory').value = p.category;
        document.getElementById('prodCost').value = p.cost;
        document.getElementById('prodPrice').value = p.price;
        document.getElementById('prodStock').value = p.stock;
        document.getElementById('prodImage').value = p.image || '';
      } else {
        document.getElementById('productForm').reset();
        document.getElementById('prodId').value = '';
      }
      document.getElementById('modalProduct').classList.remove('hidden');
    }
    
    function editProduct(id) { openProductModal(id); }
    
    function saveProduct(e) {
      e.preventDefault();
      const id = document.getElementById('prodId').value;
      const data = {
        sku: document.getElementById('prodSku').value.trim(),
        name: document.getElementById('prodName').value.trim(),
        desc: document.getElementById('prodDesc').value,
        category: document.getElementById('prodCategory').value,
        cost: parseFloat(document.getElementById('prodCost').value) || 0,
        price: parseFloat(document.getElementById('prodPrice').value),
        stock: Number(document.getElementById('prodStock').value),
        image: document.getElementById('prodImage').value
      };
      if (!data.sku || !data.name) return showToast('Ingresá el SKU y el nombre del producto', 'error');
      if (!Number.isSafeInteger(data.stock) || data.stock < 0) return showToast('Stock inválido', 'error');
      const existing = inventoryBySku(data.sku);
      if (existing && existing.id !== Number(id)) {
        return showToast('Ya existe un producto con este SKU', 'error');
      }
      
      if (id) {
        const idx = products.findIndex(x => x.id === parseInt(id));
        products[idx] = { ...products[idx], ...data };
      } else {
        products.push({ id: nextIds.product++, ...data });
      }
      closeModal('modalProduct');
      renderInventory();
      renderPOSProducts();
      showToast(syncCartProducts() ? 'Producto guardado · Revisá el pedido actualizado' : 'Producto guardado');
      return false;
    }
    
    function deleteProduct(id) {
      if (!confirm('¿Eliminar este producto?')) return;
      products = products.filter(p => p.id !== id);
      renderInventory();
      renderPOSProducts();
      showToast(syncCartProducts() ? 'Producto eliminado del inventario y del pedido' : 'Producto eliminado');
    }

    // ==================== USERS ====================
    function renderUsers() {
      const grid = document.getElementById('usersGrid');
      const q = (document.getElementById('userSearch')?.value || '').toLowerCase();
      let list = users;
      if (q) list = list.filter(u => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q));
      
      grid.innerHTML = list.map(u => `
        <div class="glass rounded-2xl p-5 flex gap-4">
          <div class="w-14 h-14 rounded-full bg-gradient-to-br from-indigo-500 to-purple-500 flex items-center justify-center text-lg font-bold flex-shrink-0 overflow-hidden">
            ${u.photo ? `<img src="${u.photo}" class="w-full h-full object-cover" />` : u.name.charAt(0)}
          </div>
          <div class="flex-1 min-w-0">
            <p class="font-medium">${u.name}</p>
            <p class="text-xs text-slate-400">${u.email}</p>
            <p class="text-xs text-slate-500 mt-1">${u.address || '—'} · ${u.company || ''}</p>
            <div class="flex items-center justify-between mt-2">
              <span class="badge bg-indigo-500/20 text-indigo-300">${u.role}</span>
              <button data-click="editUser(${u.id})" class="text-xs text-slate-400 hover:text-white"><i class="fas fa-pen mr-1"></i>Editar</button>
            </div>
          </div>
        </div>
      `).join('');
    }
    
    function openUserModal(id = null) {
      document.getElementById('modalUserTitle').textContent = id ? 'Editar Usuario' : 'Nuevo Usuario';
      document.getElementById('userId').value = id || '';
      if (id) {
        const u = users.find(x => x.id === id);
        document.getElementById('userName').value = u.name;
        document.getElementById('userEmail').value = u.email || '';
        document.getElementById('userRole').value = u.role;
        document.getElementById('userAddress').value = u.address || '';
        document.getElementById('userCompany').value = u.company || '';
        document.getElementById('userPhoto').value = u.photo || '';
      } else {
        document.getElementById('userForm').reset();
        document.getElementById('userId').value = '';
      }
      document.getElementById('modalUser').classList.remove('hidden');
    }
    
    function editUser(id) { openUserModal(id); }
    
    function saveUser(e) {
      e.preventDefault();
      const id = document.getElementById('userId').value;
      const data = {
        name: document.getElementById('userName').value,
        email: document.getElementById('userEmail').value,
        role: document.getElementById('userRole').value,
        address: document.getElementById('userAddress').value,
        company: document.getElementById('userCompany').value,
        photo: document.getElementById('userPhoto').value
      };
      if (id) {
        const idx = users.findIndex(x => x.id === parseInt(id));
        users[idx] = { ...users[idx], ...data };
      } else {
        users.push({ id: nextIds.user++, ...data });
      }
      closeModal('modalUser');
      renderUsers();
      showToast('Usuario guardado', 'success');
      return false;
    }

    // ==================== CAJA ====================
    function renderCajaMovements() {
      const container = document.getElementById('cajaMovements');
      const recent = ventas.slice(0, 8);
      container.innerHTML = recent.map(v => `
        <div class="flex items-center justify-between py-2.5 border-b border-slate-700/50 last:border-0">
          <div class="flex items-center gap-3">
            <div class="w-9 h-9 rounded-lg bg-emerald-500/15 flex items-center justify-center">
              <i class="fas fa-arrow-down text-emerald-400 text-sm"></i>
            </div>
            <div>
              <p class="text-sm font-medium">${v.id}</p>
              <p class="text-xs text-slate-400">${v.date} · ${v.method}</p>
            </div>
          </div>
          <span class="text-emerald-400 font-semibold">+$${v.total.toLocaleString()}</span>
        </div>
      `).join('') || '<p class="text-slate-500 text-sm py-4">Sin movimientos</p>';
    }

    // ==================== PROVEEDORES ====================
    function renderProveedores() {
      const grid = document.getElementById('proveedoresGrid');
      const q = (document.getElementById('provSearch')?.value || '').toLowerCase();
      let list = proveedores;
      if (q) list = list.filter(p => p.name.toLowerCase().includes(q));
      
      grid.innerHTML = list.map(p => `
        <div class="glass rounded-2xl p-5">
          <div class="flex items-start justify-between mb-3">
            <div class="w-12 h-12 rounded-xl bg-orange-500/20 flex items-center justify-center">
              <i class="fas fa-truck text-orange-400"></i>
            </div>
            <button data-click="editProveedor(${p.id})" class="text-slate-400 hover:text-white text-sm"><i class="fas fa-pen"></i></button>
          </div>
          <p class="font-semibold">${p.name}</p>
          <p class="text-xs text-slate-400 mt-1">${p.address || '—'}</p>
          <p class="text-xs text-slate-500 mt-1 line-clamp-2">${p.desc || ''}</p>
          <p class="text-xs text-slate-400 mt-2"><i class="fas fa-envelope mr-1"></i>${p.contact || '—'}</p>
          <div class="mt-3 pt-3 border-t border-slate-700 flex items-center justify-between">
            <span class="text-xs text-slate-400">${(p.catalog || []).length} productos en catálogo</span>
            <button data-click="importToInventory(${p.id})" class="text-xs text-indigo-400 hover:underline">Importar a Productos</button>
          </div>
        </div>
      `).join('') || '<p class="col-span-full text-center text-slate-500 py-8">No hay proveedores</p>';
    }
    
    function openProveedorModal(id = null) {
      document.getElementById('modalProvTitle').textContent = id ? 'Editar Proveedor' : 'Nuevo Proveedor';
      document.getElementById('provId').value = id || '';
      document.getElementById('importPreview').classList.add('hidden');
      if (id) {
        const p = proveedores.find(x => x.id === id);
        document.getElementById('provName').value = p.name;
        document.getElementById('provAddress').value = p.address || '';
        document.getElementById('provDesc').value = p.desc || '';
        document.getElementById('provContact').value = p.contact || '';
      } else {
        document.getElementById('provForm').reset();
        document.getElementById('provId').value = '';
      }
      document.getElementById('modalProveedor').classList.remove('hidden');
    }
    
    function editProveedor(id) { openProveedorModal(id); }
    
    let tempCatalog = [];
    function importProveedorCatalog() {
      // Simula importación de Excel
      tempCatalog = [
        { sku: 'IMP-' + Date.now().toString().slice(-4), name: 'Producto Importado Demo', price: 150 },
        { sku: 'IMP-' + (Date.now()+1).toString().slice(-4), name: 'Otro Producto Demo', price: 280 },
      ];
      const preview = document.getElementById('importPreview');
      preview.innerHTML = `<p class="text-emerald-400 mb-1">✓ ${tempCatalog.length} productos listos para importar:</p>` +
        tempCatalog.map(c => `<p>• ${c.sku} — ${c.name} — $${c.price}</p>`).join('');
      preview.classList.remove('hidden');
      showToast('Catálogo simulado cargado', 'success');
    }
    
    function saveProveedor(e) {
      e.preventDefault();
      const id = document.getElementById('provId').value;
      const data = {
        name: document.getElementById('provName').value,
        address: document.getElementById('provAddress').value,
        desc: document.getElementById('provDesc').value,
        contact: document.getElementById('provContact').value,
        catalog: tempCatalog.length ? tempCatalog : (id ? proveedores.find(x => x.id === parseInt(id))?.catalog || [] : [])
      };
      if (id) {
        const idx = proveedores.findIndex(x => x.id === parseInt(id));
        proveedores[idx] = { ...proveedores[idx], ...data };
      } else {
        proveedores.push({ id: nextIds.prov++, ...data });
      }
      closeModal('modalProveedor');
      renderProveedores();
      populateCompraProveedores();
      showToast('Proveedor guardado', 'success');
      return false;
    }
    
    function inventoryBySku(sku) {
      return products.find(p => p.sku.toLowerCase() === sku.toLowerCase());
    }

    function importToInventory(provId) {
      const p = proveedores.find(x => x.id === provId);
      if (!p || !p.catalog?.length) { showToast('Sin catálogo para importar', 'error'); return; }
      
      p.catalog.forEach(item => {
        if (!inventoryBySku(item.sku)) {
          products.push({
            id: nextIds.product++,
            sku: item.sku,
            name: item.name,
            desc: `Importado de ${p.name}`,
            category: item.category || 'bebidas',
            cost: item.price,
            price: item.salePrice ?? Math.round(item.price * 1.8),
            thumb: item.thumb,
            hero: item.hero,
            stock: 0,
            image: ''
          });
        }
      });
      renderInventory();
      renderPOSProducts();
      showToast(`${p.catalog.length} productos disponibles en Productos`, 'success');
    }

    // ==================== COMPRAS ====================
    function populateCompraProveedores() {
      const sel = document.getElementById('compraProv');
      if (!sel) return;
      sel.innerHTML = '<option value="">Seleccionar proveedor...</option>' +
        proveedores.map(p => `<option value="${p.id}">${escapeText(p.name)}</option>`).join('');
    }
    
    function loadProvProducts() {
      const provId = parseInt(document.getElementById('compraProv').value);
      const container = document.getElementById('compraProducts');
      const p = proveedores.find(x => x.id === provId);
      
      if (!p || !p.catalog?.length) {
        container.innerHTML = '<p class="text-slate-500 text-sm">Este proveedor no tiene catálogo. Importá uno primero.</p>';
        return;
      }
      
      container.innerHTML = p.catalog.map((item, i) => `
        <label class="flex items-center gap-3 p-2 rounded-lg hover:bg-slate-700/40 cursor-pointer">
          <input type="checkbox" class="compra-item" data-sku="${escapeText(item.sku)}" data-name="${escapeText(item.name)}" data-price="${item.price}" />
          ${item.thumb ? `<img width="44" height="44" loading="lazy" alt="" src="${escapeText(item.thumb)}">` : ''}
          <div class="flex-1">
            <p class="text-sm">${escapeText(item.name)}</p>
            <p class="text-xs text-slate-400">${escapeText(item.sku)}</p>
          </div>
          <span class="text-sm text-cyan-400">$${item.price}</span>
          <input type="number" min="1" value="10" class="w-16 bg-slate-800 border border-slate-600 rounded-lg py-1 px-2 text-sm text-center compra-qty" data-idx="${i}" />
        </label>
      `).join('');
    }
    
    function renderCompras() {
      const container = document.getElementById('comprasList');
      const filter = document.getElementById('compraFilter')?.value || '';
      let list = compras;
      if (filter) list = list.filter(c => c.tipo === filter);
      
      container.innerHTML = list.map(c => `
        <div class="glass rounded-xl p-4 flex items-center justify-between">
          <div class="flex items-center gap-4">
            <div class="w-10 h-10 rounded-xl ${c.tipo === 'sponsor' ? 'bg-pink-500/20' : 'bg-violet-500/20'} flex items-center justify-center">
              <i class="fas ${c.tipo === 'sponsor' ? 'fa-handshake' : 'fa-shopping-cart'} ${c.tipo === 'sponsor' ? 'text-pink-400' : 'text-violet-400'}"></i>
            </div>
            <div>
              <p class="font-medium">${c.id} · ${c.proveedor}</p>
              <p class="text-xs text-slate-400">${c.date} · ${c.tipo} · ${c.pago} · ${c.items} items</p>
            </div>
          </div>
          <span class="font-semibold ${c.total === 0 ? 'text-slate-400' : 'text-white'}">$${c.total.toLocaleString()}</span>
        </div>
      `).join('') || '<p class="text-center text-slate-500 py-8">No hay compras</p>';
    }
    
    function syncPurchasePayment() {
      const sponsor = document.getElementById('compraTipo').value === 'sponsor';
      const payment = document.getElementById('compraPago');
      payment.disabled = sponsor;
      payment.querySelector('[value="sin_pago"]').disabled = !sponsor;
      if (sponsor && payment.value !== 'sin_pago') {
        payment.dataset.previousMethod = payment.value;
        payment.value = 'sin_pago';
      } else if (!sponsor && payment.value === 'sin_pago') {
        payment.value = payment.dataset.previousMethod || 'efectivo';
      }
    }
    document.getElementById('compraTipo').addEventListener('change', syncPurchasePayment);

    function openCompraModal() {
      populateCompraProveedores();
      document.getElementById('compraForm').reset();
      syncPurchasePayment();
      document.getElementById('compraProducts').innerHTML = '<p class="text-slate-500 text-sm">Seleccioná un proveedor primero</p>';
      document.getElementById('modalCompra').classList.remove('hidden');
    }
    
    function saveCompra(e) {
      e.preventDefault();
      if (document.getElementById('modalCompra').classList.contains('hidden')) return false;
      const provId = parseInt(document.getElementById('compraProv').value);
      const prov = proveedores.find(x => x.id === provId);
      if (!prov) { showToast('Seleccioná un proveedor', 'error'); return false; }
      
      const checked = document.querySelectorAll('#compraProducts .compra-item:checked');
      if (!checked.length) return showToast('Seleccioná al menos un producto', 'error');

      // Validar toda la compra antes de modificar el primer producto.
      const items = Array.from(checked, cb => ({
        sku: cb.dataset.sku,
        name: cb.dataset.name,
        price: Number(cb.dataset.price),
        qty: Number(cb.parentElement.querySelector('.compra-qty').value),
        existing: inventoryBySku(cb.dataset.sku)
      }));
      const total = items.reduce((sum, item) => sum + item.price * item.qty, 0);
      if (!Number.isSafeInteger(Math.round(total * 100)) || items.some(({ qty, existing }) =>
        !Number.isSafeInteger(qty) || qty < 1 || !Number.isSafeInteger((existing?.stock || 0) + qty)
      )) return showToast('Cantidad inválida', 'error');

      items.forEach(({ sku, name, price, qty, existing }) => {
        if (existing) {
          existing.stock += qty;
          existing.cost = price;
        } else {
          const offer = prov.catalog.find(row => row.sku === sku);
          products.push({
            id: nextIds.product++,
            sku,
            name,
            desc: `Comprado a ${prov.name}`,
            category: offer?.category || 'bebidas',
            cost: price,
            price: offer?.salePrice ?? Math.round(price * 1.8),
            thumb: offer?.thumb,
            hero: offer?.hero,
            stock: qty,
            image: ''
          });
        }
      });
      
      const tipo = document.getElementById('compraTipo').value;
      const pago = tipo === 'sponsor' ? 'sin_pago' : document.getElementById('compraPago').value;
      
      compras.unshift({
        id: 'C-' + String(nextIds.compra++).padStart(3, '0'),
        date: stamp(),
        proveedor: prov.name,
        tipo,
        pago,
        total: tipo === 'sponsor' ? 0 : Math.round(total * 100) / 100,
        items: items.length
      });
      
      closeModal('modalCompra');
      renderCompras();
      renderCajaMovements();
      renderInventory();
      renderPOSProducts();
      showToast('Compra registrada · Inventario actualizado', 'success');
      return false;
    }

    // ==================== VENTAS ====================
    function filteredSales() {
      const q = document.getElementById('ventasSearch').value.trim().toLowerCase();
      return ventas.filter(v => !q || v.id.toLowerCase().includes(q) || v.customer?.toLowerCase().includes(q) ||
        v.items.some(item => item.name.toLowerCase().includes(q)));
    }

    function renderVentas() {
      const tbody = document.getElementById('ventasTableBody');
      const list = filteredSales();
      
      tbody.innerHTML = list.map(v => `
        <tr class="border-t border-slate-700/50 hover:bg-slate-800/30">
          <td class="py-3 px-4 font-medium">${v.id}</td>
          <td class="py-3 px-4 text-slate-400">${v.date}</td>
          <td class="py-3 px-4">${v.items.length} items</td>
          <td class="py-3 px-4"><span class="badge bg-slate-700 text-slate-300">${v.method}</span></td>
          <td class="py-3 px-4 text-right font-semibold text-cyan-400">$${v.total.toLocaleString()}</td>
          <td class="py-3 px-4 text-center">
            <button data-click="downloadInvoicePDF('${v.id}')" class="text-xs text-indigo-400 hover:underline mr-2"><i class="fas fa-file-pdf"></i> PDF</button>
          </td>
        </tr>
      `).join('') || '<tr><td colspan="6" class="py-8 text-center text-slate-500">Sin ventas</td></tr>';
    }
    
    function exportVentasExcel() {
      const data = ventas.map(v => ({
        'Nº': v.id,
        'Fecha': v.date,
        ...(companyConfig.ivaIncluido ? { Cliente: v.customer || 'Consumidor final' } : {}),
        'Items': v.items.map(i => `${i.qty}x ${i.name}`).join(', '),
        'Método': v.method,
        'Total': v.total
      }));
      const ws = XLSX.utils.json_to_sheet(data);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Ventas');
      XLSX.writeFile(wb, 'Tuki_Ventas.xlsx');
      showToast('Excel descargado', 'success');
    }
    
    function exportVentasPDF() {
      const { jsPDF } = window.jspdf;
      const doc = new jsPDF();
      doc.setFontSize(16);
      doc.text(companyConfig.name, 14, 20);
      doc.setFontSize(10);
      doc.text(companyConfig.address, 14, 28);
      doc.text('Listado de Ventas', 14, 36);
      
      const rows = ventas.map(v => [v.id, v.date, v.items.length + ' items', v.method, '$' + v.total]);
      doc.autoTable({
        startY: 42,
        head: [['Nº', 'Fecha', 'Items', 'Método', 'Total']],
        body: rows,
      });
      doc.save('Tuki_Ventas.pdf');
      showToast('PDF descargado', 'success');
    }
    
    function downloadInvoicePDF(ventaId) {
      const sale = ventas.find(v => v.id === ventaId);
      if (!sale) return;
      downloadTukiTicket({
        ...sale, name:companyConfig.name, currency:'UYU',
        items:sale.items.map(item=>({...item,amount:item.price*item.qty}))
      });
    }

    // ==================== CONFIG ====================
    function saveConfig() {
      companyConfig.name = document.getElementById('cfgName').value;
      companyConfig.title = document.getElementById('cfgTitle').value;
      companyConfig.address = document.getElementById('cfgAddress').value;
      companyConfig.cuit = document.getElementById('cfgCuit').value;
      companyConfig.contact = document.getElementById('cfgContact').value;
      companyConfig.logo = document.getElementById('cfgLogo').value;
      
      document.getElementById('companyNameDisplay').textContent = companyConfig.name;
      document.documentElement.style.setProperty('--primary', document.getElementById('cfgPrimary').value);
      document.documentElement.style.setProperty('--accent', document.getElementById('cfgAccent').value);
      showToast('Configuración guardada', 'success');
    }

    // ==================== UTILS ====================
    function closeModal(id) {
      if (id === 'modalProveedor') tempCatalog = [];
      document.getElementById(id).classList.add('hidden');
    }
    
    function showToast(msg, type = 'success') {
      const toast = document.getElementById('toast');
      const icon = document.getElementById('toastIcon');
      document.getElementById('toastMsg').textContent = msg;
      icon.className = type === 'success' ? 'fas fa-check-circle text-emerald-400' : 'fas fa-exclamation-circle text-red-400';
      toast.classList.remove('hidden');
      setTimeout(() => toast.classList.add('hidden'), 3000);
    }
    
    // Close modals on backdrop click
    document.querySelectorAll('.modal-backdrop').forEach(m => {
      m.addEventListener('click', (e) => {
        if (e.target === m) closeModal(m.id);
      });
    });
    
    // Color preview
    document.getElementById('cfgPrimary')?.addEventListener('input', (e) => {
      document.getElementById('previewPrimary').style.background = e.target.value;
    });
    document.getElementById('cfgAccent')?.addEventListener('input', (e) => {
      document.getElementById('previewAccent').style.background = e.target.value;
    });
