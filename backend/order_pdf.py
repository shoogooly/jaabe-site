"""Right-to-left A4 order reports and printable invoices."""
import re
import base64
from fastapi.responses import JSONResponse, Response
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

    def production_table():
        """One grid with merged order fields, and one aligned row per product."""
        nonlocal y
        headings = ("طلافروشی و تماس", "نام کالا", "رنگ", "تعداد", "کل عدد", "حکاکی و توضیحات", "مشخصات سفارش")
        widths = [span * pct / 100 for pct in (17, 20, 9, 10, 7, 21, 16)]
        size, leading, padding = 9, 13, 4
        bottom, start = height - 33, 74
        positions = [width-margin]
        for w in widths:
            positions.append(positions[-1]-w)

        def header():
            nonlocal y
            if y:
                doc.showPage()
            label(width-margin, 34, title + "   |   " + settings["production_name"][:24], 14)
            label(margin, 34, subtitle, 10, BROWN, "left")
            band(46, 26, BROWN)
            band(72, 2, GOLD)
            for j, text in enumerate(headings):
                label(positions[j]-widths[j]/2, 63, text, 10, "#FFFFFF", "center")
            label(margin, height-14, "صفحه " + number(doc.getPageNumber()), 9, BROWN, "left")
            label(width-margin, height-14, "فایل‌های حکاکی در جزئیات سفارش در دسترس‌اند", 8)
            y = start

        def lines(index, parts):
            return [line for text in parts if text for line in wrap(text, widths[index]-10, size)]

        def draw(index, text, offset=0):
            centered = index in (2, 3, 4)
            x = positions[index] - (widths[index]/2 if centered else 5)
            for n, value in enumerate(text):
                label(x, y+padding+size+(offset+n)*leading, value, size, BROWN,
                      "center" if centered else "right")

        header()
        for seq, order in enumerate(orders):
            local = datetime.fromisoformat(order["created_at"]).astimezone(TEHRAN)
            shop = lines(0, [order["shop_name"] or "بدون نام", order["mobile"], order["city"]])
            pictures = order.get("photo_count", 0)
            engraving = lines(5, [
                order.get("engraving"), order.get("shop_phone"), order.get("instagram"),
                order.get("address"), order.get("notes"),
                number(pictures)+" عکس حکاکی" if pictures else "",
                "فایل لوگو" if order.get("logo_url") else "",
                "فایل حذف شده" if order.get("logo_deleted_at") else "",
            ]) or ["—"]
            info = lines(6, [
                (order.get("invoice_number") or order["order_number"]), jalali(local.date()) + local.strftime("   %H:%M"),
                STATUS.get(order["status"], order["status"]) + "  ·  " + (order.get("agent") or "سایت"),
                "آماده‌سازی   "+order["estimated_ready_date"] if order.get("estimated_ready_date") else "",
            ])
            products = []
            for item in order["items"]:
                packs, size_in_pack = item["packs"], item["units_per_pack"]
                qty = (number(packs)+" بسته "+number(size_in_pack)+" عددی" if packs
                       else number(item["pieces"])+" عدد")
                fields = [item["product_name"], item["color"] or "—", qty,
                          number(packs*size_in_pack + item["pieces"])]
                cells = [lines(i, [value]) for i, value in enumerate(fields, 1)]
                products.append((max(map(len, cells)), cells))
            # Only split an order if it cannot fit on a fresh page.
            required = max(len(shop), len(info), len(engraving), sum(p[0] for p in products))
            if y > start and y+min(bottom-start, required*leading+2*padding) > bottom:
                header()
            first = True
            while products or engraving or info or shop:
                available = int((bottom-y-2*padding)//leading)
                if available < 3 or (products and products[0][0] > available and y > start):
                    header()
                    available = int((bottom-y-2*padding)//leading)
                current, used = [], 0
                while products and used+products[0][0] <= available:
                    length, cells = products.pop(0)
                    current.append((used, cells))
                    used += length
                if products and not current:
                    # Even a single unusually long item must make progress.
                    length, cells = products[0]
                    current.append((0, [c[:available] for c in cells]))
                    products[0] = (length-available, [c[available:] for c in cells])
                    used = available
                identity = [] if first else ["ادامه", (order.get("invoice_number") or order["order_number"])]
                block = max(used, min(available, max(len(shop)+len(identity),len(info),len(engraving))))
                h = block*leading+2*padding
                band(y, h, PAPER if seq%2 else "#FFFFFF")
                doc.setStrokeColor("#DCCDBB")
                doc.setLineWidth(.45)
                for x in positions:
                    doc.line(x, height-y, x, height-y-h)
                for offset, cells in current:
                    if offset:
                        sep = height-y-padding-offset*leading+1
                        doc.line(positions[1], sep, positions[5], sep)
                    for i, cell in enumerate(cells, 1):
                        draw(i, cell, offset)
                draw(0, identity + shop[:block-len(identity)])
                draw(5, engraving[:block])
                draw(6, info[:block])
                shop, engraving, info = shop[block-len(identity):], engraving[block:], info[block:]
                y += h
                doc.setStrokeColor("#BAA387")
                doc.line(margin, height-y, width-margin, height-y)
                first = False
                if products or engraving or info or shop:
                    header()

    if period:
        production_table()
        doc.save()
        return out.getvalue()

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
        size = 9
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
        code = (order.get("invoice_number") or order["order_number"])
        local = datetime.fromisoformat(order["created_at"]).astimezone(TEHRAN)
        band(y, 26, "#EEDCC3")
        label(width-margin-8, y+17, code, 10)
        label(margin+8, y+17, jalali(local.date()) + local.strftime("   %H:%M"), 10, BROWN, "left")
        y += 31
        if code != order["order_number"]:
            paragraph("کد پیگیری   " + order["order_number"])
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
                scale = min(span/img.width, 300/img.height, 1)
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
    doc.save()
    return out.getvalue()

def report_response(content, filename, encoded=False):
    headers = {"Cache-Control": "private, no-store"}
    if encoded:
        return JSONResponse({"pdf": base64.b64encode(content).decode("ascii")},headers=headers)
    headers["Content-Disposition"] = f"attachment; filename={filename}.pdf"
    return Response(content,media_type="application/pdf",headers=headers)
