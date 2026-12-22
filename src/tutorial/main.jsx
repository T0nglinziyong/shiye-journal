import '../app-styles.js'
import "../cloud.css"
import React from 'react'
import {flushSync} from 'react-dom'
import {seriesCovers} from '../library-model.js'

import {mountReactShell,renderReactPage,setShellActions,updateShell} from '../react-shell.jsx'
import {InventoryDataPage,SettingsHomePage,LibraryBrowser,ImportNavigation,ImportSimplePage,ImportMatchPage,ImportReviewPage,ImportInspectionPage,AssetDetailPage} from '../react-routes.jsx'
import {showCutoutEditor} from '../cutout-editor.js'
import {materialKindName} from '../material-taxonomy.js'
import {normalizePreferences} from '../preferences.js'
import {selectedMatchUses} from '../journal-match-uses.js'
import {mountIcons} from '../icons.js'
import {installRangeDrag} from '../range-drag.js'
import {locations,paper,journal,correctedPaper,correctedJournal,a4,sheet,spread,book} from './sample'
import {sampleData} from './sample'
import {runHelp,notice,refreshHelp,showSample,showLessons} from './tips'
import {createInventoryRecord} from '../inventory-records.js'
import './guide.css'
const state={
 route:'library',assets:[],series:[{id:'days',title:'日常小物'},{id:'lake',title:'湖畔来信'}],folders:[],basket:[],projects:[],inventoryRecords:[],trash:[],accountId:'tutorial',
 preferences:normalizePreferences({}),query:'',kind:'all',seriesID:'all',status:'all',sort:'newest',catalogStatusFilter:'all',catalogKindFilter:'all',paperOrientation:'auto',paperSize:'a4',importIndex:0,importMergeSharedCarrier:true,importFillMaskHoles:true,
 importIntake:{batch:{mode:'new',fields:{at:new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16),purchaseMerchant:'山间文具店',totalAmount:'28.00'}},photos:{}},
 importBatchSeriesID:'lake',importRecords:[],importMode:'material',importStep:'inspect'
}
const selection={libraryTab:'all',selected:new Set(),excluded:new Set(),expanded:new Set(),locationID:null,libraryView:'flat'}
let current='home', candidates=[], imported=[], focusID='', rec, bought, spent
const source=id=>state.assets.find(a=>a.id===id)?.staticPath
const format=n=>Number(n||0).toFixed(1).replace(/\.0$/,'')
const setStatus=(action,id)=>{if(action.has(id))action.delete(id);else action.add(id)}
const total=entries=>entries.reduce((n,row)=>n+row.quantity,0)
const boot=sampleData()
const empty=structuredClone(state)
empty.series=[]
const series=structuredClone(state.series)
state.series=[]
const presetIntake=structuredClone(state.importIntake)
const go=p=>{
  current=p
  const match=['usePhoto','scanUse','located','consume','end'].includes(p)
  state.route=['settings','data'].includes(p)?p:['home','library','views','ready','stock','idle'].includes(p)?'library':p==='detail'?'assetDetail':p==='grouped'?'series':'import'
  state.importMode=match?'match':'material'
  state.importStep=['saved','end'].includes(p)?'done':p==='consume'?'match':p==='review'?'review':'inspect'
  state.showManualBox=false
  if(state.route==='library'){state.query='';state.seriesID='all';state.sort='newest';state.status='all';state.catalogKindFilter='all';state.catalogStatusFilter='all'}
  updateShell({route:state.route,importMode:state.importMode})
  render()
  window.scrollTo(0,0)
}
function loadPhoto(match,silent=false){
 const url=match?journal:paper, bitmap=match?{width:1726,height:911}:{width:1672,height:941}
 const correctedURL=match?correctedJournal:correctedPaper, correctedBitmap=match?book:a4
 state.importProcessing=''
 const regions=match?[]:candidates.map(x=>x.region)
 rec={url,correctedURL,correctedBitmap,bitmap,candidates:regions,selectedCandidates:candidates,seriesID:'',file:{name:'示例照片.jpg'}}
 if(match){
   const ids=new Set(imported.map(a=>a.id))
   const matches=locations.filter(b=>ids.has('new'+b[4])).map(([x,y,w,h,i])=>({assetId:'new'+i,manualOverride:true,polygon:[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]}))
   Object.assign(rec,{matchSelected:ids,matchResult:{...correctedBitmap,matches},matchStatus:'ready',prefetchStatus:'ready',matchUseOverrides:{},matchAddedAssetIds:new Set()})
 }
 Object.assign(state,{importRecords:[rec],importBitmap:bitmap,correctedBitmap,importURL:url,correctedURL,importCandidates:regions,importCandidateData:candidates,importCandidateSelection:new Set(candidates.filter(c=>c.selected).map(c=>c.i))})
 if(!silent)go(match?'located':'split')
}
function scanPhoto(match){
 const url=match?journal:paper, bitmap=match?{width:1726,height:911}:{width:1672,height:941}
 rec={url,bitmap,file:{name:'示例照片.jpg'},candidates:[],selectedCandidates:[],matchStatus:match?'matching':undefined}
 Object.assign(state,{importProcessing:match?'正在校正手账页面…':'正在校正纸张…',importRecords:[rec],
   importBitmap:bitmap,importURL:url,correctedBitmap:null,correctedURL:'',importCandidates:[],importCandidateData:[],importCandidateSelection:new Set()})
 go(match?'scanUse':'scan')
 const preview=document.querySelector('#crop-preview')
 if(!preview)return
 const area=match?spread:sheet,target=match?book:a4
 const w=preview.clientWidth,h=preview.clientHeight
 const scale=Math.min(w/bitmap.width,h/bitmap.height)
 const toScale=Math.min(w/target.width,h/target.height)
 const frame={left:(w-scale*bitmap.width)/2+scale*area.left,top:(h-scale*bitmap.height)/2+scale*area.top,
   width:scale*area.width,height:scale*area.height}
 for(const [key,value] of Object.entries(frame))preview.style.setProperty('--sheet-'+key,value+'px')
 preview.style.setProperty('--zoom-x',target.width*toScale/frame.width)
 preview.style.setProperty('--zoom-y',target.height*toScale/frame.height)
 preview.classList.toggle('tour-book',match)
 preview.classList.add('tour-align')
}
function segmentPaper(){
 if(!['scan','scanUse'].includes(current))return
 const match=current==='scanUse'
 state.importProcessing=match?'正在定位素材…':'正在分割素材…'
 state.correctedURL=rec.correctedURL=match?correctedJournal:correctedPaper
 state.correctedBitmap=rec.correctedBitmap=match?book:a4
 document.querySelector('#crop-preview')?.classList.remove('tour-align','tour-book')
 render()
}
function save(silent=false){
 let sid=rec.seriesID||state.importBatchSeriesID
 const chosen=candidates.filter(x=>x.selected)
 if(!chosen.length)return notice('请至少选中一件素材。')
 imported=chosen.map(({i,id,url,title,width,height,tags})=>({
  id,title,kind:['postal','sticker','tape','ticket'][i],kindDetail:['postal.postcard','sticker.decorate','tape.washi','ticket.admission'][i],
  contentTags:tags,materialTags:[i===2?'和纸':'纸质'],seriesID:sid==='__none__'?null:sid,physicalWidthMM:width,physicalHeightMM:height,
  inventoryRecordTracking:true,nonConsumable:false,reviewStatus:'ready',coverView:i===2?'stack':'original',staticPath:url,createdAt:new Date(Date.now()-100*i).toISOString()
 }))
 const {batch,photos}=state.importIntake
 const fields=(batch.mode==='per-photo'?photos[0]:batch)?.fields||{}
 const record={id:'bought',direction:'intake',lines:chosen.map(c=>({assetId:c.id,quantity:c.importQuantity}))}
 try{bought=createInventoryRecord({...fields,...record})}catch{
   notice('入库信息无效，已沿用示例金额和日期。')
   bought=createInventoryRecord({...presetIntake.batch.fields,...record})
 }
 spent=null
 state.assets=imported;state.inventoryRecords=[bought];state.importSavedCount=total(bought.lines)
 focusID=imported.find(a=>a.kind==='tape')?.id||imported[0].id
 if(!silent)go('saved')
}
function consume(silent=false){
 const uses=selectedMatchUses(rec)
 if(!uses.length)return
 spent=createInventoryRecord({id:'spent',direction:'outflow',reason:'使用',lines:uses.map(({assetId,uses})=>({assetId,quantity:uses}))})
 state.inventoryRecords=[bought,spent];state.importSavedCount=uses.length;state.importMatchedStockCount=total(spent.lines)
 focusID=uses.find(x=>x.assetId==='new2')?.assetId||uses[0].assetId
 if(!silent)go('end')
}
async function check(c){
 const modal=document.querySelector('#modal'),body=document.querySelector('#modal-body')
 modal.showModal()
 try{
 await showCutoutEditor({body,modal,original:c.original,saved:c.saved,title:c.title,toast:notice,
  onApply:async blob=>{c.saved=blob;c.url=URL.createObjectURL(blob);render()}})
 }catch(err){modal.close();notice(err.message)}
}
const home=()=>go(spent?'stock':bought?'ready':'home')
const no=()=>notice('示例中只开放导入和使用素材，跟着提示继续吧。')
function start(mode){
 if(current==='idle'||!candidates.length)return notice('可在「设置 → 新手教程」中开始练习。')
 if(mode==='direct')return no()
 if(mode==='match'&&!bought)return notice('先导入示例素材，再用手账照片查找它们。')
 state.importRecords=[]
 go(mode==='match'?'usePhoto':'add')
}
function action(name,id,val){
 switch(name){
 case 'detail':focusID=id;return go('detail')
 case 'detail-back':return go('views')
 case 'detail-favorite':{let a=state.assets.find(a=>a.id===focusID);a.isFavorite=!a.isFavorite;return render()}
 case 'import-exit':return current==='saved'?go('library'):home()
 case 'import-back':{
   const target={split:'add',review:'split',saved:'library',located:'usePhoto',consume:'located',end:'stock'}[current]
   return target?go(target):home()
 }
 case 'select-file':return showSample(state.importMode==='match')
 case 'tutorial':return showLessons()
 case 'settings-save':case 'settings-back':return go('idle')
 case 'manual-import-box':state.showManualBox=true;return render()
 case 'import-toggle-candidate':setStatus(state.importCandidateSelection,+id);candidates[id].selected=state.importCandidateSelection.has(+id);return render()
 case 'import-confirm-photo':if(current==='split'&&!state.importCandidateSelection.size)return notice('至少选择一件素材。');return go(current==='located'?'consume':'review')
 case 'review-toggle':candidates[val].selected=!candidates[val].selected;break
 case 'review-select-all':{const yes=!candidates.every(c=>c.selected);candidates.forEach(c=>c.selected=yes);break}
 case 'confirm-import':return save()
 case 'import-confirm-match':return consume()
 case 'import-continue':return start(state.importMode)
 case 'preview-crop':return notice('这张示例照已对齐纸张四角，无需再次矫正。')
 case 'import-save-defaults':return notice('示例设置仅在本页生效。')
 case 'import-recalibrate-recognize':return loadPhoto(false)
 case 'import-switch':return
 default:return no()
 }
 state.importCandidateSelection=new Set(candidates.filter(x=>x.selected).map(x=>x.i));render()
}
function PracticeReceipt({usage,...props}){
 const lines=(usage?spent:bought).lines
 return <><ImportNavigation {...props}/>
   <section className="import-done practice-receipt" aria-labelledby="receipt-title">
    <div className="import-done-card">
      <div className="receipt-check"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 12 5 5L20 7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></svg></div>
      <h1 id="receipt-title">{usage?'使用已记录':'素材已入库'}</h1>
      <p>{lines.length} 种素材<span> · </span>{usage?'本次使用':'本次入库'} <b>{total(lines)}</b> 件</p>
      <div className="receipt-samples">{lines.map(({assetId,quantity})=>{
        const asset=imported.find(a=>a.id===assetId)
        return <figure key={assetId}><div><img src={asset.staticPath} alt={asset.title}/></div><figcaption>{usage?'−':'+'}{quantity}</figcaption></figure>
      })}</div>
      <div className="import-done-actions"><button type="button" className="btn primary" data-act="import-exit" data-react-action="true" onClick={()=>action('import-exit')}>返回素材库</button></div>
    </div>
   </section>
 </>
}
let revision=0
function snapshot(){
 // Clone the graph together so that the active record and its selection stay linked.
 return structuredClone({current,state,selection,candidates,imported,focusID,rec,bought,spent})
}
function restore(frame){
 for(const key of Object.keys(state))delete state[key]
 Object.assign(state,frame.state)
 Object.assign(selection,frame.selection)
 ;({current,candidates,imported,focusID,rec,bought,spent}=frame)
 revision++
 // Complete the shell's route-change effect before reopening a saved add menu.
 flushSync(()=>updateShell({route:state.route,importMode:state.importMode}))
 render()
}
function render(){
 const common={state,source,format,kindName:materialKindName,onAction:action}
 const onMatchToggle=(_,id)=>{setStatus(rec.matchSelected,id);render()}
 let page
 if(current==='data'){
   page=<InventoryDataPage {...common} onInventoryRecordCommit={no} loadInventoryPhoto={async()=>null}/>
 }else if(current==='settings'){
   page=<SettingsHomePage onAction={action}/>
 }else if(state.route==='library'||current==='grouped'){
  page=<LibraryBrowser {...common} seriesCovers={seriesCovers} selection={selection} onSelectionToggle={no} onNavigate={v=>{if(v==='group'){selection.libraryView=v;go('grouped')}}} onLibraryBack={home} onTabChange={no} onFilter={(key,v)=>{state[key]=v;render()}} onEditAsset={id=>action('detail',id)} onBatchError={no} onBatchAction={no}/>
 }else if(current==='detail'){
  const asset=state.assets.find(a=>a.id===focusID)
  page=<AssetDetailPage {...common} asset={asset} libraryFolders={[]} onNavigate={home} series={state.series.find(x=>x.id===asset.seriesID)} seriesList={state.series} assets={state.assets} projects={[]} account="preview" inventoryRecords={state.inventoryRecords} onInventoryRecordCommit={no} onSelectSimilar={no} onFindSimilar={async()=>[]}/>
 }else if(current==='review'){
  page=<ImportReviewPage {...common} onSeriesChange={async (ri,v)=>{
    if(v==='__new__'){
      const title=window.prompt('输入新系列名称')?.trim()
      if(!title)return ri===null?state.importBatchSeriesID:rec.seriesID
      v='local-'+state.series.length;state.series.push({title,id:v})
    }
    if(ri===null)state.importBatchSeriesID=v;else rec.seriesID=v
    render();return v
   }} onImportQuantityChange={(_,i,q)=>{if(i===2&&q<2)notice('手账照片里要用到两段胶带，请至少保留 2 件。');candidates[i].importQuantity=i===2?Math.max(2,q):q;render()}} onCheckCandidate={check} onEditCandidate={no} onError={notice}/>
 }else if(current==='consume'){
  page=<ImportMatchPage {...common} onMatchToggle={onMatchToggle} onMatchQuantityChange={(_,id,q)=>{const stock=bought.lines.find(x=>x.assetId===id).quantity;if(q>stock)notice('本次用量不能超过现有库存。');rec.matchUseOverrides[id]=Math.min(stock,q);render()}}/>
 }else if(['scan','scanUse','split','located'].includes(current)){
  page=<ImportInspectionPage {...common} assetImage={source} onMatchToggle={onMatchToggle} onMatchAdd={(_,id)=>{rec.matchAddedAssetIds.add(id);rec.matchSelected.add(id);render()}}
    onMatchRemoveAdded={(_,id)=>{rec.matchAddedAssetIds.delete(id);rec.matchSelected.delete(id);render()}}
    onSettingChange={(key,v)=>{state[key]=v;render()}} onRecognitionSettingChange={(key,v)=>{state[key]=v;render();if(key==='importMergeSharedCarrier'&&!v)notice('四件素材各自独立。多枚贴纸共用一张底纸时，才会尝试拆分。')}}
    onCheckCandidate={i=>check(candidates[i])} onRemoveRecord={()=>go(current==='split'?'add':'usePhoto')} onSamViewChange={mode=>{state.importSamDisplayMode=mode;render()}}
    onSamMergeToggle={()=>notice('这张照片中四件素材彼此独立，无需再拆分。')}
    onManualCancel={()=>{state.showManualBox=false;render()}} onManualError={notice}
    onManualDone={boxes=>{
      for(const b of boxes){
        const nearest=candidates.map(({region:r})=>Math.hypot(b.x+b.w/2-r.x-r.w/2,b.y+b.h/2-r.y-r.h/2))
        const i=b.sourceIndex??nearest.indexOf(Math.min(...nearest))
        if(state.importCandidates[i])state.importCandidates[i]={...state.importCandidates[i],x:b.x,y:b.y,w:b.w,h:b.h}
      }
      state.showManualBox=false;render()
    }}/>
 }else if(current==='saved'||current==='end'){
   page=<PracticeReceipt {...common} usage={current==='end'}/>
 }else page=<ImportSimplePage {...common}/>
 renderReactPage(page,{preserveKey:current+'-'+revision})
 refreshHelp(current,focusID,spent)
}
mountReactShell()
setShellActions({startImport:start,navigate:r=>r==='data'?go('data'):r==='library'?home():no(),settings:()=>go('settings'),sync:no})
updateShell({account:{username:'Lin'},sync:{status:'synced',label:'已同步'}})
mountIcons();installRangeDrag(document)
document.getElementById('modal').querySelector('.modal-close').onclick=()=>document.getElementById('modal').close()
function clearPractice(){
 selection.libraryView="flat";selection.locationID=null
 for(const key of Object.keys(state))delete state[key]
 Object.assign(state,structuredClone(empty))
 candidates=[];imported=[];bought=null;spent=null;focusID='';rec=null
 document.getElementById('guide-notice')?.remove()
 go('idle')
}
async function prepare(section) {
 clearPractice()
 state.series=structuredClone(series)
 candidates=(await boot).map(c=>({...c,region:{...c.region}}))
 if(['use','data'].includes(section)){
   loadPhoto(false,true);save(true)
   if(section==='data'){loadPhoto(true,true);consume(true)}
 }
 go(section==='use'?'ready':section==='data'?'stock':'home')
}
runHelp({prepare,clearPractice,scanPhoto,segmentPaper,snapshot,restore,loadPhoto,go,read:()=>({bought,spent})})
go('home')
