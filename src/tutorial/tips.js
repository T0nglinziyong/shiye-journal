import {iconMarkup} from '../icons.js'
import {paper,journal,items} from './sample'
const modeParam=new URLSearchParams(location.search).get('mode')
const required=modeParam==='required'
const embedded=window.parent!==window
function notifyParent(action){
 if(embedded)window.parent.postMessage({type:'shiye-tutorial',action},location.origin)
}
const $=s=>document.querySelector(s), host=$('#coach')
const reduced=()=>matchMedia('(prefers-reduced-motion:reduce)').matches
const phone=()=>matchMedia('(max-width:699px)').matches
const icon=n=>iconMarkup(n)
const btn=(key,text,css='')=>'<button type="button" class="'+css+'" data-do="'+key+'">'+text+'</button>'
let app,mode='welcome',section='full',page='',step=0,anchor=null,serial=0,pending=false,scan,infoTimer
let scene,opened=false,photoUse=false,observer
const skip=document.createElement('button')
skip.id='tour-skip';skip.type='button';skip.textContent='退出教程'
const ask=document.createElement('dialog')
ask.id='tour-exit'
ask.setAttribute('aria-labelledby','tour-exit-title')
ask.innerHTML='<h2 id="tour-exit-title">确定退出教程吗？</h2><p>练习素材和记录会清空。'+(required?'本次未完成，下次打开拾页时会再次提示。':'可从<b>设置 → 新手教程</b>重新开始。')+'</p><div>'+btn('resume','继续教程','resume')+btn('exit','确认退出','exit')+'</div>'
document.body.append(skip,ask)
function guideActive(active){
 document.body.toggleAttribute('data-guiding',active)
 skip.hidden=!active
}
function moveSkip(parent=document.body){
 if(skip.parentNode!==parent)parent.append(skip)
}
function requestExit(){
 if(skip.hidden||ask.open||mode==='restoring'||mode==='preparing')return
 ask.showModal()
}
function cancelExit(){
 if(ask.open)ask.close()
 if(mode==='scan'&&scanReady)finishScan()
}
function emphasize(text){
 return text.replace(/「[^」]+」|【([^】]+)】/g,(word,value)=>'<b>'+(value||word)+'</b>')
}
const all=a=>a?.lines.reduce((sum,l)=>sum+l.quantity,0)||0
const tap=(sel,title,text)=>({sel,title,text,click:true,next:'下一步'})
const tell=(sel,title,text,next='下一步',edit='')=>({sel,title,text,next,edit})
const add='.main-nav-add',gallery='[data-val="gallery"]',back='.import-done-actions [data-act="import-exit"]',tape='.card[data-id="new2"]'
const detailButton='.match-candidate-choice:nth-child(3) .import-review-candidate'
const records='.inventory-data-actions button:last-child',intakeRow='.inventory-record-row:has(.intake)'
const coverPicker='.detail-cover-picker',original='.detail-cover-option:last-child'
const viewPicker='.library-view-trigger',groupOption='.library-view-menu [data-view="group"]'
function resolve(){
 const {bought,spent}=app.read()
 const intake=all(bought),out=all(spent)
 if($('.shell-add-sheet')){
   const use=page==='ready'
   return tap(use?'.shell-add-option:last-child':'.shell-add-option:nth-child(2)',use?'使用素材':'导入素材',use?'拍下手账，既能【查找素材位置】，也能【扣减库存】。':'一张照片里的多件素材可【分别入库】。')
 }
 if($('.match-asset-detail[open]')){
  if($('.match-detail-switch button:last-child[aria-pressed="true"]'))return tap('.match-asset-detail header button','核对位置','【橙框】标出两段胶带。点「完成」返回。')
  if(!step)return tell('.match-detail-meta > span:first-child','素材放在哪里？','沿【素材库路径】找到原素材。只查看详情不会扣库存。')
  return tap('.match-detail-switch button:last-child','查找胶带','点「照片位置」查看胶带贴在哪里。')
 }
 if($('#modal[open]'))return tap('#cutout-cancel','修整边缘','「擦除」去掉多余部分，「补回」恢复缺口。点「取消」返回。')
 if($('.multi-box-editor'))return tap('.import-region-tools .primary','调整框选','每个框只圈一件素材。点「完成框选」返回。')
 if($('.inventory-record-dialog')){
  if(step===2)return tap(intakeRow,'查看入库单','点「入库」查看这批素材的明细。')
  return tell('.inventory-record-lines, .inventory-record-detail-assets','入库明细','可查每种素材的【入库数量】。','完成')
 }
 if($('.detail-cover-menu'))return tap(original,'查看整条胶带','选「原图」，查看未折行的胶带。')
 if($('.library-view-menu:not([hidden])'))return tap(groupOption,'按系列查看','选「分组」，按系列浏览素材。')
 switch(page){
  case 'home':return tap(add,'添加素材',phone()?'点底部「＋」打开添加菜单。':'点顶部「添加」打开菜单。')
  case 'add':return tap('[data-val="material-files"]','添加素材','点「添加素材」，可选相册图片、PDF 或 ZIP。')
  case 'split':return [
   tell('[data-act="manual-import-box"]','核对分割结果','用「调整框选」补选或修正。','下一步','[data-act="manual-import-box"]'),
   tell('.toggle-row:has(#import-merge-carrier)','拆分整张贴纸','要单独收录底纸上的每枚贴纸，可开启【更细颗粒度分割】。','下一步','.toggle-row:has(#import-merge-carrier)'),
   tell('[data-import-check="1"]','检查边缘','用「检查抠图」修整多余或缺失的边缘。','下一步','[data-import-check="1"]'),
   tap('.confirm-photo','选择入库素材','仅保存【已勾选】的素材。点「确认」继续。')
  ][step]
  case 'review':return [
   tell('#batch-series','按系列归类','【默认系列】适用于整批照片，也可逐张更改。','下一步','#batch-series'),
   tell('.review-batch-record input[type="number"]','记录开销','填写【整笔金额】，无需拆分单价。','下一步','.review-batch-record input[type="number"]'),
   tell('.review-candidate:nth-child(3) .import-quantity-stepper','核对数量','用【加减按钮】调整入库数量。','下一步','.review-candidate:nth-child(3) .import-quantity-stepper button'),
   tap('[data-act="confirm-import"]','确认入库','点「保存」更新库存并生成入库记录。')
  ][step]
  case 'saved':return tap(back,'查看入库结果','点「返回素材库」查看新素材。')
  case 'library':return tap(tape,'素材详情','点开【格纹胶带】查看分类和库存。')
  case 'detail':return [
    tell('.detail-facts','分类与标签','【智能整理】标注类型、材质和标签。'),
    tell('.detail-inventory-stats','库存与使用','【余量】是累计入库减去累计消耗。'),
    tap(coverPicker,'切换胶带视图','点「折行总览」切换预览方式。'),
    tell('.detail-picture','胶带原图','切换【预览】不会更改封面。'),
    tap('.detail-back','返回素材库','点【左上角箭头】返回，切换素材库视图。')
  ][step]
  case 'views':return tap(viewPicker,'切换素材库视图','「平铺」显示所有素材。点这里切换视图。')
  case 'grouped':return tell('.series-grid','分组视图','【分组】按系列显示素材和数量。',section==='import'?'完成':'下一步')
  case 'ready':return tap(add,'查找或使用素材',phone()?'点底部「＋」，选择「使用素材」。':'点「添加」，选择「使用素材」。')
  case 'usePhoto':return tap(gallery,'添加手账照片','选一张手账照片，拾页会【校正页面】并匹配素材。')
  case 'located':return opened?tap('.confirm-photo','核对匹配结果','只查位置可直接退出。要【扣减库存】，点「下一步」。'):tap(detailButton,'查看匹配位置','点格纹胶带下方的「查看详情」。')
  case 'consume':return step?tap('[data-act="import-confirm-match"]','扣减库存','点「确认」记录用量，并扣减库存。'):tell('.review-candidate:nth-child(3) .import-quantity-stepper','核对用量','同款贴了【两处】，可调整用量。','下一步','.review-candidate:nth-child(3) .import-quantity-stepper button')
  case 'end':return tap(back,'检查库存变化','点「返回素材库」查看剩余数量。')
  case 'stock':return step||section==='data'?tap('.main-nav [data-route="data"]','查看数据','点「数据」查看库存和开销。'):tell(tape,'胶带余量','入库 '+bought.lines[2].quantity+' 件，使用 '+spent.lines[2].quantity+' 件，【剩余 '+(bought.lines[2].quantity-spent.lines[2].quantity)+' 件】。',section==='use'?'完成':'下一步')
  case 'data':return [
   tell('.inventory-data-summary','库存总览','共入库 '+intake+' 件，使用 '+out+' 件，【剩余 '+(intake-out)+' 件】。'),
   tap(records,'追溯库存变化','点「查看记录」查询入库和消耗明细。')
  ][step]
 }
}
// Store a step before leaving it, including edits made during that step.
// React owns the menus and dialogs; reopen them through the original controls.
let trail=[],replaying=false,alignTimer
function remember(){
 const actions=[]
 if($('.shell-add-sheet'))actions.push(add)
 if($('.detail-cover-pager button[aria-label="原图"][aria-pressed="true"]'))actions.push('.detail-cover-pager button[aria-label="原图"]')
 if($('.detail-cover-menu'))actions.push(coverPicker)
 if($('.library-view-menu:not([hidden])'))actions.push(viewPicker)
 if($('#modal[open]'))actions.push('[data-import-check="1"]')
 if($('.match-asset-detail[open]')){
   actions.push(detailButton)
   if($('.match-detail-switch button:last-child[aria-pressed="true"]'))actions.push('.match-detail-switch button:last-child')
 }
 if($('.inventory-record-dialog')){
   actions.push(records)
   if(step===3)actions.push(intakeRow)
 }
 trail.push({frame:app.snapshot(),actions,step,opened,mode,photoUse,y:window.scrollY})
}
async function previous(){
 if(pending||ask.open)return
 const last=trail.pop()
 pending=true;mode='restoring';resetAnchor()
 const k=serial
 replaying=true
 try{
   $('.shell-add-heading button')?.click()
   document.querySelectorAll('dialog[open]').forEach(d=>d.close())
   await waitFrame()
   if(!last){
     app.clearPractice()
     if(section==='full')welcome()
     else{guideActive(false);app.go('settings');showLessons()}
     return
   }
   app.restore(last.frame)
   step=last.step;opened=last.opened;photoUse=last.photoUse
   for(const selector of last.actions){
     for(let count=0;count<20&&!$(selector);count++)await waitFrame()
     if(k!==serial)return
     $(selector)?.click()
     await waitFrame()
   }
   if(k!==serial)return
   window.scrollTo({top:last.y,behavior:'instant'})
   mode='steps';pending=false
   if(last.mode==='photo')showSample(last.photoUse)
   else show()
 }finally{replaying=false}
}
function art(){
 return '<div class="post-art" aria-hidden="true"><svg class="trail" viewBox="0 0 340 202"><path d="M6 154 C65 162 52 79 24 100 S56 165 95 83 S235 110 315 38" stroke="#99aa8f" stroke-width="1.4" fill="none" stroke-dasharray="4 5"/><path d="M271 14q1 10 10 11-9 1-10 11-1-10-10-11 9-1 10-11M57 51q0 7 7 8-7 1-7 8-1-7-8-8 7-1 8-8M318 132q1 10 10 11-9 1-10 11-1-10-10-11 9-1 10-11" fill="#bc9459"/></svg>'+
 [0,3,1,2].map(i=>'<svg class="piece p'+i+'" viewBox="'+items[i][4].join(' ')+'"><defs><clipPath id="piece'+i+'"><path d="'+items[i][5]+'"/></clipPath></defs><image clip-path="url(#piece'+i+')" href="'+paper+'" width="1672" height="941"/></svg>').join('')+'</div>'
}
function detach(){
 moveSkip()
 if(host.hasAttribute('popover')&&host.matches(':popover-open'))host.hidePopover()
 host.removeAttribute('popover')
 if(host.parentNode!==document.body)document.body.append(host)
}
function resetAnchor(){
 anchor?.removeAttribute('data-lit')
 $('.tour-facts-frame')?.remove()
 anchor=null
 serial++
 host.hidden=true
 host.removeAttribute('style')
 detach()
}
function screen(name,body){
 resetAnchor();mode=name;pending=false;scene=null
 host.className='tour-'+name;host.innerHTML=body;host.hidden=false
}
function welcome(){
 guideActive(true)
 screen('welcome','<section class="welcome-content">'+art()+'<h1>欢迎使用拾页</h1><p>导入并使用第一件素材，约需 <b>2 分钟</b>。</p><div class="start-buttons">'+btn('manual','开始进入教程 '+icon('arrowRight'),'go')+'</div></section>')
}
function settingsHint(){
 return '<div class="setting-hint">'+icon('settings')+'<span>在<b>设置 → 新手教程</b>可重播或选择其他教程。</span></div>'
}
function finish(skip=false){
 if(skip)notifyParent('exited')
 else if(section==='full')notifyParent('complete')
 clearTimeout(scan);clearTimeout(alignTimer);trail=[];scanReady=false;resetAnchor()
 mode='idle';guideActive(false)
 if(ask.open)ask.close()
 $('.shell-add-heading button')?.click()
 document.querySelectorAll('dialog[open]').forEach(d=>d.close())
 mode='done';app.clearPractice()
 const end=skip?'随时都能回来':section==='import'?'第一批素材入库了':section==='data'?'学会查看记录了':section==='use'?'用量记好了':'第一次练习完成了'
 screen('done','<section class="tour-box" role="dialog" aria-modal="true" aria-label="'+end+'">'+
 '<div class="done-mark">'+icon(skip?'leaf':'check')+'</div><h2>'+end+'</h2>'+
 '<p class="practice-cleared">练习素材和记录已清空</p>'+settingsHint()+'<div class="start-buttons">'+btn('settings','去设置','alt')+btn('leave',skip?'知道了':'返回素材库','go')+'</div></section>')
}
export function showLessons(){
 screen('lessons','<section class="tour-box"><h2>新手教程</h2><p>选择想再看一次的内容</p>'+
 [['full','完整体验','从照片导入到查看库存','leaf'],['import','导入素材','分割、归类与入库','material'],['use','使用素材','在手账中定位，记录消耗','book'],['data','查看数据','库存与入库记录','status']].map(([k,t,d,i])=>btn('lesson-'+k,icon(i)+'<span><b>'+t+'</b><small>'+d+'</small></span>'+icon('next'),'lesson')).join('')+
 btn('leave','返回设置','skip-welcome')+'</section>')
}
export function showSample(use){
 if(mode!=='steps')return
 photoUse=use
 const title=use?'确认手账照片':'确认素材照片'
 const instruction=use?'拍全【整页手账】，跨页作品需两页一起拍。':'在【A4 白纸】上平铺素材，留出间距，拍全【纸张四角】。'
 screen('photo','<section class="tour-box photo-box" role="dialog" aria-modal="true" aria-label="'+title+'"><h2>'+title+'</h2><div class="sample"><img src="'+(use?journal:paper)+'" alt="'+(use?'贴好四种素材的手账双页':'A4 白纸上摆放的四件素材')+'"/></div><p>'+emphasize(instruction)+'</p>'+'<div class="step-actions">'+btn('prev','上一步','prev')+btn('confirm','使用这张照片'+icon('arrowRight'),'go choose')+'</div>'+'</section>')
}
let scanReady=false
function confirmPhoto(){
 if(mode!=='photo'||pending)return
 remember();resetAnchor();host.replaceChildren();mode='scan';pending=true;scanReady=false
 app.scanPhoto(photoUse)
 const align=reduced()?200:1360
 alignTimer=setTimeout(()=>{if(mode==='scan')app.segmentPaper()},align)
 scan=setTimeout(finishScan,align+(reduced()?500:2450))
}
function finishScan(){
 if(mode!=='scan')return
 if(ask.open){scanReady=true;return}
 scanReady=false;mode='steps';pending=false;app.loadPhoto(photoUse)
}
const waitFrame=()=>new Promise(r=>requestAnimationFrame(r))
async function glide(el,key){
 const parents=[]
 for(let a=el.parentElement;a&&a!==document.body;a=a.parentElement){
   if(/auto|scroll/.test(getComputedStyle(a).overflowY)&&a.scrollHeight>a.clientHeight+1)parents.push(a)
   if(getComputedStyle(a).position==='fixed'||a.matches('dialog[open]'))break
 }
 if(!el.closest('.main-nav,.shell-add-sheet,dialog[open],.inventory-record-dialog,.topbar'))parents.push(document.scrollingElement)
 let shift=0;const moves=[]
 for(const p of parents){
  const r=targetRect(el),win=p===document.scrollingElement
  const top=win?Math.max(14,($('.topbar')?.getBoundingClientRect().bottom||0)+12,($('.import-nav')?.getBoundingClientRect().bottom||0)+8):p.getBoundingClientRect().top+10
  const bottom=win?(document.querySelector('body>.main-nav')?.getBoundingClientRect().top||innerHeight)-18:p.getBoundingClientRect().bottom-10
  const y=r.top-shift,edge=r.bottom-shift
  if(y>=top&&edge<=bottom&&(Math.max(y-top,bottom-edge)>160||!win))continue
  const d=y+Math.min(r.height,bottom-top)/2-(top+(bottom-top)*.48)
  const start=p.scrollTop,delta=Math.max(-start,Math.min(d,p.scrollHeight-p.clientHeight-start))
  if(Math.abs(delta)>1){moves.push({p,start,delta});shift+=delta}
 }
 if(!moves.length)return
 const time=performance.now(),duration=reduced()?0:Math.min(900,330+Math.sqrt(Math.max(...moves.map(m=>Math.abs(m.delta))))*18)
 while(key===serial){
   const t=duration?Math.min(1,(performance.now()-time)/duration):1
   for(const m of moves)m.p.scrollTo({top:m.start+m.delta*(.5-Math.cos(t*Math.PI)*.5),behavior:'instant'})
   if(t>=1)break
   await waitFrame()
 }
}
function targetRect(el){
 const r=el.getBoundingClientRect()
 if(!el.matches('.detail-facts'))return r
 const tags=$('.detail-tags')?.getBoundingClientRect()
 if(!tags)return r
 return new DOMRect(r.x,r.y,r.width,Math.max(r.bottom,tags.bottom)-r.y)
}
function place(){
 if(!anchor?.isConnected||host.hidden||mode!=='steps')return
 const r=targetRect(anchor),h=innerHeight,w=document.documentElement.clientWidth
 const frame=$('.tour-facts-frame')
 if(frame)Object.assign(frame.style,{top:r.y-5+'px',left:r.x-5+'px',width:r.width+10+'px',height:r.height+10+'px'})
 const cw=host.offsetWidth,ch=host.offsetHeight
 const nav=$('body>.main-nav')?.getBoundingClientRect().top||h
 const bottom=anchor.closest('dialog,.inventory-record-dialog')?h:nav
 const preferBelow=anchor.matches('[data-act="manual-import-box"],.import-region-tools .primary,.detail-inventory-stats,.match-detail-meta > span,.match-detail-switch button,.inventory-data-summary')
 const center=r.left+r.width/2
 const left=Math.min(w-cw-10,Math.max(10,center-cw/2))
 let above=(r.top>ch+25&&(!preferBelow&&r.top>.51*h||r.bottom+ch+22>bottom||anchor.closest('.shell-add-sheet')||anchor.matches('.detail-facts,.inventory-data-actions button')))
 let y=above?r.top-ch-15:r.bottom+15
 let dir=above?'above':'below'
 if(anchor.matches('.import-region-tools .primary')&&r.bottom+ch+16<=h){
   y=r.bottom+12;dir='below'
 }
 const receipt=anchor.closest('.practice-receipt')
 if(receipt){
   const card=receipt.querySelector('.import-done-card').getBoundingClientRect()
   if(card.bottom+ch+18<h){y=card.bottom+14;dir='below'}
   else if(card.top>ch+15){y=card.top-ch-10;dir='float'}
 }
 if(anchor.matches('.detail-picture')){
    const dock=$('.detail-cover-dock')?.getBoundingClientRect()
    if(dock&&dock.bottom+ch+20<bottom){y=dock.bottom+13;dir='float'}
 }
 const inventory=anchor.closest('.detail-inventory')?.getBoundingClientRect()
 if(inventory&&inventory.top>ch+90){
   y=inventory.top-ch-12;dir='float'
 }
 const media=anchor.closest('.match-asset-detail')?.querySelector('.match-detail-photos')?.getBoundingClientRect()
 if(media&&!anchor.closest('.match-detail-meta')&&media.right>left&&media.left<left+cw&&y+ch>media.top&&y<media.bottom){
   y=Math.min(media.bottom+10,h-ch-10)
   dir='float'
 }
 const options=anchor.closest('.detail-cover-menu,.library-view-menu')
 if(options){
   const area=options.getBoundingClientRect()
   if(area.bottom+ch+14<bottom){y=area.bottom+12;dir='float'}
   else if(area.top>ch+18){y=area.top-ch-12;dir='float'}
 }
 const menu=anchor.closest('.shell-add-sheet')
 if(menu&&menu.getBoundingClientRect().top>ch+16){y=menu.getBoundingClientRect().top-ch-11;dir='float'}
 if(y<5||y+ch>h-5||r.bottom<0||r.top>h){
   y=Math.min(h-ch-10,Math.max(10,y));dir='float'
   if(r.top>h||r.bottom<0)y=h-ch-12
 }
 host.dataset.side=dir
 host.style.setProperty('top',Math.round(y)+'px')
 host.style.setProperty('left',Math.round(left)+'px')
 host.style.setProperty('--arrow',Math.min(cw-20,Math.max(20,center-left))+'px')
}
async function show(){
 if(mode!=='steps')return
 resetAnchor();pending=true
 const k=serial
 await waitFrame();await waitFrame()
 if(k!==serial)return
 let s=resolve(),el=s&&$(s.sel)
 for(let i=0;i<24&&!el&&k===serial;i++){await waitFrame();s=resolve();el=s&&$(s.sel)}
 if(k!==serial)return
 if(!el){
   pending=false
   screen('recovery','<section class="tour-box"><h2>回到练习</h2><p>页面刚才发生了变化，可以重新开始。</p>'+btn('manual','重新开始','go')+'</section>')
   return
 }
 scene=s;anchor=el
 await glide(el,k)
 if(k!==serial||!el.isConnected)return
 const modal=el.closest('dialog[open]')
 if(modal){moveSkip(modal);modal.append(host);if(host.showPopover){host.setAttribute('popover','manual');host.showPopover()}}
 if(el.matches('.detail-facts')){
   const frame=document.createElement('div')
   frame.className='tour-facts-frame';frame.setAttribute('aria-hidden','true');document.body.append(frame)
 }else el.setAttribute('data-lit','')
 host.className='tour-tip'
 host.innerHTML='<div class="tip-inner"><strong>'+s.title+'</strong><p>'+emphasize(s.text)+'</p>'+
 '<div class="step-actions">'+btn('prev','上一步','prev')+btn('next',s.next+icon(s.next==='完成'?'check':'arrowRight'),'go next')+'</div></div>'
 host.hidden=false
 place()
 pending=false

}
function next(){
 if(!scene||pending)return
 // The same click handler owns history, modal actions and step transitions.
 if(scene.click)return anchor?.click()
 if(scene.next==='完成')return finish()
 document.activeElement?.blur()
 remember()
 if(page==='grouped')return app.go('ready')
 step++;show()
}
async function beginTour(part){
 trail=[];section=part;guideActive(true);pending=true
 resetAnchor();mode='preparing'
 await app.prepare(part)
 mode='steps';step=0;opened=false;show()
}
export function refreshHelp(p){
 const changed=p!==page
 page=p
 if(changed){step=0;opened=false}
 if(mode==='steps'&&changed){
  show()
 }
 if(changed&&['library','stock'].includes(p))$('#view')?.classList.add('cards-arrive')
 else $('#view')?.classList.remove('cards-arrive')
}
function handler(key){
 switch(key){
 case 'manual':return beginTour('full')
 case 'prev':return previous()
 case 'next':return next()
 case 'confirm':return confirmPhoto()
 case 'settings':case 'leave':
   if(embedded)return notifyParent(mode==='lessons'?'settings':key)
   resetAnchor();mode='idle';host.innerHTML='';if(key==='settings')app.go('settings');return
 }
 if(key.startsWith('lesson-'))beginTour(key.slice(7))
}
const stop=e=>{e.preventDefault();e.stopImmediatePropagation()}
function allowed(t){
 if(mode==='idle'||host.contains(t)||skip.contains(t))return true
 if(mode!=='steps'||pending||!anchor)return false
 if(scene.click&&anchor.contains(t))return true
 return !!(scene.edit&&t.closest(scene.edit))
}
function gate(e){
 if(mode==='idle'||(replaying&&!e.isTrusted))return
 const t=e.target
 if((e.type==='pointerdown'||e.type==='mousedown')&&(host.contains(t)||skip.contains(t))){e.stopPropagation();return}
 if(ask.open){
   if(!ask.contains(t))return stop(e)
   if(e.type==='click'){
     const cmd=t.closest('[data-do]')?.dataset.do
     stop(e)
     if(cmd==='resume')cancelExit()
     if(cmd==='exit'){ask.close();finish(true)}
   }
   return
 }
 if(skip.contains(t)&&e.type==='click'){stop(e);requestExit();return}
 if(e.type==='keydown'){
  if(e.key==='Escape'){stop(e);if(!skip.hidden)requestExit();else if(mode==='lessons')handler('leave');return}
  if(e.key==='Tab'){
   const choices=[anchor,...(anchor?.querySelectorAll('button,input,select')||[]),...host.querySelectorAll('button'),skip.hidden?null:skip].filter(x=>x?.matches('button:not(:disabled),input,select')&&allowed(x))
   if(!choices.length)return stop(e)
   const i=choices.indexOf(document.activeElement)
   stop(e);choices[(i+(e.shiftKey?-1:1)+choices.length)%choices.length].focus({preventScroll:true});return
  }
 }
 if(e.type==='wheel'){if(!e.ctrlKey&&!host.contains(t))stop(e);return}
 // A read-only highlight advances without opening the underlying card.
 // Keep form controls interactive and require an explicit final confirmation.
 if(mode==='steps'&&!pending&&anchor?.contains(t)&&!scene.click&&!scene.edit&&scene.next!=='完成'){
   if(e.type==='click'){stop(e);next();return}
   if(['pointerdown','mousedown','touchstart'].includes(e.type)){e.stopPropagation();return}
 }
 if(!allowed(t)){
   stop(e)
   if(e.type==='click'&&!pending&&mode==='steps'&&anchor){
     anchor.animate?.([{outlineOffset:'3px'},{outlineOffset:'7px'},{outlineOffset:'3px'}],{duration:320})
     if(anchor.getBoundingClientRect().bottom<70||anchor.getBoundingClientRect().top>innerHeight-40)show()
   }
   return
 }
 if(e.type!=='click')return
 if(host.contains(t)){const key=t.closest('[data-do]')?.dataset.do;stop(e);if(key)handler(key);return}
 if(!anchor||pending)return
 if(!scene.click&&!t.closest('[data-act="manual-import-box"],[data-import-check]'))return
 remember()
 const k=serial
 pending=true
 if(page==='detail'&&t.closest('.detail-cover-option'))step=3
 if(page==='split'&&t.closest('.import-region-tools'))step=1
 if(page==='split'&&t.closest('#cutout-cancel'))step=3
 if(page==='located'&&t.closest('.match-asset-detail header'))opened=true
 if(page==='data'&&t.closest('.inventory-data-actions'))step=2
 if(page==='data'&&t.closest('.inventory-record-row'))step=3
 requestAnimationFrame(()=>{if(k===serial&&mode==='steps')show()})
}
export function notice(s){
 $('#guide-notice')?.remove();clearTimeout(infoTimer)
 const n=document.createElement('div');n.id='guide-notice';n.textContent=s;document.body.append(n)
 infoTimer=setTimeout(()=>n.remove(),2300)
}
export function runHelp(a){
 app=a
 for(const type of ['click','dblclick','contextmenu','pointerdown','mousedown','keydown','submit','beforeinput','dragstart','touchstart','wheel'])window.addEventListener(type,gate,{capture:true,passive:false})
 document.addEventListener('cancel',e=>{
   if(e.target===ask){stop(e);cancelExit()}
   else if(mode==='steps'){stop(e);requestExit()}
 },true)
 window.addEventListener('scroll',place,true)
 let resizeTimer
 window.addEventListener('resize',()=>{
   clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(mode==='steps'&&!pending&&!document.activeElement?.matches('input,select'))show()},160)
 })
 observer=new ResizeObserver(place);observer.observe(host)
 if(modeParam==='replay'){guideActive(false);showLessons()}
 else welcome()
 notifyParent('ready')
}
