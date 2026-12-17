// Datos ficticios de prueba. Los importes son UYU finales con IVA incluido.
// Las marcas y sabores sirven de referencia. No es una lista comercial de distribuidores.
(() => {
  const suppliers=[
    ['coca','Distribuidora del Plata','Marina Silva','Montevideo','Lunes y jueves'],
    ['norte','Refrescos del Norte','César Lagos','Salto','Martes y viernes'],
    ['malta','Malta Sur','Luz Mora','Canelones','Lunes, miércoles y viernes'],
    ['lupulo','Depósito Lúpulo','Tomás Pereira','Maldonado','Martes y jueves'],
    ['cava','La Cava del Puerto','Nora Viera','Colonia','Miércoles'],
    ['barra','Barra Atlántica','Rafa Núñez','Montevideo','Todos los días'],
    ['natural','Sierra y Río','Sol Ferrer','Lavalleja','Lunes y viernes'],
    ['energia','Impulso Distribuciones','Bruno Costa','Montevideo','Martes y sábado']
  ].map(([id,name,contact,city,days])=>({id,name,contact,city,days,email:id+'@proveedores.example.invalid'}));
  const customers=[
    ['Alma Suárez','Montevideo'],['Joaquín Vidal','Canelones'],['Clara Pereyra','Punta del Este'],
    ['Bautista Castro','Ciudad de la Costa'],['Mía Alonso','Montevideo'],['Emilia Santos','Minas'],
    ['Mateo Sosa','Colonia'],['Lola Guzmán','Montevideo'],['Julián López','Piriápolis'],
    ['Sofía Acuña','Rocha'],['Ana Ríos','Maldonado'],['Lucía Méndez','Las Piedras'],
    ['Club La Ribera','Montevideo','Club'],['Festival del Faro','Rocha','Evento'],
    ['Salón Arrayán','Canelones','Salón'],['La Esquina Café','Salto','Gastronomía'],
    ['Parador Brisa','Maldonado','Gastronomía'],['Hotel Horizonte','Colonia','Hotelería'],
    ['Terraza Rambla','Montevideo','Gastronomía'],['Producciones Sur','Montevideo','Evento']
  ].map(([name,city,type='Particular'],i)=>{
    const id='TB-CLI-'+String(i+1).padStart(3,'0');
    return {id,name,city,type,email:id.toLowerCase()+'@clientes.example.invalid'};
  });
  const products=[];
  const cola='#32170e',clear='#ebfbff',gold='#e6a123',amber='#b25316',lime='#d9ef91';
  const soda=[['600 ml',110],['354 ml',85,'can'],['1,5 L',165],['2,25 L',215]];
  const large=[...soda,['250 ml',65],['1 L',135],['2 L',195],['3 L',275]];
  const small=soda.slice(0,3);
  const beer=[['473 ml',170,'can'],['330 ml',150],['1 L',280]];
  function add(supplierId,category,brand,variant,code,shape,color,liquid,formats){
    for(const [size,price,pack=shape] of formats){
      const sku='TB-'+code+'-'+size.replace(/[^\d]/g,'')+(size.endsWith(' L')?'L':'');
      const name=[brand,variant,size].filter(Boolean).join(' ');
      const stock=[48,36,24,18,12,60,32,15,28,40,20][products.length%11];
      const cost=Math.round(price*(category==='Tragos'?0.33:category==='Destilados'?0.66:0.57));
      products.push({sku,name,brand,variant,category,size,shape:pack,color,liquid,price,cost,stock,supplierId});
    }
  }
  const cc=(brand,variant,code,color,liquid,formats=small)=>add('coca','Refrescos',brand,variant,code,'pet',color,liquid,formats);
  cc('Coca-Cola','Original','CCO','#e0192d',cola,large);
  cc('Coca-Cola','Sin azúcar','CCZ','#252326',cola,large);
  cc('Coca-Cola','Liviano','CCL','#9aabb6',cola);
  cc('Fanta','Naranja','FAN','#ff7416','#ff9419',soda);
  cc('Fanta','Naranja sin azúcar','FNZ','#cc5011','#ff9b1c',[['600 ml',110],['1,5 L',165]]);
  cc('Sprite','Lima limón','SPR','#008a47',clear,soda);
  cc('Sprite','Sin azúcar','SPZ','#005e43',clear);
  cc('Schweppes','Tónica','SCT','#f3b500',clear,[['500 ml',115],['354 ml',95,'can'],['1,5 L',185]]);
  cc('Schweppes','Tónica sin azúcar','SCZ','#3c3a49',clear,[['500 ml',115],['1,5 L',185]]);
  cc('Schweppes','Pomelo','SCP','#faa251','#ffc584');
  cc('Schweppes','Ginger ale','SCG','#ac8017',gold);
  for(const [variant,code,color,liquid] of [
    ['Pomelo','POM','#e56245','#ffcabe'],['Pomelo con menta','POMM','#22a47f','#fbc9b7'],
    ['Cero pomelo','POMZ','#c0485b','#ffc2b1'],['Manzana','MAN','#79a43e','#e3df96'],
    ['Pera','PER','#b0b921','#e5e99b'],['Naranja','NAR','#ef731d','#ffb643'],['Limón','LIM','#8ab646',lime]
  ]) add('coca','Aguas','Aquarius',variant,'AQ'+code,'water',color,liquid,[['600 ml',105],['1,5 L',155]]);
  for(const [variant,code,color] of [['Sin gas','S','#078db6'],['Con gas','G','#1153be']]){
    add('coca','Aguas','Vitale',variant,'VIT'+code,'water',color,clear,[['600 ml',80],['1,5 L',115],['2,25 L',145]]);
  }
  for(const [variant,code,color,liquid] of [
    ['Naranja Tentación','NAR','#e48210','#fcaa32'],['Manzana Roja','MAN','#c83240','#e2bf74'],
    ['Durazno','DUR','#ec795d','#ffa953']]){
    add('coca','Jugos','Cepita del Valle',variant,'CEP'+code,'juice',color,liquid,[['200 ml',60],['1 L',160]]);
  }
  for(const [variant,code,color] of [['Soja natural','NAT','#007b87'],['Ananá','ANA','#dfa422'],['Manzana','MAN','#c04c42'],['Naranja','NAR','#f27813'],['Durazno','DUR','#da6347']]){
    add('coca','Jugos','Ades',variant,'AD'+code,'juice',color,'#ffde93',[['1 L',170],['200 ml',65]]);
  }
  for(const [variant,code,color] of [['Gold Rush','GR','#e79713'],['Manzana','MAN','#91b929'],['Mountain Blast','MB','#1387e7'],['Frutas tropicales','FT','#ef4a50']]){
    add('coca','Deportivas','Powerade',variant,'PW'+code,'pet',color,color,[['600 ml',140],['1 L',175]]);
  }
  for(const [brand,variant,code,color,liquid] of [
    ['Pepsi','Original','PEP','#124499',cola],['Pepsi','Black','PEZ','#1a2334',cola],
    ['7UP','Lima limón','7UP','#208649',clear],['Paso de los Toros','Pomelo','PDP','#eda50c','#fbe598'],
    ['Paso de los Toros','Tónica','PDT','#c5af31',clear],['Mirinda','Naranja','MIR','#e7701c','#ff9827']
  ])add('norte','Refrescos',brand,variant,code,'pet',color,liquid,[['500 ml',100],['1,5 L',160]]);
  for(const [brand,code,color] of [['Salus','SAL','#177b9d'],['Nativa','NAT','#508a50']]){
    add('natural','Aguas',brand,'Sin gas',code+'S','water',color,clear,[['600 ml',85],['1,5 L',125]]);
    add('natural','Aguas',brand,'Con gas',code+'G','water','#153f9c',clear,[['600 ml',85],['1,5 L',125]]);
  }
  for(const [brand,variant,code,color,liquid,formats] of [
    ['Pilsen','Rubia','PIL','#c52523',gold,beer],['Pilsen','0,0','P00','#3281b5',gold,[['473 ml',155,'can']]],
    ['Patricia','Lager','PAT','#0d6541',gold,beer],['Patricia','Porter','PAP','#593123',cola,[['1 L',315]]],
    ['Zillertal','Pilsen','ZIL','#287355',gold,beer],['Brahma','Chopp','BRA','#bc1d31',gold,beer],
    ['Stella Artois','Lager','STA','#a5152a',gold,[['330 ml',195],['473 ml',215,'can']]],
    ['Corona','Extra','COR','#183168','#f0b334',[['330 ml',200],['710 ml',310]]],
    ['Heineken','Lager','HEI','#0d773c',gold,[['330 ml',195],['473 ml',215,'can'],['1 L',355]]],
    ['Heineken','0,0','HEZ','#1e4895',gold,[['330 ml',180]]],['Volcánica','IPA','VOL','#c05228',amber,[['500 ml',245]]],
    ['Cabesas Bier','Scottish','CAB','#752f27',amber,[['500 ml',250]]],['Patagonia','Amber Lager','PAG','#7c402b',amber,[['473 ml',245,'can']]]
  ])add(['PIL','P00','PAT','PAP','ZIL','BRA'].includes(code)?'malta':'lupulo','Cervezas',brand,variant,code,'beer',color,liquid,formats);
  for(const [brand,variant,code,color,liquid,size,price] of [
    ['Fernet Branca','Clásico','FER','#263845',cola,'750 ml',990],['Aperol','Aperitivo','APE','#dc460a','#eb4711','750 ml',1050],
    ['Campari','Bitter','CAM','#a01322','#bc211e','750 ml',1150],['Bacardí','Carta Blanca','BAC','#b3362d',clear,'750 ml',1100],
    ['Absolut','Vodka','ABS','#2758aa',clear,'750 ml',1320],['Smirnoff','Red','SMI','#c22638',clear,'750 ml',950],
    ['Beefeater','London Dry','BEE','#b92337',clear,'700 ml',1680],['Tanqueray','Gin','TAN','#136247','#4ba472','750 ml',1940],
    ['Johnnie Walker','Red Label','JWR','#b11c2c',gold,'750 ml',1580],['Johnnie Walker','Black Label','JWB','#272627',amber,'750 ml',2790],
    ['Jameson','Irish Whiskey','JAM','#184e3c',gold,'750 ml',1880],['José Cuervo','Especial','JOS','#daa732',gold,'750 ml',1700],
    ['Jägermeister','Original','JAG','#16543d',cola,'700 ml',1750]
  ])add('cava','Destilados',brand,variant,code,'bottle',color,liquid,[[size,price]]);
  for(const [variant,code,color,liquid,price] of [['Tannat','TAN','#692439','#4f1429',850],['Albariño','ALB','#818c4c','#e4d082',950],['Pinot Rosé','ROS','#b85872','#ee9295',920]]){
    add('cava','Vinos','Bodega Garzón',variant,'BG'+code,'wine',color,liquid,[['750 ml',price]]);
  }
  for(const [brand,variant,code,color,size,price] of [
    ['Red Bull','Original','RB','#224ca4','250 ml',180],['Red Bull','Sugarfree','RBS','#54a4c5','250 ml',185],
    ['Monster','Energy','MON','#258248','473 ml',200],['Monster','Ultra','MOU','#8998a7','473 ml',205],
    ['Monster','Mango Loco','MOM','#087bb0','473 ml',215],['Speed','Original','SPE','#b42a3c','250 ml',145]
  ])add('energia','Energéticas',brand,variant,code,'can',color,gold,[[size,price]]);
  for(const [brand,variant,code,shape,color,liquid,price,size='450 ml'] of [
    ['Gin tonic','Clásico','GIN','goblet','#118578',clear,320],['Gin tonic','Pomelo','GIP','goblet','#d35e74','#ffadbd',340],
    ['Gin tonic','Frutos rojos','GIF','goblet','#922e68','#de5482',350],['Fernet','con Coca-Cola','FCO','highball','#574332',cola,290],
    ['Aperol','Spritz','ASP','spritz','#e75815','#fa7512',350],['Campari','con naranja','CAN','highball','#bb3822','#e84319',300],
    ['Mojito','Clásico','MOJ','highball','#22825c',lime,310],['Mojito','Maracuyá','MOMX','highball','#bb8206','#f7c43c',340],
    ['Cuba libre','Ron y cola','CUB','highball','#793920',cola,295],['Caipirinha','Lima','CAI','highball','#6d8f26',lime,315],
    ['Vodka','con energética','VOD','highball','#245396',gold,375],['Whisky','Con hielo','WHI','highball','#8b4b25',amber,310,'60 ml'],
    ['Negroni','Clásico','NEG','highball','#ae2820','#ac331f',355,'120 ml'],['Margarita','Limón','MAR','goblet','#77a440',lime,330,'250 ml'],
    ['Limonada','Menta y jengibre','LIM','highball','#4a9228',lime,180],['Limonada','Frutos rojos','LIF','highball','#ac2857','#f06986',200],
    ['Mojito','Sin alcohol','MOZ','highball','#137150',lime,210],['Pomelada','Sin alcohol','PML','highball','#d66055','#ff9581',185]
  ])add('barra', ['LIM','LIF','MOZ','PML'].includes(code)?'Sin alcohol':'Tragos',brand,variant,code,shape,color,liquid,[[size,price]]);
  const featured=['CCO-600','CCZ-600','FAN-600','SPR-600','PIL-473','GIN-450','VITS-600','ASP-450','COR-330','CEPNAR-1L','FCO-450','HEI-330','SCT-500','LIM-450'];
  const rank=p=>featured.indexOf(p.sku.slice(3))<0?999:featured.indexOf(p.sku.slice(3));
  products.sort((a,b)=>rank(a)-rank(b));
  for(const [i,n] of [[16,3],[34,4],[57,2],[89,5],[108,1],[125,2]])products[i].stock=n;
  globalThis.TukiBebidas={products,suppliers,customers};
})();
