// A series suggests values for a new intake. Each saved intake keeps its own
// snapshot so later edits to the series do not rewrite purchase history.
export const NETWORK_RESOURCE_PURCHASE_METHOD='network-resource';
export const purchaseMethods=[
  ['', '未填写'],
  ['taobao', '淘宝／天猫'],
  ['pinduoduo', '拼多多'],
  ['jd', '京东'],
  ['xiaohongshu', '小红书'],
  ['douyin', '抖音'],
  ['brand', '品牌官网／小程序'],
  ['offline', '线下门店'],
  ['journal-market', '手帐集市'],
  ['secondhand', '二手／闲置'],
  ['private', '社群／私下购买'],
  ['overseas', '海外／代购'],
  ['gift', '赠送／交换'],
  ['selfmade', '自制'],
  [NETWORK_RESOURCE_PURCHASE_METHOD, '网络资源'],
  ['other', '其他']
];
const methodIDs=new Set(purchaseMethods.map(([id])=>id));

export function purchaseMethodLabel(value){
  return purchaseMethods.find(([id])=>id===value)?.[1]||value||'未填写';
}

export function normalizePurchaseDetails({purchaseMerchant='',purchaseMethod=''}={}){
  const merchant=String(purchaseMerchant||'').trim();
  if(merchant.length>120)throw Error('商家名称不能超过 120 个字');
  if(!methodIDs.has(purchaseMethod))throw Error('请选择有效的购买方式');
  return {purchaseMerchant:merchant,purchaseMethod};
}

export function purchaseAmountCents(value){
  const text=String(value??'').trim();
  if(!text)return null;
  if(!/^\d{1,7}(?:\.\d{1,2})?$/.test(text))
    throw Error('购入金额须为 0 到 9999999.99 元，最多两位小数');
  const [yuan,fen='']=text.split('.');
  return Number(yuan)*100+Number(fen.padEnd(2,'0'));
}

export function formatPurchaseAmount(cents){
  return Number.isSafeInteger(cents)&&cents>=0
    ?new Intl.NumberFormat('zh-CN',{style:'currency',currency:'CNY'}).format(cents/100)
    :'';
}

export function previousPurchaseDetails(asset){
  if(asset?.inventoryRecordTracking===true)return null;
  const intake=(asset?.inventoryLedger||[]).filter(item=>item.kind==='intake'&&
    (item.purchaseMerchant||item.purchaseMethod));
  const last=intake.at(-1);
  return last?{purchaseMerchant:last.purchaseMerchant||'',purchaseMethod:last.purchaseMethod||''}:null;
}
