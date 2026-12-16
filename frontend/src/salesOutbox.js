// The APK writes to private storage and uses JobScheduler. In a browser the
// equivalent outbox lives in IndexedDB and retries while the page is open.
export const device = window.SalesDevice;
const profileKey = 'haknegar-sales-profile-v2';
const accessKey = 'haknegar-sales-access';

export function savedAccess(){
  return localStorage.getItem(accessKey)||'';
}
export function cached(key){
  if (!key || key!==savedAccess()) return null;
  try {return JSON.parse(localStorage.getItem(profileKey))} catch {return null}
}
export function remember(key,me,catalog){
  const next={me,catalog,at:Date.now()};
  if(key!==savedAccess())localStorage.removeItem(profileKey);
  localStorage.setItem(accessKey,key);
  localStorage.setItem(profileKey,JSON.stringify(next));
  return next;
}
export function forget(){
  localStorage.removeItem(profileKey);
  localStorage.removeItem("sales-ledger");
  localStorage.removeItem(accessKey);
}

function transaction(mode,action){
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('haknegar-outbox',1);
    open.onerror=()=>reject(open.error);
    open.onupgradeneeded=()=>{
      const store=open.result.createObjectStore('orders',{keyPath:'payload.request_id'});
      store.createIndex('byAgent','key');
    };
    open.onsuccess=()=>{
      const db=open.result;
      const tx=db.transaction('orders',mode);
      tx.onabort=()=>reject(tx.error);
      tx.oncomplete=()=>resolve(req.result);
      const req=action(tx.objectStore('orders'));
      db.close();
    };
  });
}
function toBase64(blob){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result.split(',')[1]);
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function saveOrder(key,payload,photos,kind="order"){
  const record={key,payload,kind,created:new Date().toISOString(),photos};
  try {
    if(device){
      record.photos=await Promise.all(photos.map(toBase64));
      if(!device.store(JSON.stringify(record))) throw Error();
    }else{
      await transaction('readwrite',store=>store.add(record));
    }
  } catch {
    throw Error('سفارش ذخیره نشد. فضای خالی دستگاه را بررسی کنید و دوباره بزنید.');
  }
}
const records=key=>transaction('readonly',store=>store.index('byAgent').getAll(key));
export async function outbox(key){
  if(!key)return [];
  const rows=device ? JSON.parse(device.list(key)) : (await records(key)).map(
    ({payload,created,photos,error,kind})=>({payload,created,kind,photoCount:photos.length,error}));
  if(!Array.isArray(rows))throw Error('خواندن سفارش‌های ذخیره‌شده ممکن نشد');
  return rows.sort((a,b)=>a.created.localeCompare(b.created));
}

const active=new Map();
export async function deliver(request,key,manual=false){
  if(!key || !navigator.onLine)return;
  if(device){device.sync(key,manual);return}
  if(active.has(key))return active.get(key);
  const work=async()=>{
    for(const entry of (await records(key)).sort((a,b)=>a.created.localeCompare(b.created))){
      if(entry.error&&!manual)continue;
      const body=new FormData();
      body.append('payload',JSON.stringify(entry.payload));
      entry.photos.forEach(blob=>body.append('photos',blob,'engraving.jpg'));
      const controller=new AbortController();
      const timeout=setTimeout(()=>controller.abort(),60000);
      try {
        const expense=entry.kind==='expense';
        const headers={Authorization:'Bearer '+key};
        if(expense)headers['Content-Type']='application/json';
        const receipt=await request(expense?'/api/sales/accounting/expenses':'/api/sales/orders',{
          method:'POST',headers,body:expense?JSON.stringify(entry.payload):body,signal:controller.signal});
        if(receipt.request_id!==entry.payload.request_id || !(expense?receipt.recorded===true:receipt.order_number?.startsWith('HJ-S-')))break;
        await transaction('readwrite',store=>store.delete(entry.payload.request_id));
      } catch(e) {
        if(![400,401,403,409,413,422].includes(e.status))break;
        entry.error=e.message;
        await transaction('readwrite',store=>store.put(entry));
      } finally {clearTimeout(timeout)}
    }
  };
  active.set(key,work());
  try {await active.get(key)}finally{active.delete(key)}
}
