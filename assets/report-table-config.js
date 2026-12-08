'use strict';
window.createWebcamTableConfig = function(options = {}) {

  const key = options.key || 'webcam-report-tables-v1';
  const sources = [
    {name:'材料清单', file:'材料清单.xlsx', columns:['序号','区号','分段号','规格','材质','长度（mm）','数量','单位重量(kg/m)','单根重量(kg)','总重量(kg)','截面周长（m）','单根面积(m2)','总面积(m2)']},
    {name:'型材作业清单', file:'套料报表-2002型材作业清单.xlsx', columns:['序号','区号','分段号','规格','材质','材料数量','材料长度（mm）','组立/分道流向','套料图号','材料利用率','套料序号','零件名','工程号','分段号','流向','长度','零件数量','零件重量','余料编号','余料长度（mm）']}
  ];
  const originalFields = options.fields || [...sources.flatMap((s,si)=>s.columns.map((name,i)=>({id:`${si}:${i}`,name}))), {id:'custom:type',name:'类型'}];
  const fields = [...new Map(originalFields.map(f=>[f.name,originalFields.find(v=>v.name===f.name)])).values()];
  const canonicalId = id => fields.find(f=>f.name===originalFields.find(v=>v.id===id)?.name)?.id;
  const uniqueFields = ids => [...new Set(ids.map(canonicalId).filter(Boolean))];
  const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const reportDefaults = () => [{name:'材料清单',fields:uniqueFields(sources[0].columns.map((_,i)=>`0:${i}`))},{name:'型材作业清单',fields:uniqueFields(sources[1].columns.map((_,i)=>`1:${i}`))}];
  let saved; try { const v=JSON.parse(localStorage.getItem(key)); if(Array.isArray(v)&&v.length&&v.every(t=>typeof t.name==='string'&&Array.isArray(t.fields)&&t.fields.every(id=>originalFields.some(f=>f.id===id)))) saved=v.map(t=>({...t,fields:uniqueFields(t.fields)})); } catch {}
  saved ||= options.defaults ? options.defaults() : reportDefaults();
  const fieldById = id => fields.find(field => field.id === id);
  const defaultColumn = id => ({header:fieldById(id).header || fieldById(id).name,template:`{${fieldById(id).name}}`});
  function columnConfig(table,id){return {...defaultColumn(id),...table.columns?.[id]}}
  // Canonicalize overrides alongside the field IDs used by older configurations.
  saved = saved.map(table => {
    const columns = {};
    for (const [id,value] of Object.entries(table.columns || {})) {
      const canonical = canonicalId(id);
      if(canonical && typeof value?.header === 'string' && typeof value?.template === 'string') columns[canonical] = {header:value.header,template:value.template};
    }
    return {...table,columns};
  });
  const sampleValues = options.samples || {'序号':'1','工程号':'H1234','区号':'1区','分段号':'345','规格':'HP_340x12','材质':'AH32','长度（mm）':'3250','长度':'3250','材料长度（mm）':'12000','数量':'3','材料数量':'1','零件数量':'3','单位重量(kg/m)':'38.2','单根重量(kg)':'124.15','总重量(kg)':'372.45','截面周长（m）':'0.8','单根面积(m2)':'2.6','总面积(m2)':'7.8','组立/分道流向':'CPX','套料图号':'H1234-345-00001','材料利用率':'81.58%','套料序号':'1','零件名':'H1234-345-CPX-001','流向':'CPX','零件重量':'124.15','余料编号':'YL-H1234-345-001','余料长度（mm）':'2210','类型':'CPX'};
  const templateFields = template => [...template.matchAll(/\{([^{}]+)\}/g)].map(match=>match[1]);
  function templateError(template){
    if(!template.trim())return '请填写内容组合';
    const unknown=templateFields(template).find(name=>!fields.some(field=>field.name===name));
    if(unknown)return `无法识别字段「${unknown}」，请使用下方可选字段`;
    if(/[{}]/.test(template.replace(/\{[^{}]+\}/g,'')))return '字段占位符需使用完整的 {字段名称}';
    return '';
  }
  const sampleText = template => template.replace(/\{([^{}]+)\}/g,(_,name)=>sampleValues[name] ?? '—');
  const style=document.createElement('style'); style.textContent=`
  .tc-trigger{height:32px;padding:0 15px;margin-right:16px;color:#e87900;background:#fff;border:1px solid #e87900;border-radius:2px;cursor:pointer;font-size:14px}
  .tc-dialog{width:min(1020px,94vw);max-height:90vh;padding:0;border:0;border-radius:5px;color:#333;box-shadow:0 12px 50px #0003;font:14px Arial,'Microsoft YaHei',sans-serif}.tc-dialog::backdrop{background:#0006}
  .tc-dialog *{box-sizing:border-box}.tc-head{display:flex;justify-content:space-between;align-items:center;padding:19px 24px;border-bottom:1px solid #eee}.tc-head h2{font-size:18px;margin:0}.tc-close{border:0;background:none;font-size:24px;cursor:pointer;color:#777}.tc-body{display:grid;grid-template-columns:220px 1fr;min-height:480px;max-height:65vh;overflow:auto}.tc-side{padding:20px 14px;background:#fafafa;border-right:1px solid #eee}.tc-side button{display:block;width:100%;text-align:left;margin-bottom:8px;padding:11px;border:1px solid #ddd;border-radius:3px;background:white;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.tc-side button[aria-current=true]{border-color:#e87900;background:#fff5e8;color:#cf6b00}.tc-side p{margin:0 0 16px;color:#777}.tc-editor{padding:22px 26px;overflow:auto}.tc-row{display:flex;align-items:center;gap:12px;margin-bottom:18px}.tc-row input{flex:1;min-width:0;height:34px;border:1px solid #ccc;border-radius:3px;padding:0 10px;font:inherit}.tc-dialog button:focus-visible,.tc-dialog input:focus-visible{outline:2px solid #e87900;outline-offset:2px}.tc-remove{border:0;background:none;color:#c33;cursor:pointer}.tc-muted{color:#888;font-size:12px;line-height:1.6}.tc-source{margin:16px 0;border:1px solid #e7e7e7;border-radius:3px}.tc-source summary{cursor:pointer;padding:10px;background:#fafafa;font-weight:600}.tc-checks{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;padding:15px}.tc-checks label{display:flex;align-items:flex-start;gap:6px;font-size:13px;cursor:pointer;line-height:1.4}.tc-checks input{accent-color:#e87900;margin:2px 0}.tc-chips{display:flex;flex-direction:column;gap:7px;padding:12px;background:#fafafa;min-height:52px;margin:10px 0}.tc-chip{display:flex;align-items:center;gap:10px;min-height:40px;background:white;border:1px solid #ddd;border-radius:3px;padding:5px 7px;font-size:12px}.tc-chip button{border:0;background:none;cursor:pointer;padding:0 3px;color:#666}.tc-foot{display:flex;align-items:center;gap:12px;padding:16px 24px;border-top:1px solid #eee}.tc-foot .tc-error{flex:1;color:#c33;font-size:13px}.tc-btn{border:1px solid #ddd;background:white;border-radius:3px;padding:8px 20px;cursor:pointer;font:inherit}.tc-primary{background:#e87900;border-color:#e87900;color:white}.tc-preview{overflow:auto;border:1px solid #eee}.tc-preview table{border-collapse:collapse;white-space:nowrap;font-size:12px}.tc-preview th{padding:10px 15px;background:#fafafa;border-right:1px solid #eee}.tc-preview p{padding:10px;color:#888}.tc-toast{position:fixed;top:85px;left:50%;transform:translateX(-50%);z-index:99999;padding:12px 24px;background:white;border:1px solid #eee;box-shadow:0 4px 18px #0002;color:#388c28}@media(max-width:700px){.tc-body{grid-template-columns:150px 1fr}.tc-checks{grid-template-columns:1fr}.tc-editor{padding:16px}.tc-row{flex-wrap:wrap}}
  .tc-handle{touch-action:none;cursor:grab!important;font-size:22px!important;line-height:24px!important;padding:0 5px!important}.tc-order{width:22px;text-align:center;color:#999;font-variant-numeric:tabular-nums}.tc-field-name{flex:1}.tc-chip.tc-dragging{border-color:#e87900;background:#fff5e8;box-shadow:0 2px 8px #e8790022}.tc-dragging .tc-handle{cursor:grabbing!important}

  .tc-column-source{display:block;color:#999;font-weight:normal;margin-top:4px;overflow-wrap:anywhere}
  .tc-preview td{padding:12px 15px;border-top:1px solid #eee;border-right:1px solid #eee;color:#53647a}
  .tc-field-dialog{width:min(560px,94vw);border:0;border-radius:5px;padding:0;color:#333;font:14px Arial,'Microsoft YaHei',sans-serif;box-shadow:0 12px 50px #0003}
  .tc-field-dialog::backdrop{background:#0005}.tc-field-form{padding:20px 24px}.tc-field-form label{display:block;margin-bottom:8px}
  .tc-field-form input,.tc-field-form textarea{font:inherit;border:1px solid #ccc;border-radius:3px;width:100%;padding:9px 10px;margin-bottom:18px;box-sizing:border-box}
  .tc-field-form textarea{height:90px;resize:vertical}.tc-insert-fields{display:flex;gap:7px;flex-wrap:wrap;margin:12px 0}
  .tc-insert-fields button{border:1px solid #ddd;border-radius:3px;padding:5px 9px;background:#fff;cursor:pointer;font:inherit;font-size:12px}
  .tc-field-sample{padding:13px;background:#fff6e8;border:1px solid #f3d6ad;border-radius:3px;margin-top:16px;overflow-wrap:anywhere}
  .tc-field-error{color:#c33;font-size:12px;min-height:18px;margin-top:10px}.tc-field-dialog .tc-foot{justify-content:flex-end}
  .tc-field-dialog button:focus-visible,.tc-field-dialog input:focus-visible,.tc-field-dialog textarea:focus-visible{outline:2px solid #e87900;outline-offset:2px}
  `;document.head.append(style);
  let modal,draft,index=0,opener,fieldEditor;
  function render(){
    const t=draft[index];
    modal.innerHTML=`<header class="tc-head"><h2 id="tc-title">${esc(options.title || '配置表格')}</h2><button class="tc-close" aria-label="关闭">×</button></header><div class="tc-body"><aside class="tc-side"><p>表格数量：${draft.length}</p>${draft.map((v,i)=>`<button data-tab="${i}" aria-current="${i===index}" title="${esc(v.name)}">${esc(v.name||'未命名表格')} <small>（${v.fields.length}）</small></button>`).join('')}<button data-add>＋ 新增表格</button><span class="tc-muted">按需增减，每个表格独立配置。</span></aside><section class="tc-editor"><div class="tc-row"><label for="tc-name">表格名称</label><input id="tc-name" maxlength="60" value="${esc(t.name)}"><button class="tc-remove" data-delete ${draft.length===1?'disabled':''}>删除表格</button></div><strong>选择字段</strong><p class="tc-muted">${esc(options.description || '已合并两份 Excel 的表头，同名字段仅保留一个，并补充“类型”字段。')}</p><div class="tc-source"><div class="tc-checks">${fields.map(f=>`<label><input type="checkbox" data-field="${f.id}" ${t.fields.includes(f.id)?'checked':''}>${esc(f.name)}</label>`).join('')}</div></div><strong>字段排序（${t.fields.length}）</strong><p class="tc-muted">拖动左侧手柄上下排序，从上到下对应列从左到右。需要时点击编辑修改表头与内容组合。</p><div class="tc-chips" role="list" aria-label="已选字段排序">${t.fields.map((id,i)=>{const f=fields.find(f=>f.id===id);return `<div class="tc-chip" role="listitem" data-sort-id="${id}"><button class="tc-handle" aria-label="拖动排序：${esc(f.name)}" title="拖动上下排序，也可按 Alt + 上下方向键">⠿</button><span class="tc-order">${i+1}</span><span class="tc-field-name">${esc(columnConfig(t,id).header)}<small class="tc-column-source">${esc(columnConfig(t,id).template)}</small></span><button data-edit="${id}">编辑</button><button data-unselect="${id}" aria-label="移除${esc(f.name)}">×</button></div>`}).join('')||'<span class="tc-muted">请至少选择一个字段</span>'}</div><strong>预览</strong><div class="tc-preview"><table><thead><tr>${t.fields.map(id=>`<th>${esc(columnConfig(t,id).header)}</th>`).join('')}</tr></thead><tbody><tr>${t.fields.map(id=>`<td>${esc(sampleText(columnConfig(t,id).template))}</td>`).join('')}</tr></tbody></table><p>示例数据 · 按已选字段顺序显示</p></div></section></div><footer class="tc-foot"><span class="tc-error" role="alert"></span><button class="tc-btn" data-cancel>取消</button><button class="tc-btn tc-primary" data-save>保存配置</button></footer>`;
  }
  function close(){if(fieldEditor){fieldEditor.close();fieldEditor.remove();fieldEditor=null}modal.close();modal.remove();modal=null;opener?.focus()}
  function bindSorting(){
    let moving=null;
    const editor=()=>modal.querySelector('.tc-editor');
    const finish=()=>{
      if(!moving)return;
      draft[index].fields=Array.from(modal.querySelectorAll('[data-sort-id]'),r=>r.dataset.sortId);
      const scroll=editor().scrollTop;moving.classList.remove('tc-dragging');moving=null;render();editor().scrollTop=scroll;
    };
    modal.addEventListener('pointerdown',e=>{
      const handle=e.target.closest('.tc-handle');if(!handle||e.button!==0)return;
      e.preventDefault();moving=handle.closest('[data-sort-id]');moving.classList.add('tc-dragging');modal.setPointerCapture(e.pointerId);
    });
    modal.addEventListener('pointermove',e=>{
      if(!moving)return;e.preventDefault();
      const list=moving.parentElement;
      const next=Array.from(list.children).find(row=>row!==moving&&e.clientY<row.getBoundingClientRect().top+row.getBoundingClientRect().height/2);
      list.insertBefore(moving,next||null);
      list.querySelectorAll('.tc-order').forEach((n,i)=>n.textContent=i+1);
      const bounds=editor().getBoundingClientRect();
      if(e.clientY<bounds.top+50)editor().scrollTop-=18;
      if(e.clientY>bounds.bottom-50)editor().scrollTop+=18;
    });
    modal.addEventListener('pointerup',finish);modal.addEventListener('pointercancel',finish);
    modal.addEventListener('keydown',e=>{
      const h=e.target.closest('.tc-handle');if(!h||!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key))return;
      e.preventDefault();const id=h.closest('[data-sort-id]').dataset.sortId,a=draft[index].fields,i=a.indexOf(id),j=i+(e.key==='ArrowUp'?-1:1);
      if(j<0||j>=a.length)return;[a[i],a[j]]=[a[j],a[i]];const scroll=editor().scrollTop;render();editor().scrollTop=scroll;modal.querySelectorAll('.tc-handle')[j].focus();
    });
  }
  function open(e){if(modal)return;opener=e.currentTarget;draft=structuredClone(saved);index=Math.min(options.activeIndex?.() || 0,draft.length-1);modal=document.createElement('dialog');modal.className='tc-dialog';modal.setAttribute('aria-labelledby','tc-title');document.body.append(modal);render();bindSorting();modal.addEventListener('cancel',e=>{e.preventDefault();close()});modal.addEventListener('input',e=>{if(e.target.id==='tc-name'){draft[index].name=e.target.value;const b=modal.querySelector(`[data-tab="${index}"]`);b.textContent=(e.target.value||'未命名表格')+`（${draft[index].fields.length}）`}});modal.addEventListener('change',e=>{if(e.target.dataset.field){const id=e.target.dataset.field;const a=draft[index].fields;if(e.target.checked)a.push(id);else a.splice(a.indexOf(id),1);render()}});modal.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;const d=b.dataset;
    if(b.classList.contains('tc-close')||'cancel'in d){close();return}
    if('edit'in d){editField(d.edit);return}
    if('tab'in d){index=+d.tab;render()}
    if('add'in d){let n=draft.length+1;while(draft.some(t=>t.name===`表格${n}`))n++;draft.push({name:`表格${n}`,fields:[]});index=draft.length-1;render();modal.querySelector('#tc-name').focus()}
    if('delete'in d&&draft.length>1){draft.splice(index,1);index=Math.min(index,draft.length-1);render()}
    if('unselect'in d){draft[index].fields=draft[index].fields.filter(id=>id!==d.unselect);render()}
    if('save'in d){for(const table of draft){for(const id of table.fields){const column=columnConfig(table,id);const error=!column.header.trim()?'请填写表头名称':templateError(column.template);if(error){index=draft.indexOf(table);render();modal.querySelector('.tc-error').textContent=error;return}}}const names=new Set();for(let i=0;i<draft.length;i++){const t=draft[i];t.name=t.name.trim();let error=!t.name?'请填写表格名称':names.has(t.name)?'表格名称不能重复':!t.fields.length?'请至少选择一个字段':'';if(error){index=i;render();modal.querySelector('.tc-error').textContent=error;return}names.add(t.name)}try{if(options.persist)options.persist(structuredClone(draft),index);else localStorage.setItem(key,JSON.stringify(draft))}catch{modal.querySelector('.tc-error').textContent='保存失败，请检查浏览器存储空间后重试';return}saved=structuredClone(draft);options.onSave?.(structuredClone(saved),index);window.dispatchEvent(new CustomEvent('webcam:report-tables-changed',{detail:structuredClone(saved)}));close();const toast=document.createElement('div');toast.className='tc-toast';toast.setAttribute('role','status');toast.textContent=`已保存 ${saved.length} 个表格的配置`;document.body.append(toast);setTimeout(()=>toast.remove(),2600)}
  });modal.showModal()}

  function editField(id){
    if(fieldEditor)return;
    const table=draft[index],config=columnConfig(table,id);
    const dialog=document.createElement('dialog');
    fieldEditor=dialog;dialog.className='tc-field-dialog';dialog.setAttribute('aria-labelledby','tc-field-title');
    dialog.innerHTML=`<header class="tc-head"><h2 id="tc-field-title">编辑字段</h2><button class="tc-close" data-dismiss aria-label="关闭字段编辑">×</button></header><div class="tc-field-form"><label for="tc-column-header">表头名称</label><input id="tc-column-header" maxlength="100" value="${esc(config.header)}"><label for="tc-column-template">内容组合</label><textarea id="tc-column-template">${esc(config.template)}</textarea><span class="tc-muted">点击插入字段，可在字段之间输入文字、连接符和单位。</span><div class="tc-insert-fields">${fields.map(f=>`<button type="button" data-insert="${f.id}">${esc(f.name)}</button>`).join('')}</div><div class="tc-field-sample"><span class="tc-muted">输出示例</span><div data-sample></div></div><div class="tc-field-error" role="alert"></div></div><footer class="tc-foot"><button class="tc-btn" data-reset>恢复原字段</button><button class="tc-btn" data-dismiss>取消</button><button class="tc-btn tc-primary" data-apply>确定</button></footer>`;
    document.body.append(dialog);
    const header=dialog.querySelector('input'),template=dialog.querySelector('textarea');
    const update=()=>{dialog.querySelector('[data-sample]').textContent=sampleText(template.value);dialog.querySelector('.tc-field-error').textContent=templateError(template.value)};
    const dismiss=()=>{dialog.close();dialog.remove();fieldEditor=null;modal.querySelector(`[data-edit="${id}"]`)?.focus()};
    dialog.addEventListener('cancel',e=>{e.preventDefault();dismiss()});
    dialog.addEventListener('input',update);
    dialog.addEventListener('click',e=>{
      const button=e.target.closest('button');if(!button)return;
      if(button.hasAttribute('data-dismiss')){dismiss();return}
      if(button.hasAttribute('data-reset')){const original=defaultColumn(id);header.value=original.header;template.value=original.template;update();return}
      if(button.dataset.insert){
        const token=`{${fieldById(button.dataset.insert).name}}`;
        template.setRangeText(token,template.selectionStart,template.selectionEnd,'end');update();template.focus();return;
      }
      if(button.hasAttribute('data-apply')){
        const error=!header.value.trim()?'请填写表头名称':templateError(template.value);
        if(error){dialog.querySelector('.tc-field-error').textContent=error;return}
        table.columns ||= {};
        table.columns[id]={header:header.value.trim(),template:template.value};
        const scroll=modal.querySelector('.tc-editor').scrollTop;
        dismiss();render();modal.querySelector('.tc-editor').scrollTop=scroll;modal.querySelector(`[data-edit="${id}"]`)?.focus();
      }
    });
    update();dialog.showModal();header.focus();
  }
  function attach(){const b=Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='返回修改');if(b&&!b.parentElement.querySelector('.tc-trigger')){const a=document.createElement('button');a.className='tc-trigger';a.textContent='配置表格';a.type='button';a.onclick=open;b.before(a)}}
  if(options.attach !== false){new MutationObserver(attach).observe(document.documentElement,{subtree:true,childList:true});attach()}
  return {open};
};
window.createWebcamTableConfig();
