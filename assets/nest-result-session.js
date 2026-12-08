// Existing-resource edits are isolated drafts until the result page saves them.
(() => {
  const api=window.webcamPreview;
  if(!api||api.nestResultEditing)return;
  const storageKey='webcam.nestResultEdits.v1',sessions=new Map(),copy=value=>structuredClone(value);
  const previous=api.request.bind(api);
  const normalReports=new Map();
  const resultSeq=()=>Number(new URLSearchParams(location.hash.split('?')[1]||'').get('seqId'));
  const partName=part=>part.partName??part.name??part.serialNumber??part.serialNo;
  const matchesPart=(item,part)=>item.resourceId===part.id||item.serialNo===partName(part)||item.no===partName(part)||item.id===part.id;
  const countPart=(rows,part)=>rows.reduce((sum,row)=>sum+(row.nestDto?.parts??row.parts??[]).filter(item=>matchesPart(item,part)).reduce((n,item)=>n+(item.quantity??1),0),0);
  const normalNests=report=>report?.dimensionQualityGroups.flatMap(group=>group.nests)??[];
  function remaining(part,session,normal){
    const total=Number(part.quantity??part.count??0),nested=Number(part.nestedNum??0);
    const delta=session?countPart(session.rows,part)-countPart(session.originalRows,part):countPart(normalNests(normal),part);
    return Math.max(0,Math.min(total,total-nested-delta));
  }
  function eligible(part,dimension,quality,session,normal){
    return (part.profileName??part.profile?.name)===dimension&&String(part.quality??'')===String(quality??'')&&
      Number.isFinite(Number(part.length))&&Number(part.length)>0&&remaining(part,session,normal)>0;
  }
  function fillRow(row,fills,parts,session,normal,settings){
    const p=row.nestDto.profile,counts=new Map();
    if(!Array.isArray(fills)||!fills.length)throw new Error('请选择要填充的零件');
    for(const fill of fills){
      if(!Number.isInteger(fill.count)||fill.count<1)throw new Error('填充数量须为正整数');
      counts.set(fill.id,(counts.get(fill.id)??0)+fill.count);
    }
    const additions=[];
    for(const [id,count] of counts){
      const part=parts.find(part=>part.id===id);
      if(!part||!eligible(part,p.dimension,row.nestDto.quality,session,normal))throw new Error('零件规格、材质不匹配或已无待套数量');
      if(count>remaining(part,session,normal))throw new Error('填充数量超出剩余可套数量');
      for(let unit=0;unit<count;unit++)additions.push(part);
    }
    const before=Number(p.usedLength??used(row)),gap=Number(settings.partClearance??0);
    const addedLength=additions.reduce((sum,part)=>sum+Number(part.length),0)+Math.max(additions.length-1,0)*gap;
    if(before+addedLength>p.rawLength+0.0001)throw new Error('所选零件长度超过余料可套长度');
    // Keep the native modal's length accounting; the local result is a schematic layout.
    const existing=instances(row),occupied=existing.reduce((sum,part)=>sum+Number(part.length),0)+Math.max(existing.length-1,0)*gap;
    let cursor=Math.max(0,before-occupied);
    row.nestDto.parts=existing.map(part=>{const next={...part,start:cursor,end:cursor+Number(part.length)};cursor=next.end+gap;return next});
    cursor=before;
    additions.forEach((part,index)=>{
      const length=Number(part.length);
      row.nestDto.parts.push({id:row.id+':fill:'+crypto.randomUUID(),resourceId:part.id,serialNo:partName(part),
        index:row.nestDto.parts.length+1,blockName:part.blockNo,workingLocation:part.workingLocation??'',quality:part.quality,
        length,quantity:1,start:cursor,end:cursor+length,macros:[]});
      cursor+=length+(index<additions.length-1?gap:0);
    });
    updateDerived(row,before+addedLength);
    delete row.nestDto.unfoldedSvg;row.nestDto.preview2dOnly=true;row.nestDto.drawingNotice='尺寸排布示意';
  }
  function updateNormalRatios(report){
    for(const group of report.dimensionQualityGroups){const length=group.nests.reduce((sum,nest)=>sum+nest.length,0);group.usedRatio=length?group.nests.reduce((sum,nest)=>sum+nest.usedLength,0)/length:0}
    const nests=normalNests(report),length=nests.reduce((sum,nest)=>sum+nest.length,0);report.usedRatio=length?nests.reduce((sum,nest)=>sum+nest.usedLength,0)/length:0;
  }
  try{const stored=JSON.parse(sessionStorage.getItem(storageKey)||'[]');for(const item of stored)if(item?.seqId&&Array.isArray(item.rows))sessions.set(Number(item.seqId),item)}catch{}
  const stamp=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'medium'}).format(new Date());
  const write=()=>sessionStorage.setItem(storageKey,JSON.stringify([...sessions.values()].slice(-5)));
  const fingerprint=row=>JSON.stringify({length:row.nestDto.profile.rawLength,parts:row.nestDto.parts});
  const config=row=>Object.fromEntries(['edgeDistance','partClearance','bevelPartClearance','minRestLength','tolerance'].map(key=>[key,Number(row.nestDto.profile[key]??0)]));
  function instances(row){
    const result=[],p=row.nestDto.profile;
    let cursor=Number(p.edgeDistance??0);
    row.nestDto.parts.forEach((part,index)=>{
      for(let unit=0;unit<(part.quantity??1);unit++){
        const start=unit===0&&Number.isFinite(part.start)?part.start:cursor;
        const end=unit===0&&Number.isFinite(part.end)?part.end:start+Math.max(Number(part.length??0),Number(part.tLength??part.length??0));
        result.push({...part,id:unit?String(part.id??index)+':unit:'+unit:part.id??row.id+':part:'+index,quantity:1,start,end});
        cursor=end+Number(p.partClearance??0);
      }
    });
    return result;
  }
  function used(row){
    const parts=instances(row);
    return parts.length?Math.max(...parts.map(part=>part.end)):0;
  }
  function updateDerived(row,occupied=row.nestDto.profile.usedLength??used(row)){
    const p=row.nestDto.profile;
    p.usedLength=occupied;
    // An unknown reusable-remnant field remains unknown; remaining length is shown by the native result page.
    if(typeof p.restLength==='number')p.restLength=Math.max(0,p.rawLength-occupied);
    p.usedRatio=p.rawLength?occupied/p.rawLength:0;
  }
  function get(seqId){const value=sessions.get(Number(seqId));if(!value)throw new Error('编辑会话已失效，请从套料资源重新进入');return value}
  function current(){
    const query=new URLSearchParams(location.hash.split('?')[1]||'');
    const item=sessions.get(Number(query.get('seqId')));
    return query.get('editNestId')&&item?.targetId===query.get('editNestId')?item:null;
  }
  function report(seqId){
    const session=get(seqId),groups=new Map();
    for(const row of session.rows){
      const dto=row.nestDto,p=dto.profile,quality=dto.quality??'',groupKey=JSON.stringify([p.dimension,quality]);
      if(!groups.has(groupKey))groups.set(groupKey,{id:groupKey,dimension:p.dimension,quality,nests:[],restParts:[],restMaterials:[]});
      const parts=instances(row),occupied=Number.isFinite(p.usedLength)?p.usedLength:used(row);
      groups.get(groupKey).nests.push({id:row.id,no:dto.serialNo??row.serialNo,dimension:p.dimension,quality,
        length:p.rawLength,usedLength:occupied,usedRatio:p.rawLength?occupied/p.rawLength:0,
        materialNum:session.rows.filter(item=>item.nestDto.profile.dimension===p.dimension&&(item.nestDto.quality??'')===quality&&item.nestDto.profile.rawLength===p.rawLength).length,certificate:dto.certificate,steelNumber:dto.steelNumber,
        parts:parts.map(part=>({id:part.id,no:part.serialNo,length:part.length,quality:part.quality??quality,quantity:1,
          distanceInProfile:part.start,macroNum:part.macros?.length??0,workingLocation:part.workingLocation??dto.workingLocation??''}))});
    }
    const dimensionQualityGroups=[...groups.values()];
    for(const group of dimensionQualityGroups){const length=group.nests.reduce((n,row)=>n+row.length,0);group.usedRatio=length?group.nests.reduce((n,row)=>n+row.usedLength,0)/length:0}
    const all=dimensionQualityGroups.flatMap(group=>group.nests),total=all.reduce((n,row)=>n+row.length,0);
    return {batchNo:session.batchNo,config:session.config,dimensionQualityGroups,usedRatio:total?all.reduce((n,row)=>n+row.usedLength,0)/total:0};
  }
  function mutate(session,action){
    const prior=copy(session.rows);
    try{action();write()}catch(error){session.rows=prior;throw error}
  }
  const editor={
    open(id){
      const state=api.partUpdates.snapshot(),target=state.nests.find(row=>row.id===id);
      if(!target)throw new Error('套料记录不存在');
      const dto=target.nestDto,groupField=dto.areaCode?'areaCode':'blockNo';
      const scoped=state.nests.filter(row=>row.nestDto.shipNo===dto.shipNo&&(row.nestDto.areaCode?'areaCode':'blockNo')===groupField&&String(row.nestDto[groupField]??'')===String(dto[groupField]??''));
      let seqId=Date.now();while(sessions.has(seqId))seqId++;
      const session={seqId,targetId:id,revision:api.partUpdates.revision,batchNo:[dto.shipNo,dto[groupField]].filter(Boolean).join('-'),
        rows:copy(scoped),originalRows:copy(scoped),config:config(target)};
      sessions.set(seqId,session);try{write()}catch{sessions.delete(seqId);throw new Error('无法保存编辑草稿，请检查浏览器存储空间')}
      return {seqId,targetId:id};
    },
    has:seqId=>sessions.has(Number(seqId)),target:seqId=>sessions.get(Number(seqId))?.targetId,report,
    focusRow(id){
      let attempts=0;
      const locate=()=>{
        const row=[...document.querySelectorAll('.nest-table [data-row-key]')].find(row=>row.getAttribute('data-row-key').startsWith(id+':'));
        if(row){row.scrollIntoView({block:'center',inline:'nearest'});return}
        if(++attempts<60)requestAnimationFrame(locate);
      };
      requestAnimationFrame(locate);
    },
    discard(seqId){sessions.delete(Number(seqId));write()},
    paths(id){
      const row=api.partUpdates.snapshot().nests.find(row=>row.id===id);if(!row)return[];
      const {shipNo,blockNo,areaCode}=row.nestDto;
      const full=[shipNo,areaCode?'areaCode':'blockNo',areaCode||blockNo].map(encodeURIComponent);
      return [full[0],full.join(':')];
    },
    save(seqId){
      const session=get(seqId);
      if(session.revision!==api.partUpdates.revision)throw new Error('资源已发生变化，请重新进入编辑，避免覆盖其他修改');
      const changed=session.rows.filter(row=>fingerprint(row)!==fingerprint(session.originalRows.find(old=>old.id===row.id)));
      if(!changed.length){editor.discard(seqId);return{targetId:session.targetId,changed:0}}
      const next=api.partUpdates.snapshot(),timestamp=stamp(),affectedNames=new Set();
      for(const row of changed){
        if(used(row)>row.nestDto.profile.rawLength+0.0001)throw new Error(row.serialNo+' 的母材长度不足，不能保存');
        const original=session.originalRows.find(item=>item.id===row.id),replacement=copy(row);
        for(const part of original.nestDto.parts)affectedNames.add(part.serialNo);
        for(const part of replacement.nestDto.parts)affectedNames.add(part.serialNo);
        if(replacement.replacedOnImport&&replacement.replacementVersion==null)replacement.replacementVersion=original.updateTime;
        replacement.updateTime=timestamp;
        if(replacement.nestDto.unfoldedSvg){replacement.nestDto.preview2dOnly=true;replacement.nestDto.drawingNotice='尺寸排布示意';delete replacement.nestDto.unfoldedSvg}
        delete replacement.previewEditing;
        next.nests[next.nests.findIndex(item=>item.id===row.id)]=replacement;
      }
      for(const part of next.parts)if(affectedNames.has(part.partName??part.name)){
        const name=part.partName??part.name;
        part.nestedNum=Math.max(0,Math.min(part.quantity,Number(part.nestedNum??0)+countPart(session.rows,part)-countPart(session.originalRows,part)));
        part.nestStatus=part.nestedNum===part.quantity?'已套料':part.nestedNum?'部分套料':'未套料';
      }
      api.partUpdates.commit(next,{kind:'nest-edit',title:'套料修改',timestamp,changes:[],impacts:changed.map(row=>({id:row.id,serialNo:row.serialNo}))},session.revision);
      editor.discard(seqId);return{targetId:session.targetId,changed:changed.length};
    }
  };
  api.nestResultEditing=editor;
  api.request=async function(base,req){
    const endpoint=(new URL(base,location.origin).pathname+'/'+String(req.url??'').replace(/^\//,'')).toLowerCase();
    const action=endpoint.split('/').at(-1),session=current();
    if(action==='listbyseqid2'&&sessions.has(Number(req.params?.seqId)))return{code:0,message:'success',data:copy(report(req.params.seqId))};
    if(action==='listbyseqid2'){
      const seq=Number(req.params?.seqId);
      if(!normalReports.has(seq)){const response=await previous(base,req);if(response.code!==0)return response;normalReports.set(seq,copy(response.data))}
      return{code:0,message:'success',data:copy(normalReports.get(seq))};
    }
    if(action==='onedimensionalnest'||action==='onedimensionalnestv2')normalReports.clear();
    if(action==='tree'&&endpoint.includes('/piececatalog/')&&req.data?.dimensions?.length&&/nestingResult/i.test(location.hash)){
      const response=await previous(base,req);if(response.code!==0)return response;
      const normal=normalReports.get(resultSeq()),parts=api.partUpdates.snapshot().parts;
      const allowed=new Map(parts.filter(part=>req.data.dimensions.includes(part.profileName??part.profile?.name)&&
        (!req.data.quality?.length||req.data.quality.includes(part.quality))&&Number(part.length)>0&&remaining(part,session,normal)>0).map(part=>[part.id,part]));
      const prune=nodes=>nodes.flatMap(node=>{
        if(node.pieceId){const part=allowed.get(node.pieceId);return part?[{...node,length:part.length,remainingQuantity:remaining(part,session,normal),payload:{...node.payload,dimension:part.profileName??part.profile?.name,length:part.length}}]:[]}
        const children=prune(node.children??[]);return children.length?[{...node,children}]:[];
      });
      return{...response,data:prune(response.data??[])};
    }
    if(action==='remain-fill'){
      try{
        const data=req.data??{},parts=api.partUpdates.snapshot().parts;
        if(session){
          const row=session.rows.find(row=>row.id===data.nestId);if(!row)throw new Error('当前批次中没有该套料');
          mutate(session,()=>fillRow(row,data.fills,parts,session,null,session.config));
        }else{
          const original=normalReports.get(resultSeq());if(!original)throw new Error('请先打开套料结果');
          const next=copy(original),nest=normalNests(next).find(nest=>nest.id===data.nestId);if(!nest)throw new Error('套料记录不存在');
          const row={id:nest.id,nestDto:{serialNo:nest.no,quality:nest.quality,profile:{...next.config,dimension:nest.dimension,rawLength:nest.length,usedLength:nest.usedLength,restLength:nest.length-nest.usedLength},
            parts:nest.parts.map(part=>({...part,serialNo:part.no,start:part.distanceInProfile}))}};
          fillRow(row,data.fills,parts,null,original,next.config??{});
          nest.usedLength=row.nestDto.profile.usedLength;nest.usedRatio=nest.usedLength/nest.length;
          nest.parts=row.nestDto.parts.map(part=>({id:part.id,resourceId:part.resourceId,no:part.serialNo,length:part.length,quality:part.quality??nest.quality,quantity:part.quantity??1,distanceInProfile:part.start,macroNum:0,workingLocation:part.workingLocation}));
          updateNormalRatios(next);normalReports.set(resultSeq(),next);
        }
        return{code:0,message:'已填充',data:true};
      }catch(error){return{code:1,message:error.message,data:null}}
    }
    if(session&&['revisemateriallength','deletenestpart'].includes(action)){
      try{
        const data=req.data??{},row=session.rows.find(item=>item.id===data.nestId);
        if(!row)throw new Error('当前编辑范围中没有该型材');
        mutate(session,()=>{
          if(action==='revisemateriallength'){
            const length=Number(data.newLength),minimum=used(row);
            if(!Number.isFinite(length)||length<=0||length+0.0001<minimum)throw new Error('当前排布至少需要 '+minimum.toFixed(2)+' mm');
            if(length!==row.nestDto.profile.rawLength){row.nestDto.profile.rawLength=length;updateDerived(row)}
          }else{
            const ids=new Set(data.partIds??[]);
            const before=instances(row),removed=before.filter(part=>ids.has(part.id));
            row.nestDto.parts=before.filter(part=>!ids.has(part.id));
            updateDerived(row,row.nestDto.parts.length?Math.max(0,(row.nestDto.profile.usedLength??used(row))-removed.reduce((sum,part)=>sum+(part.end-part.start),0)):0);
          }
        });
        return{code:0,message:'已暂存修改',data:{rawLength:row.nestDto.profile.rawLength}};
      }catch(error){return{code:1,message:error.message,data:null}}
    }
    if(session&&action==='getnestdetails'){
      const row=session.rows.find(item=>item.id===(req.params?.nestId??req.params?.id));
      if(row)return{code:0,message:'success',data:copy(row)};
    }
    return previous(base,req);
  };
})();
