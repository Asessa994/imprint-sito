(function () {
  'use strict';
  window.ImprintLayoutPanel=function(gadgets,stage,onToggle,onChange){
    var api=this,opened=false,selected='notebook',storageKey='imprint.gadget-layout.v1',saved=true;
    var names={cervello:'Cervello',borraccia:'Borraccia',notebook:'Notebook',scatola:'Scatola',gatto:'Scatola con gatto',portatarga:'Targa'};
    var fields=[{key:'x',label:'Orizzontale',min:-100,max:100,step:.1,unit:'%'},{key:'y',label:'Verticale',min:-150,max:150,step:.1,unit:'%'},{key:'size',label:'Dimensione',min:20,max:220,step:1,unit:'%'}];
    var host=document.createElement('div');host.className='layout-tools';
    host.innerHTML='<button class="layout-toggle" type="button" aria-expanded="false" aria-controls="layout-panel" disabled>Regola gadget</button>'+
      '<aside id="layout-panel" class="layout-panel" aria-labelledby="layout-title" hidden><header class="layout-panel-head"><div><h2 id="layout-title">Posiziona i gadget</h2><p id="layout-profile"></p></div><button type="button" class="layout-close" aria-label="Chiudi pannello">×</button></header>'+
      '<div class="layout-panel-body"><label class="layout-select-label" for="layout-gadget">Elemento da regolare</label><select id="layout-gadget"><option value="cervello">Cervello</option><option value="borraccia">Borraccia</option><option value="notebook" selected>Notebook</option><option value="scatola">Scatola</option><option value="gatto">Scatola con gatto</option><option value="portatarga">Targa</option></select>'+
      '<p class="layout-help">Usa i cursori o trascina l’elemento selezionato. Verticale: − sale, + scende.</p><div id="layout-fields"></div><button type="button" id="layout-plate-test" class="layout-primary" hidden>Prova animazione della targa</button>'+
      '<details class="layout-advanced"><summary>Rotazione e sovrapposizione</summary><div id="layout-angle-field"></div><label class="layout-select-label" id="layout-layer-label" for="layout-layer">Livello</label><select id="layout-layer"><option value="1">1 · più indietro</option><option value="2">2</option><option value="3">3</option><option value="4">4</option><option value="5">5 · più avanti</option></select></details>'+
      '<label class="layout-whole"><input id="layout-whole" type="checkbox" checked><span>Mostra modelli interi<small>Il logo diventa trasparente durante la regolazione.</small></span></label>'+
      '<div class="layout-actions"><button type="button" id="layout-reset-item">Ripristina elemento</button><button type="button" id="layout-dock">Sposta pannello a sinistra</button></div>'+
      '<button type="button" id="layout-preview" class="layout-primary">Vedi anteprima finale</button><div class="layout-actions"><button type="button" id="layout-export">Esporta posizioni</button><button type="button" id="layout-import">Importa posizioni</button></div>'+
      '<input type="file" id="layout-file" accept="application/json,.json" hidden><p id="layout-save-state" class="layout-save-state" role="status" aria-live="polite"></p><p class="layout-help">Esporta il file JSON per passarmi la disposizione. Desktop e mobile si salvano separatamente.</p><button type="button" id="layout-reset-all" class="layout-reset-all">Ripristina questo layout</button></div></aside>';
    document.body.appendChild(host);
    var toggle=host.querySelector('.layout-toggle'),panel=host.querySelector('.layout-panel'),select=host.querySelector('#layout-gadget'),whole=host.querySelector('#layout-whole'),state=host.querySelector('#layout-save-state');
    function addField(field,parent){
      var row=document.createElement('div');row.className='layout-field';
      row.innerHTML='<div class="layout-field-head"><label for="layout-'+field.key+'">'+field.label+'</label><div><input id="layout-number-'+field.key+'" type="number" min="'+field.min+'" max="'+field.max+'" step="'+field.step+'" aria-label="'+field.label+' valore"><span>'+field.unit+'</span></div></div><input id="layout-'+field.key+'" type="range" min="'+field.min+'" max="'+field.max+'" step="'+field.step+'">';
      parent.appendChild(row);
      var slider=row.querySelector('input[type=range]'),number=row.querySelector('input[type=number]');
      function apply(input){var value=input.valueAsNumber;if(!Number.isFinite(value))return;var change={};change[field.key]=value;gadgets.updateItem(selected,change);refresh();}
      slider.addEventListener('input',function(){apply(slider);});number.addEventListener('change',function(){apply(number);});
      number.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();apply(number);number.blur();}});
    }
    fields.forEach(function(field){addField(field,host.querySelector('#layout-fields'));});
    fields.push({key:'angle',label:'Rotazione',min:-60,max:60,step:1,unit:'°'});addField(fields[3],host.querySelector('#layout-angle-field'));
    function refresh(){
      var item=gadgets.getItem(selected);select.value=selected;
      var plateSelected=selected==='portatarga';host.querySelector('#layout-plate-test').hidden=!plateSelected;
      host.querySelector('#layout-layer').hidden=plateSelected;host.querySelector('#layout-layer-label').hidden=plateSelected;
      host.querySelector('.layout-advanced summary').textContent=plateSelected?'Rotazione':'Rotazione e sovrapposizione';
      fields.forEach(function(field){host.querySelector('#layout-'+field.key).value=String(item[field.key]);var number=host.querySelector('#layout-number-'+field.key);if(document.activeElement!==number)number.value=String(item[field.key]);});
      host.querySelector('#layout-layer').value=String(item.layer);
      host.querySelector('#layout-profile').textContent=(gadgets.profile==='mobile'?'Mobile':'Desktop')+' · '+stage.clientWidth+' px';
      stage.dataset.selectedGadget=selected;
    }
    function save(){
      try{localStorage.setItem(storageKey,JSON.stringify(gadgets.getSettings()));saved=true;state.textContent='Salvato automaticamente in questo browser.';}
      catch(error){saved=false;state.textContent='Salvataggio locale non disponibile. Esporta le posizioni per conservarle.';}
    }
    function show(value){
      opened=Boolean(value);panel.hidden=!opened;toggle.setAttribute('aria-expanded',String(opened));toggle.textContent=opened?'Chiudi regolazione':'Regola gadget';
      document.documentElement.classList.toggle('layout-editing',opened);onToggle(opened,whole.checked);if(opened){gadgets.select(selected);refresh();}else toggle.focus({preventScroll:true});
    }
    toggle.addEventListener('click',function(){show(!opened);});host.querySelector('.layout-close').addEventListener('click',function(){show(false);});host.querySelector('#layout-preview').addEventListener('click',function(){show(false);});
    select.addEventListener('change',function(){selected=select.value;gadgets.select(selected);refresh();});
    host.querySelector('#layout-plate-test').addEventListener('click',function(){gadgets.playAnimation(selected);});
    host.querySelector('#layout-layer').addEventListener('change',function(e){gadgets.updateItem(selected,{layer:Number(e.target.value)});});
    whole.addEventListener('change',function(){onToggle(opened,whole.checked);});
    host.querySelector('#layout-reset-item').addEventListener('click',function(){gadgets.resetItem(selected);});
    host.querySelector('#layout-reset-all').addEventListener('click',function(){gadgets.resetProfile();});
    host.querySelector('#layout-dock').addEventListener('click',function(e){host.classList.toggle('layout-tools-left');e.target.textContent=host.classList.contains('layout-tools-left')?'Sposta pannello a destra':'Sposta pannello a sinistra';});
    host.querySelector('#layout-export').addEventListener('click',function(){
      var blob=new Blob([JSON.stringify(gadgets.getSettings(),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='imprint-posizioni.json';document.body.appendChild(link);link.click();link.remove();setTimeout(function(){URL.revokeObjectURL(url);},1000);state.textContent='File esportato: imprint-posizioni.json';
    });
    var file=host.querySelector('#layout-file');host.querySelector('#layout-import').addEventListener('click',function(){file.click();});
    file.addEventListener('change',async function(){
      if(!file.files[0])return;
      try{if(file.files[0].size>100000)throw new Error('Il file è troppo grande. Seleziona un JSON di posizioni IMPRINT.');var value=JSON.parse(await file.files[0].text());gadgets.replaceSettings(value);state.textContent='Posizioni importate e '+(saved?'salvate in questo browser.':'applicate. Esportale per conservarle.');}
      catch(error){state.textContent='Importazione non riuscita. '+(error instanceof SyntaxError?'Il file non è un JSON valido.':error.message);}
      file.value='';
    });
    stage.addEventListener('imprint-layout-change',function(){save();refresh();onChange();});
    stage.addEventListener('imprint-layout-resize',refresh);
    stage.addEventListener('imprint-gadget-select',function(event){selected=event.detail;gadgets.select(selected);refresh();});
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&opened){e.preventDefault();show(false);}});
    window.addEventListener('resize',function(){requestAnimationFrame(refresh);});
    try{var stored=localStorage.getItem(storageKey);if(stored)gadgets.replaceSettings(JSON.parse(stored));else state.textContent='Le regolazioni si salvano in questo browser.';}catch(error){state.textContent='Puoi esportare le posizioni per conservarle.';}
    api.setReady=function(){toggle.disabled=false;refresh();};
  };
})();
