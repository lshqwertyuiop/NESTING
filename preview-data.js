
(() => {
  const profile = {id:'hp340',name:'HP_340x12'};
  const catalog = {
    H1234: {'1区':['345','346'],'2区':['351','352']},
    H1235: {'1区':['345','347'],'2区':['361','362']}
  };
  const flows=['CPX','CPZ'];
  const lengths=[1850,2410,3250,2870,3980,4650,3520,2140,3060];
  const parts=[];
  const node=(id,nodeName,nodeLevel,parentId,children,extra={})=>({
    id,key:id,nodeName,nodeLevel,parentId,pieceId:null,children,...extra
  });
  const tree=Object.entries(catalog).map(([shipNo,areas],shipIndex)=>{
    const shipId=shipNo;
    const blockNodes=Object.entries(areas).flatMap(([areaCode,blocks],areaIndex)=>
      blocks.map((blockNo,blockIndex)=>{
        const blockId=shipId+'-'+areaCode+'-'+blockNo;
        const flowNodes=flows.map((workingLocation,flowIndex)=>{
          const flowId=blockId+'-'+workingLocation;
          const leaves=Array.from({length:3},(_,index)=>{
            const id=flowId+'-'+String(index+1).padStart(3,'0');
            const length=lengths[(shipIndex+areaIndex*2+blockIndex*3+flowIndex*2+index)%lengths.length];
            const quantity=3+index;
            const nestedNum=index===0&&flowIndex===1?quantity:index===1?2:0;
            const part={id,pieceId:id,serialNumber:id,name:id,partName:id,nodeName:id,
              replacedOnImport:id==='H1234-1区-345-CPX-002',
              profile,profileId:profile.id,profileName:profile.name,quality:'AH32',
              length,tLength:length,count:quantity,quantity,nestedNum,shipNo,areaCode,blockNo,blockId,workingLocation,
              palletNo:'TP-'+blockNo+'-'+workingLocation,
              createTime:'2026-11-'+String(2+shipIndex+areaIndex+blockIndex+index).padStart(2,'0')+' '+(flowIndex?'14:30':'09:15')+':00',
              nestStatus:nestedNum===quantity?'已套料':nestedNum?'部分套料':'未套料'};
            parts.push(part);
            return {...part,key:id,parentId:flowId,nodeLevel:4,children:[],
              payload:{dimension:profile.name,length}};
          });
          return node(flowId,workingLocation,3,blockId,leaves,{levelType:'workingLocation'});
        });
        return node(blockId,blockNo,2,shipId,flowNodes,{levelType:'blockNo',areaCode});
      })
    );
    return node(shipId,shipNo,1,'root',blockNodes,{levelType:'shipNo'});
  });
  const names=['nestingManagement','nestManagement','nestManagementIndex','partConfig','nestingResult','taskManagement','materialResource'];
  const fixtures={
    '/configuration/projectName':'ShanHaiGuan', '/version':'演示',
    '/user/userInfo':{id:'demo',name:'演示用户',userName:'演示用户',workNo:'OP0410',roleIdList:['demo']},
    '/role/getRole':{id:'demo',name:'演示角色',permissionDefinitionRecordList:names.map(name=>({name}))},
    '/pieceCatalog/tree':tree, '/pieceCatalog/catalogTree':tree,
    '/profile/queryAll':[profile], '/profileType/list':[], '/profile/qualitys':['AH32'],
    '/profile/quality/options':[{label:'AH32',value:'AH32'}],
    '/customNest/configInfo':{}, '/nestLib/defaultSeqId':'00001',
    '/nestLib/pageList':{count:0,data:[]},
    '/consumable/queryEarlyWarn':[], '/consumable/torchMonitor':[], '/scene/info':{}, '/workStation/info':{}
  };

  // Shared material resource fixtures for local preview only.
  const materialRows = [
    {id:'demo-material-1',profileId:profile.id,profileName:profile.name,profileType:'HP',length:12000,quality:'AH32',stock:12,available:12,isRemnant:false,locked:false,occupied:false},
    {id:'demo-material-2',profileId:profile.id,profileName:profile.name,profileType:'HP',length:3250,quality:'AH32',stock:3,available:3,isRemnant:true,locked:false,occupied:false},
    {id:'demo-material-3',profileId:profile.id,profileName:profile.name,profileType:'HP',length:2410,quality:'AH32',stock:1,available:0,isRemnant:true,locked:true,occupied:false},
    {id:'demo-material-4',profileId:profile.id,profileName:profile.name,profileType:'HP',length:14000,quality:'AH32',stock:2,available:0,isRemnant:false,locked:false,occupied:true}
  ].map(row=>({...row,projectId:'H1234',shipNo:'H1234',blockId:'H1234-1区-345',blockNo:'345',createTime:'2026-12-01 09:00:00'}));
  const unfoldedProfile = {id:'cu30090',name:'CU 300+90'};
  fixtures['/profile/queryAll'].push(unfoldedProfile);
  const resourceSeed=window.webcamNestSeed;
  let resourceRows=structuredClone(resourceSeed?.rows??[]);
  function resourceGroup(row) {
    const {shipNo,blockNo,areaCode}=row.nestDto;
    const type=areaCode?'areaCode':'blockNo',code=areaCode||blockNo;
    return {shipNo,type,code,path:[shipNo,type,code].map(encodeURIComponent).join(':')};
  }
  function resourceTree(filter) {
    const ships=new Map(),groups=new Map();
    for(const row of resourceRows){
      if(!matchesResource(row,filter.nodeName))continue;
      const {shipNo,type,code,path}=resourceGroup(row);
      if(!ships.has(shipNo))ships.set(shipNo,{nodeName:shipNo,path:encodeURIComponent(shipNo),levelType:'shipNo',children:[]});
      if(!groups.has(path)){
        const group={nodeName:code,path,levelType:type,children:[],replacementRows:[]};
        ships.get(shipNo).children.push(group);groups.set(path,group);
      }
      if(row.replacedOnImport){const {id,updateTime,replacementVersion}=row;groups.get(path).replacementRows.push({id,updateTime,replacementVersion,replacedOnImport:true})}
    }
    return [...ships.values()];
  }
  function matchesResource(row,query='') {
    return row.serialNo.toLowerCase().includes(String(query??'').trim().toLowerCase());
  }
  const jsonUrl=data=>'data:application/json,'+encodeURIComponent(JSON.stringify(data));
  function resourceDetails(id) {
    const row=resourceRows.find(row=>row.id===id);
    if(!row) return null;
    if(row.nestDto.importedNest) return row;
    if(row.nestDto.unfoldedSvg) return {...row,workOrderNo:'DEMO-'+row.nestDto.blockNo};
    const length=row.nestDto.profile.rawLength;
    const points=[[0,0,0],[length,0,0],[length,340,0],[0,340,0],[0,0,12],[length,0,12],[length,340,12],[0,340,12]];
    const triangles=[[0,1,2],[0,2,3],[4,6,5],[4,7,6],[0,4,5],[0,5,1],[1,5,6],[1,6,2],[2,6,7],[2,7,3],[3,7,4],[3,4,0]];
    return {...row,workOrderNo:'DEMO-'+row.nestDto.blockNo,
      workpieceData:jsonUrl({mesh:{vertices:points.map(([x,y,z])=>({x,y,z})),faces:triangles.map(vertex_indices=>({vertex_indices})),normal:[]}}),
      geomotryData:jsonUrl({parts:[]}),
      processData:'/mock-files/production-execution/process.json'};
  }
  function updateNest(id,change){
    const row=resourceRows.find(item=>item.id===id);
    if(!row)throw new Error('套料记录不存在');
    const nest=structuredClone(row.nestDto);
    if(change.fields){
      const part=nest.parts.find(item=>item.id===change.partId);
      if(!part)throw new Error('零件不存在');
      const serialNo=String(change.fields.serialNo??'').trim();
      const quantity=change.fields.quantity;
      if(!serialNo)throw new Error('请输入零件编号');
      if(!Number.isInteger(quantity)||quantity<1)throw new Error('数量须为大于零的整数');
      part.serialNo=serialNo;
      part.quantity=quantity;
    }
    if(change.deletePartId){
      nest.parts=nest.parts.filter(part=>part.id!==change.deletePartId);
      nest.parts.forEach((part,index)=>{part.index=index+1});
      delete nest.unfoldedSvg;
    }
    if(change.rawLength!==undefined){
      const length=change.rawLength;
      let cursor=nest.profile.edgeDistance??10;
      let occupied=0;
      for(const part of nest.parts){
        const end=part.end??((part.start??cursor)+part.length);
        occupied=Math.max(occupied,end);
        cursor=end+(nest.profile.partClearance??10);
      }
      const minLength=occupied+(nest.profile.edgeDistance??10);
      if(!Number.isFinite(length)||length<=0||length<minLength)throw new Error('型材长度至少为 '+minLength.toFixed(2)+' mm');
      nest.profile.rawLength=length;
      nest.profile.usedLength=occupied;
      nest.profile.restLength=length-occupied;
    }
    if(row.replacedOnImport)row.replacementVersion??=row.updateTime;
    row.nestDto=nest;
    row.updateTime=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'medium'}).format(new Date());
    saveCurrent();
  }
  const requests=[];
  const filterLabels={shipNo:'船号',areaCode:'区号',blockNo:'分段号',workingLocation:'类型',palletNo:'托盘号',nestStatus:'套料状态'};
  const filterOptions=()=>Object.fromEntries(Object.entries(filterLabels).map(([field,label])=>[
    field,{label,values:[...new Set(parts.map(part=>part[field]))].sort()}
  ]));
  function filterPartTree(nodes,filters) {
    return nodes.flatMap(node=>{
      if(node.pieceId){
        const matches=Object.keys(filterLabels).every(field=>!filters[field]||node[field]===filters[field]);
        const search=String(filters.nestNo??'').trim().toLowerCase();
        const created=String(node.createTime??'').replace(' ','T');
        const from=filters.createdFrom;
        const to=filters.createdTo;
        const withinTime=(!from||(created&&created>=from))&&
          (!to||(created&&created<=to+':59.999'));
        return matches&&withinTime&&node.serialNumber.toLowerCase().includes(search)?[node]:[];
      }
      const children=filterPartTree(node.children,filters);
      return children.length?[{...node,children}]:[];
    });
  }
  const updateStateKey='webcam.partUpdate.state.v1';
  let updateRevision=0, updateHistory=[];
  const snapshot=()=>structuredClone({parts,nests:resourceRows});
  function rebuildPartTree(){
    const ships=new Map(),blocks=new Map(),types=new Map();
    for(const part of parts){
      const ship=part.shipNo||'未识别船号',block=part.blockNo||'未识别分段号',flow=part.workingLocation||'';
      if(!ships.has(ship))ships.set(ship,node(ship,ship,1,'root',[],{levelType:'shipNo'}));
      const blockKey=JSON.stringify([ship,block]);
      if(!blocks.has(blockKey)){
        const id=part.blockId||ship+'-'+block;
        const item=node(id,block,2,ship,[],{levelType:'blockNo',areaCode:part.areaCode||''});
        ships.get(ship).children.push(item);blocks.set(blockKey,item);
      }
      const parent=blocks.get(blockKey),typeKey=JSON.stringify([ship,block,flow]);
      part.blockId=parent.id;
      if(!types.has(typeKey)){
        const item=node(parent.id+'-'+flow,flow||'空类型',3,parent.id,[],{levelType:'workingLocation'});
        parent.children.push(item);types.set(typeKey,item);
      }
      const type=types.get(typeKey);
      type.children.push({...part,key:part.id,parentId:type.id,nodeLevel:4,children:[],payload:{dimension:part.profileName,length:part.length}});
    }
    tree.splice(0,tree.length,...ships.values());
    const profiles=new Map([profile,...parts.map(part=>part.profile),...resourceRows.map(row=>({id:'nest-profile:'+row.nestDto.profile.dimension,name:row.nestDto.profile.dimension}))].filter(Boolean).map(item=>[item.id,item]));
    fixtures['/profile/queryAll']=[...profiles.values()];
    fixtures['/profile/qualitys']=[...new Set(parts.map(part=>part.quality).filter(Boolean))];
  }
  function installSnapshot(state){
    parts.splice(0,parts.length,...structuredClone(state.parts));
    resourceRows=structuredClone(state.nests);rebuildPartTree();
  }
  function writeUpdateState(state,history,revision){
    localStorage.setItem(updateStateKey,JSON.stringify({schema:1,state,history,revision,nestSeedVersion:resourceSeed?.version}));
  }
  function saveCurrent(){
    updateRevision++;
    writeUpdateState(snapshot(),updateHistory,updateRevision);
  }
  try{
    const saved=JSON.parse(localStorage.getItem(updateStateKey)||'null');
    if(saved?.schema===1&&Array.isArray(saved.state?.parts)&&Array.isArray(saved.state?.nests)){
      installSnapshot(saved.state);updateRevision=saved.revision||0;updateHistory=saved.history||[];
    }
    if(resourceSeed&&saved?.nestSeedVersion!==resourceSeed.version){
      if(saved)try{localStorage.setItem(updateStateKey+'.before031',JSON.stringify(saved))}catch(error){console.warn('旧套料快照备份空间不足，继续载入指定文件',error)}
      resourceRows=resourceSeed.compatiblePreviousVersions?.includes(saved?.nestSeedVersion)
        ? resourceRows.filter(row=>!resourceSeed.removedResourceIds.includes(row.id))
        : structuredClone(resourceSeed.rows);
      for(const row of resourceRows)if(resourceSeed.rows.some(seed=>seed.id===row.id)){
        if(resourceSeed.demoAreas?.[row.id])row.nestDto.areaCode=resourceSeed.demoAreas[row.id];else delete row.nestDto.areaCode;
      }
      sessionStorage.removeItem('webcam.nestResultEdits.v1');
      updateRevision++;updateHistory=[];
      writeUpdateState(snapshot(),updateHistory,updateRevision);
    }
    rebuildPartTree();
  }catch(error){console.warn('无法恢复本地更新记录',error)}
  const partUpdates={
    snapshot, get revision(){return updateRevision},
    history:()=>updateHistory.map(({before,...entry})=>structuredClone(entry)),
    commit(state,metadata,expectedRevision){
      if(expectedRevision!==updateRevision)throw new Error('资源已发生变化，请重新打开并比对');
      const revision=updateRevision+1;
      const entry={...metadata,id:crypto.randomUUID(),before:snapshot(),afterRevision:revision};
      const history=[...updateHistory,entry].slice(-8);
      try{writeUpdateState(state,history,revision)}catch{throw new Error('本地存储空间不足或不可用，本次更新未应用')}
      installSnapshot(state);updateRevision=revision;updateHistory=history;
      return entry;
    },
    undo(){
      const entry=updateHistory.at(-1);
      if(!entry)throw new Error('没有可撤销的更新');
      if(entry.afterRevision!==updateRevision)throw new Error('更新后资源又被编辑，为避免覆盖后续操作，不能直接撤销');
      const history=updateHistory.slice(0,-1),revision=updateRevision+1;
      if(history.length)history.at(-1).afterRevision=revision;
      writeUpdateState(entry.before,history,revision);installSnapshot(entry.before);
      updateHistory=history;updateRevision=revision;return entry;
    }
  };
  const initialParts=parts.filter(part=>part.shipNo==='H1234'&&part.blockNo==='345'&&part.workingLocation==='CPX');
  function availablePart(part) {
    const remaining=part.quantity-part.nestedNum;
    return {...part,totalQuantity:part.quantity,quantity:remaining,remainingQuantity:remaining};
  }
  let selected=initialParts;
  let batchNo='H1234-345-00001';
  function report() {
    const rawLength=12000;
    const gap=10;
    const nests=[];
    for (const part of selected) {
      let nest=nests.find(item=>item.usedLength+part.length+gap<=rawLength);
      if(!nest){
        nest={id:'M-'+(nests.length+1),no:batchNo+'-'+(nests.length+1),
          dimension:profile.name,quality:'AH32',length:rawLength,usedLength:gap,parts:[]};
        nests.push(nest);
      }
      nest.parts.push({id:part.id,no:part.name,length:part.length,quality:part.quality,quantity:1,
        distanceInProfile:nest.usedLength,macroNum:0,workingLocation:part.workingLocation});
      nest.usedLength+=part.length+gap;
      nest.usedRatio=nest.usedLength/rawLength;
    }
    for(const nest of nests)nest.materialNum=nests.length;
    const usedRatio=nests.length?nests.reduce((sum,nest)=>sum+nest.usedRatio,0)/nests.length:0;
    return {batchNo,usedRatio,config:{edgeDistance:gap,partClearance:gap,minRestLength:100},
      dimensionQualityGroups:[{id:'group-1',dimension:profile.name,quality:'AH32',usedRatio,nests,restParts:[],restMaterials:[]}]};
  }
  window.webcamPreview={requests,updateNest,partUpdates,get filterOptions(){return filterOptions()}, expandedPartKeys:['root','H1234','H1234-1区-345','H1234-1区-345-CPX','H1234-1区-345-CPZ'], selectedParts:()=>structuredClone(initialParts.map(availablePart)),
  async importNestFiles(formData) {
    const {importNest}=await import('./assets/nest-resource-import.js');
    const summary={imported:0,drawn:0,failed:0,invalid:[]};
    for(const file of formData.values()){
      try {
        const rows=await importNest(file);
        const updateTime=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'medium'}).format(new Date());
        for(const row of rows){
          row.updateTime=updateTime;
          const index=resourceRows.findIndex(existing=>existing.id===row.id);
          if(index===-1) resourceRows.push(row);
          else {
            row.replacedOnImport=true;
            row.replacementVersion=crypto.randomUUID();
            const previousParts=new Set(resourceRows[index].nestDto.parts.map(part=>part.serialNo).filter(Boolean));
            for(const part of row.nestDto.parts){
              part.replacedOnImport=previousParts.has(part.serialNo);
              part.replacementVersion=row.replacementVersion;
            }
            resourceRows[index]=row;
          }
        }
        summary.imported++;
        if(rows[0].nestDto.drawingError) summary.failed++;
        else summary.drawn++;
        const {path}=resourceGroup(rows[0]);
        const [ship,type,code]=path.split(':');
        summary.selected ??= {id:rows[0].id,paths:[ship,[ship,type,code].join(':'),path]};
      } catch(error) {
        summary.invalid.push(file.name+'：'+error.message);
      }
    }
    if(summary.imported)saveCurrent();
    return summary;
  },request(base,req){
    const endpoint=(new URL(base).pathname+'/'+(req.url||'').replace(/^\//,'')).replace(/^\/web-cam(?:\/api)?/,'');
    requests.push(endpoint);
    let data;
    if(endpoint==='/inventory/pageList'){
      const filter=req.data??{};
      let rows=materialRows.filter(row=>(!filter.isRemnant||row.isRemnant)&&(!filter.profileId?.length||filter.profileId.includes(row.profileId))&&(!filter.projectId?.length||filter.projectId.includes(row.projectId))&&(!filter.blockId?.length||filter.blockId.includes(row.blockId)));
      data={count:rows.length,data:rows.slice(filter.skipCount??0,(filter.skipCount??0)+(filter.maxResultCount??10))};
    } else if(endpoint==='/inventory/get-remnant-priority'){
      data=false;
    } else if(endpoint.startsWith('/inventory/')){
      return Promise.resolve({code:1,data:null,message:'本地页面预览，暂未接入物料库存操作'});
    } else if(endpoint==='/customNest/oneDimensionalNest'||endpoint==='/customNest/oneDimensionalNestV2'){
      const counts=new Map((req.data?.pieces??[]).map(p=>[p.id,p.count??1]));
      for(const [id,count] of counts){
        const part=parts.find(item=>item.id===id);
        if(!part||!Number.isInteger(count)||count<1||count>part.quantity-part.nestedNum){
          return Promise.resolve({code:1,data:null,message:'零件数量超出剩余可套量'});
        }
      }
      const next=parts.flatMap(part=>Array.from({length:counts.get(part.id)??0},(_,i)=>i?{...part,id:part.id+'-'+(i+1)}:part));
      const groupField=req.data?.groupMode==='area'?'areaCode':'blockNo';
      const first=next[0];
      if(!first||next.some(part=>part.shipNo!==first.shipNo||part[groupField]!==first[groupField])){
        return Promise.resolve({code:1,data:null,message:'所选零件不属于同一套料范围'});
      }
      selected=next;
      batchNo=first.shipNo+'-'+first[groupField]+'-00001';
      data=1;
    } else if(endpoint==='/nestLib/catalogTree') {
      data=resourceTree(req.data??{});
    } else if(endpoint==='/nestLib/list') {
      const {shipNo,blockNo,serialNo,searchWords,dimensions,previewFlowPath}=req.data??{};
      const profileNames=fixtures['/profile/queryAll'].filter(item=>dimensions?.includes(item.id)).map(item=>item.name);
      data=resourceRows.filter(row=>(!shipNo||row.nestDto.shipNo===shipNo)&&(!blockNo||row.nestDto.blockNo===blockNo)&&(!serialNo||row.serialNo===serialNo)&&
        (previewFlowPath!==undefined ? resourceGroup(row).path===previewFlowPath : !profileNames.length||profileNames.includes(row.nestDto.profile.dimension))&&matchesResource(row,searchWords));
    } else if(endpoint==='/nestLib/getNestDetails') {
      data=resourceDetails(req.params?.nestId);
    } else if(endpoint==='/nestLib/remove') {
      const ids=new Set(req.data?.ids??[]);
      resourceRows=resourceRows.filter(row=>!ids.has(row.id));
      data=null;
    } else if(endpoint==='/nestLib/listBySeqId2') {
      data=report();
    } else if(endpoint==='/pieceCatalog/rename'){
      const {id,areaCode}=req.data??{};
      const block=tree.flatMap(ship=>ship.children).find(item=>item.id===id);
      if(!block||typeof areaCode!=='string')return Promise.resolve({code:1,data:null,message:'无法修改该分段的区号'});
      block.areaCode=areaCode;
      for(const flow of block.children)for(const leaf of flow.children)leaf.areaCode=areaCode;
      for(const part of parts)if(part.blockId===id)part.areaCode=areaCode;
      saveCurrent();
      data=null;
    } else if(endpoint==='/pieceCatalog/tree'){
      data=filterPartTree(tree,req.data??{});
    } else if(endpoint==='/piece/info'){
      const part=parts.find(part=>part.id===req.params?.id);
      data=part?{...part,macros:[]}:null;
    } else if(endpoint==='/piece/preNestPieceInfos'){
      const ids=req.data?.ids??[];
      data=parts.filter(part=>ids.includes(part.id)||ids.includes('node-'+part.id)).map(availablePart).filter(part=>part.remainingQuantity>0);
    } else if(Object.hasOwn(fixtures,endpoint)) data=fixtures[endpoint];
    else return Promise.resolve({code:1,data:null,message:'展示模式 · 此操作没有演示数据'});
    return Promise.resolve({code:0,message:'success',data:structuredClone(data)});
  }};
})();
