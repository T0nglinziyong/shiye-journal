const idPattern=/^[A-Za-z0-9_-]{1,64}$/;
import {ServiceError} from './cloudbase/errors.mjs';

export async function verifySessionUser(token,{envId,fetcher=fetch}={}){
  if(!envId||!idPattern.test(envId)||!token)return null;
  const origin=`https://${envId}.api.tcloudbasegateway.com`;
  const headers={Authorization:`Bearer ${token}`,Accept:'application/json'};
  const profile=await fetcher(`${origin}/auth/v1/user/me`,{
    headers,signal:AbortSignal.timeout(15000),cache:'no-store'});
  if(profile.status===401||profile.status===403)
    throw new ServiceError(401,'SESSION_INVALID','登录令牌已失效，请重新登录');
  if(!profile.ok)throw Error('CloudBase authentication unavailable');
  const person=await profile.json();
  const userID=person?.sub||person?.user_id;
  // CloudBase has returned more than one representation of an active user's
  // status. The authenticated account-row lookup below is authoritative for
  // access; reject only an explicitly inactive identity here.
  const identityStatus=typeof person?.status==='string'?person.status.trim().toUpperCase():'';
  if(!idPattern.test(userID||'')||
    ['BLOCKED','INACTIVE','DISABLED','DELETED','BANNED','SUSPENDED'].includes(identityStatus))
    throw new ServiceError(403,'ACCOUNT_INACTIVE','账号尚未激活或身份信息无效');
  return {userID};
}

export async function verifyCloudBaseUser(token,{envId,fetcher=fetch}={}){
  const identity=await verifySessionUser(token,{envId,fetcher});
  if(!identity)return null;
  const {userID}=identity;
  const origin=`https://${envId}.api.tcloudbasegateway.com`;
  const headers={Authorization:`Bearer ${token}`,Accept:'application/json'};
  const query=new URL(`${origin}/v1/rdb/rest/shiye_accounts`);
  query.searchParams.set('select','user_id,username,is_admin');
  query.searchParams.set('user_id',`eq.${userID}`);
  const markerQuery=new URL(`${origin}/v1/rdb/rest/shiye_records`);
  markerQuery.searchParams.set('select','record');
  markerQuery.searchParams.set('user_id',`eq.${userID}`);
  markerQuery.searchParams.set('store','eq.meta');
  markerQuery.searchParams.set('id','eq.shiye-reset-barrier');
  // Both lookups depend on the authenticated user ID, but not on each other.
  // One round trip instead of two matters for every short-lived COS ticket.
  const [account,markerResponse]=await Promise.all([
    fetcher(query,{headers,signal:AbortSignal.timeout(15000),cache:'no-store'}),
    fetcher(markerQuery,{headers,signal:AbortSignal.timeout(15000),cache:'no-store'})
  ]);
  if(!account.ok)throw Error('CloudBase account lookup unavailable');
  if(!markerResponse.ok)throw Error('CloudBase reset marker unavailable');
  const rows=await account.json();
  const row=Array.isArray(rows)?rows.find(item=>item.user_id===userID):null;
  if(!row)throw new ServiceError(403,'ACCOUNT_NOT_READY','账号资料尚未初始化，请稍后重试');
  const markers=await markerResponse.json();
  return {userID,username:row.username,isAdmin:row.is_admin===true,
    resetId:markers?.[0]?.record?.resetId||null};
}
