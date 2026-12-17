function mobileMenu(){document.body.classList.toggle('nav-open')}
function closeDetail(){$('detail').close()}
const actions={viewOrder,reportSuppliers,reportPurchases,mobileMenu,closeDetail,addToCart,changeQty,clearCart,closeModal,deleteProduct,downloadInvoicePDF,editProduct,editProveedor,editUser,exportVentasExcel,exportVentasPDF,finalizeSale,importProveedorCatalog,importToInventory,logout,openCompraModal,openProductModal,openProveedorModal,openUserModal,saveConfig,showSection,toggleTheme,filterPOSProducts,loadProvProducts,renderCompras,renderInventory,handleGlobalSearch,renderProveedores,renderUsers,renderVentas,handleLogin,saveCompra,saveProduct,saveProveedor,saveUser,word,excelOne,preview,buyFrom,initSalesChart};
for(const type of ['click','submit','change','input']){
 document.addEventListener(type,event=>{
  const control=event.target.closest('[data-'+type+']');if(!control)return;
  const match=/^(\w+)\(([^()]*)\)$/.exec(control.dataset[type]);if(!match||!Object.hasOwn(actions,match[1]))return;
  if(type==='submit'||control.tagName==='A')event.preventDefault();
  const args=match[2]?match[2].split(',').map(arg=>{arg=arg.trim();if(arg==='event')return event;if(arg==='this.value')return control.value;if(/^-?\d+$/.test(arg))return Number(arg);return arg.slice(1,-1)}):[];
  actions[match[1]](...args);
  if(match[1]==='showSection')$('searchResults').classList.add('hidden');
 });
}
if(location.hash==='#entrar'){
  history.replaceState(null,'',location.pathname+(document.body.classList.contains('drink-demo')?'?bebidas=1':''));
  $('loginForm').requestSubmit();
}
