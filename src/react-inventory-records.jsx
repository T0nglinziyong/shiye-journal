import {addQuantity,validInventoryQuantity} from './inventory-quantity.js';
import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createPortal,flushSync} from 'react-dom';
import {createInventoryRecord,editInventoryRecord,mergeInventoryRecordValues,
  mergeInventoryRecordForAsset,inventoryRecordSummary} from './inventory-records.js';
import {purchaseAmountCents,purchaseMethods} from './purchase-details.js';
import {searchAssets} from './asset-query.js';
import {TapeAssetImage} from './tape-asset-image.jsx';
import {SeriesCover} from './react-series-cover.jsx';
import {seriesCovers} from './library-model.js';
import {PurchaseMerchantInput,merchantHistory} from './react-purchase-merchant.jsx';

const formatInput=at=>at?new Date(new Date(at).getTime()-new Date(at).getTimezoneOffset()*60000)
  .toISOString().slice(0,16):'';
const moneyInput=cents=>Number.isSafeInteger(cents)?String(cents/100):'';
const outflowReasons=['使用','损耗','赠送','交换','其他'];

function RecordAttachment({id,index,loadPhoto,onRemove}){
  const [url,setUrl]=useState('');
  React.useEffect(()=>{
    let active=true;
    Promise.resolve(loadPhoto?.(id)).then(result=>{if(active)setUrl(result||'');}).catch(()=>{});
    return ()=>{active=false;};
  },[id,loadPhoto]);
  return <div className="inventory-record-attachment-item">
    {url?<a href={url} target="_blank" rel="noreferrer" aria-label={`查看附件 ${index+1}`}>
      <img src={url} alt={`附件 ${index+1}`}/></a>:<span>附件 {index+1}</span>}
    {onRemove?<button type="button" onClick={onRemove}>移除</button>:null}
  </div>;
}
function PendingAttachment({file,index,onRemove}){
  const [url,setUrl]=useState('');
  React.useEffect(()=>{
    const objectURL=URL.createObjectURL(file);setUrl(objectURL);
    return ()=>URL.revokeObjectURL(objectURL);
  },[file]);
  return <div className="inventory-record-attachment-item">
    {url?<img src={url} alt={`待保存附件 ${index+1}`}/>:<span>附件 {index+1}</span>}
    <button type="button" onClick={onRemove}>移除</button>
  </div>;
}

export function InventoryRecordFields({direction='intake',value,onChange,compact=false,merchants=[]}){
  const set=(key,next)=>onChange({...value,[key]:next});
  return <div className={`inventory-record-fields ${compact?'compact':''}`}>
    {direction==='outflow'?<label>消耗原因<select value={value.reason||'使用'} onChange={event=>set('reason',event.target.value)}>
      {outflowReasons.map(reason=><option key={reason}>{reason}</option>)}
    </select></label>:<>
      <label>购买商家<PurchaseMerchantInput value={value.purchaseMerchant||''} history={merchants}
        onChange={next=>set('purchaseMerchant',next)}/></label>
      <label>购买方式<select value={value.purchaseMethod||''} onChange={event=>set('purchaseMethod',event.target.value)}>
        {purchaseMethods.map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select></label>
      <label>整笔金额<input type="number" min="0" step="0.01" inputMode="decimal" value={value.totalAmount??''}
        placeholder="选填，元" onChange={event=>set('totalAmount',event.target.value)}/></label>
    </>}
    <label>{direction==='intake'?'入库日期':'消耗日期'}<input type="datetime-local" value={value.at||''}
      onChange={event=>set('at',event.target.value)}/></label>
    <label className="inventory-record-note">备注<input value={value.note||''} maxLength="500" placeholder="选填"
      onChange={event=>set('note',event.target.value)}/></label>
  </div>;
}

const draftFrom=record=>record?{
  direction:record.direction,reason:record.reason,deductStock:record.deductStock,
  lines:record.lines.map(line=>({...line})),
  purchaseMerchant:record.purchaseMerchant,purchaseMethod:record.purchaseMethod,
  totalAmount:moneyInput(record.purchaseAmountCents),at:formatInput(record.at),note:record.note,
  photoBlobIds:[...(record.photoBlobIds||[])]
}:{direction:'intake',reason:'使用',deductStock:true,lines:[],purchaseMerchant:'',purchaseMethod:'',
  totalAmount:'',at:'',note:'',photoBlobIds:[]};

export function InventoryRecordsDialog({assets=[],series=[],records=[],initialAssetId=null,initialAssetIds=[],
  start='list',onClose,onCommit,loadPhoto,source=()=>'',account='browser'}){
  const [screen,setScreen]=useState(start==='new'?'edit':'list');
  const [selectedId,setSelectedId]=useState(null);
  const initialLines=()=>[...new Set([initialAssetId,...initialAssetIds].filter(Boolean))]
    .map(assetId=>({assetId,quantity:1}));
  const [draft,setDraft]=useState(()=>({...draftFrom(null),
    lines:initialLines()}));
  const [search,setSearch]=useState('');
  const [assetLimit,setAssetLimit]=useState(60);
  const scrollPanelRef=useRef(null),screenScroll=useRef({});
  const [splitQty,setSplitQty]=useState({}),[splitAmounts,setSplitAmounts]=useState({left:'',right:''});
  const [mergeId,setMergeId]=useState(''),[resolutions,setResolutions]=useState({});
  const [mergeAllocatedAmount,setMergeAllocatedAmount]=useState('');
  const [photoFiles,setPhotoFiles]=useState([]);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const selected=records.find(row=>row.id===selectedId)||null;
  const byId=useMemo(()=>new Map(assets.map(asset=>[asset.id,asset])),[assets]);
  const seriesMembers=useMemo(()=>{
    const members=new Map();
    for(const asset of assets){
      if(!asset.seriesID||asset.hidden||asset.isProjectInternal||asset.isCreativePreset)continue;
      if(!members.has(asset.seriesID))members.set(asset.seriesID,[]);
      members.get(asset.seriesID).push(asset);
    }
    return members;
  },[assets]);
  const shown=records.filter(record=>!initialAssetId||record.lines.some(line=>line.assetId===initialAssetId))
    .sort((a,b)=>(Date.parse(b.at)||0)-(Date.parse(a.at)||0)||String(b.id).localeCompare(String(a.id)));
  const previewRecord=shown.find(record=>record.id===selectedId)||shown[0]||null;
  const available=useMemo(()=>searchAssets(assets.filter(asset=>!asset.hidden&&
    !asset.isProjectInternal&&!asset.isCreativePreset),search,{series}),[assets,search,series]);
  const merchants=useMemo(()=>merchantHistory(records,series),[records,series]);
  const visibleSeries=useMemo(()=>series.filter(item=>!search||
    String(item.title||'').normalize('NFKC').toLocaleLowerCase().includes(
      String(search).normalize('NFKC').trim().toLocaleLowerCase())),[series,search]);
  const visibleAssets=available.slice(0,assetLimit);
  const rememberScroll=()=>{
    const panel=scrollPanelRef.current;
    if(!panel)return;
    screenScroll.current[screen]={panel:panel.scrollTop,
      list:panel.querySelector('.inventory-record-list')?.scrollTop||0,
      detail:panel.querySelector('.inventory-record-detail')?.scrollTop||0,
      form:panel.querySelector('.inventory-record-editor-form')?.scrollTop||0,
      picker:panel.querySelector('.inventory-record-choices')?.scrollTop||0};
  };
  const showScreen=next=>{rememberScroll();setScreen(next);};
  useLayoutEffect(()=>{
    const panel=scrollPanelRef.current,position=screenScroll.current[screen]||{};
    if(!panel)return;
    panel.scrollTop=position.panel||0;
    for(const [selector,key] of [['.inventory-record-list','list'],['.inventory-record-detail','detail'],
      ['.inventory-record-editor-form','form'],['.inventory-record-choices','picker']]){
      const element=panel.querySelector(selector);
      if(element)element.scrollTop=position[key]||0;
    }
  },[screen]);
  const assetImage=asset=>asset&&((asset.blobId?source(asset.blobId):'')||asset.staticPath)||'';
  const thumb=asset=><span className="inventory-record-thumb">{assetImage(asset)?
    <TapeAssetImage asset={asset} src={assetImage(asset)} alt=""/>:null}</span>;
  const setField=value=>setDraft(old=>({...old,...value}));
  const begin=(record=null,direction='intake')=>{
    screenScroll.current.edit={};
    setSelectedId(record?.id||null);setDraft(record?draftFrom(record):{...draftFrom(null),direction,
      lines:initialLines()});
    setPhotoFiles([]);setError('');showScreen('edit');
  };
  const closeOrBack=()=>{
    if(screen==='split'||screen==='merge')showScreen('edit');
    else if(screen==='list'||start==='new')onClose();
    else showScreen('list');
    setError('');
  };
  const toggleAsset=id=>{if(!id)return;setDraft(old=>({...old,lines:old.lines.some(row=>row.assetId===id)?
    old.lines.filter(row=>row.assetId!==id):[...old.lines,{assetId:id,quantity:1}]}));};
  const addSeries=id=>{const members=seriesMembers.get(id)||[];
    setDraft(old=>({...old,lines:[...old.lines,...members.filter(asset=>
      !old.lines.some(line=>line.assetId===asset.id)).map(asset=>({assetId:asset.id,quantity:1}))]}));
  };
  const commit=async changes=>{if(busy)return;setBusy(true);setError('');try{
    await onCommit(changes,{photoFiles,afterPersist:()=>flushSync(()=>{
      setPhotoFiles([]);setSelectedId(null);setMergeId('');setResolutions({});
      if(start==='new')onClose();else showScreen('list');
    })});
  }catch(cause){setError(cause?.message||'保存失败');}finally{setBusy(false);}};
  const save=()=>{
    try{
      const fieldSources=Object.fromEntries(['purchaseMerchant','purchaseMethod','purchaseAmountCents','at','note']
        .map(key=>{const formKey=key==='purchaseAmountCents'?'totalAmount':key;
          const value=draft[formKey];const previous=selected?.[key];
          const same=selected&&(key==='purchaseAmountCents'?purchaseAmountCents(value)===previous:
            key==='at'?(value?new Date(value).toISOString():selected.createdAt)===previous:value===previous);
          return [key,same?selected.fieldSources?.[key]||'default':String(value??'').trim()?'user':'default'];}));
      const fields={...draft,fieldSources,at:draft.at?new Date(draft.at).toISOString():'',
        purchaseAmountCents:purchaseAmountCents(draft.totalAmount)};
      const next=selected?editInventoryRecord(selected,fields):createInventoryRecord(fields);
      void commit([{before:selected,after:next}]);
    }catch(cause){setError(cause.message||'记录内容无效');}
  };
  const adjustQuantity=(assetId,delta)=>setDraft(old=>({...old,lines:old.lines.map(line=>{
    if(line.assetId!==assetId)return line;
    const current=Number(line.quantity);
    const next=Math.max(.01,Math.min(999999999,addQuantity(validInventoryQuantity(current)&&current>0?current:1,delta)));
    return {...line,quantity:next};
  })}));
  const adjustSplitQuantity=(assetId,delta,max)=>setSplitQty(old=>({
    ...old,[assetId]:String(Math.max(0,Math.min(max,addQuantity(Number(old[assetId])||0,delta))))}));
  const startSplit=()=>{setSplitQty({});setSplitAmounts({left:moneyInput(selected.purchaseAmountCents),right:''});
    showScreen('split');setError('');};
  const confirmSplit=()=>{
    try{
      for(const line of selected.lines){
        const quantity=Number(splitQty[line.assetId]||0);
        if(!validInventoryQuantity(quantity)||quantity<0||quantity>line.quantity)
          throw Error('拆分数量最多两位小数，不能超过原记录数量');
      }
      const moved=selected.lines.map(line=>({assetId:line.assetId,quantity:Number(splitQty[line.assetId]||0)}))
        .filter(line=>line.quantity>0);
      if(!moved.length)throw Error('请选择要拆出的素材数量');
      const left=selected.lines.map(line=>({assetId:line.assetId,
        quantity:addQuantity(line.quantity,-Number(splitQty[line.assetId]||0))})).filter(line=>line.quantity>0);
      if(!left.length)throw Error('不能把整笔记录全部拆走；请直接编辑或合并');
      if(selected.direction==='intake'&&selected.purchaseAmountCents!==null&&
        (splitAmounts.left===''||splitAmounts.right===''))
        throw Error('这笔记录有整笔金额，请确认拆分后两笔各自的金额');
      if(selected.direction==='intake'&&selected.purchaseAmountCents!==null&&
        purchaseAmountCents(splitAmounts.left)+purchaseAmountCents(splitAmounts.right)!==selected.purchaseAmountCents)
        throw Error('拆分后两笔金额之和应等于原记录金额');
      const source=editInventoryRecord(selected,{lines:left,
        purchaseAmountCents:selected.direction==='intake'?purchaseAmountCents(splitAmounts.left):null});
      const target=createInventoryRecord({...selected,id:crypto.randomUUID(),lines:moved,
        purchaseAmountCents:selected.direction==='intake'?purchaseAmountCents(splitAmounts.right):null,
        createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()});
      void commit([{before:selected,after:source},{before:null,after:target}]);
    }catch(cause){setError(cause.message||'拆分失败');}
  };
  const mergeTarget=records.find(row=>row.id===mergeId&&row.direction===selected?.direction&&
    (!initialAssetId||row.lines.every(line=>line.assetId===initialAssetId)))||null;
  const mergePreview=mergeTarget&&selected?mergeInventoryRecordValues(mergeTarget,selected,resolutions):null;
  const confirmMerge=()=>{try{
    if(!mergeTarget)throw Error('请选择要合并到的记录');
    if(mergePreview.conflicts.length)throw Error('请核对并处理所有不一致的信息');
    if(initialAssetId){
      const allocated=mergeAllocatedAmount===''?null:purchaseAmountCents(mergeAllocatedAmount);
      const scoped=mergeInventoryRecordForAsset(mergeTarget,selected,initialAssetId,
        {resolutions,allocatedAmountCents:allocated});
      void commit(scoped.changes);
    }else void commit([{before:mergeTarget,after:mergePreview.record},{before:selected,after:null}]);
  }catch(cause){setError(cause.message||'合并失败');}};
  const heading=screen==='list'?'库存变动记录':screen==='split'?'拆分记录':
    screen==='merge'?'合并记录':selected?'编辑整笔记录':'新建库存记录';
  return createPortal(<div className="cloud-admin-backdrop inventory-record-backdrop">
    <section className="cloud-admin-panel asset-inventory-dialog inventory-record-dialog" role="dialog" aria-modal="true" aria-label={heading}>
      <header className="asset-inventory-head"><button type="button" onClick={closeOrBack}>‹ {screen==='list'?'关闭':'返回'}</button>
        <h2>{heading}</h2>{screen==='edit'?<button type="button" disabled={busy} onClick={save}>保存</button>:
          screen==='split'?<button type="button" disabled={busy} onClick={confirmSplit}>完成</button>:
          screen==='merge'?<button type="button" disabled={busy} onClick={confirmMerge}>完成</button>:<span/>}</header>
      <div className={`asset-inventory-scroll${screen==='edit'?' inventory-record-edit-scroll':''}`} ref={scrollPanelRef}>
        {screen==='list'?<div className="inventory-record-master-detail"><div className="inventory-record-list">
          {shown.map(record=><button className={`inventory-record-row${previewRecord?.id===record.id?' active':''}`}
            type="button" key={record.id} aria-current={previewRecord?.id===record.id?'true':undefined}
            onClick={()=>window.matchMedia('(max-width: 899px)').matches?begin(record):setSelectedId(record.id)}>
            <span className={record.direction==='intake'?'intake':'outflow'}>{record.direction==='intake'?'入库':'消耗'}</span>
            <span><strong>{inventoryRecordSummary(record)}</strong>
              <small>{new Date(record.at).toLocaleDateString('zh-CN')} · {record.lines.length} 种素材</small></span>
          </button>)}{!shown.length?<p>暂无相关记录</p>:null}</div>
          {previewRecord?<section className="inventory-record-detail" aria-label="记录详情">
            <div className="inventory-record-detail-heading"><div><span className={`inventory-record-kind ${previewRecord.direction}`}>
              {previewRecord.direction==='intake'?'入库':'消耗'}</span>
              <h3>{inventoryRecordSummary(previewRecord)}</h3>
              <p>{new Date(previewRecord.at).toLocaleString('zh-CN')} · {previewRecord.lines.length} 种素材</p></div>
              <button type="button" onClick={()=>begin(previewRecord)}>编辑记录</button></div>
            <dl className="inventory-record-detail-facts">
              {previewRecord.direction==='intake'?<><div><dt>购买商家</dt><dd>{previewRecord.purchaseMerchant||'未填写'}</dd></div>
                <div><dt>购买方式</dt><dd>{purchaseMethods.find(([id])=>id===previewRecord.purchaseMethod)?.[1]||'未填写'}</dd></div>
                <div><dt>整笔金额</dt><dd>{previewRecord.purchaseAmountCents===null?'未填写':`¥${(previewRecord.purchaseAmountCents/100).toFixed(2)}`}</dd></div></>:<div><dt>消耗原因</dt><dd>{previewRecord.reason||'使用'}</dd></div>}
            </dl>
            <h4>关联素材与数量</h4><div className="inventory-record-detail-assets">
              {previewRecord.lines.map(line=><div className="inventory-record-detail-asset" key={line.assetId}>
                {thumb(byId.get(line.assetId))}<span>{byId.get(line.assetId)?.title||'已移除素材'}</span>
                <strong>× {line.quantity}</strong></div>)}
            </div>
            {previewRecord.photoBlobIds?.length?<><h4>照片附件</h4><div className="inventory-record-attachments">
              {previewRecord.photoBlobIds.map((id,index)=><RecordAttachment key={id} id={id} index={index} loadPhoto={loadPhoto}/>)}</div></>:null}
          </section>:null}</div>:null}
        {screen==='edit'?<div className="inventory-record-editor-layout"><div className="inventory-record-editor-form" aria-label="填写记录信息">
          <h3 className="inventory-record-editor-heading">填写记录信息</h3>
          {!selected?<div className="asset-inventory-tabs"><button type="button" className={draft.direction==='intake'?'active':''}
            onClick={()=>setField({direction:'intake'})}>入库</button><button type="button" className={draft.direction==='outflow'?'active':''}
              onClick={()=>setField({direction:'outflow'})}>消耗</button></div>:null}
          <InventoryRecordFields direction={draft.direction} value={draft} onChange={setField} merchants={merchants}/>
          <div className="inventory-record-lines"><h3>关联素材与数量</h3>
            {draft.lines.map(line=><div className="inventory-record-line" key={line.assetId}>
              {thumb(byId.get(line.assetId))}
              <span>{byId.get(line.assetId)?.title||'已移除素材'}</span>
              <span className="inventory-record-quantity">
                <button type="button" aria-label={`减少${byId.get(line.assetId)?.title||'素材'}数量`}
                  disabled={Number(line.quantity)<=1} onClick={()=>adjustQuantity(line.assetId,-1)}>−</button>
                <input type="number" min="0.01" step="0.01" inputMode="decimal" max="999999999" value={line.quantity} aria-label={`${byId.get(line.assetId)?.title||'素材'}数量`}
                  onChange={event=>setField({lines:draft.lines.map(row=>row.assetId===line.assetId?
                    {...row,quantity:event.target.value}:row)})}/>
                <button type="button" aria-label={`增加${byId.get(line.assetId)?.title||'素材'}数量`}
                  disabled={Number(line.quantity)>=999999999} onClick={()=>adjustQuantity(line.assetId,1)}>＋</button>
              </span>
              <button type="button" className="inventory-record-remove" aria-label={`移除${byId.get(line.assetId)?.title||'素材'}`}
                onClick={()=>setField({lines:draft.lines.filter(row=>row.assetId!==line.assetId)})}>×</button>
            </div>)}
            {!draft.lines.length?<div className="inventory-record-line inventory-record-empty">
              <span className="inventory-record-thumb" aria-hidden="true">＋</span>
              <span>请添加关联素材</span>
            </div>:null}</div>
          <label className="inventory-record-attachment">照片附件<input type="file" accept="image/*" multiple
            onChange={event=>{const files=[...event.target.files];setPhotoFiles(old=>[...old,...files]);event.target.value='';}}/></label>
          {draft.photoBlobIds?.length||photoFiles.length?<div className="inventory-record-attachments">
            {draft.photoBlobIds.map((id,index)=><RecordAttachment key={id} id={id} index={index} loadPhoto={loadPhoto}
              onRemove={()=>setField({photoBlobIds:draft.photoBlobIds.filter(value=>value!==id)})}/>)}
            {photoFiles.map((file,index)=><PendingAttachment key={`${file.name}:${file.size}:${index}`}
              file={file} index={draft.photoBlobIds.length+index}
              onRemove={()=>setPhotoFiles(old=>old.filter((_,position)=>position!==index))}/>)}</div>:null}
          {selected?<div className="inventory-record-actions"><button type="button" onClick={startSplit}>拆分记录</button>
            <button type="button" onClick={()=>{setMergeId('');setResolutions({});setMergeAllocatedAmount('');showScreen('merge');}}>合并到其他记录</button>
            <button type="button" className="danger" onClick={()=>{
              if(window.confirm('删除整笔记录会同时撤销对应的库存变动，确定删除吗？'))void commit([{before:selected,after:null}]);
            }}>删除记录</button></div>:null}
        </div><aside className="inventory-record-editor-picker" aria-label="选择关联素材">
          <h3>选择关联素材</h3><div className="inventory-record-picker"><input type="search" value={search}
            onChange={event=>{setSearch(event.target.value);setAssetLimit(60);
              const picker=scrollPanelRef.current?.querySelector('.inventory-record-choices');
              if(picker)picker.scrollTop=0;}}
            placeholder="搜索素材或系列" aria-label="搜索素材或系列"/></div>
          {series.length?<><h4>按系列批量加入</h4><div className="inventory-record-series-choices">
            {visibleSeries.map(item=>{const members=seriesMembers.get(item.id)||[];
              const complete=members.length>0&&members.every(asset=>draft.lines.some(line=>line.assetId===asset.id));
              return <button type="button" className={`inventory-record-series-choice${complete?' selected':''}`}
                key={item.id} aria-pressed={complete} onClick={()=>addSeries(item.id)}>
                <span className="inventory-record-series-cover"><SeriesCover series={item} assets={assets}
                  seriesCovers={seriesCovers} source={source} account={account}/></span>
                <strong title={item.title}>{item.title}</strong><small>{members.length} 种素材</small>
              </button>;})}{!visibleSeries.length?<p>没有找到系列</p>:null}</div></>:null}
          <h4>素材</h4>
          <div className="inventory-record-choices" onScroll={event=>{
            const list=event.currentTarget;
            if(list.scrollHeight-list.scrollTop-list.clientHeight<180)
              setAssetLimit(Math.min(assetLimit+60,available.length));
          }}>
            {visibleAssets.map(asset=>{const chosen=draft.lines.some(line=>line.assetId===asset.id);
              return <button type="button" className={`inventory-record-choice ${chosen?'selected':''}`}
                key={asset.id} aria-pressed={chosen} onClick={()=>toggleAsset(asset.id)}>
                {thumb(asset)}<span title={asset.title}>{asset.title}</span>{chosen?<b aria-hidden="true">✓</b>:null}
              </button>;})}
            {!available.length?<p>没有找到素材</p>:null}
          </div>
        </aside></div>:null}
        {screen==='split'&&selected?<><p>{initialAssetId?'只拆分当前素材；其他素材仍留在原记录。':'选择要移入新记录的数量；两笔记录的数量之和保持不变。'}</p>
          {selected.lines.filter(line=>!initialAssetId||line.assetId===initialAssetId).map(line=><div className="inventory-record-line inventory-record-split-line" key={line.assetId}>
            {thumb(byId.get(line.assetId))}
            <span>{byId.get(line.assetId)?.title||'素材'}，原有 {line.quantity}</span>
            <span className="inventory-record-quantity">
              <button type="button" aria-label={`减少${byId.get(line.assetId)?.title||'素材'}拆分数量`}
                disabled={!Number(splitQty[line.assetId])} onClick={()=>adjustSplitQuantity(line.assetId,-1,line.quantity)}>−</button>
              <input type="text" inputMode="decimal" value={splitQty[line.assetId]??''}
                placeholder="0" aria-label={`${byId.get(line.assetId)?.title||'素材'}拆分数量`}
                onChange={event=>setSplitQty(old=>({...old,[line.assetId]:event.target.value.replace(/[^0-9.]/g,'')}))}/>
              <button type="button" aria-label={`增加${byId.get(line.assetId)?.title||'素材'}拆分数量`}
                disabled={Number(splitQty[line.assetId])>=line.quantity}
                onClick={()=>adjustSplitQuantity(line.assetId,1,line.quantity)}>＋</button>
            </span></div>)}
          {selected.direction==='intake'&&selected.purchaseAmountCents!==null?<div className="inventory-record-split-money">
            <p>原记录填写了整笔金额，请分别确认两笔金额；不按数量自动分摊。</p>
            <label>原记录金额<input type="number" min="0" step="0.01" value={splitAmounts.left}
              onChange={event=>setSplitAmounts(old=>({...old,left:event.target.value}))}/></label>
            <label>新记录金额<input type="number" min="0" step="0.01" value={splitAmounts.right}
              onChange={event=>setSplitAmounts(old=>({...old,right:event.target.value}))}/></label>
          </div>:null}</>:null}
        {screen==='merge'&&selected?<><p>{initialAssetId?'只合并当前素材的数量；原记录里的其他素材保持原样。':'只能合并同为入库或同为消耗的记录。默认信息会让位于手动填写的信息。'}</p>
          <select value={mergeId} onChange={event=>{setMergeId(event.target.value);setResolutions({});}}>
            <option value="">选择目标记录</option>{records.filter(row=>row.id!==selected.id&&row.direction===selected.direction)
              .filter(row=>!initialAssetId||row.lines.every(line=>line.assetId===initialAssetId))
              .map(row=><option key={row.id} value={row.id}>{new Date(row.at).toLocaleDateString('zh-CN')} · {row.note||row.purchaseMerchant||row.reason||'无备注'}</option>)}
          </select>
          {initialAssetId&&selected.lines.length>1&&selected.direction==='intake'&&
            selected.purchaseAmountCents!==null?<label className="inventory-record-conflict">当前素材分配金额
              <input type="number" min="0" max={selected.purchaseAmountCents/100} step="0.01"
                value={mergeAllocatedAmount} placeholder="必填，原记录剩余金额会保留"
                onChange={event=>setMergeAllocatedAmount(event.target.value)}/></label>:null}
          {mergePreview?.conflicts.map(conflict=><label className="inventory-record-conflict" key={conflict.field}>
            <strong>{({purchaseMerchant:'购买商家',purchaseMethod:'购买方式',purchaseAmountCents:'整笔金额',at:'日期',note:'备注',reason:'消耗原因'})[conflict.field]}</strong>
            <select value={!Object.hasOwn(resolutions,conflict.field)?'':
              resolutions[conflict.field]===conflict.left?'left':'right'} onChange={event=>setResolutions(old=>({...old,
              [conflict.field]:event.target.value==='left'?conflict.left:conflict.right}))}>
              <option value="">请核对</option><option value="left">保留目标记录：{String(conflict.left)}</option>
              <option value="right">采用当前记录：{String(conflict.right)}</option></select>
          </label>)}</>:null}
        {error?<p className="asset-inventory-error" role="alert">{error}</p>:null}
      </div>
    </section>
  </div>,document.body);
}
