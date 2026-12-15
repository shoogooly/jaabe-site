import { useState,useEffect } from 'react';
import { Download,Printer,Smartphone,FileText,KeyRound,Copy } from 'lucide-react';
import DatePickerPackage from 'react-multi-date-picker';
import persian from 'react-date-object/calendars/persian';
import locale from 'react-date-object/locales/persian_fa';
import './sales-admin.css';

const DatePicker=DatePickerPackage?.default || DatePickerPackage;
function dateString(date){
  const day=date.toDate();
  return [day.getFullYear(),day.getMonth()+1,day.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
}

async function download(api,token,path,filename,print=false){
  const win=print ? window.open('','_blank') : null;
  try{
    const response=await fetch(api+'/api/admin/'+path,{headers:{Authorization:'Bearer '+token}});
    if(!response.ok){
      const error=await response.json().catch(()=>({}));
      throw Error(typeof error.detail==='string'?error.detail:'دانلود انجام نشد');
    }
    const blob=await response.blob();
    if(blob.type.startsWith('text/html')) throw Error('نسخهٔ سرور را به‌روز کنید');
    const url=URL.createObjectURL(blob);
    if(win){
      win.opener=null;
      win.location.replace(url);
    }else{
      const link=document.createElement('a');
      link.href=url;link.download=filename;
      document.body.appendChild(link);link.click();link.remove();
    }
    setTimeout(()=>URL.revokeObjectURL(url),120000);
  }catch(e){win?.close();throw e}
}

export function OrderFiles({order,token,api}){
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function get(photo,print=false){
    setError('');setBusy(true);
    const path='orders/'+order.id+'/';
    try{
      if(photo!==null) await download(api,token,path+'engraving/'+photo,order.order_number+'-'+(photo+1)+'.jpg');
      else await download(api,token,path+'invoice.pdf',order.order_number+'.pdf',print);
    } catch(e){setError(e.message)} finally{setBusy(false)}
  }
  return <section className="sales-docs">
    <div className="sales-actions"><button disabled={busy} className="primary" onClick={()=>get(null)}><Download size={17}/>دانلود فاکتور PDF</button>
    <button disabled={busy} className="text-button" onClick={()=>get(null,true)}><Printer size={18}/>نمایش و چاپ فاکتور</button></div>
    {order.agent && <><p>بازاریاب‌ ـ {order.agent}</p><p>مشتری‌ ـ {order.shop_name}</p></>}
    {order.engraving && <p className="detail-notes"><b>متن حکاکی</b><br/>{order.engraving}</p>}
    <div className="sales-actions">{Array.from({length:order.photo_count||0},(_,i)=><button className="text-button" disabled={busy} key={i} onClick={()=>get(i)}><Download size={15}/>عکس حکاکی {(i+1).toLocaleString('fa-IR')}</button>)}</div>
    {error && <div role="alert" className="error">{error}</div>}
  </section>
}

export function SalesAdmin({api,request,token,owner}){
  const [start,setStart]=useState(null);
  const [end,setEnd]=useState(null);
  const [agents,setAgents]=useState([]);
  const [name,setName]=useState('');
  const [code,setCode]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
  const load=()=>request('/api/admin/agents',{headers}).then(setAgents);
  useEffect(()=>{if(owner)load().catch(e=>setError(e.message))},[owner,token]);
  async function run(action){
    setError('');setMessage('');setBusy(true);
    try {await action()}catch(e){setError(e.message)}finally{setBusy(false)}
  }
  function report(){
    if(!start||!end||dateString(start)>dateString(end))throw Error('تاریخ شروع و پایان را به ترتیب وارد کنید');
    const query='start='+dateString(start)+'&end='+dateString(end);
    return download(api,token,'report.pdf?'+query,'orders-'+dateString(start)+'-'+dateString(end)+'.pdf');
  }
  async function add(){
    const result=await request('/api/admin/agents',{method:'POST',headers,body:JSON.stringify({name})});
    setCode(result.code);setName('');await load();
  }
  async function revoke(agent){
    if(!confirm('دسترسی '+agent.name+' لغو شود؟ سفارش‌های قبلی محفوظ می‌مانند.'))return;
    await request('/api/admin/agents/'+agent.id,{method:'DELETE',headers});
    setCode('');await load();
  }
  return <>
    <div className="admin-title"><h2>اپ بازاریاب و گزارش‌ها</h2></div>
    <div className="sales-tools">
      <section><h3><FileText/>دانلود سفارش‌ها</h3>
        <p>تمام سفارش‌های سایت و بازاریاب از ابتدای روز شروع تا پایان روز آخر به وقت ایران</p>
        <div className="sales-actions">{[[start,setStart,'تاریخ شروع'],[end,setEnd,'تاریخ پایان']].map(([value,onChange,label])=>
          <label key={label}>{label}<DatePicker {...{value,onChange,calendar:persian,locale}} editable={false} format="YYYY/MM/DD" calendarPosition="bottom-right" inputClass="persian-date-input" placeholder="انتخاب تاریخ شمسی"/></label>)}</div>
        <button className="primary" disabled={busy||!start||!end} onClick={()=>run(report)}><Download size={18}/>دانلود جدول PDF</button>
      </section>
      <section><h3><Smartphone/>همراه فروش حک نگار</h3>
        <p>نسخهٔ آنلاین برای اندروید ۸ به بالا. برای ورود، کد اختصاصی را از مدیر اصلی بگیرید.</p>
        <button className="primary" disabled={busy} onClick={()=>run(()=>download(api,token,'sales.apk','haknegar-sales.apk'))}><Download size={18}/>دانلود برنامه اندروید</button>
      </section>
      {owner && <section><h3><KeyRound/>دسترسی بازاریاب‌ها</h3>
        <p>برای هر بازاریاب یک کد بسازید. با این کد فقط ثبت سفارش و مشاهدهٔ سفارش‌های همان بازاریاب ممکن است.</p>
        <form className="sales-actions" onSubmit={e=>{e.preventDefault();run(add)}}><input placeholder="نام بازاریاب" maxLength={80} required value={name} onChange={e=>setName(e.target.value)}/><button className="primary" disabled={busy||!name.trim()}>ساخت کد</button></form>
        {code && <div className="sales-secret"><p>کد فقط همین بار نمایش داده می‌شود. آن را خصوصی برای بازاریاب بفرستید.</p>
          <code dir="ltr">{code}</code> <button className="text-button" onClick={()=>run(async()=>{await navigator.clipboard.writeText(code);setMessage('کد کپی شد')})}><Copy size={15}/>کپی کد</button> {message}</div>}
        {agents.map(a=><div key={a.id} className="sales-agent"><b>{a.name}</b><button className="text-button" disabled={busy} onClick={()=>run(()=>revoke(a))}>لغو دسترسی</button></div>)}
      </section>}
    </div>
    {busy && <p>در حال انجام…</p>}{error && <p role="alert" className="error">{error}</p>}
  </>
}
