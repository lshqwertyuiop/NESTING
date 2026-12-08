// Local-only inventory data used by the imported native material page.
(() => {
  const api=window.webcamPreview;
  if(!api||api.materialInventory)return;
  const previous=api.request.bind(api),key='webcam.materialInventory.v2';
  const profiles=[
    {id:'hp340',name:'HP_340x12',typeId:'type-hp',typeName:'HP',profileType:{id:'type-hp',name:'HP'},webHeight:340,webThickness:12,paramA:340,paramB:12},
    {id:'cu30090',name:'CU 300+90',typeId:'type-cu',typeName:'CU',profileType:{id:'type-cu',name:'CU'},webHeight:300,flangeWidth:90,webThickness:12,paramA:300,paramB:90,paramC:12},
    {id:'l15090',name:'L_150x90x10',typeId:'type-l',typeName:'L',profileType:{id:'type-l',name:'L'},webHeight:150,flangeWidth:90,webThickness:10,paramA:150,paramB:90,paramC:10}
  ];
  const qualities=['AH32','AH36','Q235B'].map(no=>({id:no,no,name:no}));
  const fixture=[
    ['base-01','hp340',16000,12,'AH32','H1234','345',false,false,false],
    ['base-02','hp340',14000,8,'AH36','H1234','346',false,false,false],
    ['base-03','cu30090',12000,6,'AH32','H1235','351',false,true,false],
    ['base-04','l15090',16000,10,'Q235B','H1235','352',false,false,true],
    ['remnant-01','hp340',3250,3,'AH32','H1234','345',true,false,false],
    ['remnant-02','hp340',2410,1,'AH32','H1234','346',true,false,false],
    ['remnant-03','cu30090',4680,2,'AH36','H1235','351',true,false,true],
    ['remnant-04','l15090',1850,1,'Q235B','H1235','352',true,true,false],
    ['remnant-05','hp340',5100,1,'AH36','H1234','345',true,false,false],
    ['remnant-06','cu30090',2870,1,'AH32','H1235','351',true,false,false]
  ].map(([id,profileId,length,stock,quality,shipNo,blockNo,isRemnant,locked,occupied],index)=>{
    const profile=profiles.find(p=>p.id===profileId),used=isRemnant&&index>=8;
    return {id,profileId,profileName:profile.name,profileTypeId:profile.typeId,profileType:profile.typeName,
      length,stock,count:stock,quantity:stock,qualityId:quality,quality,material:quality,
      projectId:shipNo,shipNo,blockId:shipNo+'-'+(blockNo==='345'||blockNo==='346'?'1区':'2区')+'-'+blockNo,blockNo,
      isRemnant,locked,occupied,occupancy:occupied,isUsed:used,usageStatus:used?3:1,status:used?'已使用':'未使用',
      available:locked||occupied||used?0:stock,createTime:'2026-12-01 09:'+String(index*3).padStart(2,'0')+':00',
      areaCode:shipNo==='H1234'?'1区':'2区',remnantNo:isRemnant?'YL-'+shipNo+'-'+blockNo+'-'+String(index-3).padStart(3,'0'):'',
      producedByNestNo:shipNo+'-'+blockNo+'-00001',sourceNestId:shipNo+'-'+blockNo+'-00001',remark:isRemnant?'套料切割后入库':'原材入库',
      unitWeight:profileId==='hp340'?38.2:profileId==='cu30090'?32.5:17.6,totalWeight:Number((length/1000*stock*(profileId==='hp340'?38.2:profileId==='cu30090'?32.5:17.6)).toFixed(2)),
      statisticsUserName:'演示用户',startTime:'2026-12-01T08:00:00',usageArea:used?'1区':'',usageShipNo:used?'H1234':'',
      usageBlockNo:used?'345':'',usageTime:used?'2026-12-01T10:00:00':null,usageUserName:used?'工艺员':'',materialRequestReason:used?'分段补料':'',useRemark:used?'已领用':''};
  });
  let rows=fixture,priority=false;
  try{const saved=JSON.parse(localStorage.getItem(key)||'null');if(saved?.schema===2&&Array.isArray(saved.rows)){rows=saved.rows;priority=!!saved.priority}}catch{}
  function save(){localStorage.setItem(key,JSON.stringify({schema:2,rows,priority}))}
  const ok=data=>Promise.resolve({code:0,message:'success',data:structuredClone(data)});
  const fail=message=>Promise.resolve({code:1,data:null,message});
  function values(value){return Array.isArray(value)?value:value?[value]:[]}
  function matches(filter,shg){
    const remnant=shg?Number(filter.materialTab)===1:filter.isRemnant;
    return rows.filter(row=>{
      if((shg||typeof remnant==='boolean')&&row.isRemnant!==remnant)return false;
      if(shg&&filter.usageStatus&&row.usageStatus!==Number(filter.usageStatus))return false;
      if(values(filter.profileId).length&&!values(filter.profileId).includes(row.profileId))return false;
      if(values(filter.qualityId).length&&!values(filter.qualityId).includes(row.qualityId))return false;
      if(values(filter.projectId).length&&!values(filter.projectId).includes(row.projectId))return false;
      if(values(filter.blockId).length&&!values(filter.blockId).includes(row.blockId))return false;
      if(filter.shipNo&&row.shipNo!==filter.shipNo)return false;
      if(filter.blockNo&&row.blockNo!==filter.blockNo)return false;
      const query=String(filter.keyword??'').trim().toLowerCase();
      return !query||[row.profileName,row.quality,row.shipNo,row.blockNo,row.remnantNo,row.remark,row.producedByNestNo].some(value=>String(value??'').toLowerCase().includes(query));
    });
  }
  function normalize(input,old={}){
    const profile=profiles.find(item=>item.id===input.profileId),quality=input.qualityId??input.materialId??old.qualityId;
    const entered=Number(input.count??input.quantity??input.stock??old.stock??1),count=input.appendStock?Number(old.stock??0)+entered:entered,length=Number(input.length??old.length);
    if(!Number.isFinite(length)||length<0||!Number.isInteger(count)||count<1)throw new Error('请填写有效长度和数量');
    const isRemnant=input.isRemnant??old.isRemnant??false;
    const item={...old,...input,id:old.id??crypto.randomUUID(),profileId:input.profileId??old.profileId,
      profileName:profile?.name??old.profileName,profileTypeId:profile?.typeId??old.profileTypeId,profileType:profile?.typeName??old.profileType,
      qualityId:quality,quality,material:quality,length,stock:count,count,quantity:count,isRemnant,
      locked:old.locked??false,occupied:old.occupied??false,createTime:old.createTime??new Date().toLocaleString('sv-SE')};
    item.isUsed=input.isUsed??old.isUsed??false;item.usageStatus=item.isUsed?3:1;item.status=item.isUsed?'已使用':'未使用';
    const part=api.partUpdates?.snapshot().parts.find(part=>part.blockId===item.blockId);
    item.shipNo=input.shipNo??old.shipNo??part?.shipNo??input.projectId??'';
    item.blockNo=input.blockNo??old.blockNo??part?.blockNo??'';
    item.areaCode=input.areaCode??old.areaCode??part?.areaCode??'';
    item.available=item.locked||item.occupied||item.isUsed?0:count;
    return item;
  }
  api.materialInventory={rows:()=>structuredClone(rows)};
  api.request=async function(base,req){
    const route=(new URL(base,location.origin).pathname+'/'+String(req.url??'').replace(/^\//,'')).replace(/\/+/g,'/');
    const lower=route.toLowerCase(),action=lower.split('/').at(-1),data=req.data??{},shg=lower.includes('/shg/materialresource/');
    const inventory=lower.includes('/inventory/');
    if(shg||inventory){
      api.requests.push(route);
      if(action==='pagelist'){
        const all=matches(data,shg),start=Number(data.skipCount??0),size=Number(data.maxResultCount??10),page=all.slice(start,start+size);
        return ok(shg?{items:page,totalCount:all.length}:{data:page,count:all.length});
      }
      if(action==='get-remnant-priority')return ok(priority);
      if(action==='set-remnant-priority'){priority=typeof data==='boolean'?data:!!(data.enabled??data.priority??data.isRemnantPriority);save();return ok(true)}
      if(action==='check-duplicate'){
        const duplicate=rows.find(row=>row.profileId===data.profileId&&row.qualityId===data.qualityId&&row.length===Number(data.length)&&row.projectId===data.projectId&&row.blockId===data.blockId&&row.isRemnant===!!data.isRemnant);
        return ok({exists:!!duplicate,id:duplicate?.id});
      }
      if(action==='create'||action==='update'){
        const id=req.params?.id??data.id,old=rows.find(row=>row.id===id);
        if(action==='update'&&!old)return fail('找不到该物料');
        if(old&&(old.locked||old.occupied))return fail('该物料已锁定或占用');
        try{const item=normalize({...data,isRemnant:shg?true:data.isRemnant},old);const next=rows.filter(row=>row.id!==item.id);next.unshift(item);
          const prior=rows;rows=next;try{save()}catch{rows=prior;throw new Error('本地保存失败')}return ok(item);
        }catch(error){return fail(error.message)}
      }
      if(action==='delete'){
        const ids=values(Array.isArray(data)?data:data.ids??data.id),selected=rows.filter(row=>ids.includes(row.id));
        if(selected.some(row=>row.locked||row.occupied))return fail('锁定或占用中的物料不可删除');
        rows=rows.filter(row=>!ids.includes(row.id));save();return ok(true);
      }
      if(action==='lock'||action==='unlock'){
        const ids=values(Array.isArray(data)?data:data.ids??data.id);for(const row of rows)if(ids.includes(row.id)){row.locked=action==='lock';row.available=row.locked||row.occupied||row.isUsed?0:row.stock}save();return ok(true);
      }
      return fail('本地展示版：此文件导入或导出操作需要连接物料业务服务');
    }
    if(lower.endsWith('/profile/queryall')){
      const response=await previous(base,req),current=Array.isArray(response.data)?response.data:[];
      const merged=new Map(current.map(item=>[item.id,item]));for(const item of profiles)merged.set(item.id,{...merged.get(item.id),...item});
      return ok([...merged.values()]);
    }
    if(lower.endsWith('/profiletype/list'))return ok(profiles.map(item=>({id:item.typeId,name:item.typeName})));
    if(lower.endsWith('/profile/quality/options'))return ok(qualities.map(item=>({...item,label:item.no,value:item.id})));
    if(lower.endsWith('/profile/info')){
      const profile=profiles.find(item=>item.id===req.params?.id);
      if(!profile)return fail('该型材未提供展示详情');
      return ok({...profile,unitWeight:profile.id==='hp340'?38.2:profile.id==='cu30090'?32.5:17.6,remark:'本地展示型材'});
    }
    if(/\/(quality|qualities)\/(list|queryall)$/.test(lower))return ok(qualities);
    return previous(base,req);
  };
})();
