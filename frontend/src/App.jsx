import InvoiceEditor from './InvoiceEditor';
import {lazy, Suspense} from 'react';
import {OrderFiles,SalesAdmin} from './SalesAdmin';
import Accounting from './Accounting';
const Sales = lazy(()=>import('./Sales'));
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import DatePickerPackage from 'react-multi-date-picker';
import persian from 'react-date-object/calendars/persian';
import persian_fa from 'react-date-object/locales/persian_fa';
import 'react-multi-date-picker/styles/layouts/mobile.css';
import { ArrowLeft, ArrowRight, Bot, Box, Check, ChevronLeft, ChevronRight, ClipboardCheck, CreditCard, Download, Gem, Gift, ImagePlus, LogOut, MapPin, Minus, PackageOpen, Paintbrush, Plus, ShieldCheck, ShoppingBag, Trash2, Truck, Upload, UserCog, X } from 'lucide-react';

const DatePicker = DatePickerPackage?.default || DatePickerPackage;

const API = import.meta.env.DEV ? (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000') : '';
const money = value => new Intl.NumberFormat('fa-IR').format(value) + ' تومان';
const digits = value => new Intl.NumberFormat('fa-IR').format(value);
const asset = url => url?.startsWith('/uploads') ? API + url : url;
const defaultSettings={production_name:'حک نگار',manager_name:'آقای رضازاده',phone:'09399506609',address:'بهبهان، سه‌راهی گود چَهَک، کوچه درویش‌ها، تولیدی حک نگار',about:'تولیدی حک نگار، تولیدکننده جعبه‌های جواهرات و ارائه‌دهنده خدمات حکاکی اختصاصی برای طلافروشی‌هاست.',services:'تولید مستقیم و فروش عمده\nحکاکی نام و نشان فروشگاه\nتنوع جعبه‌های انگشتر، مدال و گوشواره\nهماهنگی سفارش پیش از تولید و ارسال',working_hours:'شنبه تا پنج‌شنبه، ۹ تا ۱۹',sales_type:'فروش عمده، ویژه طلافروشی‌ها',footer_note:'قیمت و موجودی محصولات از طریق مدیریت مجموعه به‌روز می‌شود.'};const statusLabels = {new:'جدید',confirmed:'تأیید شده',production:'در حال تولید',shipped:'ارسال شده',delivered:'تحویل شده (انجام شده)',cancelled:'لغو شده'};
const paymentLabels = {sales:'بازاریاب',online:'پرداخت آنلاین',cod:'پرداخت پس از تحویل',deposit:'بیعانه ۱۰ درصد'};
const paymentStatusLabels = {pending:'در انتظار پرداخت',cod:'پرداخت پس از تحویل',deposit_pending:'در انتظار پرداخت بیعانه',deposit_paid:'بیعانه پرداخت شده',paid:'پرداخت شده',failed:'در انتظار پرداخت'};
const persianDateTime = value => value ? new Intl.DateTimeFormat('fa-IR-u-ca-persian',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Tehran'}).format(new Date(value)) : '—';
const persianDate = value => !value ? 'هنوز تعیین نشده' : value.includes('/') ? value : new Intl.DateTimeFormat('fa-IR-u-ca-persian',{dateStyle:'long',timeZone:'Asia/Tehran'}).format(new Date(value+'T00:00:00'));

async function request(path, options = {}) {
  const response = await fetch(API + path, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) { const error = new Error(body.detail || 'خطایی رخ داد'); error.status = response.status; throw error; }
  return body;
}

function Logo() {
  return <a className="brand" href="/" aria-label="بازگشت به صفحه اصلی حک نگار"><div className="brand-mark"><img src="/hakkar-logo.png?v=2" alt="لوگوی تولیدی حک نگار" /></div><div><h1>تولیدی جعبه جواهرات حک نگار</h1><p>فروش عمده ویژه طلافروشی‌ها</p></div></a>;
}

function Gallery({ images = [], name = 'جعبه جواهرات' }) {
  const [index, setIndex] = useState(0);
  const [expanded, setExpanded] = useState(null);
  const rail = useRef(null);
  const railDrag = useRef(null);
  const ignoreImageClick = useRef(false);
  const lightboxDrag = useRef(null);
  const list = images.length ? images : ['/jewelry-box.png'];
  const imageKey = images.join('|');
  useEffect(() => { setIndex(0); setExpanded(null); if (rail.current) rail.current.scrollLeft = 0; }, [imageKey]);
  useEffect(() => {
    if (expanded === null) return;
    const previousOverflow = document.body.style.overflow;
    const onKeyDown = event => {
      if (event.key === 'Escape') setExpanded(null);
      if (event.key === 'ArrowRight') setExpanded(current => (current - 1 + list.length) % list.length);
      if (event.key === 'ArrowLeft') setExpanded(current => (current + 1) % list.length);
    };
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [expanded, list.length]);
  const move = next => {
    const el = rail.current;
    if (!el) return;
    el.scrollTo({left: ((next + list.length) % list.length) * el.clientWidth,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
  };
  const startRailDrag = event => {
    if (event.pointerType !== 'mouse' || event.button !== 0 || list.length < 2) return;
    const targetIndex = Number(event.target.dataset.galleryIndex);
    railDrag.current = {pointerId:event.pointerId, x:event.clientX, left:event.currentTarget.scrollLeft, moved:false, targetIndex:Number.isInteger(targetIndex) ? targetIndex : null};
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.classList.add('is-dragging');
  };
  const dragRail = event => {
    const drag = railDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const distance = event.clientX - drag.x;
    if (Math.abs(distance) > 5) drag.moved = true;
    event.currentTarget.scrollLeft = drag.left - distance;
  };
  const endRailDrag = event => {
    const drag = railDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    ignoreImageClick.current = drag.moved;
    railDrag.current = null;
    event.currentTarget.classList.remove('is-dragging');
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (drag.moved) {
      const nearest = Math.round(event.currentTarget.scrollLeft / event.currentTarget.clientWidth);
      requestAnimationFrame(() => move(nearest));
    } else if (drag.targetIndex !== null) setExpanded(drag.targetIndex);
    setTimeout(() => { ignoreImageClick.current = false; }, 0);
  };
  const startLightboxDrag = event => {
    if (event.pointerType === 'mouse' || event.button !== 0 || list.length < 2) return;
    lightboxDrag.current = {pointerId:event.pointerId, x:event.clientX, direction:0, settling:false};
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.classList.add('is-dragging');
  };
  const dragLightbox = event => {
    const drag = lightboxDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const distance = Math.max(-110, Math.min(110, event.clientX - drag.x));
    event.currentTarget.style.setProperty('--drag-x', `${distance}px`);
  };
  const endLightboxDrag = event => {
    const drag = lightboxDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const distance = event.clientX - drag.x;
    event.currentTarget.classList.remove('is-dragging');
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    drag.direction = distance < -45 ? 1 : distance > 45 ? -1 : 0;
    drag.settling = true;
    event.currentTarget.classList.add('is-settling');
    event.currentTarget.style.setProperty('--drag-x', `${drag.direction ? -drag.direction * event.currentTarget.clientWidth : 0}px`);
  };
  const finishLightboxMotion = event => {
    if (event.propertyName !== 'transform') return;
    const drag = lightboxDrag.current;
    if (!drag?.settling) return;
    const square = event.currentTarget.parentElement;
    lightboxDrag.current = null;
    if (drag.direction) flushSync(() => setExpanded(current => (current + drag.direction + list.length) % list.length));
    square.classList.remove('is-dragging', 'is-settling');
    square.style.removeProperty('--drag-x');
  };
  const lightbox = expanded !== null && <div className="product-lightbox-backdrop" role="dialog" aria-modal="true" aria-label={`نمایش بزرگ تصاویر ${name}`} onMouseDown={event => { if (event.target === event.currentTarget) setExpanded(null); }}>
    <div className="product-lightbox">
      <button type="button" autoFocus className="lightbox-close" aria-label="بستن تصویر" onClick={() => setExpanded(null)}><X/></button>
      <div className="lightbox-square" onPointerDown={startLightboxDrag} onPointerMove={dragLightbox} onPointerUp={endLightboxDrag} onPointerCancel={endLightboxDrag}><div className="lightbox-track" onTransitionEnd={finishLightboxMotion}>{[-1,0,1].map(offset => { const imageIndex=(expanded+offset+list.length)%list.length; return <img key={`${expanded}-${offset}`} src={asset(list[imageIndex])} alt={offset===0?`${name}؛ تصویر بزرگ ${digits(expanded + 1)}`:''} aria-hidden={offset!==0}/>; })}</div></div>
      {list.length > 1 && <><button type="button" className="lightbox-arrow right" aria-label="تصویر قبلی" onClick={() => setExpanded(current => (current - 1 + list.length) % list.length)}><ChevronRight/></button><button type="button" className="lightbox-arrow left" aria-label="تصویر بعدی" onClick={() => setExpanded(current => (current + 1) % list.length)}><ChevronLeft/></button></>}
      <div className="lightbox-caption"><b>{name}</b><span>{digits(expanded + 1)} از {digits(list.length)}</span></div>
    </div>
  </div>;
  return <div className="gallery" role="region" aria-label={`تصاویر ${name}`}>
    <div className="gallery-rail" ref={rail} dir="ltr" tabIndex={list.length > 1 ? 0 : -1}
      onPointerDown={startRailDrag} onPointerMove={dragRail} onPointerUp={endRailDrag} onPointerCancel={endRailDrag}
      onKeyDown={event => { if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); move(index + (event.key === 'ArrowRight' ? 1 : -1)); } }}
      onScroll={event => { const el = event.currentTarget; setIndex(Math.round(el.scrollLeft / el.clientWidth)); }}>
      {list.map((url, i) => <img key={url + i} data-gallery-index={i} src={asset(url)} alt={`${name}؛ تصویر ${digits(i + 1)}`} loading="lazy" decoding="async" draggable="false" role="button" tabIndex="0" aria-label={`بزرگ‌نمایی تصویر ${digits(i + 1)} از ${name}`} onClick={() => { if (!ignoreImageClick.current) setExpanded(i); }} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setExpanded(i); } }}/>)}
    </div>
    {list.length > 1 && <>
      <button type="button" aria-label={`تصویر قبلی ${name}`} className="gallery-arrow right" onClick={() => move(index - 1)}><ChevronRight/></button>
      <button type="button" aria-label={`تصویر بعدی ${name}`} className="gallery-arrow left" onClick={() => move(index + 1)}><ChevronLeft/></button>
      <span className="image-count" aria-live="polite">{digits(index + 1)} / {digits(list.length)}</span>
    </>}
    {lightbox && createPortal(lightbox, document.body)}
  </div>;
}

function Reveal({children, className = ''}) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.classList.add('reveal-pending');
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { el.classList.remove('reveal-pending'); observer.disconnect(); }
    }, {threshold: 0.08});
    observer.observe(el);
    return () => { observer.disconnect(); el.classList.remove('reveal-pending'); };
  }, []);
  return <div ref={ref} className={`soft-reveal ${className}`}>{children}</div>;
}

function Quantity({ value, max, onChange }) {
  return <div className="quantity">
    <button aria-label="افزایش یک بسته" disabled={value >= max} onClick={() => onChange(value + 1)}><Plus size={18}/></button>
    <strong>{digits(value)}</strong>
    <button aria-label="کاهش یک بسته" disabled={!value} onClick={() => onChange(Math.max(0, value - 1))}><Minus size={18}/></button>
  </div>;
}

function ProductCard({ product, quantity, onQuantity }) {
  return <article className={`product-card${quantity ? ' in-cart' : ''}`}>
    <Gallery images={product.images} name={product.name}/>
    <div className="product-info">
      <div className={`stock-badge${product.stock_packs ? '' : ' unavailable'}`}>{product.stock_packs ? 'موجود' : 'ناموجود'}</div>
      <h3>{product.name}</h3>
      <p>سایز {product.dimensions}</p>
      {product.description && <details className="product-description"><summary>توضیحات محصول</summary><p>{product.description}</p></details>}
      <p>قیمت هر عدد: <b>{money(product.unit_price)}</b></p>
      <p>تعداد هر بسته: {digits(product.units_per_pack)} عدد</p>
      <div className="pack-price"><span>قیمت هر بسته</span><b>{money(product.pack_price)}</b></div>
      <div className="quantity-row"><span>تعداد بسته</span><Quantity value={quantity || 0} max={product.stock_packs} onChange={onQuantity}/></div>
    </div>
  </article>;
}

function Footer({settings=defaultSettings}) {
  const services=(settings.services||'').split('\n').filter(Boolean);
  return <footer className="site-footer"><div className="footer-grid"><div className="footer-about"><Logo/><p>{settings.about}</p></div><div><h3>درباره ما و خدمات</h3><ul>{services.map((service,i)=><li key={i}>{service}</li>)}</ul></div><div><h3>تماس با ما</h3><ul><li><b>{settings.manager_name}</b></li><li><b>تلفن:</b> <a href={`tel:${settings.phone}`} dir="ltr">{settings.phone}</a></li><li><b>ساعات پاسخ‌گویی:</b> {settings.working_hours}</li><li><b>نوع فروش:</b> {settings.sales_type}</li></ul></div><div><h3>قوانین و مقررات</h3><ul><li><a href="/terms">مطالعه قوانین و مقررات فروش</a></li></ul></div></div><div className="footer-trust"><h3>نماد اعتماد الکترونیکی</h3><a referrerPolicy="origin" target="_blank" href="https://trustseal.enamad.ir/?id=7496896&Code=CfAAkWPTKsZO0I91P1uXx1kRPRUvr7ht" aria-label="مشاهده اعتبار نماد اعتماد الکترونیکی حک نگار"><img src="https://reg2.enamad.ir/rc/outResource/dist/img/logopng/010.png" alt="نماد اعتماد الکترونیکی بدون ستاره حک نگار"/></a></div><div className="footer-bottom"><span>© {new Date().getFullYear()} تولیدی {settings.production_name}؛ تمامی حقوق محفوظ است.</span><span>{settings.footer_note}</span></div></footer>;
}
function VisitorLabel({full=false}) {
  return <span className="visitor-label"><span>{full ? 'درخواست مراجعه ویزیتور' : 'درخواست ویزیتور'}</span><small className="visitor-city">(ویژه بهبهان)</small></span>;
}
function LogoHeader(){
  return <header className="home-logo-header"><Logo/></header>;
}

function PaymentNotice(){
  return <aside className="store-payment-notice" aria-label="شرایط پرداخت">
    <span>در <strong>بهبهان</strong> می‌توانید مبلغ سفارش را <strong>پس از تحویل</strong> بپردازید.</span>
    <span>در سایر شهرها، ثبت سفارش با <strong>۱۰٪ بیعانه</strong> امکان‌پذیر است.</span>
  </aside>;
}

function Home({catalog,settings,onOrder,onTrack,onVisitor}){
  const [paused,setPaused]=useState(false);
  const homeRef=useRef(null);
  useEffect(()=>{
    const root=homeRef.current;
    const observer=new IntersectionObserver(entries=>entries.forEach(entry=>entry.target.dataset.active=String(entry.isIntersecting)),{threshold:.05});
    root.querySelectorAll('.motion-zone').forEach(el=>observer.observe(el));
    const visibility=()=>{root.dataset.hidden=String(document.hidden)};
    visibility();document.addEventListener('visibilitychange',visibility);
    return()=>{observer.disconnect();document.removeEventListener('visibilitychange',visibility)};
  },[]);
  const tilt=event=>{
    if(paused || event.pointerType!=='mouse' || matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const el=event.currentTarget,rect=el.getBoundingClientRect();
    el.style.setProperty('--tilt-y',`${((event.clientX-rect.left)/rect.width-.5)*12}deg`);
    el.style.setProperty('--tilt-x',`${(.5-(event.clientY-rect.top)/rect.height)*9}deg`);
  };
  const resetTilt=event=>{event.currentTarget.style.setProperty('--tilt-x','0deg');event.currentTarget.style.setProperty('--tilt-y','0deg')};
  return <div ref={homeRef} data-paused={paused} className="home-page refreshed-home"><LogoHeader/><PaymentNotice/><main>
    <section className="atelier-hero motion-zone">
      <div className="atelier-copy">
        <span className="atelier-eyebrow"><span/> از کارگاه ما، برای ویترین شما</span>
        <h2>زیبایی جواهر،<br/><em>از جعبه آغاز می‌شود.</em></h2>
        <p>جعبه‌های جواهرات با نشان اختصاصی فروشگاه شما؛<br className="desktop-break"/> تولید مستقیم، انتخاب آسان و سفارش عمده.</p>
        <button className="atelier-primary" onClick={onOrder}>دیدن مدل‌ها و ثبت سفارش <ArrowLeft size={20}/></button>
        <div className="atelier-secondary"><button onClick={onTrack}><PackageOpen size={18}/>پیگیری سفارش</button><span/><button onClick={onVisitor}><MapPin size={18}/><VisitorLabel/></button></div>
        <div className="atelier-note"><Paintbrush size={16}/> نام و نشان شما، روی جعبه‌های ما</div>
      </div>
      <div className="hero-depth-scene" onPointerMove={tilt} onPointerLeave={resetTilt}><div className="hero-orbit hero-orbit-one" aria-hidden="true"/><div className="hero-orbit hero-orbit-two" aria-hidden="true"/><div className="hero-float"><div className="wood-hero-frame"><span className="wood-frame-corner" aria-hidden="true"/><div className="atelier-image"><img src="/wood-collection.webp" width="1449" height="1085" fetchPriority="high" alt="مجموعه جعبه‌های چوبی حک نگار با حکاکی اختصاصی"/><div className="atelier-image-caption"><span>جزئیات کوچک، تفاوت ماندگار</span><b>ساخته‌شده برای ارزشمندترین‌ها</b></div></div><div className="wood-signature" aria-hidden="true"><span/><small>حک نگار · ظرافت در چوب</small><span/></div></div><span className="hero-depth-badge" aria-hidden="true"><Gem size={20}/> گرمای چوب، ظرافت جواهر</span></div><button className="motion-toggle" aria-pressed={paused} onClick={()=>setPaused(value=>!value)}>{paused?'پخش حرکت‌ها':'توقف حرکت‌ها'}</button></div>
    </section>
    <div className="atelier-values"><span><Gem/>تولید مستقیم</span><span><Paintbrush/>حکاکی اختصاصی</span><span><Truck/>ارسال سفارش‌ها</span></div>
    <Reveal className="atelier-process"><div className="atelier-section-title"><div><small>ساده، از انتخاب تا آماده‌سازی</small><h2>سفارش شما در سه قدم</h2></div><Paintbrush size={30}/></div><div className="atelier-process-grid">{[['مدل دلخواه را انتخاب کنید','مدل و تعداد بسته‌های موردنیاز فروشگاهتان را مشخص کنید.'],['نشان خود را اضافه کنید','در صورت تمایل، متن حکاکی یا لوگوی فروشگاه را اضافه کنید.'],['به‌زودی در راه فروشگاه شما','سفارشتان با دقت و در کوتاه‌ترین زمان آماده می‌شود و راهی فروشگاه شما خواهد شد.']].map(([title,copy],i)=><article key={title}><span>{digits(i+1).padStart(2,'۰')}</span><h3>{title}</h3><p>{copy}</p></article>)}</div></Reveal>
    <Reveal className="atelier-visit"><div><span className="atelier-eyebrow">ویژه طلافروشی‌های بهبهان</span><h2>از نزدیک انتخاب کنید.</h2><p>برای دیدن مدل‌ها و هماهنگی سفارش، درخواست مراجعه ویزیتور <small className="visitor-city">(ویژه بهبهان)</small> ثبت کنید.</p></div><button onClick={onVisitor}><VisitorLabel/> <ArrowLeft size={19}/></button></Reveal>
  </main><Footer settings={settings}/></div>;
}

function TrackingPage({settings,onBack}){
  const [code,setCode]=useState(''); const [order,setOrder]=useState(null); const [busy,setBusy]=useState(false); const [error,setError]=useState('');
  const search=async e=>{e.preventDefault();if(!code.trim())return;setBusy(true);setError('');setOrder(null);try{setOrder(await request(`/api/orders/track/${encodeURIComponent(code.trim())}`))}catch(e){setError(e.message)}finally{setBusy(false)}};
  return <div className="standalone-page"><LogoHeader/><main className="standalone-service-page"><button className="standalone-back" onClick={onBack}><ArrowRight/>بازگشت به خانه</button><div className="tracking-modal tracking-page-card"><div className="service-page-icon"><PackageOpen/></div><div className="service-page-title"><small>اطلاع از آخرین وضعیت</small><h2>پیگیری سفارش</h2><p>کد سفارش دریافتی هنگام ثبت سفارش را وارد کنید.</p></div><form className="tracking-search" onSubmit={search}><input dir="ltr" value={code} onChange={e=>setCode(e.target.value)} placeholder="کد سفارش؛ مانند HJ-260101-1234"/><button className="primary" disabled={busy}>{busy?'در حال بررسی...':'مشاهده وضعیت'}</button></form>{error&&<div className="error">{error}</div>}{order&&<div className="tracking-result"><div className="tracking-status"><span>وضعیت سفارش</span><b>{statusLabels[order.status]||order.status}</b></div><dl><div><dt>کد سفارش</dt><dd dir="ltr">{order.order_number}</dd></div><div><dt>نام فروشگاه</dt><dd>{order.shop_name||'ثبت نشده'}</dd></div><div><dt>زمان ثبت</dt><dd>{persianDateTime(order.created_at)}</dd></div><div><dt>روش پرداخت</dt><dd>{paymentLabels[order.payment_method]}</dd></div><div><dt>وضعیت پرداخت</dt><dd>{paymentStatusLabels[order.payment_status]||order.payment_status}</dd></div>{order.payment_method==='deposit'&&<div><dt>مبلغ بیعانه</dt><dd>{money(order.payment_amount||Math.round(order.total_price*.1))}</dd></div>}<div><dt>تاریخ تقریبی آماده‌شدن</dt><dd>{persianDate(order.estimated_ready_date)}</dd></div><div><dt>مبلغ کل</dt><dd>{money(order.total_price)}</dd></div></dl><h3>اقلام سفارش</h3><div className="tracking-items">{order.items.map((item,i)=><div key={i}><span>{item.product_name} · {item.pieces?digits(item.pieces)+' عدد':digits(item.packs)+' بسته'}</span><b>{money(item.line_total)}</b></div>)}</div></div>}</div></main><Footer settings={settings}/></div>;
}

function VisitorRequestPage({settings,onBack}){
  const [data,setData]=useState({shop_name:'',mobile:'',address:'',source:'site'}); const [busy,setBusy]=useState(false); const [error,setError]=useState(''); const [result,setResult]=useState(null);
  const submit=async e=>{e.preventDefault();setBusy(true);setError('');try{setResult(await request('/api/visitor-requests',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}))}catch(e){setError(e.message)}finally{setBusy(false)}};
  return <div className="standalone-page"><LogoHeader/><main className="standalone-service-page"><button className="standalone-back" onClick={onBack}><ArrowRight/>بازگشت به خانه</button><div className="modal visitor-modal visitor-page-card">{result?<div className="visitor-success"><Check/><h3>درخواست شما ثبت شد</h3><p>ویزیتور ما در اسرع وقت میاد خدمتتون.</p><small>کد درخواست: <b dir="ltr">{result.request_number}</b></small><button className="primary" onClick={onBack}>بازگشت به خانه</button></div>:<><div className="service-page-icon"><MapPin/></div><div className="service-page-title"><small>ویژه شهر بهبهان</small><h2><VisitorLabel full/></h2><p>در صورتی تمایل دارید ویزیتور ما در اسرع وقت جهت نشان دادن مدل‌ها خدمت شما برسد، اطلاعات زیر را ثبت کنید.</p></div><form className="visitor-form" onSubmit={submit}><label><span>نام مغازه</span><input required minLength="2" value={data.shop_name} onChange={e=>setData({...data,shop_name:e.target.value})}/></label><label><span>شماره موبایل جهت هماهنگی</span><input required dir="ltr" inputMode="numeric" pattern="09[0-9]{9}" placeholder="09123456789" value={data.mobile} onChange={e=>setData({...data,mobile:e.target.value})}/></label><label><span>آدرس کامل مغازه در بهبهان</span><textarea required minLength="5" value={data.address} onChange={e=>setData({...data,address:e.target.value})}/></label>{error&&<div className="error">{error}</div>}<button className="primary wide" disabled={busy}>{busy?'در حال ثبت...':'ثبت درخواست مراجعه'}</button></form></>}</div></main><Footer settings={settings}/></div>;
}
function TrackingModal({ onClose }) {
  const [code,setCode]=useState(''); const [order,setOrder]=useState(null); const [busy,setBusy]=useState(false); const [error,setError]=useState('');
  const search=async e=>{e.preventDefault();if(!code.trim())return;setBusy(true);setError('');setOrder(null);try{setOrder(await request(`/api/orders/track/${encodeURIComponent(code.trim())}`))}catch(e){setError(e.message)}finally{setBusy(false)}};
  return <div className="modal-backdrop tracking-backdrop"><div className="tracking-modal"><div className="modal-title"><h2>پیگیری سفارش</h2><button className="icon-button" onClick={onClose}><X/></button></div><form className="tracking-search" onSubmit={search}><input dir="ltr" value={code} onChange={e=>setCode(e.target.value)} placeholder="کد سفارش؛ مانند HJ-260101-1234"/><button className="primary" disabled={busy}>{busy?'در حال بررسی...':'مشاهده وضعیت'}</button></form>{error&&<div className="error">{error}</div>}{order&&<div className="tracking-result"><div className="tracking-status"><span>وضعیت سفارش</span><b>{statusLabels[order.status]||order.status}</b></div><dl><div><dt>کد سفارش</dt><dd dir="ltr">{order.order_number}</dd></div><div><dt>نام فروشگاه</dt><dd>{order.shop_name||'ثبت نشده'}</dd></div><div><dt>زمان ثبت</dt><dd>{persianDateTime(order.created_at)}</dd></div><div><dt>روش پرداخت</dt><dd>{paymentLabels[order.payment_method]}</dd></div><div><dt>وضعیت پرداخت</dt><dd>{paymentStatusLabels[order.payment_status]||order.payment_status}</dd></div>{order.payment_method==='deposit'&&<div><dt>مبلغ بیعانه</dt><dd>{money(order.payment_amount||Math.round(order.total_price*.1))}</dd></div>}<div><dt>تاریخ تقریبی آماده‌شدن</dt><dd>{persianDate(order.estimated_ready_date)}</dd></div><div><dt>مبلغ کل</dt><dd>{money(order.total_price)}</dd></div></dl><h3>اقلام سفارش</h3><div className="tracking-items">{order.items.map((item,i)=><div key={i}><span>{item.product_name} · {item.pieces?digits(item.pieces)+' عدد':digits(item.packs)+' بسته'}</span><b>{money(item.line_total)}</b></div>)}</div></div>}</div></div>;
}
function VisitorRequestModal({onClose}) {
  const [stage,setStage]=useState('intro'); const [data,setData]=useState({shop_name:'',mobile:'',address:'',source:'site'}); const [busy,setBusy]=useState(false); const [error,setError]=useState(''); const [result,setResult]=useState(null);
  const submit=async e=>{e.preventDefault();setBusy(true);setError('');try{const saved=await request('/api/visitor-requests',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});setResult(saved);setStage('success')}catch(e){setError(e.message)}finally{setBusy(false)}};
  return <div className="modal-backdrop visitor-backdrop"><div className="modal visitor-modal"><div className="modal-title"><h2><VisitorLabel full/></h2><button className="icon-button" onClick={onClose}><X/></button></div>{stage==='intro'?<div className="visitor-intro"><MapPin/><p>در صورتی تمایل دارید ویزیتور ما در اسرع وقت جهت نشان دادن مدل ها خدمت شما برسد لطفا اطلاعات و آدرس را ثبت کنید</p><button className="primary wide" onClick={()=>setStage('form')}>ثبت اطلاعات مراجعه</button></div>:stage==='form'?<form className="visitor-form" onSubmit={submit}><label><span>نام مغازه</span><input required minLength="2" value={data.shop_name} onChange={e=>setData({...data,shop_name:e.target.value})}/></label><label><span>شماره موبایل جهت هماهنگی</span><input required dir="ltr" inputMode="numeric" pattern="09[0-9]{9}" placeholder="09123456789" value={data.mobile} onChange={e=>setData({...data,mobile:e.target.value})}/></label><label><span>آدرس کامل مغازه در بهبهان</span><textarea required minLength="5" value={data.address} onChange={e=>setData({...data,address:e.target.value})}/></label>{error&&<div className="error">{error}</div>}<button className="primary wide" disabled={busy}>{busy?'در حال ثبت...':'ثبت درخواست مراجعه'}</button></form>:<div className="visitor-success"><Check/><h3>درخواست شما ثبت شد</h3><p>ویزیتور ما در اسرع وقت میاد خدمتتون.</p><small>کد درخواست: <b dir="ltr">{result?.request_number}</b></small><button className="primary" onClick={onClose}>بستن</button></div>}</div></div>;
}
function Catalog({ catalog, settings, cart, setCart, goCheckout, onTrack, onVisitor, onHome }) {
  const count = Object.values(cart).reduce((a, b) => a + b, 0);
  const total = catalog.flatMap(c=>c.products).reduce((sum,p)=>sum+p.pack_price*(cart[p.id]||0),0);
  const [active, setActive] = useState('all');
  const shown = active === 'all' ? catalog : catalog.filter(c=>String(c.id)===active);
  return <div className="refreshed-catalog">
    <LogoHeader/>
    <PaymentNotice/>
    <main className="catalog-shell">
      <div className="catalog-intro"><button className="catalog-home" onClick={onHome}><ArrowRight size={16}/>صفحه اصلی</button><div className="catalog-intro-row"><div><span className="atelier-eyebrow">انتخاب شما، آغاز یک سفارش خاص</span><h2>ویترین جعبه‌های حک نگار</h2><p>مدل و تعداد بسته‌ها را انتخاب کنید. در مرحله بعد می‌توانید اطلاعات حکاکی را اضافه کنید.</p></div><div className="catalog-service-links"><button onClick={onTrack}><PackageOpen size={18}/>پیگیری سفارش</button><button onClick={onVisitor}><MapPin size={18}/><VisitorLabel/></button></div></div></div>
      <nav className="category-nav" aria-label="دسته‌بندی محصولات"><button aria-pressed={active==='all'} onClick={()=>setActive('all')}>همه مدل‌ها <span>{digits(catalog.reduce((n,c)=>n+c.products.length,0))}</span></button>{catalog.map(c=><button key={c.id} aria-pressed={active===String(c.id)} onClick={()=>setActive(String(c.id))}>{c.name}<span>{digits(c.products.length)}</span></button>)}</nav>
      <div className="catalog-help"><Box size={16}/><span>قیمت‌ها به تومان است؛ انتخاب تعداد بر اساس بسته انجام می‌شود.</span><small>برای دیدن عکس‌های بیشتر، تصویر را ورق بزنید.</small></div>
      {shown.map(category => <section className="category" key={category.id} aria-labelledby={`category-${category.id}`}>
        <div className="catalog-category-heading"><div><span className="category-symbol"><Gem size={22}/></span><h2 id={`category-${category.id}`}>{category.name}</h2></div><span>{digits(category.products.length)} مدل</span></div>
        <div className="products-grid">{category.products.map(product => <ProductCard key={product.id} product={product} quantity={cart[product.id]} onQuantity={qty => setCart(current => ({...current, [product.id]: qty}))}/>)}</div>
        {!category.products.length && <p className="catalog-empty">به‌زودی مدل‌های این دسته اضافه می‌شوند.</p>}
      </section>)}
      {!catalog.length && <p className="catalog-empty">در حال حاضر محصولی در ویترین موجود نیست.</p>}
    </main>
    <Footer settings={settings}/>
    <div className="sticky-cart"><button disabled={!count} onClick={goCheckout}><ShoppingBag/><span>بررسی و ادامه سفارش<small>{count ? `${digits(count)} بسته انتخاب شده` : 'ابتدا محصول دلخواهتان را انتخاب کنید'}</small></span><em>{count ? money(total) : 'سبد خرید خالی است'} <ArrowLeft size={17}/></em></button></div>
  </div>;
}

function Steps({ active }) {
  const names = ['سبد خرید', 'اطلاعات مشتری', 'روش پرداخت'];
  return <div className="steps">{names.map((name, i) => <div className={i <= active ? 'active' : ''} key={name}><span>{i < active ? <Check size={16}/> : digits(i + 1)}</span><b>{name}</b></div>)}</div>;
}

function Checkout({ items, cart, setCart, onNext, onBack }) {
  const total = items.reduce((sum, p) => sum + p.pack_price * cart[p.id], 0);
  return <Page title="بررسی سبد خرید" onBack={onBack}><Steps active={0}/>
    <div className="checkout-list">{items.map(p => <div className="checkout-item" key={p.id}>
      <img src={asset(p.images[0])}/><div className="checkout-copy"><h3>{p.name}</h3><p>{digits(p.units_per_pack)} عدد در هر بسته · {money(p.pack_price)}</p></div>
      <Quantity value={cart[p.id]} max={p.stock_packs} onChange={qty => setCart(c => ({...c, [p.id]: qty}))}/>
      <b className="line-total">{money(p.pack_price * cart[p.id])}</b>
      <button className="icon-button danger" onClick={() => setCart(c => ({...c, [p.id]: 0}))}><Trash2 size={18}/></button>
    </div>)}</div>
    <div className="summary-card"><span>مبلغ کل سفارش</span><strong>{money(total)}</strong><small>قیمت‌ها بر اساس تعداد بسته محاسبه شده‌اند.</small></div>
    <button className="primary wide" onClick={onNext}>تأیید سبد و ادامه <ArrowLeft size={20}/></button>
  </Page>;
}

function Page({ title, onBack, children }) {
  return <><header className="simple-header"><button onClick={onBack}><ArrowRight/></button><Logo/><div></div></header><main className="flow-page"><h2>{title}</h2>{children}</main></>;
}

const blankCustomer = {mobile:'', shop_name:'', address:'', city:'', shop_phone:'', instagram:'', logo_url:'', notes:''};
function CustomerForm({ data, setData, onNext, onBack }) {
  const [uploading, setUploading] = useState(false);
  const upload = async file => {
    if (!file) return;
    setUploading(true);
    try { const form = new FormData(); form.append('file', file); form.append('purpose', 'customer_logo'); const result = await request('/api/uploads', {method:'POST', body:form}); setData(current=>({...current, logo_url:result.url})); }
    catch (error) { alert(error.message); } finally { setUploading(false); }
  };
  const field = (key, label, props={}) => <label><span>{label}</span>
    <input name={key} value={data[key]} onChange={e=>{
      const value = e.target.value;
      setData({...data,[key]:key==='mobile' ? value.replace(/[۰-۹٠-٩]/g, c=>String(c.charCodeAt(0)&15)) : value});
    }} {...props}/>
  </label>;
  const submit = e => {
    e.preventDefault();
    if (uploading) return;
    onNext();
  };
  return <Page title="اطلاعات مشتری و حکاکی" onBack={onBack}><Steps active={1}/><form className="customer-form" onSubmit={submit}>
    <p className="customer-required-hint">فقط شماره موبایل هماهنگی و شهر الزامی است.</p>
    <div className="form-grid coordination-row">
      {field('mobile','شماره موبایل جهت هماهنگی',{required:true,type:'tel',inputMode:'numeric',autoComplete:'tel-national',dir:'ltr',pattern:'09[0-9]{9}',placeholder:'09123456789',title:'شماره موبایل ۱۱ رقمی با ۰۹ شروع می‌شود'})}
      {field('city','شهر',{required:true,maxLength:80,autoComplete:'address-level2',pattern:'.*[^\\s\\u200b\\u200c].*[^\\s\\u200b\\u200c].*',title:'نام شهر را وارد کنید'})}
    </div>
    <div className="engraving-section">
      <div className="engraving-heading"><span></span><h3>حکاکی روی جعبه (اختیاری)</h3><span></span></div>
    {field('shop_name','نام مغازه',{maxLength:120})}
    <div className="engraving-grid">
      <label className="multi-phone-field"><span>شماره‌های تماس جهت حکاکی</span><textarea maxLength={200} value={data.shop_phone} onChange={e=>setData({...data,shop_phone:e.target.value})} placeholder="می‌توانید چند شماره تماس را با فاصله یا در خط‌های جدا وارد کنید." rows="3"/></label>
      {field('address','آدرس جهت حکاکی',{maxLength:500})}
      {field('instagram','پیج اینستاگرام',{placeholder:'@yourshop'})}
      <label><span>لوگو یا عکس کارت ویزیت</span><div className="upload-box"><Upload size={21}/><input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={e => upload(e.target.files[0])}/><b>{uploading ? 'در حال بارگذاری...' : data.logo_url ? 'فایل بارگذاری شد' : 'انتخاب فایل'}</b></div></label>
    </div>
      <label><span>توضیحات تکمیلی حکاکی</span><textarea value={data.notes} onChange={e => setData({...data,notes:e.target.value})} placeholder="اگر توضیح ویژه‌ای دارید اینجا بنویسید."/></label>
    </div>
    <div className="ready-time-notice">زمان آماده شدن سفارش حدود ۲۰ روز است.</div>
    <button className="primary wide" type="submit" disabled={uploading}>ادامه فرایند خرید <ArrowLeft size={20}/></button>
  </form></Page>;
}

function Payment({ customer, items, cart, onBack, onDone }) {
  const [method, setMethod] = useState('online'); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const total = items.reduce((sum,p) => sum + p.pack_price * cart[p.id], 0); const deposit=Math.round(total*.1);
  const submit = async () => {setBusy(true);setError('');try{const result=await request('/api/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...customer,payment_method:method,items:items.map(p=>({product_id:p.id,packs:cart[p.id]}))})});if(result.payment_url){localStorage.setItem('hakkar-cart','{}');sessionStorage.setItem('lastPaymentOrder',result.order_number);location.assign(result.payment_url);return}onDone(result,method)}catch(e){setError(e.message)}finally{setBusy(false)}};
  return <Page title="انتخاب روش پرداخت" onBack={onBack}><Steps active={2}/><div className="payment-options payment-options-three">
    <button className={method==='online'?'selected':''} onClick={()=>setMethod('online')}><span className="radio"></span><div><b>پرداخت آنلاین</b><small>پرداخت کامل و امن از طریق درگاه بانکی</small></div></button>
    <button disabled={customer.city.replace(/[\u200b\u200c]/g,'').trim()!=='بهبهان'} className={method==='cod'?'selected':''} onClick={()=>setMethod('cod')}><span className="radio"></span><div><b>پرداخت پس از تحویل</b><small>ویژه سفارش‌های داخل شهر بهبهان</small></div></button>
    <button className={method==='deposit'?'selected':''} onClick={()=>setMethod('deposit')}><span className="radio"></span><div><b>پرداخت بیعانه</b><small>۱۰ درصد سبد خرید و تکمیل وجه زمان آماده‌شدن</small></div></button>
  </div>{method==='deposit'&&<div className="deposit-notice">در این حالت شما ۱۰ درصد مبلغ سفارش خود را جهت بیعانه پرداخت می‌کنید و در زمانی که سفارش شما آماده ارسال شد با شما جهت واریز مابقی مبلغ هماهنگی لازم صورت می‌گیرد و با تکمیل وجه سفارش شما ارسال می‌شود.</div>}<div className="summary-card"><span>{method==='deposit'?'مبلغ بیعانه قابل پرداخت':'مبلغ قابل پرداخت'}</span><strong>{money(method==='deposit'?deposit:total)}</strong>{method==='deposit'&&<small>مبلغ کل سفارش: {money(total)}</small>}</div>{error&&<div className="error">{error}</div>}
  <button className="primary wide" disabled={busy} onClick={submit}>{busy?'در حال ثبت سفارش...':method==='online'?'ثبت سفارش و ورود به درگاه':method==='deposit'?'ثبت سفارش و پرداخت بیعانه':'ثبت سفارش'} <ArrowLeft size={20}/></button></Page>;
}
function Success({ result, method, onHome }) {
  return <main className="success-page"><div className="success-icon"><Check/></div><h2>سفارش شما با موفقیت ثبت شد</h2><p>شماره سفارش را برای پیگیری نگه دارید</p><strong>{result.order_number}</strong><div className="summary-card"><span>مبلغ کل سفارش</span><b>{money(result.total_price)}</b></div>{method==='deposit'&&<div className="summary-card"><span>بیعانه ۱۰ درصد</span><b>{money(result.payable_now)}</b></div>}<div className="ready-time-notice">زمان آماده شدن سفارش حدود ۲۰ روز است.</div>{method==='online'&&<div className="notice">سفارش در انتظار پرداخت آنلاین ثبت شده است.</div>}{method==='deposit'&&<div className="deposit-notice">پس از آماده‌شدن سفارش برای تکمیل وجه با شما هماهنگ می‌شود.</div>}<button className="primary" onClick={onHome}>بازگشت به فروشگاه</button></main>;
}

function PaymentResult({settings,onHome}) {
  const orderNumber=new URLSearchParams(location.search).get('order')||sessionStorage.getItem('lastPaymentOrder')||'';
  const [order,setOrder]=useState(null); const [error,setError]=useState(''); const [loading,setLoading]=useState(true);
  useEffect(()=>{if(!orderNumber){setError('شماره سفارش در نشانی بازگشت وجود ندارد.');setLoading(false);return}request(`/api/orders/track/${encodeURIComponent(orderNumber)}`).then(setOrder).catch(e=>setError(e.message)).finally(()=>setLoading(false))},[orderNumber]);
  const paid=order&&['paid','deposit_paid'].includes(order.payment_status);
  return <div className="standalone-page"><LogoHeader/><main className="payment-result-page"><div className={`payment-result-card ${paid?'paid':'failed'}`}>{loading?<div className="loading-inline">در حال بررسی نتیجه پرداخت...</div>:paid?<><div className="success-icon"><Check/></div><h2>پرداخت با موفقیت تأیید شد</h2><p>سفارش شما ثبت و نتیجه پرداخت در پنل مدیریت ذخیره شد.</p><strong dir="ltr">{order.order_number}</strong><div className="payment-result-details"><div><span>مبلغ پرداخت‌شده</span><b>{money(order.payment_amount)}</b></div><div><span>کد پیگیری زرین‌پال</span><b dir="ltr">{order.payment_ref_id||'—'}</b></div><div><span>وضعیت</span><b>{paymentStatusLabels[order.payment_status]}</b></div></div></>:<><div className="payment-failed-icon"><X/></div><h2>پرداخت انجام نشد</h2><p>{error||'پرداخت لغو شده یا تأیید آن توسط زرین‌پال ناموفق بوده است. مبلغی که کسر شده باشد طبق مقررات بانکی بازگردانده می‌شود.'}</p>{orderNumber&&<strong dir="ltr">{orderNumber}</strong>}</>}<button className="primary" onClick={onHome}>بازگشت به فروشگاه</button></div></main><Footer settings={settings}/></div>;
}
function AdminLogin({onLogin,error,setError}){
  const [status,setStatus]=useState({sms_ready:false}); const [mobile,setMobile]=useState('09399506609'); const [code,setCode]=useState(''); const [sent,setSent]=useState(false); const [busy,setBusy]=useState(false); const [credentials,setCredentials]=useState({username:'admin',password:''});
  useEffect(()=>{request('/api/admin/auth/status').then(setStatus).catch(()=>{})},[]);
  const requestCode=async e=>{e.preventDefault();setBusy(true);setError('');try{await request('/api/admin/auth/request-code',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mobile})});setSent(true)}catch(e){setError(e.message)}finally{setBusy(false)}};
  const verify=async e=>{e.preventDefault();setBusy(true);setError('');try{onLogin(await request('/api/admin/auth/verify-code',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mobile,code})}))}catch(e){setError(e.message)}finally{setBusy(false)}};
  const bootstrap=async e=>{e.preventDefault();setBusy(true);setError('');try{onLogin(await request('/api/admin/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(credentials)}))}catch(e){setError(e.message)}finally{setBusy(false)}};
  return <div className="admin-login"><Logo/><div className="admin-login-stack"><form onSubmit={sent?verify:requestCode}><ShieldCheck className="login-shield"/><h2>ورود امن پنل مدیریت</h2><p>کد ورود فقط برای شماره‌های مجاز ارسال می‌شود.</p><input dir="ltr" inputMode="numeric" pattern="09[0-9]{9}" value={mobile} onChange={e=>setMobile(e.target.value)} placeholder="شماره موبایل"/>{sent&&<input dir="ltr" inputMode="numeric" autoFocus value={code} onChange={e=>setCode(e.target.value)} placeholder="کد ۶ رقمی پیامک"/>}<button className="primary" disabled={busy}>{busy?'لطفاً صبر کنید':sent?'ورود با کد':'ارسال کد ورود'}</button>{sent&&<button type="button" className="text-button" onClick={()=>{setSent(false);setCode('')}}>تغییر شماره یا دریافت مجدد</button>}{error&&<div className="error">{error}</div>}<button type="button" className="text-button" onClick={()=>location.href='/'}>بازگشت به فروشگاه</button></form>{!status.sms_ready&&<form className="bootstrap-login" onSubmit={bootstrap}><h3>راه‌اندازی اولیه SMS.ir</h3><p>پس از ثبت کلید API و اولین ارسال موفق، این ورود خودکار غیرفعال می‌شود.</p><input value={credentials.username} onChange={e=>setCredentials({...credentials,username:e.target.value})} placeholder="نام کاربری اولیه"/><input type="password" value={credentials.password} onChange={e=>setCredentials({...credentials,password:e.target.value})} placeholder="رمز عبور اولیه"/><button className="secondary-button" disabled={busy}>ورود برای تنظیم پیامک</button></form>}</div></div>;
}

function AdminSecurity({token}){
  const auth={Authorization:`Bearer ${token}`,'Content-Type':'application/json'}; const [users,setUsers]=useState([]); const [sms,setSms]=useState({api_key:'',enabled:false,has_api_key:false,line_number:''}); const [mobile,setMobile]=useState(''); const [message,setMessage]=useState(''); const [error,setError]=useState(''); const [busy,setBusy]=useState(false);
  const load=()=>Promise.all([request('/api/admin/users',{headers:auth}),request('/api/admin/sms-settings',{headers:auth})]).then(([u,s])=>{setUsers(u);setSms({...s,api_key:''})}).catch(e=>setError(e.message)); useEffect(()=>{load()},[]);
  const add=async e=>{e.preventDefault();setBusy(true);setError('');try{await request('/api/admin/users',{method:'POST',headers:auth,body:JSON.stringify({mobile})});setMobile('');await load();setMessage('شماره جدید اجازه ورود گرفت.')}catch(e){setError(e.message)}finally{setBusy(false)}};
  const remove=async user=>{if(!confirm(`دسترسی ${user.mobile} حذف شود؟`))return;try{await request(`/api/admin/users/${user.id}`,{method:'DELETE',headers:auth});await load()}catch(e){setError(e.message)}};
  const saveSms=async e=>{e.preventDefault();setBusy(true);setError('');setMessage('');try{const r=await request('/api/admin/sms-settings',{method:'PUT',headers:auth,body:JSON.stringify(sms)});setSms({...sms,api_key:'',has_api_key:r.has_api_key});setMessage('تنظیمات SMS.ir ذخیره شد. شماره خط هنگام اولین ارسال به‌صورت خودکار انتخاب می‌شود.')}catch(e){setError(e.message)}finally{setBusy(false)}};
  return <><div className="admin-title"><div><h2>مدیران و ورود پیامکی</h2><p>این بخش فقط برای مدیر اصلی قابل مشاهده و تغییر است.</p></div><UserCog size={34}/></div><div className="security-grid"><form className="footer-settings-form" onSubmit={saveSms}><h3>تنظیمات SMS.ir</h3><label><span>کلید API</span><input type="password" dir="ltr" value={sms.api_key} onChange={e=>setSms({...sms,api_key:e.target.value})} placeholder={sms.has_api_key?'برای حفظ کلید فعلی خالی بگذارید':'API Key پنل SMS.ir'}/></label><div className="sms-line-info"><b>ارسال بدون قالب</b><p>شماره خط فعال حساب به‌صورت خودکار از SMS.ir دریافت می‌شود و پیام استاندارد کد ورود ارسال خواهد شد.</p><small>خط انتخاب‌شده: <span dir="ltr">{sms.line_number||'پس از اولین ارسال انتخاب می‌شود'}</span></small></div><label className="switch"><input type="checkbox" checked={sms.enabled} onChange={e=>setSms({...sms,enabled:e.target.checked})}/><span>فعال‌سازی ورود پیامکی</span></label><button className="primary" disabled={busy}>ذخیره تنظیمات پیامک</button></form><div className="footer-settings-form"><h3>شماره‌های مجاز</h3><form className="admin-add-form" onSubmit={add}><input required dir="ltr" inputMode="numeric" pattern="09[0-9]{9}" value={mobile} onChange={e=>setMobile(e.target.value)} placeholder="09xxxxxxxxx"/><button className="primary" disabled={busy}><Plus size={17}/>افزودن ادمین</button></form><div className="admin-users-list">{users.map(user=><div key={user.id}><div><b dir="ltr">{user.mobile}</b><span>{user.role==='owner'?'مدیر اصلی':'ادمین سایت'}</span></div>{user.role!=='owner'&&<button className="icon-button danger" onClick={()=>remove(user)}><Trash2 size={17}/></button>}</div>)}</div></div></div>{error&&<div className="error">{error}</div>}{message&&<div className="success-message">{message}</div>}</>;
}

function VisitorRequestsPanel({requests,token,onUpdate}){
 const labels={new:'جدید',contacted:'تماس گرفته شد',scheduled:'زمان‌بندی شد',done:'انجام شد',cancelled:'لغو شد'};
 const update=async(item,status)=>{await request(`/api/admin/visitor-requests/${item.id}`,{method:'PATCH',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({status})});onUpdate(item.id,status)};
 return <><div className="admin-title"><div><h2>درخواست‌های مراجعه</h2><p>جدیدترین درخواست‌ها در ابتدای فهرست قرار دارند.</p></div><MapPin size={34}/></div><div className="orders-grid visitor-requests-grid">{requests.length?requests.map(item=><article className="order-card visitor-request-card" key={item.id}><div className="order-card-head"><b dir="ltr">{item.request_number}</b><span>{item.source==='bale'?'بازوی بله':'سایت'}</span></div><h3>{item.shop_name}</h3><p className="order-time">ثبت: {persianDateTime(item.created_at)}</p><p><b>موبایل: </b><a dir="ltr" href={`tel:${item.mobile}`}>{item.mobile}</a></p><p><b>آدرس: </b>{item.address}</p><label><span>وضعیت پیگیری</span><select value={item.status} onChange={e=>update(item,e.target.value)}>{Object.entries(labels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label></article>):<div className="empty"><MapPin/><p>هنوز درخواست مراجعه‌ای ثبت نشده است.</p></div>}</div></>;
}
function Admin() {
  const [token,setToken]=useState(sessionStorage.getItem('adminToken')||''); const [identity,setIdentity]=useState({mobile:'',role:''});
  const [products,setProducts]=useState([]); const [orders,setOrders]=useState([]); const [visitors,setVisitors]=useState([]); const [categories,setCategories]=useState([]); const [settings,setSettings]=useState(defaultSettings); const [paymentSettings,setPaymentSettings]=useState({site_url:'https://jaabehaknegar.ir',enabled:false,has_merchant_id:false}); const [baleSettings,setBaleSettings]=useState({site_url:'',enabled:false,bot_username:'',has_token:false,has_payment_token:false,admin_mobile:'09399506609',manager_connected:false,manager_link_code:'',webhook_url:''}); const [tab,setTab]=useState('products'); const [editing,setEditing]=useState(null); const [selectedOrder,setSelectedOrder]=useState(null); const [error,setError]=useState('');
  const auth={'Authorization':`Bearer ${token}`};
  const load=async current=>{try{const me=await request('/api/admin/me',{headers:{Authorization:`Bearer ${current}`}});const [p,o,v,c,s]=await Promise.all([request('/api/admin/products',{headers:{Authorization:`Bearer ${current}`}}),request('/api/admin/orders',{headers:{Authorization:`Bearer ${current}`}}),request('/api/admin/visitor-requests',{headers:{Authorization:`Bearer ${current}`}}),request('/api/admin/categories',{headers:{Authorization:`Bearer ${current}`}}),request('/api/settings')]);let pay={site_url:'https://jaabehaknegar.ir',enabled:false,has_merchant_id:false};let b={site_url:'',enabled:false,bot_username:'',has_token:false,has_payment_token:false,admin_mobile:'09399506609',manager_connected:false,manager_link_code:'',webhook_url:''};if(me.role==='owner'){[pay,b]=await Promise.all([request('/api/admin/payment-settings',{headers:{Authorization:`Bearer ${current}`}}),request('/api/admin/bale-settings',{headers:{Authorization:`Bearer ${current}`}})])}setProducts(p);setOrders(o);setVisitors(v);setCategories(c);setSettings(s);setPaymentSettings(pay);setBaleSettings(b);setIdentity(me);setError('')}catch(e){if(e.status===401){sessionStorage.removeItem('adminToken');setToken('');setError('نشست قبلی منقضی شده؛ دوباره وارد شوید.')}else setError(e.message)}};  useEffect(()=>{if(token)load(token)},[token]);
  const acceptLogin=r=>{sessionStorage.setItem('adminToken',r.token);setIdentity({mobile:r.mobile,role:r.role});setToken(r.token);setError('')};
  const updateOrder=async(order,changes)=>{try{await request(`/api/admin/orders/${order.id}`,{method:'PATCH',headers:{...auth,'Content-Type':'application/json'},body:JSON.stringify(changes)});setOrders(current=>current.map(item=>item.id===order.id?{...item,...changes}:item));await load(token);setSelectedOrder(current=>current?.id===order.id?{...current,...changes}:current)}catch(e){setError(e.message)}};
  const changeOrderStatus=(order,nextStatus)=>{if(nextStatus===order.status)return;const message=`آیا میخواهید وضعیت سفارش ${order.order_number} را از «${statusLabels[order.status]}» به «${statusLabels[nextStatus]}» تغییر دهید؟`;if(confirm(message))updateOrder(order,{status:nextStatus})};
  const logout=async()=>{try{await request('/api/admin/logout',{method:'POST',headers:auth})}catch(e){}finally{sessionStorage.removeItem('adminToken');setToken('');setIdentity({mobile:'',role:''});setTab('products')}};
  if(!token)return <AdminLogin onLogin={acceptLogin} error={error} setError={setError}/>;
  return <div className="admin-layout"><aside><Logo/><div className={`admin-role-badge ${identity.role}`}><ShieldCheck size={16}/><div><b>{identity.role==='owner'?'مدیر اصلی':'ادمین سایت'}</b><small dir="ltr">{identity.mobile}</small></div></div><nav><button className={tab==='products'?'active':''} onClick={()=>setTab('products')}><PackageOpen/>محصولات</button><button className={tab==='orders'?'active':''} onClick={()=>{setTab('orders');load(token)}}><ShoppingBag/>سفارش‌ها <em>{orders.length}</em></button>{identity.role==='owner'&&<button className={tab==='accounts'?'active':''} onClick={()=>setTab('accounts')}><CreditCard/>حسابداری</button>}<button className={tab==='reports'?'active':''} onClick={()=>setTab('reports')}><Download/>اپ و گزارش‌ها</button><button className={tab==='visitors'?'active':''} onClick={()=>setTab('visitors')}><MapPin/>درخواست مراجعه <em>{visitors.length}</em></button>{identity.role==='owner'&&<><button className={tab==='payment'?'active':''} onClick={()=>setTab('payment')}><CreditCard/>درگاه زرین‌پال</button><button className={tab==='bale'?'active':''} onClick={()=>setTab('bale')}><Bot/>بازوی بله</button><button className={tab==='footer'?'active':''} onClick={()=>setTab('footer')}><Box/>مدیریت فوتر</button><button className={tab==='security'?'active':''} onClick={()=>setTab('security')}><UserCog/>مدیران و پیامک</button></>}</nav><div className="admin-aside-actions"><button className="text-button" onClick={()=>location.href='/'}>مشاهده فروشگاه</button><button className="admin-logout-button" onClick={logout}><LogOut size={18}/>خروج از پنل</button></div></aside><main className="admin-main">
    {error&&<div className="error">{error}</div>}
    {tab==='accounts'&&identity.role==='owner'?<Accounting api={API} {...{request,token}}/>:tab==='reports'?<SalesAdmin api={API} {...{request,token}} owner={identity.role==='owner'}/>:tab==='security'&&identity.role==='owner'?<AdminSecurity token={token}/>:tab==='visitors'?<VisitorRequestsPanel requests={visitors} token={token} onUpdate={(id,status)=>setVisitors(v=>v.map(x=>x.id===id?{...x,status}:x))}/>:tab==='payment'&&identity.role==='owner'?<PaymentSettings settings={paymentSettings} token={token} onSaved={setPaymentSettings}/>:tab==='bale'&&identity.role==='owner'?<BaleSettings settings={baleSettings} token={token} onSaved={setBaleSettings}/>:tab==='footer'&&identity.role==='owner'?<FooterSettings settings={settings} token={token} onSaved={setSettings}/>:tab==='products'?<><div className="admin-title"><div><h2>مدیریت محصولات</h2><p>قیمت، موجودی، دسته‌بندی و تصاویر محصولات را مدیریت کنید.</p></div><button className="primary" onClick={()=>setEditing({})}><Plus/>محصول جدید</button></div><div className="table-wrap"><table><thead><tr><th>محصول</th><th>دسته‌بندی</th><th>قیمت هر عدد</th><th>بسته‌بندی</th><th>موجودی</th><th>وضعیت</th><th></th></tr></thead><tbody>{products.map(p=><tr key={p.id}><td><div className="product-cell"><img src={asset(p.images[0])}/><b>{p.name}</b></div></td><td><span className="category-badge">{categories.find(c=>c.id===p.category_id)?.name||'دسته آرشیوشده'}</span></td><td>{money(p.unit_price)}</td><td>{digits(p.units_per_pack)} عدد</td><td>{digits(p.stock_packs)} بسته {p.loose_units>0&&' + '+digits(p.loose_units)+' عدد'}</td><td><span className={p.active?'status active':'status'}>{p.active?'فعال':'غیرفعال'}</span></td><td><button className="text-button" onClick={()=>setEditing(p)}>ویرایش</button></td></tr>)}</tbody></table></div></>:<><div className="admin-title"><div><h2>سفارش‌ها</h2><p>جدیدترین سفارش‌ها در ابتدای فهرست قرار دارند. برای مشاهده همه اطلاعات روی سفارش کلیک کنید.</p></div></div><div className="orders-grid">{orders.length?orders.map(o=><article className="order-card order-card-clickable" key={o.id} onClick={()=>setSelectedOrder(o)}><div className="order-card-head"><b dir="ltr">{o.invoice_number||o.order_number}</b><span className={`order-status ${o.status}`}>{statusLabels[o.status]}</span></div><h3>{o.shop_name||o.mobile}</h3>{o.agent&&<small>بازاریاب‌ ـ {o.agent}</small>}<p className="order-time">ثبت: {persianDateTime(o.created_at)}</p><p className={`order-payment-state ${['paid','deposit_paid'].includes(o.payment_status)?'paid':'pending'}`}>وضعیت پرداخت: <b>{paymentStatusLabels[o.payment_status]||o.payment_status}</b></p><p>{o.items.map(i=>`${i.product_name} (${i.pieces?digits(i.pieces)+' عدد':digits(i.packs)+' بسته'})`).join('، ')}</p><strong>{money(o.total_price)}</strong><div className="order-controls" onClick={e=>e.stopPropagation()}><label><span>وضعیت</span><select value={o.status} onChange={e=>changeOrderStatus(o,e.target.value)}><option value="new">جدید</option><option value="confirmed">تأیید شده</option><option value="production">در حال تولید</option><option value="shipped">ارسال شده</option><option value="delivered">تحویل شده (انجام شده)</option><option value="cancelled">لغو شده</option></select></label><label><span>تاریخ حدودی آماده‌شدن</span><DatePicker calendar={persian} locale={persian_fa} value={o.estimated_ready_date?.includes('-')?new Date(o.estimated_ready_date+'T00:00:00'):o.estimated_ready_date||''} format="YYYY/MM/DD" calendarPosition="bottom-right" className="rmdp-mobile" inputClass="persian-date-input" placeholder="تاریخ شمسی" onChange={date=>updateOrder(o,{estimated_ready_date:date?date.format("YYYY/MM/DD"):''})}/><small>{persianDate(o.estimated_ready_date)}</small></label></div></article>):<div className="empty"><ShoppingBag/><p>هنوز سفارشی ثبت نشده است.</p></div>}</div></>}
  </main>{editing&&<ProductModal product={editing} categories={categories} token={token} onClose={()=>setEditing(null)} onSaved={()=>{setEditing(null);load(token)}}/>}{selectedOrder&&<OrderDetailModal products={products} onSaved={()=>{setSelectedOrder(null);load(token)}} order={selectedOrder} token={token} onClose={()=>setSelectedOrder(null)} onLogoChange={changes=>{setOrders(current=>current.map(item=>item.id===selectedOrder.id?{...item,...changes}:item));setSelectedOrder(current=>current?{...current,...changes}:current)}}/>}</div>;
}

function OrderDetailModal({order,token,onClose,onLogoChange,products,onSaved}){
  const [edit,setEdit]=useState(false);
  const [busy,setBusy]=useState(''); const [error,setError]=useState('');
  const isImage=order.logo_url&&/\.(png|jpe?g|webp)$/i.test(order.logo_url);
  const remainingDays=order.logo_expires_at?Math.max(0,Math.ceil((new Date(order.logo_expires_at).getTime()-Date.now())/86400000)):null;
  const downloadLogo=async()=>{setBusy('download');setError('');try{const response=await fetch(`${API}/api/admin/orders/${order.id}/logo`,{headers:{Authorization:`Bearer ${token}`}});if(!response.ok){let message='دریافت فایل ممکن نشد';try{message=(await response.json()).detail||message}catch{}throw new Error(message)}const blob=await response.blob();const extension=(order.logo_url.match(/\.[a-z0-9]+$/i)||[''])[0];const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=`${order.order_number}-logo${extension}`;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);onLogoChange({logo_downloaded_at:new Date().toISOString()})}catch(e){setError(e.message)}finally{setBusy('')}};
  const deleteLogo=async()=>{if(!confirm('فایل لوگو یا کارت ویزیت این سفارش از فضای هاست حذف شود؟ این کار قابل بازگشت نیست.'))return;setBusy('delete');setError('');try{const result=await request(`/api/admin/orders/${order.id}/logo`,{method:'DELETE',headers:{Authorization:`Bearer ${token}`}});onLogoChange({logo_url:'',logo_deleted_at:result.deleted_at,logo_delete_reason:result.reason})}catch(e){setError(e.message)}finally{setBusy('')}};
  return <div className="modal-backdrop"><div className="modal order-detail-modal"><div className="modal-title"><div><h2>جزئیات سفارش</h2><b dir="ltr">{order.invoice_number||order.order_number}</b>{order.invoice_number!==order.order_number&&<small> · کد پیگیری <bdi>{order.order_number}</bdi></small>}</div><button className="icon-button" onClick={onClose}><X/></button></div><button className="inv-edit" disabled={Boolean(busy)} onClick={()=>setEdit(true)}>ویرایش فاکتور و وضعیت</button>
    {edit&&<InvoiceEditor {...{order,products,token,request,onSaved}} scope="admin" statuses={statusLabels} onClose={()=>setEdit(false)}/>}
    <OrderFiles api={API} {...{order,token}}/><div className="detail-summary"><div><span>وضعیت</span><b>{statusLabels[order.status]}</b></div><div><span>زمان ثبت</span><b>{persianDateTime(order.created_at)}</b></div><div><span>آماده‌شدن تقریبی</span><b>{persianDate(order.estimated_ready_date)}</b></div><div><span>روش پرداخت</span><b>{paymentLabels[order.payment_method]}</b></div><div><span>وضعیت پرداخت</span><b>{paymentStatusLabels[order.payment_status]||order.payment_status}</b></div>{order.payment_ref_id&&<div><span>کد پیگیری زرین‌پال</span><b dir="ltr">{order.payment_ref_id}</b></div>}</div>{<section><h3>اطلاعات هماهنگی و فروشگاه</h3><dl className="detail-grid"><div><dt>شماره موبایل هماهنگی</dt><dd dir="ltr"><a href={`tel:${order.mobile}`}>{order.mobile}</a></dd></div><div><dt>نام مغازه</dt><dd>{order.shop_name||'ثبت نشده'}</dd></div><div><dt>شماره‌های تماس جهت حکاکی</dt><dd dir="ltr">{order.shop_phone||'ثبت نشده'}</dd></div><div><dt>شهر</dt><dd>{order.city}</dd></div><div className="wide-detail"><dt>آدرس</dt><dd>{order.address||'ثبت نشده'}</dd></div><div><dt>پیج اینستاگرام</dt><dd dir="ltr">{order.instagram||'ثبت نشده'}</dd></div></dl></section>}<section><h3>{order.agent?'توضیحات':'اطلاعات حکاکی'}</h3><p className="detail-notes">{order.notes||'توضیحات تکمیلی ثبت نشده است.'}</p>{order.logo_url?<div className="customer-logo logo-retention-card">{isImage&&<img src={asset(order.logo_url)} alt="لوگو یا کارت ویزیت مشتری"/>}<div className="logo-retention-info"><b>لوگو یا کارت ویزیت مشتری</b><span>حذف خودکار: {persianDateTime(order.logo_expires_at)}</span><span className={remainingDays<=2?'retention-warning':''}>{digits(remainingDays)} روز تا حذف خودکار باقی مانده است.</span>{order.logo_downloaded_at&&<small>آخرین دانلود: {persianDateTime(order.logo_downloaded_at)}</small>}<div className="logo-file-actions"><button className="primary" onClick={downloadLogo} disabled={Boolean(busy)}><Download size={17}/>{busy==='download'?'در حال دریافت...':'دانلود فایل'}</button><button className="delete-logo-button" onClick={deleteLogo} disabled={Boolean(busy)}><Trash2 size={17}/>{busy==='delete'?'در حال حذف...':'حذف از هاست'}</button></div></div></div>:order.logo_deleted_at?<div className="logo-deleted-notice"><Trash2/><div><b>فایل لوگو از هاست حذف شده است</b><span>{persianDateTime(order.logo_deleted_at)} · {order.logo_delete_reason==='expired'?'حذف خودکار پس از ۱۰ روز':order.logo_delete_reason==='manual'?'حذف دستی توسط ادمین':'فایل در فضای ذخیره‌سازی موجود نبود'}</span></div></div>:!order.agent&&<p className="muted">فایلی بارگذاری نشده است.</p>}{error&&<div className="error">{error}</div>}</section><section><h3>لیست سفارش</h3><div className="detail-items">{order.items.map(item=><div key={item.id}><div><b>{item.product_name}{item.product_id===0?' (متفرقه)':''} {item.color}</b><span>{item.pieces?digits(item.pieces)+' عدد':digits(item.packs)+' بسته · '+digits(item.units_per_pack)+' عدد در هر بسته'}</span></div><div><span>{money(item.unit_price)} برای هر عدد</span><b>{money(item.line_total)}</b></div></div>)}</div><div className="detail-total"><span>جمع کل</span><strong>{money(order.total_price)}</strong></div></section></div></div>;
}
function PaymentSettings({settings,token,onSaved}){
  const [data,setData]=useState({merchant_id:'',site_url:settings.site_url||'https://jaabehaknegar.ir',enabled:settings.enabled||false}); const [busy,setBusy]=useState(false); const [message,setMessage]=useState(''); const [error,setError]=useState('');
  useEffect(()=>setData({merchant_id:'',site_url:settings.site_url||'https://jaabehaknegar.ir',enabled:settings.enabled||false}),[settings]);
  const save=async e=>{e.preventDefault();setBusy(true);setError('');setMessage('');try{const saved=await request('/api/admin/payment-settings',{method:'PUT',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(data)});onSaved(saved);setData(current=>({...current,merchant_id:''}));setMessage('تنظیمات زرین‌پال ذخیره و درگاه سایت فعال شد.')}catch(e){setError(e.message)}finally{setBusy(false)}};
  return <><div className="admin-title"><div><h2>درگاه پرداخت زرین‌پال</h2><p>پرداخت کامل و بیعانه ۱۰ درصد سفارش‌های سایت را مدیریت کنید.</p></div><CreditCard size={34}/></div><form className="footer-settings-form payment-settings-form" onSubmit={save}><div className="bale-status-grid payment-status-grid"><div><span>مرچنت آیدی</span><b className={settings.has_merchant_id?'connected':'disconnected'}>{settings.has_merchant_id?'ثبت شده':'ثبت نشده'}</b></div><div><span>وضعیت درگاه</span><b className={settings.enabled?'connected':'disconnected'}>{settings.enabled?'فعال':'غیرفعال'}</b></div></div><label><span>مرچنت آیدی زرین‌پال</span><input type="password" dir="ltr" autoComplete="new-password" value={data.merchant_id} onChange={e=>setData({...data,merchant_id:e.target.value.trim()})} placeholder={settings.has_merchant_id?'برای حفظ مقدار فعلی خالی بگذارید':'کد ۳۶ کاراکتری Merchant ID'}/><small>این مقدار فقط در سرور ذخیره می‌شود و بعداً در مرورگر نمایش داده نخواهد شد.</small></label><label><span>آدرس عمومی HTTPS سایت</span><input dir="ltr" type="url" required value={data.site_url} onChange={e=>setData({...data,site_url:e.target.value})} placeholder="https://jaabehaknegar.ir"/><small>زرین‌پال نتیجه پرداخت را به این دامنه بازمی‌گرداند.</small></label><label className="switch"><input type="checkbox" checked={data.enabled} onChange={e=>setData({...data,enabled:e.target.checked})}/><span>فعال بودن زرین‌پال در سایت</span></label><div className="bale-help"><b>فرایند فعال‌شده:</b><ul><li>پرداخت کامل مبلغ سفارش</li><li>پرداخت بیعانه ۱۰ درصد</li><li>تأیید تراکنش فقط از سرور زرین‌پال</li><li>ثبت کد پیگیری در سفارش</li></ul></div>{error&&<div className="error">{error}</div>}{message&&<div className="success-message">{message}</div>}<button className="primary" disabled={busy}>{busy?'در حال ذخیره...':'ذخیره و فعال‌سازی درگاه'}</button></form></>;
}
function BaleSettings({settings,token,onSaved}){
  const [data,setData]=useState({bot_token:'',payment_token:'',admin_mobile:settings.admin_mobile||'09399506609',site_url:settings.site_url||'',enabled:settings.enabled||false}); const [busy,setBusy]=useState(false); const [message,setMessage]=useState(''); const [error,setError]=useState('');
  useEffect(()=>setData(current=>({...current,site_url:settings.site_url||'',admin_mobile:settings.admin_mobile||'09399506609',enabled:settings.enabled||false,bot_token:'',payment_token:''})),[settings]);
  const auth={Authorization:`Bearer ${token}`,'Content-Type':'application/json'};
  const saveData=async()=>{const saved=await request('/api/admin/bale-settings',{method:'PUT',headers:auth,body:JSON.stringify(data)});onSaved({...settings,...data,bot_token:undefined,payment_token:undefined,has_token:saved.has_token,has_payment_token:saved.has_payment_token});return saved};
  const save=async e=>{e.preventDefault();setBusy(true);setError('');setMessage('');try{await saveData();setData(current=>({...current,bot_token:'',payment_token:''}));setMessage('تنظیمات بازوی بله ذخیره شد.')}catch(e){setError(e.message)}finally{setBusy(false)}};
  const test=async()=>{setBusy(true);setError('');setMessage('');try{await saveData();const result=await request('/api/admin/bale/test',{method:'POST',headers:{Authorization:`Bearer ${token}`}});const updated={...settings,...data,bot_token:undefined,payment_token:undefined,has_token:true,has_payment_token:settings.has_payment_token||Boolean(data.payment_token),bot_username:result.username};onSaved(updated);setData(current=>({...current,bot_token:'',payment_token:''}));setMessage(`اتصال موفق بود؛ بازو @${result.username||'بدون نام کاربری'} شناسایی شد.`)}catch(e){setError(e.message)}finally{setBusy(false)}};
  const connect=async()=>{setBusy(true);setError('');setMessage('');try{await saveData();const result=await request('/api/admin/bale/connect',{method:'POST',headers:{Authorization:`Bearer ${token}`}});const updated={...settings,...data,bot_token:undefined,payment_token:undefined,has_token:true,has_payment_token:settings.has_payment_token||Boolean(data.payment_token),enabled:true,webhook_url:result.webhook_url};onSaved(updated);setData(current=>({...current,bot_token:'',enabled:true}));setMessage('وب‌هوک بازوی بله با موفقیت فعال شد. مشتریان اکنون می‌توانند از بازو استفاده کنند.')}catch(e){setError(e.message)}finally{setBusy(false)}};
  return <><div className="admin-title"><div><h2>اتصال بازوی بله</h2><p>فروشگاه کامل، ثبت و پیگیری سفارش و پیام وضعیت سفارش را داخل بله فعال کنید.</p></div><Bot size={34}/></div><form className="footer-settings-form bale-settings-form" onSubmit={save}><div className="bale-status-grid"><div><span>توکن بازو</span><b className={settings.has_token?'connected':'disconnected'}>{settings.has_token?'ثبت شده':'ثبت نشده'}</b></div><div><span>توکن پرداخت</span><b className={settings.has_payment_token?'connected':'disconnected'}>{settings.has_payment_token?'ثبت شده':'ثبت نشده'}</b></div><div><span>نام کاربری بازو</span><b dir="ltr">{settings.bot_username?`@${settings.bot_username}`:'—'}</b></div><div><span>وضعیت</span><b className={settings.enabled?'connected':'disconnected'}>{settings.enabled?'فعال':'غیرفعال'}</b></div><div><span>اعلان مدیر</span><b className={settings.manager_connected?'connected':'disconnected'}>{settings.manager_connected?'متصل':'متصل نشده'}</b></div></div><label><span>توکن دریافتی از BotFather بله</span><input type="password" dir="ltr" autoComplete="new-password" value={data.bot_token} onChange={e=>setData({...data,bot_token:e.target.value})} placeholder={settings.has_token?'برای حفظ توکن فعلی خالی بگذارید':'توکن بازو را وارد کنید'}/><small>توکن در سمت سرور نگهداری می‌شود و دوباره در مرورگر نمایش داده نخواهد شد.</small></label><label><span>توکن پرداخت کیف پول بله</span><input type="password" dir="ltr" autoComplete="new-password" value={data.payment_token} onChange={e=>setData({...data,payment_token:e.target.value})} placeholder={settings.has_payment_token?'برای حفظ توکن پرداخت فعلی خالی بگذارید':'توکن پرداخت دریافتی از BotFather'}/><small>برای آزمایش بدون انتقال پول می‌توانید از WALLET-TEST-1111111111111111 استفاده کنید.</small></label><label><span>شماره بله مدیر برای اعلان سفارش</span><input dir="ltr" inputMode="numeric" pattern="09[0-9]{9}" value={data.admin_mobile} onChange={e=>setData({...data,admin_mobile:e.target.value})} placeholder="09399506609"/></label><div className="manager-link-box"><b>اتصال اعلان سفارش به بله مدیر</b>{settings.manager_connected?<p className="connected">این گفت‌وگوی مدیر متصل است و اعلان سفارش‌های جدید ارسال می‌شود.</p>:<><p>دستور زیر را یک‌بار در گفت‌وگو با بازوی بله ارسال کنید:</p><code dir="ltr">/manager {settings.manager_link_code}</code></>}</div><label><span>آدرس عمومی HTTPS سایت</span><input dir="ltr" type="url" value={data.site_url} onChange={e=>setData({...data,site_url:e.target.value})} placeholder="https://shop.example.com"/><small>این آدرس برای بازشدن فروشگاه داخل بله و دریافت وب‌هوک لازم است.</small></label><label className="switch"><input type="checkbox" checked={data.enabled} onChange={e=>setData({...data,enabled:e.target.checked})}/><span>فعال بودن خدمات بازوی بله</span></label>{settings.webhook_url&&<div className="webhook-box"><span>نشانی وب‌هوک</span><code dir="ltr">{settings.webhook_url}</code></div>}{error&&<div className="error">{error}</div>}{message&&<div className="success-message">{message}</div>}<div className="bale-actions"><button className="primary" disabled={busy}>{busy?'در حال انجام...':'ذخیره تنظیمات'}</button><button type="button" className="secondary-button" onClick={test} disabled={busy}>آزمایش توکن</button><button type="button" className="secondary-button gold" onClick={connect} disabled={busy}>اتصال و فعال‌سازی وب‌هوک</button></div><div className="bale-help"><b>خدماتی که مشتری در بله دریافت می‌کند:</b><ul><li>مشاهده محصولات و قیمت‌های به‌روز</li><li>سبد خرید، ثبت سفارش و آپلود لوگو یا کارت ویزیت</li><li>انتخاب روش پرداخت</li><li>پیگیری سفارش با کد سفارش</li><li>دریافت پیام تغییر وضعیت و تاریخ آماده‌شدن</li><li>درباره ما و اطلاعات تماس</li></ul></div></form></>;
}

function FooterSettings({settings,token,onSaved}){
  const [data,setData]=useState(settings); const [busy,setBusy]=useState(false); const [message,setMessage]=useState(''); const [error,setError]=useState('');
  useEffect(()=>setData(settings),[settings]);
  const field=(key,label,multiline=false)=><label><span>{label}</span>{multiline?<textarea value={data[key]||''} onChange={e=>setData({...data,[key]:e.target.value})}/>:<input value={data[key]||''} onChange={e=>setData({...data,[key]:e.target.value})}/>}</label>;
  const save=async e=>{e.preventDefault();setBusy(true);setError('');setMessage('');try{await request('/api/admin/settings',{method:'PUT',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(data)});onSaved(data);setMessage('اطلاعات فوتر با موفقیت ذخیره شد.')}catch(e){setError(e.message)}finally{setBusy(false)}};
  return <><div className="admin-title"><div><h2>مدیریت فوتر سایت</h2><p>تمام اطلاعات پایین سایت از این بخش قابل ویرایش است.</p></div></div><form className="footer-settings-form" onSubmit={save}><div className="form-grid">{field('production_name','نام تولیدی')}{field('manager_name','نام مسئول تماس')}{field('phone','شماره تماس')}{field('working_hours','ساعات پاسخ‌گویی')}{field('sales_type','نوع فروش')}</div>{field('address','آدرس کامل',true)}{field('about','متن درباره ما',true)}{field('services','خدمات؛ هر مورد در یک خط',true)}{field('footer_note','متن پایین فوتر',true)}{error&&<div className="error">{error}</div>}{message&&<div className="success-message">{message}</div>}<button className="primary" disabled={busy}>{busy?'در حال ذخیره...':'ذخیره اطلاعات فوتر'}</button></form></>;
}
function ProductModal({product,categories,token,onClose,onSaved}){
  const [data,setData]=useState({category_id:product.category_id||categories[0]?.id||1,name:product.name||'',dimensions:product.dimensions||'',unit_price:product.unit_price||0,units_per_pack:product.units_per_pack||24,stock_packs:product.stock_packs||0,loose_units:product.loose_units||0,original_stock:product.id?[product.stock_packs,product.loose_units||0]:null,description:product.description||'',active:product.active??true,images:product.images||[]}); const [busy,setBusy]=useState(false); const [error,setError]=useState(''); const [localCategories,setLocalCategories]=useState(categories); const [categoryName,setCategoryName]=useState('');
  const field=(key,label,type='text')=><label><span>{label}</span><input type={type} value={data[key]} onChange={e=>setData({...data,[key]:type==='number'?Number(e.target.value):e.target.value})}/></label>;
  const upload=async file=>{if(!file)return;setBusy(true);try{const form=new FormData();form.append('file',file);const r=await request('/api/uploads',{method:'POST',body:form});setData({...data,images:[...data.images,r.url]})}catch(e){setError(e.message)}finally{setBusy(false)}};
  const addCategory=async()=>{const name=categoryName.trim();if(!name)return;setBusy(true);setError('');try{const created=await request('/api/admin/categories',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({name})});setLocalCategories(current=>[...current,created]);setData(current=>({...current,category_id:created.id}));setCategoryName('')}catch(e){setError(e.message)}finally{setBusy(false)}};
const deleteCategory=async category=>{if(!confirm(`دسته «${category.name}» از سایت حذف شود؟ محصولات آن محفوظ می‌مانند.`))return;setBusy(true);setError('');try{await request(`/api/admin/categories/${category.id}`,{method:'DELETE',headers:{Authorization:`Bearer ${token}`}});const remaining=localCategories.filter(item=>item.id!==category.id);setLocalCategories(remaining);if(data.category_id===category.id)setData(current=>({...current,category_id:remaining[0]?.id||0}))}catch(e){setError(e.message)}finally{setBusy(false)}};
  const save=async e=>{e.preventDefault();setBusy(true);try{await request(product.id?`/api/admin/products/${product.id}`:'/api/admin/products',{method:product.id?'PUT':'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(data)});onSaved()}catch(e){setError(e.message)}finally{setBusy(false)}};
  return <div className="modal-backdrop"><form className="modal" onSubmit={save}><div className="modal-title"><h2>{product.id?'ویرایش محصول':'محصول جدید'}</h2><button type="button" className="icon-button" onClick={onClose}><X/></button></div><div className="form-grid">{field('name','نام محصول')}{field('dimensions','ابعاد')}{field('unit_price','قیمت هر عدد (تومان)','number')}{field('units_per_pack','تعداد در هر بسته','number')}{field('stock_packs','موجودی بسته','number')}{field('loose_units','موجودی تکی خارج از بسته','number')}<label className="category-field"><span>دسته‌بندی</span><select value={data.category_id} onChange={e=>setData({...data,category_id:Number(e.target.value)})}>{localCategories.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}</select><div className="category-list">{localCategories.map(category=><div className={category.id===data.category_id?'category-chip selected':'category-chip'} key={category.id}><span>{category.name}</span><button type="button" aria-label={`حذف ${category.name}`} title="حذف دسته" onClick={()=>deleteCategory(category)}><Trash2 size={14}/></button></div>)}</div><div className="category-creator"><input value={categoryName} onChange={e=>setCategoryName(e.target.value)} placeholder="نام دسته‌بندی جدید"/><button type="button" onClick={addCategory} disabled={busy||!categoryName.trim()}><Plus size={16}/> افزودن دسته</button></div></label></div><label><span>توضیحات</span><textarea value={data.description} onChange={e=>setData({...data,description:e.target.value})}/></label><label className="switch"><input type="checkbox" checked={data.active} onChange={e=>setData({...data,active:e.target.checked})}/><span>نمایش محصول در فروشگاه</span></label><label className="image-upload"><ImagePlus/><span>افزودن تصویر محصول</span><input type="file" accept="image/*" onChange={e=>upload(e.target.files[0])}/></label>{data.images.length>0&&<div className="thumbs">{data.images.map((img,i)=><div key={img+i}><img src={asset(img)}/><button type="button" onClick={()=>setData({...data,images:data.images.filter((_,x)=>x!==i)})}><X size={14}/></button></div>)}</div>}{error&&<div className="error">{error}</div>}<button className="primary" disabled={busy}>{busy?'در حال ذخیره...':'ذخیره محصول'}</button></form></div>;
}

function TermsPage({settings,onBack}) {
  return <div className="standalone-page"><LogoHeader/><main className="terms-page">
    <button className="standalone-back" onClick={onBack}><ArrowRight/>بازگشت به خانه</button>
    <article className="terms-card">
      <span className="terms-eyebrow">حک نگار · فروش عمده جعبه جواهرات</span>
      <h2>قوانین و مقررات</h2>
      <p className="terms-lead">استفاده از وب‌سایت و ثبت سفارش به معنی آگاهی از فرایند خرید و پذیرش شرایط زیر است. پیش از نهایی‌کردن سفارش، مشخصات، تعداد، قیمت و اطلاعات حکاکی را بررسی کنید.</p>
      <section><h3>۱. مشخصات کالا و اطلاعات پیش از خرید</h3><p>مشخصات و تصاویر هر محصول، ابعاد، تعداد هر بسته، قیمت و موجودی قابل سفارش در صفحه محصولات نمایش داده می‌شود. قیمت‌ها به تومان است و مبلغ نهایی، هزینه‌های قابل پرداخت و شیوه ارسال پیش از تأیید نهایی سفارش به مشتری اعلام می‌شود. اعتبار قیمت و موجودی تا زمان تأیید سفارش است و در صورت تغییر، پیش از دریافت وجه یا ادامه سفارش با مشتری هماهنگ خواهد شد.</p></section>
      <section><h3>۲. ثبت و تأیید سفارش</h3><p>مشتری باید مدل و تعداد بسته‌ها را بررسی کند. از میان مشخصات مشتری، فقط شماره موبایل جهت هماهنگی و شهر الزامی است. تکمیل اطلاعات حکاکی اختیاری است. برای سفارش دارای حکاکی، متن، شماره تماس و فایل لوگوی ارسالی باید پیش از ثبت نهایی بازبینی و تأیید شوند. سفارش پس از ثبت در سامانه بررسی می‌شود؛ در صورت وجود مغایرت در موجودی، قیمت یا اطلاعات حکاکی، ادامه کار پس از هماهنگی با مشتری انجام می‌شود.</p></section>
      <section><h3>۳. پرداخت، آماده‌سازی و تحویل</h3><p>روش‌های پرداختی که در مرحله ثبت سفارش نمایش داده می‌شوند، مبنای پرداخت هستند. زمان آماده‌سازی و روش ارسال با توجه به نوع سفارش و مقصد، پیش از نهایی‌شدن با مشتری هماهنگ می‌شود. کد سفارش برای پیگیری وضعیت در سایت قابل استفاده است. اگر انجام سفارش به علت نبود موجودی یا مانع اجرایی ممکن نباشد، موضوع به مشتری اطلاع داده می‌شود و مبالغ دریافتی مطابق مقررات به او بازگردانده خواهد شد.</p></section>
      <section><h3>۴. لغو سفارش، انصراف و مرجوعی</h3><p>درخواست لغو یا انصراف باید در اسرع وقت از طریق شماره تماس درج‌شده در سایت و با اعلام کد سفارش ثبت شود. حقوق قانونی مصرف‌کننده در معاملات از راه دور، از جمله مهلت حداقل هفت روز کاری مقرر در ماده ۳۷ قانون تجارت الکترونیکی، در موارد مشمول رعایت می‌شود. مبدأ و شیوه اعمال این حق تابع مواد ۳۷ و ۳۸ و استثناهای قانونی مربوط است؛ این مقررات هیچ‌یک از حقوقی را که قانون برای مشتری به رسمیت شناخته محدود نمی‌کند.</p><p>اگر کالا اشتباه یا آسیب‌دیده تحویل شده باشد، مشتری باید موضوع را همراه کد سفارش و مستندات، در اولین فرصت به پشتیبانی اعلام کند تا برای بررسی و جبران مطابق مقررات هماهنگی شود. شرایط سفارش‌های دارای حکاکی اختصاصی نیز با توجه به وضعیت تولید و استثناهای مقرر در قانون بررسی می‌شود؛ اختصاصی‌بودن سفارش به‌تنهایی موجب سلب حقوق قانونی مشتری نیست.</p></section>
      <section><h3>۵. پشتیبانی و ارتباط</h3><p>برای پرسش درباره محصول، پرداخت، تحویل، لغو یا پیگیری سفارش با حک نگار از طریق شماره <a href={`tel:${settings.phone}`} dir="ltr">{settings.phone}</a> تماس بگیرید. ساعات پاسخ‌گویی: {settings.working_hours}.</p></section>
      <section><h3>۶. مبنای قانونی</h3><p>این شرایط با توجه به مواد ۳۳ و ۳۷ قانون تجارت الکترونیکی تنظیم شده است. اطلاعات پیش از خرید باید شامل مشخصات کالا، هویت و راه ارتباط با تأمین‌کننده، هزینه‌ها و شرایط پرداخت و تحویل باشد. حق انصراف و موارد استثنا تابع قانون تجارت الکترونیکی و آیین‌نامه‌های مربوط است.</p></section>
    </article>
    <Footer settings={settings}/>
  </main></div>;
}

const routeToStep={
  '/':'home','/order':'catalog','/products':'catalog','/order/cart':'checkout',
  '/order/details':'customer','/order/payment':'payment','/order/success':'success','/payment-result':'paymentResult',
  '/track-order':'tracking','/tracking':'tracking','/visitor-request':'visitor','/visitor':'visitor',
  '/admin':'admin','/terms':'terms'
};
const stepToRoute={home:'/',catalog:'/order',checkout:'/order/cart',customer:'/order/details',payment:'/order/payment',success:'/order/success',paymentResult:'/payment-result',tracking:'/track-order',visitor:'/visitor-request',admin:'/admin',terms:'/terms'};
const orderFlowSteps=new Set(['catalog','checkout','customer','payment','success']);
const currentStep=()=>{
  const path=location.pathname.replace(/\/+$/,'')||'/';
  if(path==='/'&&new URLSearchParams(location.search).get('bale_chat_id'))return 'catalog';
  return routeToStep[path]||'home';
};

export default function App(){
  if(location.pathname.replace(/\/$/,'')==='/sales'){
    return <Suspense fallback={<div style={{background:'#291912',minHeight:'100vh'}}/>}><Sales api={API} {...{request,asset}} date={persianDateTime} statuses={statusLabels}/></Suspense>
  }
  return <ShopApp/>
}

function ShopApp(){
  const initialBaleChatId=new URLSearchParams(location.search).get('bale_chat_id')||'';
  const [catalog,setCatalog]=useState([]); const [settings,setSettings]=useState(defaultSettings); const [cart,setCart]=useState(()=>JSON.parse(localStorage.getItem('hakkar-cart')||'{}')); const [step,setStep]=useState(currentStep); const [customer,setCustomer]=useState(()=>({...blankCustomer,bale_chat_id:initialBaleChatId})); const [result,setResult]=useState(null); const [method,setMethod]=useState(''); const [loading,setLoading]=useState(true); const [error,setError]=useState('');
  const products=useMemo(()=>catalog.flatMap(c=>c.products),[catalog]); const items=products.filter(p=>cart[p.id]>0);
  const navigate=(next,{replace=false}={})=>{const query=customer.bale_chat_id&&orderFlowSteps.has(next)?`?bale_chat_id=${encodeURIComponent(customer.bale_chat_id)}`:'';history[replace?'replaceState':'pushState']({},'',(stepToRoute[next]||'/')+query);setStep(next);window.scrollTo({top:0,behavior:'auto'})};
  useEffect(()=>{Promise.all([request('/api/catalog'),request('/api/settings')]).then(([catalogData,settingsData])=>{setCatalog(catalogData);setSettings(settingsData)}).catch(e=>setError(e.message)).finally(()=>setLoading(false))},[]);
  useEffect(()=>localStorage.setItem('hakkar-cart',JSON.stringify(cart)),[cart]);
  useEffect(()=>{const onPopState=()=>{setStep(currentStep());window.scrollTo({top:0,behavior:'auto'})};addEventListener('popstate',onPopState);return()=>removeEventListener('popstate',onPopState)},[]);
  useEffect(()=>{const titles={home:'حک نگار | جعبه جواهرات',catalog:'ثبت سفارش | حک نگار',checkout:'سبد خرید | حک نگار',customer:'اطلاعات سفارش | حک نگار',payment:'روش پرداخت | حک نگار',success:'ثبت موفق سفارش | حک نگار',paymentResult:'نتیجه پرداخت | حک نگار',tracking:'پیگیری سفارش | حک نگار',visitor:'درخواست ویزیتور (ویژه بهبهان) | حک نگار',admin:'پنل مدیریت | حک نگار',terms:'قوانین و مقررات | حک نگار'};document.title=titles[step]||titles.home},[step]);
  useEffect(()=>{if(!loading&&['checkout','customer','payment'].includes(step)&&!items.length)navigate('catalog',{replace:true});else if(step==='payment'&&(!customer.mobile||!customer.city.trim()))navigate('customer',{replace:true});if(step==='success'&&!result)navigate('catalog',{replace:true})},[loading,step,items.length,result]);
  if(step==='admin')return <Admin/>;
  if(loading)return <div className="loading"><Box/><p>در حال آماده‌سازی ویترین...</p></div>; if(error)return <div className="loading error">{error}<small>ابتدا سرور پایتون را اجرا کنید.</small></div>;
  if(step==='terms')return <TermsPage settings={settings} onBack={()=>navigate('home')}/>;
  if(step==='home')return <Home catalog={catalog} settings={settings} onOrder={()=>navigate('catalog')} onTrack={()=>navigate('tracking')} onVisitor={()=>navigate('visitor')}/>;
  if(step==='tracking')return <TrackingPage settings={settings} onBack={()=>navigate('home')}/>;
  if(step==='visitor')return <VisitorRequestPage settings={settings} onBack={()=>navigate('home')}/>;
  if(step==='checkout')return <Checkout items={items} cart={cart} setCart={setCart} onNext={()=>navigate('customer')} onBack={()=>navigate('catalog')}/>;
  if(step==='customer')return <CustomerForm data={customer} setData={setCustomer} onNext={()=>navigate('payment')} onBack={()=>navigate('checkout')}/>;
  if(step==='payment')return <Payment customer={customer} items={items} cart={cart} onBack={()=>navigate('customer')} onDone={(r,m)=>{setResult(r);setMethod(m);setCart({});navigate('success')}}/>;
  if(step==='success')return <Success result={result} method={method} onHome={()=>{navigate('home');request('/api/catalog').then(setCatalog)}}/>;
  if(step==='paymentResult')return <PaymentResult settings={settings} onHome={()=>navigate('home')}/>;
  return <Catalog onHome={()=>navigate('home')} catalog={catalog} settings={settings} cart={cart} setCart={setCart} goCheckout={()=>items.length&&navigate('checkout')} onTrack={()=>navigate('tracking')} onVisitor={()=>navigate('visitor')}/>;
}
