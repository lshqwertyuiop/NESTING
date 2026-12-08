// Keep the supplied compiled page in its own Vue runtime and stylesheet scope.
export function createMaterialResourcePage(h, defineComponent, inject, ref, unref) {
  return defineComponent({
    name:'NativeMaterialResource',
    setup(){
      const height=inject('contentHeight',ref(0));
      return ()=>h('section',{class:'native-material-resource',style:{width:'100%',height:unref(height)>0?unref(height)+'px':'calc(100vh - 152px)',minHeight:'360px',overflow:'hidden',background:'#fff',borderRadius:'4px'}},[
        h('iframe',{src:'./material-resource.html',title:'物料资源：母材库与余料库',style:{display:'block',border:'0',width:'100%',height:'100%',background:'#fff'}})
      ]);
    }
  });
}
