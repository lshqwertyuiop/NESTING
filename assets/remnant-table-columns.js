// Shared business columns for the remnant library and its loading dialog.
export const remnantColumnStorageKey = 'webcam.material.remnant.columns.v2';

const definitions = [
  ['序号', 'sequence', 88],
  ['余料编号', 'remnantNo', 160],
  ['船号', 'shipNo'],
  ['分区（区号）', 'areaNo'],
  ['分段号', 'blockNo'],
  ['规格', 'profileSpec', 180],
  ['材质', 'material', 100],
  ['长度', 'length', 172],
  ['数量', 'stock', 100],
  ['单位重量', 'unitWeight', 172],
  ['总重量', 'totalWeight', 140],
  ['产生于-板号', 'sourceDrawingNo'],
  ['统计余料者', 'recordedBy', 140],
  ['备注', 'sourceRemark'],
  ['开工时间', 'startTime', 180],
  ['使用区域', 'useArea', 140],
  ['使用于-板号', 'useDrawingNo'],
  ['使用姓名', 'usedBy', 140],
  ['使用日期', 'useDate', 180],
  ['领料原因', 'materialRequestReason', 140],
  ['备注', 'useRemark'],
  ['状态', 'status', 100],
  ['占用', 'occupancy', 100],
  ['已使用', 'isUsed', 100],
];

export const defaultRemnantColumnKeys = definitions.map(([, key]) => key).filter(key => key !== 'sequence');

export function loadRemnantColumnKeys() {
  return [...defaultRemnantColumnKeys];
}

const placeholder = '--';
const layoutStorageKey = 'webcam.material.remnant.layout.v1';
const fieldName = key => ({sourceRemark:'来源备注',useRemark:'使用备注'}[key] || definitions.find(field=>field[1]===key)?.[0]);

function loadLayout() {
  try {
    const layout = JSON.parse(localStorage.getItem(layoutStorageKey) || 'null');
    if(layout && Array.isArray(layout.fields) && layout.fields.length) return layout;
  } catch {}
  return null;
}

let remnantEditor;
export async function openRemnantTableConfig(event) {
  if(!window.createWebcamTableConfig) await import('./report-table-config.js');
  if(!remnantEditor) remnantEditor = window.createWebcamTableConfig({
    key:layoutStorageKey,
    title:'下载字段配置',
    description:'选择下载字段、调整顺序，按需编辑表头和组合内容。配置仅用于下载余料表。',
    attach:false,
    fields:definitions.map(([header,id])=>({id,name:fieldName(id),header})),
    samples:{'序号':'1','余料编号':'YL-H1234-345-001','船号':'H1234','分区（区号）':'1区','分段号':'345','规格':'HP_340x12','材质':'AH32','长度':'3250','数量':'3','单位重量':'38.2','总重量':'372.45','产生于-板号':'H1234-345-00001','统计余料者':'演示用户','来源备注':'—','开工时间':'2026-12-03','使用区域':'H1234-1区-345','使用于-板号':'—','使用姓名':'—','使用日期':'—','领料原因':'—','使用备注':'—','状态':'未使用','占用':'','已使用':''},
    defaults:()=>loadLayout()?.tables || [{name:'余料列表',fields:['sequence',...loadRemnantColumnKeys()],columns:{}}],
    activeIndex:()=>loadLayout()?.activeIndex || 0,
    persist:(tables,index)=>{
      const table=tables[index];
      localStorage.setItem(layoutStorageKey,JSON.stringify({...table,tables,activeIndex:index}));
    },

  });
  remnantEditor.open(event);
}

const displayValue = value => value == null || value === '' || value === '-' ? placeholder : value;
const displayDate = value => typeof value === 'string' ? /^\d{4}-\d{2}-\d{2}(?=$|[T ])/.exec(value)?.[0] ?? placeholder : placeholder;

export async function remnantDownload(rows) {
  const layout=loadLayout();
  const tables=layout?.tables || [{name:'余料表',fields:definitions.map(field=>field[1]),columns:{}}];
  const value=(row,key,index)=>{
    if(key==='sequence')return index+1;
    if(['occupancy','isUsed'].includes(key))return row[key] ? '√' : '';
    if(['startTime','useDate'].includes(key))return displayDate(row[key]);
    return displayValue(row[key]);
  };
  const sheets=tables.map(table=>({
    name:table.name,
    rows:[
      table.fields.map(key=>table.columns?.[key]?.header || definitions.find(field=>field[1]===key)[0]),
      ...rows.map((row,index)=>table.fields.map(key=>{
        const template=table.columns?.[key]?.template;
        if(!template || template===`{${fieldName(key)}}`)return value(row,key,index);
        return template.replace(/\{([^{}]+)\}/g,(_,name)=>{
          const field=definitions.find(field=>fieldName(field[1])===name);
          return field ? value(row,field[1],index) : placeholder;
        });
      })),
    ],
  }));
  const response=await fetch('/preview/remnant-workbook',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sheets}),
  });
  if(!response.ok)throw Error('生成余料表失败，请确认已通过启动脚本打开页面');
  return response.blob();
}

export function makeRemnantColumns({offset = 0, formatLength = String} = {}) {
  const display = {
    sequence: ({index}) => offset + index + 1,
    length: ({text}) => displayValue(text) === placeholder ? placeholder : formatLength(text),
    startTime: ({text}) => displayDate(text),
    useDate: ({text}) => displayDate(text),
    useRemark: () => placeholder,
    occupancy: undefined,
    isUsed: undefined,
  };
  return definitions.map(([title,key,width=120])=>({
    title,key,dataIndex:key,width,align:'center',ellipsis:true,
    customRender:Object.hasOwn(display,key)?display[key]:({text})=>displayValue(text),
  }));
}

const reasonHelp = '（0.生产设计 1.设计错误-xx 2.详设修改 3.船东船检要求 4.生产错误-xx 5.生产丢失-xx 6.工装工艺-xx 7.暂领用料 8.其它原因 9.生产要求）';

export function renderRemnantHeader(create, Tooltip, column, title) {
  if (column.key !== 'materialRequestReason') return title;
  return create('span', {style: {display: 'inline-flex', alignItems: 'center', gap: '6px'}}, [
    title,
    create(Tooltip, {title: reasonHelp, trigger: ['hover', 'focus']}, {
      default: () => create('span', {
        role: 'button',
        tabindex: 0,
        'aria-label': '领料原因说明',
        style: {display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '14px', height: '14px', border: '1px solid currentColor', borderRadius: '50%', color: '#8c8c8c', fontSize: '11px', fontWeight: 'normal', lineHeight: '1', cursor: 'help'},
      }, '?'),
    }),
  ]);
}

// Both inventory endpoints provide these fields under the same names.
const booleanValues = new Set([true, false, 0, 1, 'true', 'false', '0', '1']);

export function remnantMetadata(read, text, number, boolean) {
  const occupied = read(['occupied', 'isOccupied', 'occupyStatus']);
  const used = read(['isUsed']);
  const reason = read(['materialRequestReason']);
  return {
    remnantNo: text(read(['remnantNo'])),
    areaNo: text(read(['areaCode'])),
    unitWeight: number(read(['unitWeight']), ''),
    totalWeight: number(read(['totalWeight']), ''),
    sourceDrawingNo: text(read(['producedByNestNo'])),
    recordedBy: text(read(['statisticsUserName'])),
    sourceRemark: text(read(['remark'])),
    startTime: text(read(['startTime'])),
    useArea: text(read(['usageArea'])),
    useDrawingNo: text(read(['usedNestNo'])),
    usedBy: text(read(['usedByUserName'])),
    useDate: text(read(['usedAt'])),
    materialRequestReason: typeof reason === 'number' ? reason : undefined,
    status: text(read(['status'])),
    occupancy: booleanValues.has(occupied) ? boolean(occupied) : undefined,
    isUsed: booleanValues.has(used) ? boolean(used) : undefined,
  };
}
