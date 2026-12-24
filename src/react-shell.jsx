import React,{Component,useLayoutEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync,createPortal} from 'react-dom';
import './shell-viewport.css';
import {iconMarkup} from './icons.js';
import {CloudAccountMenu} from './react-cloud-auth.jsx';
import {recordRuntimeIssue} from './runtime-diagnostics.js';
import {keepMobileNavAtScreenBottom} from './mobile-nav-position.js';
const publicSite=import.meta.env?.VITE_SHIYE_SITE_MODE==='public';
const creationPreview=publicSite&&import.meta.env?.VITE_SHIYE_ENABLE_CREATION_PREVIEW==='1';

// The shell and every route are React roots. The canvas and image loader own
// only their resource nodes, not a fallback HTML page renderer.
const initialShellState={route:'series',basketCount:0,saveStatus:'本机存储',sync:null,account:null,resetNotice:null,updateReady:false,updateStatus:''};
let currentShellState=initialShellState;
let shellSetter=null;
let overlaySetter=null;
let shellActions={};
let currentOverlay=null;
export function openOverlay(content){currentOverlay=content;overlaySetter?.(content);}
export function closeOverlay(){currentOverlay=null;overlaySetter?.(null);}

class RegionBoundary extends Component{
  constructor(props){super(props);this.state={error:null};}
  static getDerivedStateFromError(error){return {error};}
  componentDidCatch(error){recordRuntimeIssue('handled',error,this.props.route,{phase:'action'});}
  render(){if(!this.state.error)return this.props.children;
    return <section className="empty region-recovery" role="alert"><strong>这部分页面暂时无法显示</strong>
      <p>已保存的资料仍在。可以重试当前区域或返回素材库。</p>
      <div className="actions"><button type="button" className="btn primary" onClick={()=>this.setState({error:null})}>重试区域</button>
        <button type="button" className="btn" onClick={()=>{this.setState({error:null});this.props.onBack?.();}}>返回</button>
        <button type="button" className="btn" onClick={()=>shellActions.diagnostics?.()}>导出诊断</button></div></section>;
  }
}

export function setShellActions(actions){shellActions=actions;}
export function updateShell(patch){
  currentShellState={...currentShellState,...patch};
  shellSetter?.(currentShellState);
}

function Icon({name}){
  return <span aria-hidden="true" dangerouslySetInnerHTML={{__html:iconMarkup(name)}}/>;
}

function AppShell(){
  const header=useRef(null);
  useLayoutEffect(()=>{
    const bar=header.current,root=bar.parentElement;
    const align=()=>{
      const height=bar.getBoundingClientRect().height;
      if(height)root.style.setProperty('--catalog-top',height+'px');
    };
    align();
    const observer=new ResizeObserver(align);
    observer.observe(bar,{box:'border-box'});
    return ()=>{observer.disconnect();root.style.removeProperty('--catalog-top');};
  },[]);
  const [shell,setShell]=useState(currentShellState);
  const [overlay,setOverlay]=useState(currentOverlay);
  const [mobile,setMobile]=useState(false);
  const [addOpen,setAddOpen]=useState(false);
  useLayoutEffect(()=>{
    const media=window.matchMedia('(max-width:699px)');
    const changed=()=>setMobile(media.matches);changed();
    media.addEventListener('change',changed);
    return ()=>media.removeEventListener('change',changed);
  },[]);
  useLayoutEffect(()=>{shellSetter=setShell;overlaySetter=setOverlay;
    return ()=>{shellSetter=null;overlaySetter=null;};},[]);
  useLayoutEffect(()=>mobile?keepMobileNavAtScreenBottom():undefined,[mobile]);
  useLayoutEffect(()=>{setAddOpen(false);},[shell.route]);
  const active=route=>shell.route===route||(route==='library'&&shell.route==='series')||
    (shell.route==='import'&&route===(shell.importMode==='work'?'works':'library'));
  const navigate=route=>{
    setAddOpen(false);
    if(publicSite&&!creationPreview&&!['library','data'].includes(route))shellActions.unavailable?.();
    else shellActions.navigate?.(route);
  };
  const startImport=mode=>{setAddOpen(false);shellActions.startImport?.(mode);};
  const warmImport=event=>{
    if(!addOpen&&event.isPrimary&&event.button===0)shellActions.preparePhotoImport?.();
  };
  const toggleAdd=()=>{
    if(!addOpen){shellActions.clearNavigation?.();shellActions.preparePhotoImport?.();}
    setAddOpen(!addOpen);
  };
  const navigation=<nav className="main-nav" aria-label="主导航">
      <button type="button" data-route="library" className={active('library')?'active':''} onClick={()=>navigate('library')}><Icon name="folder"/><span>素材</span></button>
      <button type="button" data-route="works" className={active('works')?'active':''} onClick={()=>navigate('works')}><Icon name="book"/><span>作品</span></button>
      {mobile?<button type="button" className={`main-nav-add${addOpen?' active':''}`} aria-label="添加" aria-expanded={addOpen} onPointerDown={warmImport} onClick={toggleAdd}><Icon name={addOpen?'close':'plus'}/><span className="mobile-add-label">添加</span></button>:null}
      <button type="button" data-route="matching" className={active('matching')?'active':''} onClick={()=>navigate('matching')}><Icon name="layers"/><span>搭配</span></button>
      <button type="button" data-route="data" className={active('data')?'active':''} onClick={()=>navigate('data')}><Icon name="status"/><span>数据</span></button>
      {!mobile?<button type="button" className={`main-nav-add${addOpen?' active':''}`} aria-expanded={addOpen} onPointerDown={warmImport} onClick={toggleAdd}><Icon name="plus"/><span>添加</span></button>:null}
    </nav>;
  return <>
    <header ref={header} className={`topbar${publicSite?' public-topbar':''}`}><div className="brand"><b dangerouslySetInnerHTML={{__html:iconMarkup('leaf')}}/><div><strong>拾页</strong><small>COLLECT. COMPOSE.</small></div></div>{mobile?createPortal(navigation,document.body):navigation}<div className="top-actions">{!publicSite&&<button type="button" id="top-basket" aria-label="本次创作" onClick={()=>shellActions.basket?.()}><span dangerouslySetInnerHTML={{__html:iconMarkup('archive')}}/>本次创作 <span id="basket-count">{shell.basketCount}</span></button>}<button type="button" id="top-settings" aria-label="设置" onClick={()=>shellActions.settings?.()} dangerouslySetInnerHTML={{__html:iconMarkup('settings')}}/><button type="button" id="sync-indicator" className="sync-indicator" hidden={!shell.sync} data-status={shell.sync?.status} title={shell.sync?.title} aria-label={shell.sync?.label} onClick={()=>shellActions.sync?.()}><span className="sync-indicator-symbol" aria-hidden="true"/><span className="sync-indicator-label" aria-live="polite">{shell.sync?.label||'正在核对'}</span></button>{!publicSite&&<span id="save-state" className="save-state" onClick={()=>shellActions.save?.()}>{shell.saveStatus}</span>}{shell.account?<CloudAccountMenu account={shell.account}/>:null}</div></header>
    {addOpen?<div className="shell-add-backdrop" onClick={()=>setAddOpen(false)}><section className="shell-add-sheet" role="dialog" aria-modal="true" aria-label="添加到拾页" onClick={event=>event.stopPropagation()}><div className="shell-add-heading"><strong>添加到拾页</strong><button type="button" aria-label="关闭添加菜单" onClick={()=>setAddOpen(false)}><Icon name="close"/></button></div><button type="button" className="shell-add-option" onClick={()=>startImport('material')}><Icon name="material"/><span><strong>导入素材</strong><small>从照片、PDF 或图片包中识别素材</small></span><Icon name="next"/></button><button type="button" className="shell-add-option" onClick={()=>startImport('direct')}><Icon name="material"/><span><strong>直接导入</strong><small>每张图片或每页 PDF 作为一件素材</small></span><Icon name="next"/></button><button type="button" className="shell-add-option" onClick={()=>startImport('match')}><Icon name="book"/><span><strong>使用素材</strong><small>上传完成的手账，查找已有素材</small></span><Icon name="next"/></button></section></div>:null}
    {!publicSite&&shell.updateReady?<aside role="status" className="shiye-update-prompt" aria-label="拾页有新版本">
      <span>发现新版本</span><button type="button" onClick={()=>shellActions.update?.()} disabled={!!shell.updateStatus}>{shell.updateStatus||'立即更新'}</button>
    </aside>:null}
    {shell.resetNotice?<aside role="status" className="cloud-reset-notice" style={{position:'fixed',bottom:78,left:12,right:12,maxWidth:600,margin:'auto',background:'#284234',color:'white',zIndex:2147483500,padding:14,borderRadius:14,boxShadow:'0 6px 25px #0003',fontSize:14,display:'flex',alignItems:'center',gap:12}}>
      <span>{shell.resetNotice.message}</span><button type="button" aria-label="关闭旧图片清理提示"
        style={{flexShrink:0,border:'1px solid #ffffff88',borderRadius:8,background:'transparent',color:'white',padding:'6px 9px'}}
        onClick={()=>updateShell({resetNotice:null})}>关闭</button>
    </aside>:null}
    <main id="view" aria-live="polite"/>
    {overlay?<RegionBoundary key={overlay.type?.name||'overlay'} route={shell.route}
      onBack={closeOverlay}>{overlay}</RegionBoundary>:null}
    <div id="toast" role="status" aria-live="polite"/>
    <dialog id="modal"><div className="modal-shell"><button type="button" className="modal-close" aria-label="关闭">×</button><div id="modal-body"/></div></dialog>
    <input id="file-input" type="file" accept="image/*" multiple hidden/><input id="work-file-input" type="file" accept="image/*,.json,.zip" hidden/><input id="creation-result-input" type="file" hidden/><input id="backup-input" type="file" accept=".shiyepwa" hidden/><input id="emergency-input" type="file" accept=".shiyerecovery,.json" hidden/>
  </>;
}

let root;
let routeRoot;
let retainedWorksRoot=null;
let retainedWorksHost=null;
let retainedWorksParking=null;
let retainedWorksScope=null;
let retainedWorksContent=null;
let retainedWorksKey=null;
let routeRenderKey=null;
let inventoryPage=null;

// Preserve the live charts, palette results and decoded covers only while
// drilling into an asset. Keep it connected to avoid disposing images and
// re-running chart layout on return. Exclude hidden controls from focus.
function retainInventory(mode,scope,view,content,key){
  if(inventoryPage?.detail&&(mode!=='detail'||inventoryPage.scope!==scope)){
    const {host,root}=inventoryPage.detail;
    root.unmount();host.remove();inventoryPage.detail=null;
  }
  if(inventoryPage&&(!mode||inventoryPage.scope!==scope)){
    inventoryPage.host.remove();
    inventoryPage.root.unmount();
    inventoryPage=null;
  }
  if(mode==='detail'&&inventoryPage&&!inventoryPage.host.inert){
    const {host}=inventoryPage;
    inventoryPage.positions=Array.from(host.querySelectorAll('.inventory-insight-scroll'),el=>el.scrollTop);
    host.inert=true;
    host.style.cssText='position:fixed;inset:0;overflow:hidden;visibility:hidden;pointer-events:none';
  }
  if(mode==='detail'&&inventoryPage){
    if(!inventoryPage.detail){
      const host=document.createElement('div');
      host.style.display='contents';view.append(host);
      inventoryPage.detail={host,root:createRoot(host)};
    }
    flushSync(()=>inventoryPage.detail.root.render(<RegionBoundary key={key} route="assetDetail"
      onBack={()=>shellActions.navigate?.('data')}>{content}</RegionBoundary>));
    return true;
  }
  if(mode!=='data')return false;
  if(!inventoryPage){
    const host=document.createElement('div');
    host.style.display='contents';
    inventoryPage={scope,host,root:createRoot(host)};
  }
  const page=inventoryPage;
  if(!page.host.isConnected||page.host.inert){
    if(!page.host.isConnected){
      flushSync(()=>routeRoot.render(null));
      routeRenderKey=null;
      view.append(page.host);
    }
    page.host.style.cssText='display:contents';
    page.host.inert=false;
  }
  flushSync(()=>page.root.render(<RegionBoundary route="data"
    onBack={()=>shellActions.navigate?.('library')}>{content}</RegionBoundary>));
  if(page.positions){
    page.host.querySelectorAll('.inventory-insight-scroll').forEach((el,i)=>{el.scrollTop=page.positions[i]||0;});
    page.positions=null;
  }
  return true;
}

function retainedWorksTree(mode){return <React.Activity mode={mode}>
  <RegionBoundary key={retainedWorksKey} route="works"
    onBack={()=>shellActions.navigate?.('library')}>{retainedWorksContent}</RegionBoundary>
</React.Activity>;}

function ensureRetainedWorks(){
  if(retainedWorksRoot)return;
  retainedWorksHost=document.createElement('div');
  retainedWorksHost.className='shiye-retained-works-host';
  retainedWorksHost.style.display='contents';
  retainedWorksParking=document.createDocumentFragment();
  retainedWorksParking.append(retainedWorksHost);
  retainedWorksRoot=createRoot(retainedWorksHost);
}

export const unavailableRoute=()=>
  <section className="empty" role="alert"><strong>页面暂不可用</strong><p>请返回素材库后重试。</p></section>;

export function mountReactShell(){
  if(root)return;
  const host=document.querySelector('#app');
  if(!host)throw Error('缺少应用挂载位置');
  root=createRoot(host);
  flushSync(()=>root.render(<AppShell/>));
  routeRoot=createRoot(document.querySelector('#view'));
  flushSync(()=>routeRoot.render(<section className="empty">
    <strong>正在打开拾页…</strong><p>正在读取当前账号的本机缓存。</p>
  </section>));
}

export function renderReactPage(content,{preserveKey=null,retainWorks=false,accountScope=null,inventoryMode=null,
  remountOnKeyChange=false}={}){
  if(!root)mountReactShell();
  if(!React.isValidElement(content))throw Error('页面必须由 React 组件渲染');
  const view=document.querySelector('#view');
  // The route root owns ordinary pages. Works owns a second root whose host
  // moves into a detached fragment while another page is active. This keeps
  // its decoded cards alive without exposing hidden controls to #view queries.
  if(retainedWorksScope!==accountScope){
    if(retainedWorksRoot){
      retainedWorksParking.append(retainedWorksHost);
      flushSync(()=>retainedWorksRoot.render(null));
    }
    retainedWorksContent=null;retainedWorksKey=null;
    retainedWorksScope=accountScope;
  }
  if(!inventoryMode)retainInventory(null,accountScope,view);
  if(retainWorks){
    ensureRetainedWorks();
    flushSync(()=>routeRoot.render(null));
    routeRenderKey=null;
    view.append(retainedWorksHost);
    retainedWorksContent=content;retainedWorksKey=preserveKey;
    flushSync(()=>retainedWorksRoot.render(retainedWorksTree('visible')));
    return;
  }
  if(retainedWorksRoot){
    if(retainedWorksContent)flushSync(()=>retainedWorksRoot.render(retainedWorksTree('hidden')));
    retainedWorksParking.append(retainedWorksHost);
  }
  if(inventoryMode&&retainInventory(inventoryMode,accountScope,view,content,preserveKey))return;
  // Fabric wraps and manages canvas nodes outside React's ownership. Finish
  // unmounting the previous page before mounting the next active journal page.
  if(remountOnKeyChange&&routeRenderKey!==null&&routeRenderKey!==preserveKey)
    flushSync(()=>routeRoot.render(null));
  routeRenderKey=preserveKey;
  flushSync(()=>routeRoot.render(<RegionBoundary key={preserveKey||content.type?.name||'page'}
    route={currentShellState.route} onBack={()=>shellActions.navigate?.('library')}>{content}</RegionBoundary>));
}
