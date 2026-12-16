import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {X,Trash2,Check,Plus} from 'lucide-react';
import {DatePicker} from './SalesAdmin';
import persian from 'react-date-object/calendars/persian';
import locale from 'react-date-object/locales/persian_fa';
import './invoice.css';

const english=value=>value.replace(/[۰-۹٠-٩]/g,c=>String(c.charCodeAt(0)&15));
const money=value=>value.toLocaleString('fa-IR')+' تومان';
const amount=line=>line.quantity*line.unit_price*(line.unit==='piece'?1:line.units_per_pack);
const fields=['invoice_number','shop_name','mobile','city','shop_phone','instagram','address','notes','engraving','status','estimated_ready_date','revision'];
const initial=o=>({...Object.fromEntries(fields.map(k=>[k,o[k]||''])),items:o.items.map(i=>({
  product_id:i.product_id||null,name:i.product_name,color:i.color||'',quantity:i.pieces||i.packs,
  unit:i.pieces?'piece':'pack',unit_price:i.unit_price,units_per_pack:i.units_per_pack
}))});

export default function InvoiceEditor({order,products,statuses,request,token,scope,onClose,onSaved,queueEdit}){
  const [form,setForm]=useState(()=>initial(order));
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [choice,setChoice]=useState('');
  const dialog=useRef(null);
  const dirty=useRef(false);
  const total=form.items.reduce((n,i)=>n+amount(i),0);
  const sale=order.payment_method==='sales';
  const set=(k,v)=>{dirty.current=true;setError('');setForm(old=>({...old,[k]:v}))};
  const change=(idx,key,value)=>set('items',form.items.map((i,n)=>n===idx?{...i,[key]:value}:i));
  function close(){
    if(!busy&&(!dirty.current||confirm('تغییرات ذخیره نشده‌اند. از ویرایش خارج می‌شوید؟')))onClose();
  }
  useEffect(()=>{
    const overflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    dialog.current.focus();
    return ()=>{document.body.style.overflow=overflow};
  },[]);
  useEffect(()=>{
    const escape=e=>{if(e.key==='Escape'){e.stopPropagation();close()}};
    window.addEventListener('keydown',escape,true);
    return ()=>window.removeEventListener('keydown',escape,true);
  });
  function add(){
    const p=products.find(p=>String(p.id)===choice);
    set('items',[...form.items,{product_id:p?.id||null,name:p?.name||'',color:'',quantity:1,
      unit:p?'pack':'piece',unit_price:p?.unit_price??'',units_per_pack:p?.units_per_pack||1}]);
    setChoice('');
  }
  function field(key,label,maxLength,required=false){
    return <label>{label}<input required={required} maxLength={maxLength} value={form[key]}
      inputMode={key==='mobile'?'tel':undefined} dir={['invoice_number','mobile','shop_phone'].includes(key)?'ltr':'auto'}
      onChange={e=>set(key,['mobile','invoice_number'].includes(key)?english(e.target.value):e.target.value)}/></label>
  }
  async function save(e){
    e.preventDefault();
    if(busy)return;
    if(!form.items.length)return setError('حداقل یک کالا اضافه کنید.');
    if(!Number.isSafeInteger(total))return setError('مبلغ فاکتور معتبر نیست.');
    if(form.items.some(i=>!i.name.trim()||i.quantity<1||i.units_per_pack<1||i.unit_price===''))return setError('نام، تعداد و قیمت کالاها را کامل کنید.');
    if(queueEdit){
      setBusy(true);setError('');
      try{await queueEdit(form)}catch(e){setError(e.message)}finally{setBusy(false)}
      return;
    }
    if(!navigator.onLine)return setError('برای ذخیرهٔ ویرایش به اینترنت وصل شوید و دوباره تلاش کنید.');
    setBusy(true);setError('');
    try{
      const data=await request('/api/'+scope+'/orders/'+order.id+'/invoice',{
        method:'PUT',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(form)
      });
      if(!data.ok)throw Error('ذخیرهٔ فاکتور تأیید نشد.');
      onSaved();
    }catch(e){setError(e.status===422?'نام، تعداد، قیمت و اندازهٔ بسته را بررسی کنید.':e.status?e.message:'اتصال قطع شد. پیش از تلاش دوباره، وضعیت سفارش را بررسی کنید.')}
    finally{setBusy(false)}
  }
  return createPortal(<div className="inv-shade" dir="rtl">
    <form className="inv-sheet" ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label="ویرایش فاکتور" onSubmit={save}>
      <header><div><strong>ویرایش فاکتور</strong><small>کد پیگیری <bdi>{order.order_number}</bdi></small></div>
        <button type="button" aria-label="بستن" disabled={busy} onClick={close}><X size={21}/></button></header>
      <fieldset disabled={busy}>
        <section>
          <label>وضعیت سفارش<select value={form.status} onChange={e=>set('status',e.target.value)}>
            {Object.entries(statuses).map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label>
          {field('invoice_number','شماره فاکتور',48,true)}
          <label className="inv-wide">تاریخ تقریبی آماده‌شدن
            <DatePicker calendar={persian} locale={locale} format="YYYY/MM/DD" editable={false}
              value={form.estimated_ready_date.includes('-')?new Date(form.estimated_ready_date+'T00:00:00'):form.estimated_ready_date}
              placeholder="انتخاب تاریخ شمسی" onChange={d=>set('estimated_ready_date',d?.format('YYYY/MM/DD')||'')}/>
          </label>
          {form.estimated_ready_date&&<button type="button" onClick={()=>set('estimated_ready_date','')}>پاک کردن تاریخ</button>}
        </section>
        <h3>مشخصات مشتری</h3>
        <section>
          {field('shop_name','نام مشتری یا فروشگاه',120,sale)}
          {field('mobile','موبایل هماهنگی',11,!sale)}
          {field('city','شهر',80,!sale)}
          {field('shop_phone','شماره‌های حکاکی',200)}
          {field('instagram','اینستاگرام',3000)}
          {field('address','نشانی',500)}
        </section>
        <h3>اقلام فاکتور</h3>
        {form.items.map((i,n)=><section className="inv-line" key={n}>
          <div className="inv-wide"><b>{products.find(p=>p.id===i.product_id)?.name||(i.product_id?'محصول فروشگاه':'متفرقه')}</b>
            <button type="button" aria-label="حذف کالا" onClick={()=>set('items',form.items.filter((_,idx)=>idx!==n))}><Trash2 size={17}/>حذف</button></div>
          <label>نام کالا در فاکتور<input required maxLength={120} value={i.name} onChange={e=>change(n,'name',e.target.value)}/></label>
          <label>رنگ<input maxLength={80} value={i.color} onChange={e=>change(n,'color',e.target.value)}/></label>
          {['quantity','unit','units_per_pack','unit_price'].map((k,j)=><label key={k}>
            {['تعداد','واحد','تعداد در بسته','قیمت هر عدد (تومان)'][j]}
            {k==='unit'?<select value={i.unit} onChange={e=>change(n,k,e.target.value)}><option value="piece">عدد</option><option value="pack">بسته</option></select>:
              <input required inputMode="numeric" dir="ltr" maxLength={j===3?11:6} value={i[k]}
                onChange={e=>{const v=english(e.target.value).replace(/[^0-9]/g,'');change(n,k,v===''?'':Number(v))}}/>}
          </label>)}
          <div className="inv-wide"><span>{(i.quantity*(i.unit==='piece'?1:i.units_per_pack)).toLocaleString('fa-IR')} عدد</span><b>{money(amount(i))}</b></div>
        </section>)}
        <div className="inv-add"><select aria-label="افزودن محصول" value={choice} onChange={e=>setChoice(e.target.value)}>
          <option value="">محصول متفرقه</option>{products.filter(p=>p.active!==false&&p.active!==0).map(p=><option value={p.id} key={p.id}>{p.name}</option>)}</select>
          <button type="button" onClick={add}><Plus size={18}/>افزودن</button></div>
        {sale&&<label>متن حکاکی<textarea value={form.engraving} maxLength={3000} onChange={e=>set('engraving',e.target.value)}/></label>}
        <label>{sale?'توضیحات':'حکاکی و توضیحات'}<textarea value={form.notes} maxLength={20000} onChange={e=>set('notes',e.target.value)}/></label>
      </fieldset>
      <footer>
        {error&&<p role="alert">{error}</p>}
        {['online','deposit'].includes(order.payment_method)&&total!==order.total_price&&<p>تغییر جمع فاکتور مبلغ تراکنش درگاه را تغییر نمی‌دهد. اختلاف را جداگانه تسویه کنید.</p>}
        <div><div><small>مبلغ کل</small><strong>{money(total)}</strong></div>
          <button disabled={busy} type="submit"><Check size={18}/>{busy?'در حال ذخیره…':'ذخیره تغییرات'}</button></div>
      </footer>
    </form>
  </div>,document.body)
}
