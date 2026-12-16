import InvoiceEditor from './InvoiceEditor';
import { useState, useEffect, useRef } from 'react';
import { ArrowRight, ArrowLeft, Camera, Check, ChevronLeft, ChevronDown, History, ImagePlus,
  LogOut, Minus, Plus, Search, ShoppingBag, Trash2, UserRound, PackagePlus, RefreshCw, PenLine } from 'lucide-react';
import './sales.css';

const fa = n => Number(n).toLocaleString('fa-IR');
const price = n => fa(n)+' تومان';
const asDigits = v => v.replace(/[۰-۹٠-٩]/g, c => String(c.charCodeAt(0) & 15)).replace(/[^0-9]/g,'');
const requestId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2,'0')).join('');
import {cached, savedAccess, remember, forget, saveOrder, outbox, deliver, device, localHistory, keepHistory, discardEdit} from './salesOutbox';
import {DatePicker,dateString,download} from './SalesAdmin';
import Accounting from './Accounting';
import {Download,Wallet} from 'lucide-react';
import persian from 'react-date-object/calendars/persian';
import locale from 'react-date-object/locales/persian_fa';
const brand = <div className="sales-brand"><img src="/hakkar-logo.png" alt=""/><div><b>حک نگار</b><small>همراه فروش</small></div></div>;
const networkError = e => e instanceof TypeError ? 'ارتباط با سایت برقرار نشد. اینترنت را بررسی کنید و دوباره تلاش کنید.' : e.message;

async function resize(file,limit=1800) {
  const img = new Image();
  img.src = URL.createObjectURL(file);
  try {
    await img.decode();
    const scale = Math.min(1, limit / Math.max(img.naturalWidth,img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth*scale);
    canvas.height = Math.round(img.naturalHeight*scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/jpeg',.84));
    if (!blob || blob.size > 3*1024*1024) throw Error();
    return {blob, url: URL.createObjectURL(blob)};
  } finally { URL.revokeObjectURL(img.src); }
}

function Report({code,api,online,pending,manager}){
  const [start,setStart]=useState(null);
  const [end,setEnd]=useState(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function get(){
    const a=dateString(start), b=dateString(end);
    if(a>b)return setError('تاریخ شروع باید پیش از پایان یا برابر آن باشد');
    setError('');setBusy(true);
    try{
      if(device)device.report(code,a,b,false);
      else await download(api,code,'order-sheet?start='+a+'&end='+b,'orders-'+a+'-'+b+'.pdf',false,'sales');
    }catch(e){setError(networkError(e))}finally{setBusy(false)}
  }
  return <details className="sales-panel sales-report">
    <summary><Download size={18}/>{manager?'گزارش همهٔ سفارش‌ها':'گزارش سفارش‌های من'}</summary>
    <small>{manager?'سفارش‌های سایت و همهٔ بازاریاب‌ها':'سفارش‌های ثبت‌شده با کد شما'}، بدون قیمت</small>
    {pending>0 && <small>سفارش‌های در صف پس از ثبت روی سایت در گزارش می‌آیند.</small>}
    <div className="sales-row">{[[start,setStart,'شروع'],[end,setEnd,'پایان']].map(([value,onChange,label])=>
      <div className="sales-date" key={label}>{label}<DatePicker {...{value,onChange,calendar:persian,locale}} editable={false} format="YYYY/MM/DD" calendarPosition="bottom-right" placeholder="تاریخ شمسی"/></div>)}</div>
    <button className="sales-gold" disabled={!online||busy||!start||!end} onClick={get}><Download size={18}/>دانلود PDF</button>
    {error&&<p className="sales-alert">{error}</p>}
  </details>
}

const pictures='sales-thumbs-v1';
async function cachePictures(catalog,asset){
  if(!window.caches)return;
  const cache=await caches.open(pictures);
  const urls=new Set(catalog.flatMap(c=>c.products.map(p=>asset(p.images[0]))).filter(url=>url?.startsWith('/uploads/')));
  for(const url of urls){
    if(await cache.match(url))continue;
    try{
      const response=await fetch(url);
      if(!response.ok||!response.headers.get('content-type')?.startsWith('image/'))continue;
      const thumb=await resize(await response.blob(),240);
      URL.revokeObjectURL(thumb.url);
      await cache.put(url,new Response(thumb.blob));
    }catch{if(!navigator.onLine)return}
  }
  for(const req of await cache.keys())if(!urls.has(new URL(req.url).pathname))await cache.delete(req);
}

function Picture({url}){
  const [src,setSrc]=useState('/jewelry-box.png');
  useEffect(()=>{
    let live=true,thumb;
    async function show(){
      const cached=window.caches&&url&&await caches.match(url);
      const blob=cached&&await cached.blob();
      if(live)setSrc(blob?(thumb=URL.createObjectURL(blob)):url||'/jewelry-box.png');
    }
    show().catch(()=>{if(live)setSrc(url||'/jewelry-box.png')});
    return ()=>{live=false;if(thumb)URL.revokeObjectURL(thumb)};
  },[url]);
  return <img loading="lazy" src={src} onError={()=>setSrc('/jewelry-box.png')} alt=""/>
}

function previewOrder(order,entry){
  if(!entry)return order;
  const invoice=entry.payload.invoice;
  const items=invoice.items.map((i,id)=>({
    ...i,id,product_name:i.name,packs:i.unit==='pack'?i.quantity:0,pieces:i.unit==='piece'?i.quantity:0,
    line_total:i.unit_price*i.quantity*(i.unit==='pack'?i.units_per_pack:1)
  }));
  return {...order,...invoice,items,total_price:items.reduce((sum,i)=>sum+i.line_total,0)};
}

export default function Sales({request, asset, date, statuses,api}) {
  const [page,setPage] = useState('home');
  const [target,setTarget] = useState('');
  const [code,setCode] = useState(savedAccess);
  const [profile,setProfile]=useState(()=>cached(savedAccess()));
  const [catalog,setCatalog]=useState(()=>profile?.catalog||[]);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [receipt,setReceipt]=useState('');
  const [editing,setEditing]=useState(null);
  const [history,setHistory]=useState([]);
  const [queue,setPending]=useState([]);
  const pending=queue.filter(q=>q.kind!=='expense'&&q.kind!=='edit');
  const edits=new Map(queue.filter(q=>q.kind==='edit').map(q=>[q.payload.order_id,q]));
  const [historyAt,setHistoryAt]=useState(null);
  const lastEdit=useRef('');
  const manager=profile?.me.role==='manager';
  const [revision,setRevision]=useState(0);
  const inspection=useRef(0);
  const [online,setOnline]=useState(navigator.onLine);
  const [refreshing,setRefreshing]=useState(false);
  const agent=profile?.me.name;
  const pageRef=useRef(page);pageRef.current=page;
  const dirty=useRef(false);
  const refreshingKey=useRef(null);
  const lastPending=useRef([]);
  const queuedId=useRef('');
  const historyVersion=useRef(0);
  const loadedAccount=useRef('');

  function logout(){
    forget(); setProfile(null);setEditing(null);setHistory([]);setHistoryAt(null);loadedAccount.current='';lastEdit.current="";setCatalog([]);setCode('');setPending([]);
    queuedId.current='';lastPending.current=[];setPage('home');setReceipt('');
    historyVersion.current++;
  }

  useEffect(()=>{
    if(!code)return;
    let cancelled=false;
    localHistory(code).then(data=>{
      if(!cancelled&&savedAccess()===code&&data&&loadedAccount.current!==code){
        setHistory(old=>old.length?old:data.orders);setHistoryAt(old=>old||data.at);
      }
    }).catch(()=>setError('خواندن سوابق گوشی ممکن نشد.'));
    return ()=>{cancelled=true};
  },[code]);

  async function loadHistory(key){
    if (!navigator.onLine || !key) return;
    const generation=++historyVersion.current;
    try{
      const data=await request('/api/sales/orders',{headers:{Authorization:'Bearer '+key},cache:'no-store'});
      if(key!==savedAccess() || generation!==historyVersion.current)return;
      if(!Array.isArray(data))throw Error('دریافت سوابق ممکن نشد');
      if(data.some(o=>!o.revision))throw Error('برای ویرایش آفلاین ابتدا سرور را به‌روز کنید.');
      loadedAccount.current=key;
      setHistory(data);setHistoryAt(Date.now());setError('');
      await keepHistory(key,data);
      return data;
    }catch(e){if(key===savedAccess() && generation===historyVersion.current)setError(networkError(e))}
  }

  async function sync(key,manual=false){
    if(!key || key!==savedAccess())return;
    try{
      await deliver(request,key,manual);
      await inspect(key);
    }catch(e){if(key===savedAccess())setError(networkError(e))}
  }
  async function inspect(key){
    const seq=++inspection.current;
    const rows=await outbox(key);
    if(seq!==inspection.current)return;
    if(key!==savedAccess())return;
    const ids=rows.map(r=>r.payload.request_id);
    const confirmed=lastPending.current.some(id=>!ids.includes(id));
    lastPending.current=ids;
    setPending(rows);
    if(queuedId.current && !ids.includes(queuedId.current)){
      queuedId.current='';
      setReceipt('سایت سفارش را تأیید کرد و نسخهٔ گوشی پاک شد.');
    }
    if(rows.some(r=>r.error&&r.payload.request_id===lastEdit.current))setReceipt('');
    if(lastEdit.current&&!ids.includes(lastEdit.current)){
      lastEdit.current='';
      setReceipt('ویرایش فاکتور در سایت ثبت شد.');
    }
    if(confirmed){setRevision(v=>v+1);loadHistory(key);refresh(key)}
  }

  async function refresh(key,manual=false,login=false){
    if(!navigator.onLine){
      if(login)throw Error('برای اولین ورود و دریافت مدل‌ها به اینترنت وصل شوید.');
      return;
    }
    if(!login && refreshingKey.current===key)return;
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),15000);
    refreshingKey.current=key;
    setRefreshing(true);
    try {
      const me=await request('/api/sales/me',{headers:{Authorization:'Bearer '+key},signal:controller.signal,cache:'no-store'});
      if(!me.name || !['manager','agent'].includes(me.role))throw Error('ابتدا نسخهٔ جدید سرور را منتشر کنید.');
      const data=await request('/api/catalog',{cache:'no-store',signal:controller.signal});
      if(!Array.isArray(data))throw Error('فهرست محصولات دریافت نشد');
      if(!login && key!==savedAccess())return;
      const snapshot=remember(key,me,data);
      setProfile(snapshot); setCode(key);
      if(!dirty.current || manual)setCatalog(data);
      cachePictures(data,asset).catch(()=>{});
      setError('');
    }catch(e){
      if(login)throw e;
      if(key!==savedAccess())return;
      if(e.status===401){
        setError('دسترسی این کد لغو شده است. برای پیگیری سفارش‌های ذخیره‌شده با مدیر تماس بگیرید.');
        setProfile(null);setEditing(null);setHistory([]);setHistoryAt(null);loadedAccount.current='';lastEdit.current="";forget();setCode('');setPage('home');setPending([]);lastPending.current=[];queuedId.current='';
      }else if(manual)setError('به‌روزرسانی انجام نشد. آخرین فهرست ذخیره‌شده در دسترس است.');
    }finally{
      clearTimeout(timer);
      if(refreshingKey.current===key){refreshingKey.current=null;setRefreshing(false)}
    }
  }

  useEffect(()=>{
    function resume(event){
      setOnline(navigator.onLine);
      if(document.hidden||!code)return;
      inspect(code).catch(e=>setError(e.message));
      if(navigator.onLine){
        refresh(code);sync(code);
        if(event||page==='history'||!loadedAccount.current)loadHistory(code);
      }
    }
    function offline(){setOnline(false)}
    resume();
    window.addEventListener('online',resume);
    window.addEventListener('offline',offline);
    document.addEventListener('visibilitychange',resume);
    const interval=setInterval(()=>{
      if(code && !document.hidden && lastPending.current.length && navigator.onLine)sync(code);
    },30000);
    return ()=>{
      clearInterval(interval);
      window.removeEventListener('online',resume);
      window.removeEventListener('offline',offline);
      document.removeEventListener('visibilitychange',resume);
    };
  },[code,page]);
  useEffect(()=>{
    if(!device || !code)return;
    const check=()=>inspect(code).catch(e=>setError(e.message));
    window.addEventListener('sales-delivery',check);
    return ()=>window.removeEventListener('sales-delivery',check);
  },[code,page]);

  async function open(next,key=code){
    key=key.trim();
    if(!key){setTarget(next);return}
    setError('');
    let stored=cached(key);
    if(!stored?.me?.role){
      setBusy(true);
      try{await refresh(key,true,true);stored=cached(key)}
      catch(e){setTarget(next);setError(networkError(e));return}
      finally{setBusy(false)}
    }
    if(next==='new')setCatalog(stored.catalog);
    setTarget('');setPage(next);
  }
  async function submit(payload,photos){
    if(!cached(code))throw Error('دسترسی به حساب را بررسی کنید');
    await saveOrder(code,payload,photos);
    dirty.current=false;
    queuedId.current=payload.request_id;
    lastPending.current.push(payload.request_id);
    setReceipt('روی گوشی ذخیره شد. پس از تأیید سایت از گوشی پاک می‌شود.');
    setError('');setPage('history');
    inspect(code).catch(e=>setError(e.message));
    sync(code);
  }

  async function queueEdit(invoice){
    const key=code;
    if(!cached(key)||!invoice.revision)throw Error('برای دریافت نسخهٔ قابل ویرایش، ابتدا سفارش‌ها را به‌روز کنید.');
    const previous=editing.pending?.payload;
    const payload={request_id:requestId(),order_id:editing.order.id,invoice,
      previous:previous&&!editing.resolve?[...previous.previous,previous.request_id].slice(-500):[]};
    await saveOrder(key,payload,[],'edit');
    if(savedAccess()!==key)return;
    if(previous)lastPending.current=lastPending.current.filter(id=>id!==previous.request_id);
    lastPending.current.push(payload.request_id);
    lastEdit.current=payload.request_id;
    setEditing(null);setReceipt('ویرایش روی گوشی ذخیره شد. پس از اتصال، خودکار ارسال می‌شود.');
    setError('');
    inspect(key).catch(e=>setError(e.message));
    sync(key);
  }

  async function resolveEdit(order,entry,discard){
    if(!navigator.onLine)return setError('برای بررسی نسخهٔ سایت به اینترنت وصل شوید.');
    try{
      const data=await loadHistory(code);
      const latest=data?.find(o=>o.id===order.id);
      if(!latest||code!==savedAccess())return;
      if(discard){
        if(!confirm('ویرایش ارسال‌نشده حذف و نسخهٔ سایت جایگزین شود؟'))return;
        await discardEdit(code,entry.payload.request_id);
        lastEdit.current='';
        setReceipt('نسخهٔ سایت انتخاب شد.');
        await inspect(code);
        return;
      }
      const changed=latest.revision!==entry.payload.invoice.revision;
      if(changed&&!confirm('نسخهٔ سایت تغییر کرده است. با ذخیرهٔ مجدد، اطلاعات گوشی جایگزین تغییرات سایت می‌شود. برای بررسی ویرایش ادامه می‌دهید؟'))return;
      setEditing({order:{...previewOrder(latest,entry),revision:latest.revision},pending:entry,resolve:true});
    }catch(e){setError(networkError(e))}
  }

  async function expense(payload){
    if(!manager||!cached(code))throw Error('ورود مدیر لازم است');
    await saveOrder(code,payload,[],'expense');
    lastPending.current.push(payload.request_id);
    inspect(code).catch(e=>setError(e.message));
    sync(code);
  }

  function back(){
    if (editing) {document.querySelector('.inv-sheet header button')?.click();return true}
    if (busy) return true;
    if (target) { setTarget(''); setError(''); return true; }
    if (page==='home') return false;
    if (page==='new' && dirty.current && !confirm('از سفارش خارج می‌شوید؟ اطلاعات ثبت‌نشده پاک می‌شود.')) return true;
    dirty.current=false;
    setPage('home'); setError(''); setReceipt(null);
    return true;
  }
  useEffect(()=>{
    document.title='همراه فروش | حک نگار';
    window.salesBack = back;
    return ()=>{ delete window.salesBack; };
  });
  useEffect(()=>{window.scrollTo(0,0)},[page]);

  const alert = error && <p className="sales-alert" role="alert">{error}</p>;
  return <div className={'sales-app '+(page==='home'?'sales-dark':'')} dir="rtl">
    {page==='home' ? <main className="sales-start">
      <header>{brand}<span>{new Date().toLocaleDateString('fa-IR',{day:'numeric',month:'long',year:'numeric'})}</span></header>
      <div className="sales-scene" aria-hidden="true"><img src="/wood-collection.webp" alt=""/><i/><i/><i/><i/></div>
      <div className="sales-choices">
        <div className="sales-ornament"><span>✦</span></div>
        <h1>{agent ? agent+'، خوش آمدید' : 'دفتر سفارش‌ها'}</h1>
        <button disabled={busy} className="sales-choice sales-gold" onClick={()=>open('new')}><span><ShoppingBag/></span>ثبت سفارش جدید<ArrowLeft/></button>
        <button disabled={busy} className="sales-choice" onClick={()=>open('history')}><span><History/></span>لیست سفارشات قبلی<ChevronLeft/></button>
        {manager&&<button className="sales-choice" onClick={()=>open('accounts')}><span><Wallet/></span>حسابداری<ChevronLeft/></button>}
        {!online&&<small>حالت آفلاین</small>}
        {pending.length>0&&<small>{fa(pending.length)} سفارش روی گوشی در انتظار تأیید سایت</small>}
        {busy && <small>در حال اتصال به حک نگار…</small>}
        {!target && alert}
        {code && !busy && <button className="sales-link" onClick={()=>{if(confirm(queue.length?'موارد ذخیره‌شده با کد قبلی در صف می‌مانند. خارج شوید؟':'از این حساب خارج شوید؟'))logout()}}><LogOut size={15}/>خروج از حساب</button>}
      </div>
    </main> : <>
      <header className="sales-top"><button aria-label="بازگشت" onClick={back}><ArrowRight/></button>
        <strong>{page==='new'?'ثبت سفارش جدید':page==='accounts'?'حسابداری':'سفارش‌های قبلی'}</strong>
        {page!=='accounts'?<button disabled={busy||refreshing||!online} aria-label="به‌روزرسانی" onClick={()=>{if(page==='history'){loadHistory(code);sync(code,true)}else if(!dirty.current||confirm('قیمت و موجودی مدل‌ها به‌روز شود؟'))refresh(code,true)}}><RefreshCw size={19} className={refreshing?'sales-spin':''}/></button>:<span/>}
      </header>
      <main className="sales-content">
        {!target && alert}
        {page==='accounts' ? (manager&&<Accounting app api={api} token={code} agentId={profile.me.id} {...{device,online,queue,request,revision}} enqueue={expense} retry={()=>sync(code,true)}/>) : page==='new' ? <>
          <small className="sales-freshness">{online?'آخرین دریافت مدل‌ها':'آفلاین · آخرین دریافت مدل‌ها'} {profile && date(profile.at)}</small>
          <OrderForm {...{catalog,asset,dirty,busy,setBusy,submit}}/>
        </> : <>
          {receipt && <div className="sales-receipt" role="status"><Check/>{receipt}</div>}
          {!online && <small>{historyAt?'آفلاین · آخرین دریافت '+date(historyAt)+' · ویرایش‌ها پس از اتصال ارسال می‌شوند.':'برای دریافت اولین فهرست سفارش‌ها یک بار به اینترنت وصل شوید.'}</small>}
          {edits.size>0&&<p className="sales-freshness">{fa(edits.size)} ویرایش روی گوشی · {Array.from(edits.values()).some(e=>e.error)?'موارد نیازمند بررسی را باز کنید.':'در انتظار تأیید سایت'}</p>}
          {pending.length>0&&<div className="sales-row"><h2>روی گوشی · {fa(pending.length)}</h2>
            <button disabled={!online} onClick={()=>sync(code,true)}><RefreshCw size={17}/>تلاش دوباره</button></div>}
          {pending.map(({payload:p,created,error:problem,photoCount})=>
            <details className="sales-panel sales-record sales-local" key={p.request_id}>
              <summary><div><b>{p.customer}</b><small>{date(created)}</small></div><em>{problem?'نیاز به بررسی':'در انتظار تأیید سایت'}</em><ChevronDown size={16}/></summary>
              {problem&&<p className="sales-alert">{problem}</p>}
              {p.items.map((i,n)=><p key={n}>{i.name} {i.color} · {fa(i.quantity)} {i.unit==='piece'?'عدد':'بستهٔ '+fa(i.units_per_pack)+' عددی'}</p>)}
              <p>{p.engraving} {p.notes} {photoCount>0&&fa(photoCount)+' عکس'}</p>
            </details>)}
          <Report {...{code,api,online,manager}} pending={pending.length+edits.size}/>
          {history.length>0&&<h2>{manager?'همهٔ سفارش‌ها':'سفارش‌های من در سایت'}</h2>}
          {!pending.length&&!history.length&&online&&!busy&&!error&&!receipt&&<p>سفارشی برای نمایش وجود ندارد.</p>}
          {history.map(original=>{
            const entry=edits.get(original.id);
            const o=previewOrder(original,entry);
            return <details className="sales-panel sales-record" key={o.id}><summary><div><b>{o.shop_name||o.mobile}</b><small>{date(o.created_at)}</small>
              {entry&&<small style={{color:entry.error?'#ae321d':'#925416'}}>{entry.error?'نیاز به بررسی':'ویرایش در صف ارسال'}</small>}
            </div><div><em>{statuses[o.status]}</em><b>{price(o.total_price)}</b></div><ChevronDown size={16}/></summary>
            <small dir="ltr">{o.invoice_number||o.order_number}</small>
            {entry?.error&&<div className="sales-alert"><p>{entry.error}</p>
              <p>نسخهٔ سایت · {original.shop_name||original.mobile} · {statuses[original.status]} · {price(original.total_price)}</p>
              <details><summary>مشاهدهٔ اطلاعات سایت</summary>
                <p>{[original.invoice_number,original.mobile,original.city,original.shop_phone,original.instagram,original.address,original.estimated_ready_date].filter(Boolean).join(' · ')}</p>
                {original.items.map(i=><p key={i.id}>{i.product_name} {i.color} · {i.pieces||i.packs*i.units_per_pack} عدد · {price(i.line_total)}</p>)}
                <p>{original.engraving} {original.notes}</p>
              </details>
              <button type="button" className="sales-link" onClick={()=>resolveEdit(original,entry,true)}>کنار گذاشتن تغییرات گوشی</button>
            </div>}
            <button type="button" className="inv-edit" onClick={()=>entry?.error&&online?resolveEdit(original,entry,false):setEditing({order:o,pending:entry})}><PenLine size={17}/>{entry?.error?'بررسی و ویرایش مجدد':'ویرایش فاکتور و وضعیت'}</button>
            {<p>{[o.agent||'سایت',o.mobile,o.city,o.shop_phone,o.instagram,o.address].filter(Boolean).join(' · ')}</p>}
            {o.items.map(i=><p key={i.id}>{i.product_name} {i.color} · {i.pieces ? fa(i.pieces)+' عدد' : fa(i.packs)+' بسته '+fa(i.units_per_pack)+' عددی'} · {price(i.line_total)}</p>)}
            {o.engraving && <p>حکاکی‌ ـ {o.engraving}</p>}{o.photo_count>0 && <p>{fa(o.photo_count)} عکس حکاکی</p>}{o.notes && <p>{o.notes}</p>}
          </details>})}
        </>}
      </main>
    </>}
    {editing&&<InvoiceEditor order={editing.order} queueEdit={queueEdit} scope="sales" token={code} {...{request,statuses}}
      products={catalog.flatMap(c=>c.products)} onClose={()=>setEditing(null)}
      />}
    {target && <div className="sales-overlay"><form className="sales-panel" onSubmit={e=>{e.preventDefault();open(target,new FormData(e.target).get('code'))}}>
      <h2>ورود بازاریاب</h2><p>کدی را که مدیر حک نگار به شما داده وارد کنید.</p>
      <input name="code" dir="ltr" required placeholder="کد دسترسی" autoComplete="off" autoCapitalize="none" maxLength={60}/>
      {alert}<button disabled={busy} className="sales-gold">{busy?'در حال بررسی…':'ورود و ادامه'}</button>
      <button type="button" className="sales-link" onClick={back}>بازگشت</button>
    </form></div>}
  </div>
}

function OrderForm({catalog,asset,submit,dirty,busy,setBusy}) {
  const [customer,setCustomer]=useState('');
  const [search,setSearch]=useState('');
  const [entries,setEntries]=useState({});
  const [extras,setExtras]=useState([]);
  const [photos,setPhotos]=useState([]);
  const [engraving,setEngraving]=useState('');
  const [notes,setNotes]=useState('');
  const [error,setError]=useState('');
  const [processing,setProcessing]=useState(false);
  const [id]=useState(requestId);
  const submitting=useRef(false);
  const urls=useRef(new Set());
  useEffect(()=>()=>urls.current.forEach(url=>URL.revokeObjectURL(url)),[]);
  function change(key, patch){
    dirty.current=true;
    setEntries(prev=>({...prev,[key]:{...prev[key],...patch}}));
  }
  const products=catalog.flatMap(c=>c.products);
  const rows=[...products,...extras].map(p=>{
    const e=entries[p.id]||{};
    const unit=e.unit||'piece';
    const size=p.extra ? (unit==='piece'?1:Number(e.size||0)) : p.units_per_pack;
    const unit_price=p.extra ? Number(e.price||0) : p.unit_price;
    const quantity=Number(e.quantity||0);
    const count=quantity*(unit==='pack'?size:1);
    const stock=p.extra?Infinity:p.stock_packs*size+(p.loose_units||0);
    return {p,e,stock,count,sum:count*unit_price, line:{unit,quantity,unit_price,units_per_pack:size,
      product_id:p.extra?null:p.id,name:p.extra?e.name||'':p.name,color:e.color||''}};
  });
  const selected=rows.filter(r=>r.count);
  const total=selected.reduce((sum,r)=>sum+r.sum,0);
  async function addPhotos(input){
    const files=Array.from(input.files);
    input.value='';
    if(!files.length)return;
    if(photos.length+files.length>6){setError('حداکثر ۶ عکس انتخاب کنید');return}
    setProcessing(true);setError('');dirty.current=true;
    try {
      for(const file of files) {
        const photo=await resize(file);
        urls.current.add(photo.url);setPhotos(prev=>[...prev,photo]);
      }
    }catch{setError('عکس خوانده نشد. دوباره عکس بگیرید یا تصویر دیگری انتخاب کنید.')}
    finally{setProcessing(false)}
  }
  async function send(event){
    event.preventDefault();
    if(!customer.trim()) return setError('نام مشتری را وارد کنید');
    if(rows.some(r=>r.p.extra && (!r.line.name.trim() || !r.sum))) return setError('مشخصات و تعداد محصول متفرقه را تکمیل یا آن را حذف کنید');
    if(!selected.length)return setError('حداقل یک محصول انتخاب کنید');
    if(Object.keys(entries).some(k=>Number(entries[k].quantity)>0&&!rows.some(r=>String(r.p.id)===k)))return setError('یکی از مدل‌ها دیگر فعال نیست. سفارش را دوباره ایجاد کنید.');
    const invalid=selected.find(r=>r.stock<r.count);
    if(invalid)return setError('موجودی '+invalid.line.name+' کافی نیست');
    const payload={request_id:id,customer,items:selected.map(r=>r.line),engraving,notes};
    if(busy || submitting.current)return;
    submitting.current=true;setBusy(true);setError('');
    try {await submit(payload,photos.map(p=>p.blob))} catch(e){submitting.current=false;setError(networkError(e))} finally{setBusy(false)}
  }

  function product({p,e,count,sum,stock,line}){
    const key=p.id;
    const update=patch=>change(key,patch);
    const qty=n=>update({quantity:n?String(n):''});
    return <article className={'sales-panel sales-model '+(count?'is-picked':'')} key={key}>
      {p.extra ? <>
        <div className="sales-row"><b>محصول متفرقه</b><button type="button" aria-label="حذف محصول" onClick={()=>{setExtras(extras.filter(x=>x.id!==key));update({quantity:''})}}><Trash2 size={18}/></button></div>
        <input placeholder="نام کالا" maxLength={120} value={e.name||''} onChange={ev=>update({name:ev.target.value})}/>
        <input placeholder="قیمت هر عدد به تومان" inputMode="numeric" maxLength={10} value={e.price||''} onChange={ev=>update({price:asDigits(ev.target.value)})}/>
        {line.unit==='pack' && <input placeholder="تعداد در هر بسته" inputMode="numeric" maxLength={5} value={e.size||''} onChange={ev=>update({size:asDigits(ev.target.value)})}/>}
      </> : <div className="sales-info">
        <Picture url={asset(p.images[0])}/>
        <div><b>{p.name}</b><small>{p.dimensions} · {stock ? fa(stock)+' عدد موجود':'ناموجود'}</small>
        <span>هر عدد <strong>{price(p.unit_price)}</strong></span></div>
      </div>}
      {(!p.extra || (line.unit==='pack' && line.units_per_pack>0)) && <div className="sales-pack"><span>بستهٔ {fa(line.units_per_pack)} عددی</span><strong>{price(line.units_per_pack*line.unit_price)}</strong></div>}
      {stock>0 && <>
        <div className="sales-row">
          <div className="sales-switch">{['piece','pack'].map((u,i)=><button type="button" key={u} aria-pressed={line.unit===u} onClick={()=>update({unit:u})}>{i?'بسته':'عدد'}</button>)}</div>
          <div className="sales-step">
            <button type="button" aria-label="افزایش" onClick={()=>qty(line.quantity+1)} disabled={line.quantity>=99999 || (!p.extra && count+(line.unit==='piece'?1:line.units_per_pack)>stock)}><Plus size={18}/></button>
            <input aria-label={'تعداد '+line.name} inputMode="numeric" maxLength={5} placeholder="۰" value={e.quantity||''} onChange={ev=>update({quantity:asDigits(ev.target.value)})}/>
            <button type="button" aria-label="کاهش" onClick={()=>qty(line.quantity-1)} disabled={!line.quantity}><Minus size={18}/></button>
          </div>
        </div>
        {(line.quantity>0 || p.extra) && <div className="sales-row sales-color"><input maxLength={80} placeholder="رنگ (اختیاری)" value={e.color||''} onChange={ev=>update({color:ev.target.value})}/><strong>{count>stock?'بیش از موجودی':price(sum)}</strong></div>}
      </>}
    </article>
  }

  return <form className="sales-form" onSubmit={send} onChange={()=>dirty.current=true}>
    <fieldset disabled={busy}>
      <label className="sales-panel"><b><UserRound size={19}/>نام مشتری</b><input value={customer} maxLength={120} placeholder="نام مشتری یا فروشگاه" onChange={e=>setCustomer(e.target.value)}/></label>
      <div className="sales-search"><Search size={20}/><input type="search" placeholder="جست‌وجو در مدل‌ها" value={search} onChange={e=>setSearch(e.target.value)}/></div>
      {catalog.map(c=>{
        const models=rows.filter(r=>!r.p.extra&&r.p.category_id===c.id&&(r.p.name+' '+c.name).includes(search.trim()));
        return models.length>0 && <section key={c.id}><h2>{c.name}<small>{fa(models.length)} مدل</small></h2>{models.map(product)}</section>
      })}
      {rows.filter(r=>r.p.extra).map(product)}
      <button type="button" className="sales-extra" onClick={()=>{setExtras([...extras,{extra:true,id:requestId()}]);dirty.current=true}}><PackagePlus/>محصول متفرقه</button>
      <section className="sales-panel"><b><PenLine size={18}/>متن حکاکی</b>
        <textarea placeholder="متن دلخواه مشتری را بنویسید یا عکس بگیرید" value={engraving} maxLength={3000} onChange={e=>setEngraving(e.target.value)}/>
        <div className="sales-row sales-files">
          <label><Camera size={19}/>دوربین<input type="file" accept="image/*" capture="environment" disabled={processing} onChange={e=>addPhotos(e.target)}/></label>
          <label><ImagePlus size={19}/>گالری<input type="file" multiple accept="image/*" disabled={processing} onChange={e=>addPhotos(e.target)}/></label>
        </div>
        <small>{processing?'آماده‌سازی تصویر…':'حداکثر ۶ تصویر'}</small>
        <div className="sales-photos">{photos.map(photo=><button type="button" aria-label="حذف عکس" key={photo.url} onClick={()=>{setPhotos(photos.filter(p=>p!==photo));URL.revokeObjectURL(photo.url);urls.current.delete(photo.url)}}><img src={photo.url} alt="عکس حکاکی"/><Trash2 size={16}/></button>)}</div>
      </section>
      <label className="sales-panel"><b>توضیحات</b><textarea placeholder="توضیحات تکمیلی (اختیاری)" maxLength={3000} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
      {selected.length>0 && <section className="sales-panel"><b>خلاصه سفارش</b>{selected.map(({p,line,sum})=><p className="sales-row" key={p.id}><span>{line.name} · {fa(line.quantity)} {line.unit==='pack'?'بسته':'عدد'} {line.color}</span><strong>{price(sum)}</strong></p>)}</section>}
    </fieldset>
    <footer>{error && <p className="sales-alert" role="alert">{error}</p>}
      <div className="sales-row"><div><small>{fa(selected.length)} قلم کالا</small><strong>{price(total)}</strong></div>
      <button className="sales-gold" disabled={busy||processing}>{busy?'در حال ثبت…':'ثبت سفارش'}<Check size={19}/></button></div>
    </footer>
  </form>
}
