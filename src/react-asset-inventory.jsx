import {addQuantity} from './inventory-quantity.js';
import {TapeAssetImage} from './tape-asset-image.jsx';
import React,{useEffect,useMemo,useState} from 'react';
import {createPortal} from 'react-dom';
import {materialUsageCount,stockCount} from './material-inventory.js';
import {formatPurchaseAmount,previousPurchaseDetails,purchaseMethodLabel,purchaseMethods} from './purchase-details.js';
import {PurchaseMerchantInput,merchantHistory} from './react-purchase-merchant.jsx';

const labels={intake:'入库',use:'使用', 'correct-stock':'修正余量',
  'correct-usage':'修正使用数量',match:'使用照片',import:'首次导入'};
const localDate=()=>{const now=new Date();return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,16);};
const timeText=value=>value?new Date(value).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'时间未知';
const changeText=item=>{const delta=item.stockBefore!==undefined&&item.stockAfter!==undefined?
  addQuantity(item.stockAfter,-item.stockBefore):item.usageBefore!==undefined&&item.usageAfter!==undefined?
  addQuantity(item.usageAfter,-item.usageBefore):item.kind==='match'&&item.deductStock?-item.quantity:item.quantity;
  return `${delta>=0?'+':''}${delta}`;};

export function inventoryHistory(asset){
  const manual=(asset.inventoryLedger||[]).map(item=>({...item,source:'manual'}));
  const matches=(asset.inventoryMatchUses||[]).map(item=>({id:item.matchId,kind:'match',
    at:item.at,quantity:item.quantity,stockBefore:item.stockBefore,
    stockAfter:item.stockAfter,correctedPhotoBlobId:item.correctedPhotoBlobId,
    usageBefore:null,usageAfter:null,source:'match',deductStock:item.deductStock}));
  const edits=(asset.inventoryAdjustments||[]).map(item=>({id:item.id,kind:item.kind==='stock'?
    'correct-stock':'correct-usage',at:item.at,quantity:item.after,source:'edit',
    ...(item.kind==='stock'?{stockBefore:item.before,stockAfter:item.after}:
      {usageBefore:item.before,usageAfter:item.after})}));
  const initial=asset.initialImportQuantity!==undefined?[{id:`import-${asset.id}`,kind:'import',
    at:asset.createdAt,quantity:asset.initialImportQuantity,stockBefore:0,
    stockAfter:asset.initialImportQuantity,photoBlobId:asset.photoBlobId,source:'import'}]:[];
  return [...manual,...matches,...edits,...initial].sort((a,b)=>
    (Date.parse(b.at)||0)-(Date.parse(a.at)||0));
}

export function AssetInventoryDialog({asset,series,projects=[],records=[],source,loadPhoto,start='entry',onClose,onSave}){
  const [screen,setScreen]=useState(start),[kind,setKind]=useState('intake');
  const [target,setTarget]=useState('stock'),[filter,setFilter]=useState('all');
  const [selected,setSelected]=useState(null),[quantity,setQuantity]=useState('1');
  const [at,setAt]=useState(localDate),[note,setNote]=useState('');
  const [purchaseMerchant,setPurchaseMerchant]=useState(series?.purchaseMerchant||'');
  const [purchaseMethod,setPurchaseMethod]=useState(series?.purchaseMethod||'');
  const [totalAmount,setTotalAmount]=useState('');
  const [photo,setPhoto]=useState(null),[photoURL,setPhotoURL]=useState('');
  const [saving,setSaving]=useState(false),[error,setError]=useState('');
  const stock=stockCount(asset,records),usage=materialUsageCount(asset,projects,records);
  const history=useMemo(()=>inventoryHistory(asset),[asset]);
  const previousPurchase=useMemo(()=>previousPurchaseDetails(asset),[asset]);
  const merchants=useMemo(()=>merchantHistory([...records,...(asset.inventoryLedger||[])],series?[series]:[]),
    [records,asset.inventoryLedger,series]);
  const [recordPhotos,setRecordPhotos]=useState({});
  useEffect(()=>{let active=true;const ids=[...new Set(history.map(item=>
    item.photoBlobId||item.correctedPhotoBlobId).filter(Boolean))].slice(0,30);
    for(const id of ids)void loadPhoto?.(id).then(url=>{
      if(active&&url)setRecordPhotos(old=>({...old,[id]:url}));
    }).catch(()=>{});
    return ()=>{active=false;};
  },[asset.id]);
  useEffect(()=>{if(!photo){setPhotoURL('');return;}
    const url=URL.createObjectURL(photo);setPhotoURL(url);return ()=>URL.revokeObjectURL(url);
  },[photo]);
  const heading=screen==='entry'?'记一笔':screen==='list'?'库存记录':'记录详情';
  const goBack=()=>{setError('');if(screen==='detail')setScreen('list');else onClose();};
  const amount=Number(quantity),nextStock=kind==='intake'?addQuantity(stock,amount):
    kind==='use'?addQuantity(stock,-amount):kind==='correction'&&target==='stock'?amount:stock;
  const nextUsage=kind==='use'?addQuantity(usage,amount):
    kind==='correction'&&target==='usage'?amount:usage;
  const save=async()=>{if(saving)return;setSaving(true);setError('');try{
    await onSave({kind:kind==='correction'?`correct-${target}`:kind,
      quantity,at:new Date(at).toISOString(),note,photo,
      ...(kind==='intake'?{purchaseMerchant,purchaseMethod,totalAmount}:{})});onClose();
  }catch(cause){setError(cause.message||'保存失败');}finally{setSaving(false);}};
  const photoFor=item=>item.photoBlobId||item.correctedPhotoBlobId;
  const photoView=item=>{const id=photoFor(item),url=id&&(recordPhotos[id]||source(id));return url?<img src={url} alt="关联照片"/>:null;};
  return createPortal(<div className="cloud-admin-backdrop" onMouseDown={event=>{
    if(event.target===event.currentTarget)onClose();}}>
    <section className="cloud-admin-panel asset-inventory-dialog" role="dialog" aria-modal="true" aria-label={heading}>
      <header className="asset-inventory-head"><button type="button" onClick={goBack}>{screen==='entry'?'取消':'‹ 返回'}</button>
        <h2>{heading}</h2>{screen==='entry'?<button type="button" onClick={()=>void save()} disabled={saving}>保存</button>:<span/>}</header>
      <div className="asset-inventory-scroll"><div className="asset-inventory-material">
        <div className="asset-inventory-cover"><TapeAssetImage asset={asset} src={source(asset.blobId)||asset.staticPath} alt=""/></div>
        <div><strong>{asset.title}</strong><p>当前余量 <b>{stock}</b> 件 · 累计使用 {usage} 件</p></div>
      </div>
      {screen==='entry'?<>
        <div className="asset-inventory-tabs">{[['intake','入库'],['use','使用'],['correction','修正']].map(([id,label])=>
          <button type="button" key={id} className={kind===id?'active':''} onClick={()=>{setKind(id);setQuantity('1');}}>{label}</button>)}</div>
        {kind==='correction'?<div className="asset-inventory-target"><span>修正对象</span>
          <div className="asset-inventory-tabs"><button type="button" className={target==='stock'?'active':''} onClick={()=>setTarget('stock')}>余量</button>
          <button type="button" className={target==='usage'?'active':''} onClick={()=>setTarget('usage')}>使用数量</button></div></div>:null}
        <label className="asset-inventory-field"><span>{kind==='intake'?'入库数量':kind==='use'?'使用数量':'修正为'}</span>
          <span className="asset-inventory-control asset-inventory-number"><input type="number" min={kind==='correction'?0:.01} max="99999" step="0.01" inputMode="decimal" value={quantity}
            onChange={event=>setQuantity(event.target.value)}/><small>件</small></span></label>
        {kind!=='correction'?<label className="asset-inventory-field asset-inventory-photo"><span>{kind==='intake'?'导入原图':'使用照片'}</span>
          <span className="asset-inventory-control">{photoURL?<img src={photoURL} alt="本次照片预览"/>:null}
          <input type="file" accept="image/*" onChange={event=>setPhoto(event.target.files?.[0]||null)}/></span></label>:null}
        <label className="asset-inventory-field"><span>{kind==='intake'?'购入时间':kind==='use'?'使用时间':'修正时间'}</span>
          <span className="asset-inventory-control"><input type="datetime-local" value={at} onChange={event=>setAt(event.target.value)}/></span></label>
        {kind==='intake'?<>
          <label className="asset-inventory-field"><span>购买商家</span><span className="asset-inventory-control">
            <PurchaseMerchantInput value={purchaseMerchant} onChange={setPurchaseMerchant}
              history={merchants} placeholder="商家名称（选填）"/></span></label>
          <label className="asset-inventory-field"><span>购买方式</span><span className="asset-inventory-control">
            <select value={purchaseMethod} onChange={event=>setPurchaseMethod(event.target.value)}>
              {purchaseMethods.map(([id,label])=><option key={id} value={id}>{label}</option>)}
            </select></span></label>
          {previousPurchase?<button type="button" className="asset-inventory-previous" onClick={()=>{
            setPurchaseMerchant(previousPurchase.purchaseMerchant);
            setPurchaseMethod(previousPurchase.purchaseMethod);
          }}>沿用上次购入：{previousPurchase.purchaseMerchant||'未填商家'} · {purchaseMethodLabel(previousPurchase.purchaseMethod)}</button>:null}
          <label className="asset-inventory-field"><span>购入金额</span><span className="asset-inventory-control asset-inventory-money">
            <input type="number" min="0" max="9999999.99" step="0.01" inputMode="decimal" placeholder="选填，人民币"
              value={totalAmount} onChange={event=>setTotalAmount(event.target.value)}/><small>元</small></span></label>
        </>:null}
        <label className="asset-inventory-field"><span>备注（选填）</span><span className="asset-inventory-control"><input type="text" maxLength="200" placeholder="添加备注…"
          value={note} onChange={event=>setNote(event.target.value)}/></span></label>
        <div className="asset-inventory-preview asset-inventory-entry-preview"><div>库存余量 <b>{stock} → {Number.isFinite(nextStock)?nextStock:'—'} 件</b></div>
          <div>累计使用 <b>{usage} → {Number.isFinite(nextUsage)?nextUsage:'—'} 件</b></div></div>
        {error?<p role="alert" className="asset-inventory-error">{error}</p>:null}
      </>:screen==='list'?<><div className="asset-inventory-tabs">{[['all','全部'],['intake','入库'],['use','使用'],['correction','修正']].map(([id,label])=>
        <button type="button" key={id} className={filter===id?'active':''} onClick={()=>setFilter(id)}>{label}</button>)}</div>
        <div className="asset-inventory-records">{history.filter(item=>
          filter==='all'||(filter==='intake'&&['intake','import'].includes(item.kind))||
          (filter==='use'&&['use','match'].includes(item.kind))||
          (filter==='correction'&&item.kind.startsWith('correct'))).map(item=>
          <button type="button" key={item.id} onClick={()=>{setSelected(item);setScreen('detail');}}>
            <span className="asset-inventory-record-photo">{photoView(item)||'▤'}</span>
            <span><small>{timeText(item.at)}</small><strong>{labels[item.kind]}</strong><small>{item.note||
              (item.kind==='intake'?[item.purchaseMerchant,item.purchaseMethod?purchaseMethodLabel(item.purchaseMethod):'',formatPurchaseAmount(item.purchaseAmountCents)].filter(Boolean).join(' · '):
                item.kind==='match'?'照片识别后确认':'')}</small></span>
            <span className="asset-inventory-record-amount">{changeText(item)}<small>{item.stockAfter!==undefined?`变动后余量 ${item.stockAfter}`:''}</small></span><span>›</span>
          </button>)}{!history.length?<p>暂无库存记录</p>:null}</div>
      </>:selected?<><div className="asset-inventory-preview"><strong>{labels[selected.kind]}</strong>
        <b>{changeText(selected)} 件</b>
        <small>{timeText(selected.at)}</small></div>
        {selected.stockBefore!==undefined?<div className="asset-inventory-preview">库存余量 <b>{selected.stockBefore} → {selected.stockAfter} 件</b></div>:null}
        {selected.usageBefore!==undefined&&selected.usageBefore!==null?<div className="asset-inventory-preview">累计使用 <b>{selected.usageBefore} → {selected.usageAfter} 件</b></div>:null}
        {selected.kind==='intake'?<div className="asset-inventory-purchase-detail">
          <p>购买商家：{selected.purchaseMerchant||'未记录'}</p>
          <p>购买方式：{purchaseMethodLabel(selected.purchaseMethod)}</p>
          <p>购入金额：{formatPurchaseAmount(selected.purchaseAmountCents)||'未记录'}</p>
        </div>:null}
        {photoView(selected)?<div className="asset-inventory-detail-photo">{photoView(selected)}</div>:null}
        <p>备注：{selected.note||'无备注'}</p><p>记录来源：{selected.source==='match'?'照片识别后确认':selected.source==='import'?'导入素材':selected.source==='edit'?'编辑素材信息':'手动记录'}</p>
      </>:null}</div>
    </section>
  </div>,document.body);
}
