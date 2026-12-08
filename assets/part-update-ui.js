import { parseImports, buildRows, differences, geometryDifferences, allocations, evaluate, seedDemo, repairDemo, demoChanges, nameOf, nowText } from './part-update-core.js';

const el = (tag, attrs = {}, children = []) => {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'class') node.className = value;
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  for (const child of [children].flat(Infinity)) if (child !== null && child !== undefined) node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  return node;
};
const button = (label, action, primary = false, disabled = false) => el('button', {
  type: 'button', class: 'pu-button' + (primary ? ' pu-primary' : ''), disabled, onClick: action
}, label);
const checkbox = (label, checked, change, disabled = false, visibleLabel = label) => el('label', { class: 'pu-check' }, [
  el('input', { type: 'checkbox', checked, disabled, 'aria-label': label, onChange: event => change(event.target.checked) }), visibleLabel
]);
const tag = (label, type = '') => el('span', { class: 'pu-tag ' + type }, label);
const table = (headers, rows) => el('div', { class: 'pu-table-scroll' }, el('table', {}, [
  el('thead', {}, el('tr', {}, headers.map(label => el('th', {}, label)))), el('tbody', {}, rows)
]));
const cell = value => el('td', {}, value);
const fmt = value => Number(value).toLocaleString('zh-CN', { maximumFractionDigits: 2 });
const xml = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[char]));
function download(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = el('a', { href: url, download: filename }); a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function drawing(nest) {
  const dto = nest.nestDto, scale = 1060 / dto.profile.rawLength;
  let cursor = 10;
  const bars = dto.parts.flatMap(part => Array.from({ length: part.quantity ?? 1 }, () => {
    const start = part.start ?? cursor, length = Math.max(part.length ?? 0, part.tLength ?? 0);
    cursor = start + length + 10;
    return `<rect x="${40 + start * scale}" y="100" width="${length * scale}" height="64" fill="#fff3d6" stroke="#db8500"/><text x="${40 + (start + length / 2) * scale}" y="90" text-anchor="middle" font-size="11">${xml(part.serialNo)}</text>`;
  }));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1140" height="250"><rect width="100%" height="100%" fill="white"/><text x="40" y="32" font-size="18">${xml(nest.serialNo)} · 模拟图纸，仅供流程演示</text><text x="40" y="58" font-size="13">${xml(dto.profile.dimension)} / ${xml(dto.quality ?? '')} / 母材 ${dto.profile.rawLength} mm</text><rect x="40" y="100" width="1060" height="64" fill="#f1f5f9" stroke="#98a8bb"/>${bars.join('')}<text x="40" y="205" font-size="13">更新时间 ${xml(nest.updateTime)} · 非生产加工图</text></svg>`;
}

let active = null;
export function openPartUpdates({ reload = () => {} } = {}) {
  if (active) { active.focus(); return; }
  if (!document.querySelector('link[data-part-updates]')) document.head.append(el('link', {
    rel: 'stylesheet', href: new URL('./part-update.css', import.meta.url).href, 'data-part-updates': ''
  }));
  const store = window.webcamPreview.partUpdates;
  let base = store.snapshot(), revision = store.revision, rows = [], parsed = { invalid: [], warnings: [] };
  let lengths = {}, extraRemovals = new Set(), busy = false, notice = '', error = '', showHistory = false, undoConfirm = false, applied = null, showUnchanged = false;
  let moreOpen=false, detailView=null, sampleCase="base", previewImportTime=nowText();
  const expandedPartInfo=new Set();
  const previousFocus = document.activeElement;
  const overlay = el('div', { class: 'pu-overlay' });
  const dialog = el('section', { class: 'pu-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': '零件信息更新', tabIndex: -1 });
  active = dialog; overlay.append(dialog); document.body.append(overlay);
  const close = () => { overlay.remove(); active = null; previousFocus?.focus(); };
  dialog.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !busy) { if(detailView){detailView=null;render();}else close(); }
    if (event.key === 'Tab') {
      const nodes = [...dialog.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),summary,a[href]')].filter(node => node.getClientRects().length);
      if (!nodes.length) return;
      if (event.shiftKey && document.activeElement === nodes[0]) { event.preventDefault(); nodes.at(-1).focus(); }
      else if (!event.shiftKey && document.activeElement === nodes.at(-1)) { event.preventDefault(); nodes[0].focus(); }
    }
  });
  const plan = () => evaluate(base, rows, { lengths, extraRemovals: [...extraRemovals] });
  const refreshBase = () => { base = store.snapshot(); revision = store.revision; lengths = {}; extraRemovals.clear(); };
  async function perform(action) {
    if (busy) return;
    busy = true; error = ''; render();
    try { await action(); } catch (failure) { error = failure.message; }
    finally { busy = false; render(); }
  }
  function accept(result) {
    parsed = result; refreshBase(); rows = buildRows(base, result.parts); applied = null;
    previewImportTime=nowText();
    expandedPartInfo.clear();
    notice = '';detailView=null;showHistory=false;moreOpen=false;showUnchanged=false;
  }
  async function sample() {
    const response = await fetch(new URL('../mock-files/part-update/2012-CPA4_S9P.gen', import.meta.url));
    if (!response.ok) throw new Error('无法读取示例文件');
    return parseImports([{ name: '2012-CPA4_S9P.gen', text: await response.text() }]);
  }
  async function readFiles(files) {
    if (!files.length) return;
    if ([...files].reduce((sum, file) => sum + file.size, 0) > 100 * 1024 * 1024) throw new Error('单批文件不能超过100 MiB');
    const contents = [];
    for (const file of files) {
      const bytes = await file.arrayBuffer(); let source;
      try { source = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
      catch { source = new TextDecoder('gb18030').decode(bytes); }
      contents.push({ name: file.name, text: source });
    }
    accept(parseImports(contents));
  }
  function exportDiffs() {
    const headers = ['零件名', '状态', '字段', '原值', '导入值', '原数量', '原已套', '导入数量', '同步数量', '受影响套料'];
    const lines = rows.flatMap(row => {
      const diffs = row.old ? differences(row.old, row.incoming).flatMap(diff=>diff.key==='geometry'?geometryDifferences(diff.before,diff.after):[diff]) : [];
      return (diffs.length ? diffs : [{ label: row.old ? '数量' : '新增', before: row.old?.quantity ?? '', after: row.incoming.quantity }])
        .map(diff => [row.key, row.status, diff.label, diff.key === 'geometry' ? '原工艺数据' : diff.before,
          diff.key === 'geometry' ? '工艺数据变化' : diff.after, row.old?.quantity ?? '', row.old?.nestedNum ?? 0, row.incoming.quantity,
          row.sync ? '是' : '否', [...new Set(allocations(base, row.key).map(item => item.nestNo))].join('；')]);
    });
    const quote = value => '"' + String(value ?? '').replace(/^[=+\-@]/, "'$&").replaceAll('"', '""') + '"';
    download('零件差异清单.csv', '\uFEFF' + [headers, ...lines].map(line => line.map(quote).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
    notice = '已导出差异清单，未应用更新。'; render();
  }
  async function apply() {
    const result = evaluate(base, rows, { lengths, extraRemovals: [...extraRemovals], version: crypto.randomUUID() });
    if (result.errors.length) throw new Error('请先处理受影响套料中的冲突');
    if (!result.changed.length && !result.removals.length) throw new Error('当前选择没有需要应用的变化');
    store.commit(result.next, { kind: 'update', title: '零件导入更新', timestamp: result.timestamp,
      changes: result.changed, impacts: result.impacts }, revision);
    applied = result; rows = []; parsed = { invalid: [], warnings: [] }; refreshBase();
    notice = `已更新 ${result.changed.length} 种零件、${result.impacts.length} 个套料，移出 ${result.removals.length} 个实例。重算和生成均为模拟。`;
    await reload();
  }
  function historyPanel() {
    const history = store.history().reverse(), panel = el('section', { class: 'pu-section' }, el('h3', {}, '更新记录'));
    panel.append(el('p', { class: 'pu-muted' }, '本机浏览器保存最近8次更新及撤销快照。撤销恢复零件、数量、套料分配和输出状态。'));
    if (!history.length) panel.append(el('p', {}, '暂无更新记录。'));
    for (const [index, entry] of history.entries()) panel.append(el('div', { class: 'pu-history-entry' }, [
      el('div', {}, [el('strong', {}, entry.title), '　', entry.timestamp,
        el('div', { class: 'pu-muted' }, entry.changes?.map(change => `${change.name}：${change.before} → ${change.after}件`).join('；') || '建立示例旧版零件与关联套料')]),
      index === 0 ? button('撤销本次更新', () => { undoConfirm = !undoConfirm; render(); }, false, entry.afterRevision !== store.revision) : null
    ]));
    if (history[0] && history[0].afterRevision !== store.revision) panel.append(el('p', { class: 'pu-muted' }, '更新后已有其他资源编辑，不能直接撤销，以免覆盖后续操作。'));
    if (undoConfirm) panel.append(el('div', { class: 'pu-warning' }, [
      '确认撤销最近一次更新并恢复到更新前？ ', button('确认撤销', () => perform(async () => {
        store.undo(); undoConfirm = false; applied = null; rows = []; refreshBase();
        notice = '已撤销最近一次更新，恢复原零件及关联套料。'; await reload();
      }), true), ' ', button('保留更新', () => { undoConfirm = false; render(); })
    ]));
    return panel;
  }
  async function loadDemo() {
    if(sampleCase!=="base")return loadVariant();
    const result=await sample(),state=store.snapshot();
    const repaired=repairDemo(state,result.parts);
    if(JSON.stringify(repaired)!==JSON.stringify(state)){
      store.commit(repaired,{kind:'demo',title:'载入并修复示例关联套料',timestamp:nowText()},store.revision);
      await reload();
    }
    accept(demoChanges(store.snapshot(),result));
  }


  async function loadVariant(){
    const source=(await sample()).parts.slice(0,3);
    if(sampleCase==='new'){
      const existing=new Set(store.snapshot().parts.map(nameOf));
      let index=1,name;
      do{name='H1234-345-CPX-NEW-'+String(index++).padStart(3,'0');}while(existing.has(name));
      accept({parts:[{...source[0],name,shipNo:'H1234',blockNo:'345',workingLocation:'CPX',
        profileName:'HP_340x12',quality:'AH32',length:1850,tLength:1850,quantity:3,geometry:'',sourceFile:'新增零件示例.gen'}],invalid:[],warnings:[]});
      return;
    }
    const keys={geometry:'GEO',attribute:'ATTR',quantity:'QTY',boundary:'NEW',short:'SHORT'};
    const incoming=source.map((p,i)=>({...p,name:'演示-'+keys[sampleCase]+'-'+(i+1),length:1000,tLength:1000,quantity:[10,3,1][i],geometry:'',workingLocation:'CPX'}));
    if(sampleCase==='short'){incoming.splice(1);incoming[0].length=incoming[0].tLength=6505.16;}
    const state=store.snapshot();
    const names=new Set(incoming.map(p=>p.name));
    const cleaned=structuredClone(state);
    cleaned.parts=cleaned.parts.filter(p=>!names.has(nameOf(p)));
    cleaned.nests=cleaned.nests.filter(n=>!n.nestDto.parts.some(p=>names.has(p.serialNo)));
    const baseline=seedDemo(cleaned,incoming);
    // Each variant owns its sample records; unrelated resources stay in place.
    const sampleParts=baseline.parts.filter(p=>names.has(nameOf(p)));
    const demoNests=baseline.nests.filter(n=>n.nestDto.parts.some(p=>names.has(p.serialNo)));
    demoNests.forEach((n,i)=>{n.id=n.serialNo='演示-'+keys[sampleCase]+'-套料-'+(i+1);n.nestDto.serialNo=n.serialNo;});
    sampleParts.forEach(p=>{p.length=p.tLength=sampleCase==='short'?6505.16:1000;p.quality='AH32';p.workingLocation='CPX';});
    demoNests.forEach(n=>{n.nestDto.quality='AH32';n.nestDto.profile.rawLength=sampleCase==='short'?26301:10000;let cursor=10;n.nestDto.parts.forEach(p=>{const resource=sampleParts.find(r=>nameOf(r)===p.serialNo);p.length=p.tLength=resource.length;p.quality='AH32';p.start=cursor;p.end=cursor+p.length;cursor=p.end+10;});n.nestDto.profile.usedLength=cursor;n.nestDto.profile.restLength=n.nestDto.profile.rawLength-cursor;});
    if(sampleCase==='quantity'){
      const template=structuredClone(demoNests[0]);
      baseline.nests=baseline.nests.filter(n=>!demoNests.includes(n));
      sampleParts.forEach((p,i)=>{
        p.quantity=p.count=10;p.nestedNum=8;
        for(let j=0;j<2;j++){
          const n=structuredClone(template);n.id=n.serialNo='演示-QTY-套料-'+(i+1)+'-'+(j+1);n.nestDto.serialNo=n.serialNo;
          n.nestDto.parts.forEach((unit,k)=>{unit.id=n.id+':'+k;unit.serialNo=nameOf(p);unit.resourceId=p.id;});baseline.nests.push(n);
        }
        incoming[i].quantity=[11,9,1][i];incoming[i].quality='AH32';
      });
    }else if(sampleCase==='geometry')incoming.forEach((p,i)=>{p.quality='AH32';p.geometry=['ENDCUT=NEW','BEVEL=45','HOLE=NEW\nREVERSE_LINE=NEW'][i];});
    else if(sampleCase==='attribute'){
      incoming.forEach(p=>p.quality='AH32');incoming[0].profileName='HP_340x12';incoming[1].palletNo='TP-02';incoming[2].assembly='A02';
    }else if(sampleCase==='boundary'){
      baseline.parts=baseline.parts.filter(p=>nameOf(p)!==incoming[0].name);
      baseline.nests=baseline.nests.filter(n=>!n.nestDto.parts.some(p=>p.serialNo===incoming[0].name));
      incoming[0].quantity=3;incoming[1].quality='AH32';incoming.splice(2);
    }else if(sampleCase==='short'){incoming[0].length=incoming[0].tLength=6605.16;incoming[0].quality='AH32';}
    // Keep incoming attributes consistent unless the variant changes them explicitly.
    for(const p of incoming){const old=sampleParts.find(r=>nameOf(r)===p.name);if(old&&sampleCase!=='attribute')p.workingLocation=old.workingLocation;}
    store.commit(baseline,{kind:'demo',title:'载入'+keys[sampleCase]+'示例',timestamp:nowText()},store.revision);
    await reload();
    accept({parts:incoming,invalid:sampleCase==='boundary'?[{file:'异常示例.gen',record:3,error:'长度无效，已跳过此条'}]:[],warnings:[]});
  }
  const rowGroup=row=>!row.old?'new':!row.incoming.blockNo||differences(row.old,row.incoming).length||row.old.quantity!==row.incoming.quantity?'changed':'same';
  // Field names and order follow the original ImportSuccessModal (确认导入).
  const importPartFields=[
    ['零件编号',row=>row.key],['零件长度mm',row=>fmt(row.incoming.length)],
    ['工程号',row=>row.incoming.shipNo],['分段号',row=>row.incoming.blockNo],
    ['流向',row=>row.incoming.workingLocation],['规格',row=>row.incoming.profileName],
    ['材质',row=>row.incoming.quality],['来源文件',row=>row.incoming.sourceFile??row.incoming.sourceNest],
    ['导入时间',row=>row.incoming.createTime??previewImportTime]
  ];
  function viewImportPart(row){
    const previous=document.activeElement;
    const popup=el('dialog',{class:'pu-native-detail pu-import-part-detail','aria-label':'导入零件详情'});
    popup.append(el('header',{class:'pu-native-detail-head'},[
      el('strong',{},'零件详情 · '+row.key),button('关闭',()=>popup.close())
    ]),el('div',{class:'pu-native-detail-content'},[
      table(['字段','内容'],[...importPartFields.map(([label,value])=>[label,value(row)??'—']),['数量',row.incoming.quantity]].map(values=>el('tr',{},values.map(cell))))
    ]));
    popup.addEventListener('close',()=>{popup.remove();previous?.focus()},{once:true});
    document.body.append(popup);popup.showModal();
  }
  function newPartsTable(items){
    const all=checkbox('全选新增零件',items.every(row=>row.selected),checked=>{items.forEach(row=>row.selected=checked);render()},busy,'');
    const grid=table([all,...importPartFields.map(([label])=>label),'数量','零件详情'],items.map(row=>el('tr',{},[
      cell(checkbox('新增 '+row.key,row.selected,checked=>{row.selected=checked;render()},busy,'')),
      ...importPartFields.map(([label,value])=>cell(label==='分段号'&&(!row.incoming.blockNo||row.manualBlock)?
        el('input',{class:'pu-input',value:row.incoming.blockNo,'aria-label':row.key+' 分段号',placeholder:'请补充分段号',onChange:event=>{row.incoming.blockNo=event.target.value.trim();row.manualBlock=true;render()}}):value(row)||'—')),
      cell(row.incoming.quantity),
      cell(button('查看',()=>viewImportPart(row),false,busy))
    ])));
    grid.classList.add('pu-import-parts-table','pu-new-parts-table');return grid;
  }
  function groupTable(current,visible,title){
    const compact=visible.some(row=>rowGroup(row)!=='same');
    const selectable=visible.filter(row=>rowGroup(row)!=='same');
    const all=selectable.length?checkbox('全选'+title,selectable.every(row=>row.selected),checked=>{for(const row of selectable)row.selected=checked;render()},busy,''):checkbox('无变化零件不需要更新',false,()=>{},true,'');
    const headers=compact?[all,'零件编号','变更内容','数量对比','同步导入数量','套料处理结果','零件详情']:[all,...importPartFields.map(([label])=>label),'变更内容','数量对比','同步导入数量','套料处理结果','零件详情'];
    const grid=table(headers,visible.flatMap(row=>{
      const diffs=row.old?differences(row.old,row.incoming):[];
      const meaningful=diffs.filter(diff=>diff.key!=='tLength'||!diffs.some(d=>d.key==='length'));
      const next=current.next.parts.find(part=>nameOf(part)===row.key);
      const impacts=current.impacts.filter(item=>item.names.includes(row.key));
      const removed=current.removals.filter(key=>allocations(base,row.key).some(item=>item.key===key)).length;
      const overflow=impacts.reduce((sum,item)=>sum+(item.overflowRemovals??[]).filter(key=>allocations(base,row.key).some(a=>a.key===key)).length,0);
      const result=el('div',{class:'pu-cell-result'});
      if(impacts.length)result.append(button(impacts.length+' 个套料',()=>{detailView={key:row.key};render()}));
      const incompatible=diffs.some(d=>['profileName','quality'].includes(d.key));
      const geometry=diffs.some(d=>['length','tLength','geometry'].includes(d.key));
      const description=rowGroup(row)==='same'?'保留现有零件及套料。':!row.selected?'本次不更新':!row.old?'按导入数量创建，全部进入待套料池。':!current.changed.some(c=>c.name===row.key)?'保留原数量，套料不变。':incompatible?'零件移出原母材，回到待套料池。':overflow?'母材不足，'+overflow+' 件零件移出母材，回到待套料池。':removed?'移出超出的 '+removed+' 件，自动重算。':geometry?'自动重算排布和利用率。':diffs.length?'只刷新属性与清单，排布不变。':'保留套料分配，更新待套数量。';
      result.append(el('span',{class:overflow?'pu-shortage':''},description));
      if(row.selected&&next&&(row.sync||overflow||incompatible))result.append(el('small',{},'更新后 '+next.quantity+' 件 · 已套 '+next.nestedNum+' 件 · 待套 '+(next.quantity-next.nestedNum)+' 件'));
      if(impacts.some(i=>i.published))result.append(el('small',{},'已发布套料保持发布状态，刷新更新日期。'));
      const change=el('div',{class:'pu-diff-cell'},!row.old?'首次导入':meaningful.length?meaningful.map(d=>el('div',{},d.key==='geometry'?'端切／坡口／孔／逆直线工艺变化':d.label+' '+(d.before||'空')+' → '+(d.after||'空')+(['length','tLength'].includes(d.key)?' mm':''))):row.old.quantity!==row.incoming.quantity?'仅导入数量变化':'无变化');
      if(!row.incoming.blockNo||row.manualBlock)change.append(el('label',{class:'pu-block-repair'},['分段号',el('input',{class:'pu-input',value:row.incoming.blockNo,'aria-label':row.key+' 分段号',placeholder:'请补充分段号',onChange:event=>{row.incoming.blockNo=event.target.value.trim();row.manualBlock=true;render()}})]));
      const open=expandedPartInfo.has(row.key),infoId='pu-part-info-'+encodeURIComponent(row.key);
      const toggle=button(open?'收起':'展开',()=>{
        if(open)expandedPartInfo.delete(row.key);else expandedPartInfo.add(row.key);render();
      },false,busy);
      toggle.setAttribute('aria-label',(open?'收起':'展开')+' '+row.key+' 的其他信息');
      toggle.setAttribute('aria-expanded',String(open));toggle.setAttribute('aria-controls',infoId);
      const main=el('tr',{},[
        cell(checkbox('更新 '+row.key,row.selected,checked=>{row.selected=checked;render()},busy||rowGroup(row)==='same','')),
        ...(compact?[cell(row.key)]:importPartFields.map(([,value])=>cell(value(row)||'—'))),
        cell(change),
        cell(el('div',{},['现有 '+(row.old?.quantity??0)+' 件',el('small',{},'导入 '+row.incoming.quantity+' 件')])),
        cell(checkbox('同步 '+row.key+'数量',row.sync,checked=>{row.sync=checked;row.removals=null;render()},busy||!row.old||!row.selected||rowGroup(row)==='same'||row.old.quantity===row.incoming.quantity,'')),
        cell(result),
        cell(compact?toggle:button('查看',()=>viewImportPart(row),false,busy))
      ]);
      if(!compact||!open)return [main];
      const info=el('div',{class:'pu-expanded-info',id:infoId},[
        el('h4',{},'本次导入信息'),
        el('div',{class:'pu-expanded-fields'},[
          ...importPartFields.map(([label,value])=>el('div',{},[el('span',{},label),el('strong',{},value(row)||'—')])),
          el('div',{},[el('span',{},'数量'),el('strong',{},row.incoming.quantity)])
        ])
      ]);
      return [main,el('tr',{class:'pu-expanded-row'},el('td',{colSpan:headers.length},info))];
    }));
    grid.classList.add('pu-import-parts-table','pu-existing-parts-table');
    if(compact)grid.classList.add('pu-changed-parts-table');
    return grid;
  }
  function compactTable(current){
    const groups=[
      {key:'new',title:'新增零件',note:'尚不存在的零件，按导入数量新增，进入待套料池。'},
      {key:'changed',title:'有变化的零件',note:'勾选需要覆盖的零件，数量默认保留，可选择同步导入数量。'},
      {key:'same',title:'无变化的零件',note:'与现有数据一致，保留原样。'}
    ];
    const sections=groups.map(group=>{
        const items=rows.filter(row=>rowGroup(row)===group.key);
        const content=[
          group.key==='new'?null:el('p',{class:'pu-group-note'},group.note),
          items.length?(group.key==='new'?newPartsTable(items):groupTable(current,items,group.title)):el('p',{class:'pu-group-empty'},'本次没有'+group.title+'。')
        ];
        if(group.key==='same')return el('details',{class:'pu-import-group pu-unchanged-group',open:showUnchanged,onToggle:event=>{showUnchanged=event.target.open;}},[
          el('summary',{},group.title+'（'+items.length+'）'),...content
        ]);
        return el('section',{class:'pu-import-group','data-group':group.key},[el(group.key==='new'?'h3':'h4',{},group.title+'（'+items.length+'）'),...content]);
      });
    return el('section',{class:'pu-groups'},[
      sections[0],
      el('section',{class:'pu-existing-group','data-group':'existing'},[
        el('h3',{},'已有零件（'+rows.filter(row=>!!row.old).length+'）'),
        el('div',{class:'pu-existing-children'},[sections[1],sections[2]])
      ]),
      current.errors.length?el('div',{class:'pu-error',role:'alert'},current.errors.map(message=>el('div',{},message))):null
    ]);
  }
  function nestDetails(current){
    const row=rows.find(r=>r.key===detailView.key);if(!row)return null;
    const impacts=current.impacts.filter(item=>item.names.includes(row.key));
    const section=el('section',{class:'pu-nest-detail',tabIndex:-1,'aria-label':'影响套料详情'},[
      el('div',{class:'pu-panel-title'},[el('h3',{},row.key+' 的影响套料（'+impacts.length+' 个）'),button('关闭详情',()=>{detailView=null;render()})])
    ]);
    section.append(...impacts.map(item=>el('div',{class:'pu-impact-item'},[
      el('strong',{},item.serialNo)
    ])));return section;
  }

  function render(){
    const scroll=dialog.querySelector('.pu-body')?.scrollTop??0;
    const focused=document.activeElement?.getAttribute('aria-label');
    const current=plan();
    const counts={new:0,changed:0,same:0};rows.forEach(row=>counts[rowGroup(row)]++);
    dialog.replaceChildren();
    dialog.append(el('header',{class:'pu-header'},[
      el('div',{class:'pu-header-title'},[el('h2',{},'导入零件'),tag('模拟预览')])
    ]));
    const body=el('div',{class:'pu-body'});
    const fileInput=el('input',{type:'file',multiple:true,accept:'.gen,.pls,.pls2',hidden:true,
      onChange:event=>perform(()=>readFiles([...event.target.files]))});
    const toolbar=el('div',{class:'pu-toolbar'},[
      button(busy?'读取中…':'选择文件',()=>fileInput.click(),true,busy),
      button('载入示例',()=>perform(loadDemo),false,busy),
      el('select',{class:'pu-input','aria-label':'切换示例',disabled:busy,onChange:event=>{sampleCase=event.target.value;perform(loadDemo)}},[
        ['base','长度、材质与类型'],['new','新增零件'],['geometry','端切、坡口与孔'],['attribute','规格与属性'],['quantity','数量增加与减少'],['boundary','新增、无变化与异常'],['short','母材不足']
      ].map(([value,label])=>el('option',{value,selected:sampleCase===value},label))),
      el('span',{class:'pu-file-summary'},rows.length?`共 ${rows.length} 种零件 · 新增 ${counts.new} 种 · 已有 ${counts.changed+counts.same} 种（有变化 ${counts.changed} 种，无变化 ${counts.same} 种）`:'GEN / PLS / PLS2'),

    ]);
    body.append(fileInput,toolbar);
    if(notice)body.append(el('div',{class:'pu-notice',role:'status'},notice));
    if(error)body.append(el('div',{class:'pu-error',role:'alert'},error));
    if(parsed.invalid.length)body.append(el('details',{class:'pu-warning'},[
      el('summary',{},`${parsed.invalid.length} 条记录未匹配或解析失败，不会应用`),
      ...parsed.invalid.map(item=>el('p',{},item.file+(item.record?' · 记录'+item.record:'')+'：'+item.error))
    ]));
    if(showHistory)body.append(historyPanel());
    else if(rows.length){
      body.append(compactTable(current));
      if(detailView)body.append(nestDetails(current));
    }else if(!applied)body.append(el('div',{class:'pu-empty'},[
      el('div',{class:'pu-empty-bars','aria-hidden':'true'},[el('span'),el('span'),el('span')]),
      el('h3',{},'选择需要更新的零件文件'),el('p',{class:'pu-muted'},'导入后选择要更新的零件，核对数量和套料处理结果。'),
      el('p',{class:'pu-muted'},'载入示例会加入8种演示零件及3个套料。')
    ]));
    if(parsed.warnings.length)body.append(el('details',{class:'pu-source-notes'},[
      el('summary',{},'文件解析说明'),...parsed.warnings.map(message=>el('p',{},message))
    ]));
    if(applied&&!showHistory)body.append(el('section',{class:'pu-complete'},[
      el('h3',{},'更新完成'),el('p',{class:'pu-muted'},'零件与套料已同步，已发布状态保留。'),
      el('details',{},[el('summary',{},`模拟输出（${applied.impacts.length} 个套料）`),...applied.impacts.map(impact=>{
        const nest=applied.next.nests.find(nest=>nest.id===impact.id);
        return el('div',{class:'pu-output'},[el('strong',{},impact.serialNo),
          button('下载模拟图纸',()=>download(impact.serialNo+'.demo.svg',drawing(nest),'image/svg+xml')),
          button('下载模拟 nest',()=>download(impact.serialNo+'.demo.nest',JSON.stringify({simulation:true,notice:'仅供流程演示，非生产加工文件',
            serial_number:nest.serialNo,quality:nest.nestDto.quality,profile:nest.nestDto.profile,parts:nest.nestDto.parts,updated_at:nest.updateTime},null,2),'application/json'))]);
      })])
    ]));
    dialog.append(body,el('footer',{class:'pu-footer'},[
      el('span',{class:'pu-muted'},busy?'处理中…':rows.length?`将更新 ${current.changed.length} 种零件 · 影响 ${current.impacts.length} 个套料`:'仅供流程演示'),
      el('div',{class:'pu-inline'},[button('取消',close,false,busy),
        button('确认更新',()=>perform(apply),true,busy||showHistory||!!current.errors.length||(!current.changed.length&&!current.removals.length))])
    ]));
    body.scrollTop=scroll;
    if(detailView)requestAnimationFrame(()=>body.querySelector('.pu-nest-detail')?.scrollIntoView({block:'nearest'}));
    if(focused){const node=[...dialog.querySelectorAll('[aria-label]')].find(node=>node.getAttribute('aria-label')===focused);node?.focus({preventScroll:true})}
  }
  render();dialog.focus();
}
