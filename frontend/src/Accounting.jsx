import {useEffect,useState,useRef} from 'react';
import {Download,Plus,RefreshCw,Wallet} from 'lucide-react';
import persian from 'react-date-object/calendars/persian';
import locale from 'react-date-object/locales/persian_fa';
import {DateObject} from 'react-multi-date-picker';
import {DatePicker,dateString,download} from './SalesAdmin';
import './accounts.css';

const fa=n=>Number(n).toLocaleString('fa-IR');
const today=()=>{
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tehran',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const get=type=>Number(parts.find(p=>p.type===type).value);
  return new DateObject({date:new Date(get('year'),get('month')-1,get('day'),12),calendar:persian,locale});
};
const localDate=iso=>new DateObject({date:new Date(iso+'T12:00:00'),calendar:persian,locale}).format('YYYY/MM/DD');
const id=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
const original=()=>({title:'',amount:'',day:today(),request_id:id()});
const byDay=(a,b)=>b.business_day.localeCompare(a.business_day);

function Day({label,value,onChange}){
  return <div className="acc-date">{label}<DatePicker calendar={persian} locale={locale} format="YYYY/MM/DD" editable={false} value={value}
    onChange={v=>v&&onChange(v)} calendarPosition="bottom-right" placeholder="تاریخ شمسی"/></div>
}
export default function Accounting({api,request,token,app=false,device,online=true,queue=[],enqueue,retry,revision=0,agentId}){
  const [start,setStart]=useState(()=>today().setDay(1));
  const [end,setEnd]=useState(today);
  const [input,setInput]=useState(original);
  const [filter,setFilter]=useState('all');
  const [version,setVersion]=useState(0);
  const [ledger,setLedger]=useState(null);
  const [saving,setSaving]=useState(false);
  const [loading,setLoading]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const lock=useRef(false);
  const scope=app?'sales':'admin';
  const base='/api/'+scope+'/accounting';
  const headers={Authorization:'Bearer '+token};
  const from=dateString(start),to=dateString(end);
  const query='?start='+from+'&end='+to;
  const valid=from<=to;
  const matches=ledger?.start===from&&ledger?.end===to;
  const [cache,setCache]=useState(()=>{
    if(!app)return null;
    try{const item=JSON.parse(localStorage.getItem('sales-ledger'));return item?.agentId===agentId?item:null}catch{return null}
  });
  const queued=queue.filter(q=>q.kind==='expense');
  const extra=queued.filter(q=>q.payload.day>=from&&q.payload.day<=to&&
    !ledger?.rows.some(r=>r.ref===q.payload.request_id)).map(q=>({
      business_day:q.payload.day,ref:q.payload.request_id,kind:'expense',amount:q.payload.amount,title:q.payload.title,pending:true,error:q.error
    }));
  const rows=[...extra,...(matches?ledger.rows:[])].sort(byDay);
  const cost=(matches?ledger.expenses:0)+extra.reduce((n,r)=>n+r.amount,0);
  const income=matches?ledger.income:0;

  useEffect(()=>{
    let live=true;
    const controller=new AbortController();
    async function refresh(){
      setError('');setNotice('');
      if(!valid){setError('تاریخ شروع باید قبل از پایان یا برابر آن باشد.');return}
      if(online){
        setLoading(true);
        try{
          const data=await request(base+query,{headers,signal:controller.signal,cache:'no-store'});
          if(!live)return;
          if(!Array.isArray(data.rows))throw Error('نسخهٔ جدید سرور را بررسی کنید.');
          setLedger(data);
          if(app){
            const item={agentId,data,at:Date.now()};
            setCache(item);
            try{localStorage.setItem('sales-ledger',JSON.stringify(item))}catch{setNotice('برای ذخیرهٔ نسخهٔ آفلاین فضای کافی وجود ندارد.')}
          }
          return;
        }catch(e){
          if(!live)return;
          if(e.status===401||e.status===403){setLedger(null);setCache(null);if(app)localStorage.removeItem('sales-ledger');setError(e.message);return}
          if(!app){setLedger(null);setError('صورت حساب دریافت نشد. دوباره تلاش کنید.');return}
        }finally{if(live)setLoading(false)}
      }
      if(cache && cache.data.start===from&&cache.data.end===to){
        setLedger(cache.data);
        setNotice('نسخهٔ ذخیره‌شده در '+new Date(cache.at).toLocaleString('fa-IR'));
      }else{
        setLedger(null);
        setNotice('برای دریافت صورت حساب این بازه به اینترنت وصل شوید. هزینه‌ها روی گوشی ثبت می‌شوند.');
      }
    }
    setLoading(false);refresh();
    return ()=>{live=false;controller.abort()};
  },[from,to,online,version,revision,token]);

  async function save(e){
    e.preventDefault();
    if(lock.current)return;
    const payload={...input,day:dateString(input.day),amount:Number(input.amount),title:input.title.trim()};
    if(!payload.title || !payload.amount || payload.amount>1e13)return setError('عنوان و مبلغ معتبر به تومان وارد کنید.');
    setSaving(true);lock.current=true;setError('');setMessage('');
    try{
      if(app)await enqueue(payload);
      else await request(base+'/expenses',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(payload)});
      setInput(original());setFilter('all');
      setMessage((app?'هزینه روی گوشی ذخیره شد و پس از تأیید سایت از صف حذف می‌شود.':'هزینه ثبت شد.')+
        (payload.day<from||payload.day>to?' تاریخ هزینه خارج از بازهٔ انتخابی است.':''));
      setVersion(v=>v+1);
    }catch(e){setError(e.message)}finally{setSaving(false);lock.current=false}
  }
  async function exportPdf(){
    setError('');
    try{
      if(device)device.report(token,from,to,true);
      else await download(api,token,'accounting/statement'+query,'statement-'+from+'-'+to+'.pdf',false,scope);
    }catch(e){setError(e.message)}
  }
  return <div className="accounts" dir="rtl">
    <div className="acc-head"><h2><Wallet/>صورت حساب</h2><button type="button" disabled={!online||loading} onClick={()=>{setVersion(v=>v+1);retry?.()}}><RefreshCw size={17}/>تازه‌سازی</button></div>
    <div className="acc-dates"><Day label="از تاریخ" value={start} onChange={setStart}/><Day label="تا تاریخ" value={end} onChange={setEnd}/>
      <button className="acc-action" disabled={!matches||!valid||loading||!online||extra.length>0} onClick={exportPdf}><Download size={18}/>دانلود صورت حساب PDF</button></div>
    {notice&&<p>{notice}</p>}
    {app&&!online&&cache&&!matches&&<button onClick={()=>{
      const toPersian=iso=>new DateObject({date:new Date(iso+'T12:00:00'),calendar:persian,locale});
      setStart(toPersian(cache.data.start));setEnd(toPersian(cache.data.end));
    }}>نمایش آخرین بازهٔ ذخیره‌شده</button>}
    {loading&&<small>در حال به‌روزرسانی…</small>}
    {matches&&valid&&<>
      <div className="acc-metrics">{[['درآمد',income],['هزینه‌ها',cost],[income>=cost?'سود':'زیان',Math.abs(income-cost)],['میانگین درآمد ماهانه',ledger.average]].map(([k,v])=>
        <div key={k} className={k==='زیان'?'loss':''}><span>{k}</span><b>{fa(v)}</b><small>تومان</small></div>)}</div>
      <small>درآمد بر اساس تاریخ تحویل فاکتورهاست. میانگین بر {fa(ledger.months)} ماه شمسی، شامل ماه‌های ناقص و بدون درآمد، محاسبه شده است.</small>
      {extra.length>0&&<p>جمع موقت شامل هزینه‌های روی گوشی است. پس از تأیید، فایل کامل را دریافت کنید.</p>}
    </>}
    <form className="acc-form" onSubmit={save}>
      <h3>ثبت هزینه</h3>
      <label>عنوان<input required maxLength={120} value={input.title} placeholder="مثلاً خرید چوب" onChange={e=>setInput({...input,title:e.target.value})}/></label>
      <label>مبلغ به تومان<input required inputMode="numeric" placeholder="۰" value={input.amount?fa(input.amount):''} onChange={e=>setInput({...input,amount:e.target.value.replace(/[۰-۹٠-٩]/g,c=>String(c.charCodeAt(0)&15)).replace(/[^0-9]/g,'').slice(0,14)})}/></label>
      <Day label="تاریخ هزینه" value={input.day} onChange={day=>setInput({...input,day})}/>
      <button className="acc-action" disabled={saving}><Plus size={18}/>ثبت هزینه</button>
    </form>
    {message&&<p role="status">{message}</p>}
    {error&&<p className="loss" role="alert">{error}</p>}
    {queued.length>0&&<div className="acc-queue"><b>هزینه‌های روی گوشی</b>{queued.map(q=><p key={q.payload.request_id}>{localDate(q.payload.day)} · {q.payload.title} · {fa(q.payload.amount)} تومان · {q.error||'در انتظار تأیید'}</p>)}</div>}
    <div className="acc-tabs">{[['all','همه'],['income','درآمدها'],['expense','هزینه‌ها']].map(([value,label])=><button key={value} aria-pressed={filter===value} onClick={()=>setFilter(value)}>{label}</button>)}</div>
    {rows.some(r=>r.estimated===1)&&<small>«تقریبی» یعنی تاریخ تحویل موجود نبود و تاریخ ثبت سفارش استفاده شد.</small>}
    {rows.filter(r=>filter==='all'||r.kind===filter).map(r=><div className="acc-line" key={r.kind+r.ref}>
      <div><b>{r.title}</b><small>{localDate(r.business_day)} {r.estimated===1?'· تقریبی':''} {r.kind==='income'&&<bdi>{r.ref}</bdi>}</small></div>
      <div><strong>{fa(r.amount)} تومان</strong><small>{r.kind==='income'?'درآمد':'هزینه'} {r.pending?'· روی گوشی':''}</small></div>
    </div>)}
    {matches&&!rows.some(r=>filter==='all'||r.kind===filter)&&<p>در این بازه موردی ثبت نشده است.</p>}
  </div>
}
