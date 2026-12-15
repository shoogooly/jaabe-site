import { useState, useEffect, useRef } from 'react';
import { ArrowRight, ArrowLeft, Camera, Check, ChevronLeft, ChevronDown, History, ImagePlus,
  LogOut, Minus, Plus, Search, ShoppingBag, Trash2, UserRound, PackagePlus, RefreshCw, PenLine } from 'lucide-react';
import './sales.css';

const fa = n => Number(n).toLocaleString('fa-IR');
const price = n => fa(n)+' تومان';
const asDigits = v => v.replace(/[۰-۹٠-٩]/g, c => String(c.charCodeAt(0) & 15)).replace(/[^0-9]/g,'');
const requestId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2,'0')).join('');
const storage = 'haknegar-sales-access';
const brand = <div className="sales-brand"><img src="/hakkar-logo.png" alt=""/><div><b>حک نگار</b><small>همراه فروش</small></div></div>;
const networkError = e => e instanceof TypeError ? 'ارتباط با سایت برقرار نشد. اینترنت را بررسی کنید و دوباره تلاش کنید.' : e.message;

async function resize(file) {
  const img = new Image();
  img.src = URL.createObjectURL(file);
  try {
    await img.decode();
    const scale = Math.min(1, 1800 / Math.max(img.naturalWidth,img.naturalHeight));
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

export default function Sales({request, asset, date, statuses}) {
  const [page,setPage] = useState('home');
  const [target,setTarget] = useState('');
  const [code,setCode] = useState(localStorage.getItem(storage)||'');
  const [agent,setAgent] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [receipt,setReceipt] = useState(null);
  const [catalog,setCatalog] = useState([]);
  const [history,setHistory] = useState([]);
  const dirty = useRef(false);

  function back(){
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

  async function open(next, key=code) {
    if (!key.trim()) { setTarget(next); return; }
    setBusy(true); setError('');
    const headers={Authorization:'Bearer '+key.trim()};
    try {
      const me=await request('/api/sales/me',{headers});
      if(!me.name) throw Error('نسخه فروش روی سایت فعال نیست');
      setAgent(me.name); setCode(key.trim()); localStorage.setItem(storage,key.trim());
      if(next==='new'){
        const data=await request('/api/catalog',{cache:'no-store'});
        if(!Array.isArray(data))throw Error('فهرست محصولات دریافت نشد');
        setCatalog(data);
      }
      else setHistory(await request('/api/sales/orders',{headers,cache:'no-store'}));
      setTarget(''); setPage(next);
    } catch(e) {
      if(e.status===401) {setTarget(next); setHistory([]); localStorage.removeItem(storage); setCode(''); setAgent('')}
      setError(networkError(e));
    } finally {setBusy(false)}
  }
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
        {busy && <small>در حال اتصال به حک نگار…</small>}
        {!target && alert}
        {code && !busy && <button className="sales-link" onClick={()=>{if(confirm('کد ورود از این گوشی پاک شود؟')){localStorage.removeItem(storage);setHistory([]);setAgent('');setCode('')}}}><LogOut size={15}/>خروج از حساب</button>}
      </div>
    </main> : <>
      <header className="sales-top"><button aria-label="بازگشت" onClick={back}><ArrowRight/></button>
        <strong>{page==='new'?'ثبت سفارش جدید':'سفارش‌های قبلی'}</strong>
        <button disabled={busy} aria-label="به‌روزرسانی" onClick={()=>open(page)}><RefreshCw size={19} className={busy?'sales-spin':''}/></button>
      </header>
      <main className="sales-content">
        {!target && alert}
        {page==='new' ? <OrderForm {...{catalog,asset,dirty,busy,setBusy}} submit={async body=>{
          try {
            const result=await request('/api/sales/orders',{method:'POST',headers:{Authorization:'Bearer '+code},body});
            if(!result.order_number) throw Error('پاسخ ثبت سفارش دریافت نشد');
            dirty.current=false;
            setReceipt(result); setError(''); setPage('history');
            await open('history');
          } catch(e) {if(e.status===401){setTarget('new');setCode('');localStorage.removeItem(storage)} throw e}
        }}/> : <>
          {receipt && <div className="sales-receipt"><Check/>سفارش با موفقیت ثبت شد <b dir="ltr">{receipt.order_number}</b></div>}
          {!history.length && !busy && !error && <p>هنوز سفارشی ثبت نکرده‌اید.</p>}
          {history.map(o=><details className="sales-panel sales-record" key={o.id}><summary><div><b>{o.shop_name}</b><small>{date(o.created_at)}</small></div><div><em>{statuses[o.status]}</em><b>{price(o.total_price)}</b></div><ChevronDown size={16}/></summary>
            <small dir="ltr">{o.order_number}</small>
            {o.items.map(i=><p key={i.id}>{i.product_name} {i.color} · {i.pieces ? fa(i.pieces)+' عدد' : fa(i.packs)+' بسته '+fa(i.units_per_pack)+' عددی'} · {price(i.line_total)}</p>)}
            {o.engraving && <p>حکاکی‌ ـ {o.engraving}</p>}{o.photo_count>0 && <p>{fa(o.photo_count)} عکس حکاکی</p>}{o.notes && <p>{o.notes}</p>}
          </details>)}
        </>}
      </main>
    </>}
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
    const body=new FormData();
    body.append('payload',JSON.stringify({request_id:id,customer,items:selected.map(r=>r.line),engraving,notes}));
    photos.forEach(photo=>body.append('photos',photo.blob,'engraving.jpg'));
    setBusy(true);setError('');
    try {await submit(body)} catch(e){setError(networkError(e))} finally{setBusy(false)}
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
        <img loading="lazy" src={asset(p.images[0])||'/jewelry-box.png'} alt=""/>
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
