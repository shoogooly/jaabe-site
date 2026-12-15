"""Right-to-left A4 order reports and printable invoices."""
import re
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from io import BytesIO
from pathlib import Path

import arabic_reshaper
import jdatetime
from bidi.algorithm import get_display
from PIL import Image, ImageOps
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

TEHRAN = timezone(timedelta(hours=3, minutes=30))
FONT = "Vazirmatn"
pdfmetrics.registerFont(TTFont(FONT, str(Path(__file__).with_name("Vazirmatn.ttf"))))
BROWN, GOLD, PAPER = "#40271F", "#E1B474", "#FAF4EB"
STATUS = dict(new="جدید", confirmed="تأیید شده", production="در حال تولید", shipped="ارسال شده",
              delivered="تحویل شده", cancelled="لغو شده")
METHOD = dict(online="آنلاین", cod="پس از تحویل", deposit="بیعانه", sales="بازاریاب")
PAID = dict(paid="پرداخت شده", deposit_paid="بیعانه پرداخت شده", failed="ناموفق",
            pending="در انتظار پرداخت", cod="پس از تحویل", deposit_pending="در انتظار بیعانه")


def jalali(day):
    return jdatetime.date.fromgregorian(date=day).strftime("%Y/%m/%d")


def number(value):
    return f"{value:,}".translate(str.maketrans("0123456789,", "۰۱۲۳۴۵۶۷۸۹٬"))


def rtl(text):
    clean = re.sub(r"[\x00-\x1f\u202a-\u202e\u2066-\u2069]", " ", str(text))
    return get_display(arabic_reshaper.reshape(clean), base_dir="R")


def order_pdf(orders, settings, attachments, period=None):
    out = BytesIO()
    width, height = landscape(A4) if period else A4
    doc = Canvas(out, pagesize=(width, height), pageCompression=1)
    title = "گزارش سفارش‌ها" if period else "فاکتور فروش"
    subtitle = (f"از {jalali(period[0])} تا {jalali(period[1])}   |   {number(len(orders))} سفارش"
                if period else orders[0]["order_number"])
    doc.setTitle(title + " | " + subtitle)
    margin, y, code = 30, 0, ""
    span = width - 2 * margin

    @lru_cache(maxsize=600)
    def measured(value, size):
        return pdfmetrics.stringWidth(rtl(value), FONT, size)

    def label(x, top, value, size=10, color=BROWN, align="right"):
        doc.setFillColor(color)
        doc.setFont(FONT, size)
        {"right": doc.drawRightString, "left": doc.drawString, "center": doc.drawCentredString}[align](
            x, height - top, rtl(value))

    def band(top, h, color):
        doc.setFillColor(color)
        doc.rect(margin, height-top-h, span, h, fill=1, stroke=0)

    def page():
        nonlocal y
        if y:
            doc.showPage()
        band(26, 56, BROWN)
        band(82, 2, GOLD)
        label(width-44, 51, title, 16, "#FFFFFF")
        label(width-44, 70, subtitle, 10, GOLD)
        label(44, 52, settings["production_name"][:28], 14, "#FFFFFF", "left")
        label(44, 70, settings["phone"][:25], 10, GOLD, "left")
        band(height-38, 1, GOLD)
        label(width-margin, height-21, "تمام مبالغ به تومان است", 9)
        label(margin, height-21, "صفحه " + number(doc.getPageNumber()), 9, BROWN, "left")
        y = 102
        if code:
            label(width-margin, y, "ادامه سفارش   " + code, 9)
            y += 14

    def ensure(space):
        if y + space > height-46:
            page()

    def wrap(value, limit, size=10):
        for paragraph in str(value).split("\n"):
            line = ""
            for word in re.findall(r"\S+\s*|\s+", paragraph):
                if line and measured(line + word, size) > limit:
                    yield line.rstrip()
                    line = ""
                while measured(word, size) > limit:
                    n = max(1, int(limit / size))
                    while n > 1 and measured(word[:n], size) > limit:
                        n -= 1
                    yield word[:n]
                    word = word[n:]
                line += word
            yield line.rstrip()

    def paragraph(value):
        nonlocal y
        for line in wrap(value, span - 16):
            ensure(18)
            label(width-margin-8, y+12, line)
            y += 18

    columns = ["کالا", "رنگ", "تعداد", "در بسته", "کل عدد", "فی عدد", "فی بسته", "مبلغ"]
    widths = [span * ratio / 100 for ratio in (23, 11, 11, 8, 8, 12, 13, 14)]

    def row(cells, fill, header=False):
        nonlocal y
        size = 9 if not period else 10
        lines = [list(wrap(c, w-8, size)) for c, w in zip(cells, widths)]
        h = max(map(len, lines)) * 15 + 10
        if y+h > height-46:
            page()
            if not header:
                row(columns, BROWN, True)
        band(y, h, fill)
        x = width-margin
        doc.setStrokeColor("#E6D8C8")
        doc.setLineWidth(0.5)
        for group, w in zip(lines, widths):
            doc.rect(x-w, height-y-h, w, h, stroke=1, fill=0)
            for i, line in enumerate(group):
                label(x-w/2, y+16+i*15, line, size, "#FFFFFF" if header else BROWN, "center")
            x -= w
        y += h

    page()
    for order in orders:
        code = ""
        ensure(140)
        code = order["order_number"]
        local = datetime.fromisoformat(order["created_at"]).astimezone(TEHRAN)
        band(y, 26, "#EEDCC3")
        label(width-margin-8, y+17, code, 10)
        label(margin+8, y+17, jalali(local.date()) + local.strftime("   %H:%M"), 10, BROWN, "left")
        y += 31
        paragraph(("مشتری   " + order["shop_name"] + "     |     " if order["shop_name"] else "") +
                  ("بازاریاب   " + order["agent"] if order.get("agent") else "سفارش سایت"))
        contact = [k+"   "+order[v] for k,v in [("موبایل","mobile"),("تلفن حکاکی","shop_phone"),
                   ("اینستاگرام","instagram"),("شهر","city"),("نشانی","address")] if order.get(v)]
        if contact:
            paragraph("    |    ".join(contact))
        state, method, paid = order["status"], order["payment_method"], order["payment_status"]
        details = [
            "وضعیت سفارش   " + STATUS.get(state, state),
            "روش پرداخت   " + METHOD.get(method, method),
            "وضعیت پرداخت   " + PAID.get(paid, paid),
        ]
        if order["estimated_ready_date"]:
            details.append("زمان تقریبی آماده‌سازی   " + order["estimated_ready_date"])
        # Wrap between fields so each label stays with its value.
        line = ""
        for field in details:
            combined = line + "    |    " + field if line else field
            if line and measured(combined, 10) > span - 16:
                paragraph(line)
                line = field
            else:
                line = combined
        paragraph(line)
        if order.get("payment_amount"):
            paragraph("مبلغ درگاه   " + number(order["payment_amount"]) +
                      ("   |   مرجع   "+order["payment_ref_id"] if order["payment_ref_id"] else ""))
        if order.get("payment_verified_at"):
            paragraph("تأیید پرداخت   " + order["payment_verified_at"])
        y += 6
        ensure(62)
        row(columns, BROWN, True)
        for i, item in enumerate(order["items"]):
            packs, pieces, size, unit = (item[k] for k in ("packs", "pieces", "units_per_pack", "unit_price"))
            single = not item["product_id"] and pieces
            row([item["product_name"] + (" (متفرقه)" if not item["product_id"] else ""),
                 item["color"] or "—", number(packs)+" بسته" if packs else number(pieces)+" عدد",
                 "—" if single else number(size), number(packs*size + pieces), number(unit),
                 "—" if single else number(unit*size), number(item["line_total"])], PAPER if i%2 else "#FFFFFF")
        ensure(30)
        band(y, 28, "#EEDCC3")
        label(width-margin-9, y+18, "جمع سفارش", 11)
        label(margin+9, y+18, number(order["total_price"]) + " تومان", 11, BROWN, "left")
        y += 35
        if order.get("engraving"):
            paragraph("متن حکاکی   " + order["engraving"])
        if order["notes"]:
            paragraph("توضیحات   " + order["notes"])
        if order.get("logo_url"):
            paragraph("فایل مشتری   " + order["logo_url"].split("/")[-1])
        elif order.get("logo_deleted_at"):
            paragraph("فایل مشتری از سرور حذف شده است")
        for idx, photo in enumerate(attachments(order)):
            try:
                with Image.open(photo) as im:
                    if im.width * im.height > 24000000:
                        raise ValueError()
                    im.thumbnail((1300, 1300))
                    img = ImageOps.exif_transpose(im).convert("RGB")
                scale = min(span/img.width, (190 if period else 300)/img.height, 1)
                w, h = img.width*scale, img.height*scale
                ensure(h+39)
                paragraph("تصویر سفارش   " + number(idx+1))
                compressed = BytesIO()
                img.save(compressed, "JPEG", quality=86)
                compressed.seek(0)
                doc.drawImage(ImageReader(compressed), (width-w)/2, height-y-h-5, w, h)
                y += h+16
            except (OSError, ValueError, Image.DecompressionBombError):
                paragraph("تصویر قابل نمایش نیست. فایل اصلی را از پنل دریافت کنید.")
        y += 16
    if period:
        code = ""
        ensure(35)
        band(y, 32, BROWN)
        label(width-margin-10, y+21, "جمع سفارش‌های بازه بدون موارد لغو شده", 11, PAPER)
        label(margin+10, y+21, number(sum(o["total_price"] for o in orders if o["status"]!="cancelled"))+" تومان",
              12, GOLD, "left")
    doc.save()
    return out.getvalue()
