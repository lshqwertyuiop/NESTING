// Pure data operations. Layout and drawing generation are deliberately simulated.
const copy = value => structuredClone(value);
const text = value => String(value ?? '').trim();
export const nameOf = part => part.partName ?? part.name ?? part.serialNumber ?? part.serialNo ?? '';
export const published = nest => nest.published ?? nest.planStatus === 2;
export const nowText = () => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'medium'
}).format(new Date());

function fields(source, prefix = '') {
  const result = {};
  for (const line of source.split(/\r?\n/)) {
    const match = line.trim().match(prefix ? /^SET,([A-Z_0-9]+)=(.*)$/ : /^([A-Z_0-9]+)=(.*)$/);
    if (match && !Object.hasOwn(result, match[1])) result[match[1]] = match[2].trim();
  }
  return result;
}
function number(value, label) {
  const n = Number(value);
  if (text(value) === '' || !Number.isFinite(n) || n <= 0) throw new Error(label + '缺失或不是正数');
  return n;
}
function canonical(source) {
  return source.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
    const match = line.match(/^([^=]+)=(.*)$/);
    if (!match) return line;
    const value = match[2].trim();
    return match[1] + '=' + (value && Number.isFinite(Number(value)) ? Number(value) : value);
  }).join('\n');
}
function dimension(shape, size) {
  const sizes=text(size).split(/[xX*×]/).filter(Boolean).map(v => {
    const n = Number(v); return Number.isFinite(n) ? String(n) : text(v);
  }).join('x');
  return [shape,sizes].filter(Boolean).join('_');
}
function parseRecord(block, common, header, pls) {
  const profileHead = block.split(/\bEND_OF_PROFILE_DATA\b/)[0];
  const data = fields(profileHead);
  const sets = pls ? fields(block, 'SET') : {};
  const localCommon = block.match(/(?:^|\n)COMMON_DATA\s*\r?\n([\s\S]*?)END_OF_COMMON_DATA/)?.[1];
  const c = localCommon ? fields(localCommon) : common;
  const name = text(data.PARTNAME_LONG ?? sets.P_PARTNAME);
  const result = {
    name, shipNo: text(data.SHIP_NAME ?? header.DATABASE_NAME),
    blockNo: text(data.BLOCK_NAME ?? header.BLOCK_NAME ?? sets.P_BLOCKNAME),
    profileName: pls && !c.DIMENSION ? text(sets.P_THICKNESS ?? header.THICKNESS) : dimension(c.SHAPE, c.DIMENSION),
    quality: text(c.QUALITY ?? sets.P_MATERIAL ?? header.MATERIAL),
    length: number(data.MLENGTH ?? sets.P_SIZE_X, '零件长度'), quantity: 1,
  };
  result.tLength = number(data.TLENGTH ?? data.TLENGTH_MANUAL ?? sets.P_SIZE_X ?? result.length, '材料使用长度');
  const attribute = (field, value) => { if (value !== undefined) result[field] = text(value); };
  attribute('workingLocation', data.WORKING_LOCATION ?? sets.P_TRANS);
  attribute('assembly', data.ASSEMBLY ?? sets.P_ASSEMBLY);
  attribute('palletNo', data.PALLET_NO ?? data.PALLET ?? sets.P_PALLET);
  const end = block.indexOf('END_OF_PROFILE_DATA');
  // GEN工艺段保留端切、坡口、孔和逆直线；不把名称、排布坐标当作工艺差异。
  result.geometry = !pls ? canonical(end >= 0 ? block.slice(end + 19) : '') :
    canonical(end >= 0 ? block.slice(end + 19) : Object.entries(sets)
      .filter(([key]) => /^(P_SIZE_|P_SHAPE|P_BEVEL|P_ENDCUT)/.test(key)).map(([k, v]) => k + '=' + v).join('\n'));
  return result;
}

export function parseImports(files) {
  const grouped = new Map(), rejected = new Set(), invalid = [], warnings = [];
  for (const file of files) {
    if (!/\.(gen|pls|pls2)$/i.test(file.name)) { invalid.push({ file: file.name, error: '仅支持 GEN、PLS、PLS2' }); continue; }
    const source = file.text.replace(/^\uFEFF/, '');
    const pls = /\.(pls|pls2)$/i.test(file.name);
    const header = pls ? fields(source.split('SET,PARTINFO_START')[0], 'SET') : {};
    const common = fields(source.split('END_OF_COMMON_DATA')[0]);
    const blocks = pls ? source.split(/^[ \t]*SET,PARTINFO_START[ \t]*\r?$/m).slice(1)
      .map(block => block.split('SET,PARTINFO_END')[0]) : source.split(/^[ \t]*PROFILE_DATA[ \t]*\r?$/m).slice(1);
    if (!blocks.length) { invalid.push({ file: file.name, error: '未找到零件记录' }); continue; }
    for (let index = 0; index < blocks.length; index++) {
      const block = blocks[index];
      const key = text(block.match(/^[ \t]*PARTNAME_LONG=([^\r\n]*)/m)?.[1] ?? (pls ? block.match(/^[ \t]*SET,P_PARTNAME=([^\r\n]*)/m)?.[1] : ''));
      if (key && rejected.has(key)) continue;
      if (key && grouped.has(key)) { grouped.get(key).quantity++; continue; }
      try {
        const part = parseRecord(block, common, header, pls);
        part.sourceFile = file.name;
        if (!part.name) { invalid.push({ file: file.name, record: index + 1, error: '缺少零件名，无法匹配' }); continue; }
        grouped.set(part.name, part);
      } catch (error) { if(key)rejected.add(key); invalid.push({ file: file.name, record: index + 1, error: error.message }); }
    }
    if (pls) warnings.push(file.name + '：PLS 零件名映射 P_PARTNAME；未提供的工艺参数不推测，重算及出图为模拟。');
  }
  return { parts: [...grouped.values()], invalid, warnings };
}

const labels = { profileName: '型材规格', quality: '材质', length: '长度', tLength: '材料使用长度', geometry: '端切／坡口／孔／逆直线',
  workingLocation: '类型', palletNo: '托盘号', assembly: '组立名', shipNo: '船号', blockNo: '分段号' };
const equal = (a, b) => (a ?? '') === (b ?? '');
export function differences(old, incoming) {
  return Object.keys(labels).filter(key => Object.hasOwn(incoming, key) && !equal(old[key], incoming[key]))
    .map(key => ({ key, label: labels[key], before: old[key] ?? '', after: incoming[key] }));
}
export function geometryDifferences(before, after) {
  function flatten(source) {
    const values = new Map(), sections = new Map(), keys = new Map(), stack = [];
    for (const line of text(source).split('\n')) {
      if (line.startsWith('END_OF_')) { stack.pop(); continue; }
      if (!line.includes('=')) {
        if (line) { const count=(sections.get(line)??0)+1; sections.set(line,count);stack.push(line+'['+count+']'); }
        continue;
      }
      const at=line.indexOf('='), prefix=[...stack,line.slice(0,at)].join('.');
      const count=(keys.get(prefix)??0)+1;keys.set(prefix,count);
      values.set(prefix+'['+count+']',line.slice(at+1));
    }
    return values;
  }
  const old=flatten(before),next=flatten(after);
  return [...new Set([...old.keys(),...next.keys()])].filter(key=>old.get(key)!==next.get(key))
    .map(key=>({key,label:key,before:old.get(key)??'（无）',after:next.get(key)??'（无）'}));
}
export function buildRows(state, incoming) {
  return incoming.map(part => {
    const old = state.parts.find(existing => nameOf(existing) === part.name);
    const diffs = old ? differences(old, part) : [];
    const quantityDiff = old && old.quantity !== part.quantity;
    return { key: part.name, incoming: copy(part), old: old ? copy(old) : null, diffs,
      selected: !old || !!diffs.length || !!quantityDiff, sync: false, removals: null,
      status: !part.blockNo ? '缺少分段号' : !old ? '新增' : diffs.length || quantityDiff ? '有差异' : '无差异' };
  });
}
export function allocations(state, name) {
  const result = [];
  for (const nest of state.nests) for (let index = 0; index < nest.nestDto.parts.length; index++) {
    const part = nest.nestDto.parts[index];
    if ((part.serialNo ?? part.name) !== name) continue;
    for (let unit = 0; unit < (part.quantity ?? 1); unit++) result.push({
      key: JSON.stringify([nest.id, part.id ?? index, unit]), nestId: nest.id,
      nestNo: nest.serialNo, partId: part.id ?? index, unit, partName: name,
      published: published(nest), updateTime: nest.updateTime ?? '',
    });
  }
  return result;
}
export function suggestedRemovals(state, row) {
  if (!row.old) return [];
  const assigned = allocations(state, row.key);
  if (row.diffs.some(diff => ['profileName', 'quality'].includes(diff.key))) return assigned.map(item => item.key);
  const target = row.sync ? row.incoming.quantity : row.old.quantity;
  return assigned.sort((a, b) => Number(a.published) - Number(b.published) || b.updateTime.localeCompare(a.updateTime) || a.key.localeCompare(b.key))
    .slice(0, Math.max(0, assigned.length - target)).map(item => item.key);
}
function makePart(incoming, old, quantity, timestamp, version) {
  const name = incoming.name, id = old?.id ?? 'import-piece:' + encodeURIComponent(name);
  const result = { ...old, ...copy(incoming), id, pieceId: id, name, partName: name, serialNumber: name,
    nodeName: name, quantity, count: quantity, createTime: timestamp,
    blockId: old && old.shipNo===incoming.shipNo && old.blockNo===incoming.blockNo ? old.blockId : [incoming.shipNo, old?.areaCode, incoming.blockNo].filter(Boolean).join('-'),
    areaCode: old?.areaCode ?? '', workingLocation: incoming.workingLocation ?? old?.workingLocation ?? '',
    profile: { id: 'import-profile:' + incoming.profileName, name: incoming.profileName },
    profileId: 'import-profile:' + incoming.profileName, replacedOnImport: !!old,
    replacementVersion: version, nestedNum: old?.nestedNum ?? 0 };
  return result;
}

export function evaluate(state, rows, options = {}) {
  const next = copy(state), errors = [], changed = [], impacts = [], timestamp = options.timestamp ?? nowText();
  const version = options.version ?? 'preview', removals = new Set(), geometryNames = new Set(), changedNames = new Set();
  const extras = new Set(options.extraRemovals ?? []);
  for (const row of rows.filter(row => row.selected)) {
    const incoming = row.incoming, old = state.parts.find(part => nameOf(part) === row.key);
    if (!text(incoming.blockNo)) { errors.push(row.key + '：请指定分段号'); continue; }
    const diffs = old ? differences(old, incoming) : [];
    const target = old && !row.sync ? old.quantity : incoming.quantity;
    if (!Number.isSafeInteger(target) || target < 1) { errors.push(row.key + '：数量须为正整数'); continue; }
    if (old && !diffs.length && target === old.quantity) continue;
    const assigned = allocations(state, row.key);
    if (old && (old.nestedNum ?? 0) !== assigned.length) {
      errors.push(row.key + '：已套数量与关联实例不一致，请先检查关联套料（演示可载入示例旧版）'); continue;
    }
    const incompatible = diffs.some(diff => ['profileName', 'quality'].includes(diff.key));
    const chosen = incompatible ? assigned.map(item => item.key) : (row.removals ?? suggestedRemovals(state, { ...row, diffs }));
    const validKeys = new Set(assigned.map(item => item.key));
    for (const key of chosen) {
      if (!validKeys.has(key)) errors.push(row.key + '：移出实例已变化，请重新选择');
      else removals.add(key);
    }
    for (const item of assigned) if (extras.has(item.key)) removals.add(item.key);
    const removed = assigned.filter(item => removals.has(item.key)).length;
    if (assigned.length - removed > target) errors.push(row.key + '：至少还需从套料移出 ' + (assigned.length - removed - target) + ' 件');
    const part = makePart(incoming, old, target, timestamp, version);
    const at = next.parts.findIndex(item => nameOf(item) === row.key);
    if (at < 0) next.parts.push(part); else next.parts[at] = part;
    changed.push({ name: row.key, before: old?.quantity ?? 0, after: target, oldNested: assigned.length, removed, diffs, added: !old });
    changedNames.add(row.key);
    if (diffs.some(diff => ['length', 'tLength', 'geometry'].includes(diff.key))) geometryNames.add(row.key);
  }
  // 人工移回待套池也可作用于同一受影响套料中的其他零件，但不能凭空引用实例。
  const allInstances = new Map(state.parts.flatMap(part => allocations(state, nameOf(part))).map(item => [item.key, item]));
  for (const key of extras) {
    if (!allInstances.has(key)) errors.push('手工移出的实例已不存在，请重新评估');
    else removals.add(key);
  }
  const impactedIds = new Set(state.nests.filter(nest => nest.nestDto.parts.some(part => changedNames.has(part.serialNo))).map(nest => nest.id));
  for (const key of removals) { const instance = allInstances.get(key); if (instance) impactedIds.add(instance.nestId); }
  for (const nest of next.nests) {
    if (!impactedIds.has(nest.id)) continue;
    const original = state.nests.find(item => item.id === nest.id), dto = nest.nestDto;
    let reflow = dto.parts.some(part => geometryNames.has(part.serialNo));
    const expanded = [], originalKeys = new Map(), overflowRemovals = [];
    dto.parts.forEach((part, index) => {
      const replacement = next.parts.find(item => nameOf(item) === part.serialNo);
      for (let unit = 0; unit < (part.quantity ?? 1); unit++) {
        const key = JSON.stringify([nest.id, part.id ?? index, unit]);
        if (removals.has(key)) { reflow = true; continue; }
        const value = copy(part);
        if ((part.quantity ?? 1) > 1) value.id = String(part.id ?? index) + ':unit:' + unit;
        value.quantity = 1;
        if (replacement && changedNames.has(part.serialNo)) Object.assign(value, {
          resourceId: replacement.id, length: replacement.length, tLength: replacement.tLength,
          quality: replacement.quality, workingLocation: replacement.workingLocation,
          palletNo: replacement.palletNo, assembly: replacement.assembly,
          blockName: replacement.blockNo, replacedOnImport: true, replacementVersion: version,
          geometry: replacement.geometry, macros: geometryNames.has(part.serialNo) ? [] : value.macros,
        });
        originalKeys.set(value, key); expanded.push(value);
      }
    });
    const rawLength = Number(options.lengths?.[nest.id] ?? dto.profile.rawLength);
    const edge = Number(dto.profile.edgeDistance ?? 10), gap = Number(dto.profile.partClearance ?? 10);
    let usedLength = Number(dto.profile.usedLength ?? 0);
    const resized = rawLength !== dto.profile.rawLength;
    if (reflow) {
      let cursor = edge;
      for (let index = 0; index < expanded.length;) {
        const part = expanded[index];
        const occupied = Math.max(Number(part.length ?? 0), Number(part.tLength ?? part.length ?? 0));
        if (Number.isFinite(rawLength) && rawLength > 0 && cursor + occupied + edge > rawLength) {
          const key = originalKeys.get(part); removals.add(key); overflowRemovals.push(key);
          expanded.splice(index, 1); continue;
        }
        part.start = cursor; part.end = cursor + occupied;
        cursor = part.end + gap; index++;
      }
      usedLength = expanded.length ? cursor - gap + edge : 0;
      delete dto.unfoldedSvg;
    } else {
      // 属性变化不改变原排布及分组数量。
      for (const part of dto.parts) {
        const replacement = next.parts.find(item => nameOf(item) === part.serialNo);
        if (replacement && changedNames.has(part.serialNo)) Object.assign(part, {
          workingLocation: replacement.workingLocation, palletNo: replacement.palletNo,
          assembly: replacement.assembly, blockName: replacement.blockNo,
          replacedOnImport: true, replacementVersion: version,
        });
      }
      if (!usedLength) usedLength = Math.max(0, ...expanded.map(part => Number(part.end ?? ((part.start ?? 0) + part.length)))) + edge;
    }
    const fits = Number.isFinite(rawLength) && rawLength > 0 && usedLength <= rawLength;
    if (!fits) errors.push(nest.serialNo + '：需要 ' + usedLength.toFixed(2) + ' mm，母材仅 ' + rawLength + ' mm');
    if (reflow) dto.parts = expanded;
    dto.parts.forEach((part, index) => { part.index = index + 1; });
    const ratio=rawLength>0?usedLength/rawLength:0;
    Object.assign(dto.profile, { rawLength, usedLength, restLength: Math.max(0, rawLength - usedLength),usedRatio:ratio });
    dto.usedRatio=ratio;
    dto.simulatedUpdate = true;
    nest.updateTime = timestamp; nest.replacedOnImport = true; nest.replacementVersion = version;
    nest.simulationGenerated = { timestamp, drawing: true, nest: true, simulated: true };
    // 不更改 planStatus / published；已发布记录仍为已发布。
    impacts.push({ id: nest.id, serialNo: nest.serialNo, published: published(original), rawLength, usedLength,ratio,
      beforeRatio:Number(original.nestDto.profile.usedLength??0)/Number(original.nestDto.profile.rawLength||1),
      fits, reflow, resized, overflowRemovals, beforeCount: original.nestDto.parts.reduce((sum, part) => sum + (part.quantity ?? 1), 0),
      afterCount: dto.parts.reduce((sum, part) => sum + (part.quantity ?? 1), 0),
      names: [...new Set(original.nestDto.parts.filter(part => changedNames.has(part.serialNo)).map(part => part.serialNo))] });
  }
  for (const change of changed) change.removed = [...removals].filter(key => allInstances.get(key)?.partName === change.name).length;
  const recount = new Set([...changedNames, ...[...removals].map(key => allInstances.get(key)?.partName).filter(Boolean)]);
  for (const part of next.parts) if (recount.has(nameOf(part))) {
    part.nestedNum = allocations(next, nameOf(part)).length;
    part.nestStatus = part.nestedNum === part.quantity ? '已套料' : part.nestedNum ? '部分套料' : '未套料';
  }
  return { next, errors, changed, impacts, removals: [...removals], timestamp };
}

export function demoChanges(state, parsed) {
  const result=copy(parsed);
  result.parts.slice(0,3).forEach((incoming,index)=>{
    const old=state.parts.find(part=>nameOf(part)===incoming.name);
    if(!old)return;
    if(index===0) {
      incoming.length=Number(old.length)+100;
      incoming.tLength=Number(old.tLength ?? old.length)+100;
    }
    if(index===1)incoming.quality=old.quality==='AH36'?'AH32':'AH36';
    if(index===2)incoming.workingLocation=old.workingLocation==='CPX'?'CPZ':'CPX';
  });
  return result;
}

export function repairDemo(state, incoming) {
  const next=copy(state), baseline=seedDemo({parts:[],nests:[]},incoming);
  for(const part of baseline.parts) {
    if(!next.parts.some(existing=>nameOf(existing)===nameOf(part))) next.parts.push(part);
  }
  baseline.parts.slice(0,2).forEach((sample,index)=>{
    const part=next.parts.find(existing=>nameOf(existing)===nameOf(sample));
    const assigned=allocations(next,nameOf(part)).length;
    const target=Math.max(assigned,Math.min(part.quantity,Math.max(part.nestedNum || 0,sample.nestedNum)));
    let missing=target-assigned,group=0;
    while(missing>0) {
      const count=index===0 ? Math.min(4,missing) : missing;
      let no='2012-更新演示-'+(index===0 ? String(group+1).padStart(2,'0') : '03');
      const baseNo=no;
      let suffix=1;
      while(next.nests.some(nest=>nest.id===no)) no=baseNo+'-补充'+suffix++;
      const rawLength=index===0 && group===0 ? Math.ceil(Math.max(part.length,part.tLength)*count+100) : Math.max(8000,Math.ceil(Math.max(part.length,part.tLength)*count+1000));
      next.nests.push(makeDemoNest(no,part,count,index===0 && group>0,rawLength));
      missing-=count;group++;
    }
    part.nestedNum=allocations(next,nameOf(part)).length;
  });
  return next;
}

export function seedDemo(state, incoming) {
  const next = copy(state), sample = incoming.slice(0, 8), timestamp = '2026-11-20 09:00:00';
  if (!sample.length) throw new Error('示例文件没有有效零件');
  if (sample.some(item => next.parts.some(part => nameOf(part) === item.name))) throw new Error('示例零件已存在。可先撤销上次载入，或直接选择新版文件比对。');
  const first = sample[0];
  sample.forEach((item, index) => {
    const part = makePart(item, null, index === 0 ? 10 : index === 1 ? 3 : item.quantity, timestamp, 'demo-baseline');
    if (index === 0) { part.length -= 100; part.tLength -= 100; part.nestedNum = 8; }
    if (index === 1) { part.quality = 'AH32'; part.nestedNum = 1; }
    if (index === 2) part.workingLocation = '旧类型';
    part.replacedOnImport = false;
    next.parts.push(part);
  });

  const p1 = next.parts.find(part => nameOf(part) === first.name), p2 = next.parts.find(part => nameOf(part) === sample[1]?.name);
  next.nests.push(makeDemoNest('2012-更新演示-01', p1, 4, false, Math.ceil(Math.max(p1.length, p1.tLength) * 4 + 100)));
  next.nests.push(makeDemoNest('2012-更新演示-02', p1, 4, true, 30000));
  if (p2) next.nests.push(makeDemoNest('2012-更新演示-03', p2, 1, false, 8000));
  return next;
}

function makeDemoNest(no, part, count, isPublished, rawLength) {
    const timestamp=part.createTime || '2026-11-20 09:00:00';
    let cursor = 10;
    const assigned = Array.from({ length: count }, (_, index) => {
      const value = { id: no + ':' + index, index: index + 1, serialNo: nameOf(part), resourceId: part.id,
        blockName: part.blockNo, length: part.length, tLength: part.tLength, quality: part.quality,
        quantity: 1, workingLocation: part.workingLocation, start: cursor, macros: [] };
      value.end = cursor + Math.max(part.length, part.tLength); cursor = value.end + 10; return value;
    });
    return { id: no, serialNo: no, nestType: 'NEST', craftParseStatus: 2, planStatus: 2,
      published: isPublished, updateTime: timestamp, demoUpdateBaseline: true,
      nestDto: { serialNo: no, shipNo: part.shipNo, blockNo: part.blockNo, workingLocation: part.workingLocation,
        quality: part.quality, parts: assigned, profile: { dimension: part.profileName, rawLength,
          usedLength: cursor, restLength: rawLength - cursor, edgeDistance: 10, partClearance: 10, flangeHeight: 300 } } };
}
