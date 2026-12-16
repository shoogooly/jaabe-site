"""Mobile sales, sharing the shop's products, stock and order ledger."""
import hashlib
import re
from collections import Counter
import io
import secrets
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path
from typing import Literal

from fastapi import Depends, Header, HTTPException, UploadFile, Form, File, Response
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, ValidationError
from PIL import Image, ImageOps

if __package__:
    from . import accounting
    from .order_pdf import report_response, order_pdf, TEHRAN
else:
    import accounting
    from order_pdf import report_response, order_pdf, TEHRAN


def migrate(conn):
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS sales_agents(
          id INTEGER PRIMARY KEY, name TEXT NOT NULL, digest TEXT NOT NULL UNIQUE, active INTEGER DEFAULT 1);
        CREATE TABLE IF NOT EXISTS sales_orders(
          order_id INTEGER PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
          agent_id INTEGER NOT NULL REFERENCES sales_agents(id), request_id TEXT NOT NULL,
          engraving TEXT NOT NULL, UNIQUE(agent_id,request_id));
        CREATE TABLE IF NOT EXISTS engraving_photos(
          order_id INTEGER REFERENCES sales_orders(order_id) ON DELETE CASCADE,
          position INTEGER, jpeg BLOB NOT NULL, PRIMARY KEY(order_id,position));
        CREATE TABLE IF NOT EXISTS invoice_receipts(
          agent_id INTEGER NOT NULL REFERENCES sales_agents(id),
          request_id TEXT NOT NULL, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
          revision TEXT NOT NULL, PRIMARY KEY(agent_id,request_id));
        CREATE INDEX IF NOT EXISTS order_lines_by_order ON order_items(order_id);
    """)
    for table, field, definition in [
        ("orders", "invoice_number", "TEXT NOT NULL DEFAULT ''"),
        ("sales_agents", "role", "TEXT NOT NULL DEFAULT 'agent'"),
        ("products", "loose_units", "INTEGER NOT NULL DEFAULT 0 CHECK(loose_units>=0)"),
        ("order_items", "pieces", "INTEGER NOT NULL DEFAULT 0"),
        ("order_items", "color", "TEXT NOT NULL DEFAULT ''"),
    ]:
        if field not in {r["name"] for r in conn.execute(f"PRAGMA table_info({table})")}:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN {field} {definition}")


class Agent(BaseModel):
    role: Literal["agent","manager"] = "agent"
    name: str = Field(min_length=1, max_length=80)


class Line(BaseModel):
    product_id: int | None = Field(default=None, gt=0)
    name: str = Field(default="", max_length=120)
    color: str = Field(default="", max_length=80)
    unit_price: int = Field(ge=0, le=10**10)
    units_per_pack: int = Field(gt=0, le=100000)
    quantity: int = Field(gt=0, le=100000)
    unit: Literal["piece", "pack"]


class Sale(BaseModel):
    request_id: str = Field(pattern=r"^[a-f0-9]{32}$")
    customer: str = Field(min_length=1, max_length=120)
    engraving: str = Field(default="", max_length=3000)
    notes: str = Field(default="", max_length=3000)
    items: list[Line] = Field(min_length=1, max_length=300)


def order_data(conn, row):
    data = dict(row)
    data["items"] = [dict(i) for i in conn.execute(
        "SELECT * FROM order_items WHERE order_id=? ORDER BY id", (row["id"],))]
    if row["payment_method"] == "sales":
        info = conn.execute("""SELECT a.name agent,s.engraving,
            (SELECT COUNT(*) FROM engraving_photos WHERE order_id=s.order_id) photo_count
            FROM sales_orders s JOIN sales_agents a ON a.id=s.agent_id WHERE s.order_id=?""",
            (row["id"],)).fetchone()
        data.update(info)
    data["invoice_number"] = data["invoice_number"] or data["order_number"]
    data["revision"] = digest(repr([data[k] for k in (
        "id","invoice_number","shop_name","mobile","city","shop_phone","instagram","address",
        "notes","status","estimated_ready_date","payment_status","items")] + [data.get("engraving")]))
    return data


class InvoiceEdit(BaseModel):
    model_config = {"extra": "forbid"}
    revision: str
    invoice_number: str = Field(max_length=48)
    shop_name: str = Field(max_length=120)
    mobile: str = Field(max_length=20)
    city: str = Field(max_length=80)
    shop_phone: str = Field(max_length=200)
    instagram: str = Field(max_length=3000)
    address: str = Field(max_length=500)
    notes: str = Field(max_length=20000)
    engraving: str = Field(max_length=3000)
    status: Literal["new", "confirmed", "production", "shipped", "delivered", "cancelled"]
    estimated_ready_date: str = Field(max_length=20)
    items: list[Line] = Field(min_length=1, max_length=300)


class OfflineEdit(BaseModel):
    request_id: str = Field(pattern=r"^[a-f0-9]{32}$")
    previous: list[str] = Field(default_factory=list, max_length=500)
    invoice: InvoiceEdit


def edit_invoice(conn, oid, edit, agent):
    if agent and agent["role"] != "manager" and not conn.execute(
        "SELECT 1 FROM sales_orders WHERE order_id=? AND agent_id=?", (oid, agent["id"])
    ).fetchone():
        raise HTTPException(403, "فقط سفارش‌های خودتان را می‌توانید ویرایش کنید")
    row = conn.execute("SELECT * FROM orders WHERE id=?", (oid,)).fetchone()
    if not row:
        raise HTTPException(404, "سفارش پیدا نشد")
    old = order_data(conn, row)
    if old["revision"] != edit.revision:
        raise HTTPException(409, "این سفارش تغییر کرده است. فهرست را به‌روز کنید و دوباره ویرایش کنید.")
    number = edit.invoice_number.strip() or row["order_number"]
    if not re.fullmatch(r"[a-zA-Z0-9۰-۹٠-٩._/-]+", number):
        raise HTTPException(400, "برای شماره فاکتور از عدد، حروف انگلیسی، خط تیره یا ممیز استفاده کنید")
    if conn.execute("""SELECT 1 FROM orders WHERE id<>? AND
            (order_number=? COLLATE NOCASE OR invoice_number=? COLLATE NOCASE)""",
            (oid, number, number)).fetchone():
        raise HTTPException(409, "شماره فاکتور قبلاً استفاده شده است")
    mobile = edit.mobile.strip()
    if mobile and not re.fullmatch("09[0-9]{9}", mobile):
        raise HTTPException(400, "شماره موبایل را با ۰۹ و یازده رقم وارد کنید")
    if row["payment_method"] == "sales":
        if not edit.shop_name.strip():
            raise HTTPException(400, "نام مشتری لازم است")
        conn.execute("UPDATE sales_orders SET engraving=? WHERE order_id=?", (edit.engraving, oid))
    elif not mobile or len(edit.city.strip()) < 2:
        raise HTTPException(400, "موبایل و شهر سفارش سایت لازم است")

    # Compare physical units across all colors and lines, using historical pack sizes.
    delta = Counter()
    for item in old["items"]:
        delta[item["product_id"]] += item["packs"] * item["units_per_pack"] + item["pieces"]
    lines, total = [], 0
    for line in edit.items:
        if not line.name.strip():
            raise HTTPException(400, "نام کالا را وارد کنید")
        packs = line.quantity if line.unit == "pack" else 0
        pieces = line.quantity if line.unit == "piece" else 0
        units = pieces + packs * line.units_per_pack
        amount = units * line.unit_price
        total += amount
        pid = line.product_id or 0
        delta[pid] -= units
        lines.append((oid, pid, line.name.strip(), packs, pieces, line.units_per_pack,
                      line.unit_price, amount, line.color.strip()))
    if total > 9007199254740991:
        raise HTTPException(400, "مبلغ سفارش بیش از حد مجاز است")
    for pid, change in delta.items():
        if not pid or not change:
            continue
        product = conn.execute("SELECT * FROM products WHERE id=?", (pid,)).fetchone()
        if not product or (change < 0 and not product["active"]):
            raise HTTPException(409, "محصول در دسترس نیست")
        size = product["units_per_pack"]
        left = product["stock_packs"] * size + product["loose_units"] + change
        if left < 0:
            raise HTTPException(409, f"موجودی {product['name']} کافی نیست")
        conn.execute("UPDATE products SET stock_packs=?,loose_units=? WHERE id=?",
                     (*divmod(left, size), pid))
    conn.execute("DELETE FROM order_items WHERE order_id=?", (oid,))
    conn.executemany("""INSERT INTO order_items(order_id,product_id,product_name,packs,pieces,
        units_per_pack,unit_price,line_total,color) VALUES (?,?,?,?,?,?,?,?,?)""", lines)
    conn.execute("""UPDATE orders SET invoice_number=?,shop_name=?,mobile=?,city=?,shop_phone=?,
        instagram=?,address=?,notes=?,status=?,estimated_ready_date=?,total_price=? WHERE id=?""",
        (number, edit.shop_name.strip(), mobile, edit.city.strip(), edit.shop_phone, edit.instagram,
         edit.address, edit.notes, edit.status, edit.estimated_ready_date, total, oid))
    return conn.execute("SELECT * FROM orders WHERE id=?", (oid,)).fetchone()


def prepare_image(file):
    try:
        if file.size and file.size > 3 * 1024**2:
            raise ValueError()
        with Image.open(file.file) as image:
            if image.format != "JPEG" or image.width * image.height > 5000000:
                raise ValueError()
            image = ImageOps.exif_transpose(image).convert("RGB")
            image.thumbnail((1800, 1800))
            out = io.BytesIO()
            image.save(out, format="JPEG", quality=88)
            return out.getvalue()
    except (ValueError, OSError, Image.DecompressionBombError):
        raise HTTPException(400, "یکی از عکس‌ها قابل پردازش نیست. عکس دیگری انتخاب کنید.")


def reserve(conn, line):
    name, price, size = line.name.strip(), line.unit_price, line.units_per_pack
    packs = line.quantity if line.unit == "pack" else 0
    pieces = line.quantity if line.unit == "piece" else 0
    count = packs * size + pieces
    if line.product_id:
        product = conn.execute("""SELECT p.* FROM products p JOIN categories c ON c.id=p.category_id
            WHERE p.id=? AND p.active=1 AND c.active=1""", (line.product_id,)).fetchone()
        if not product or (price, size) != (product["unit_price"], product["units_per_pack"]):
            raise HTTPException(409, "مدل، قیمت یا بسته‌بندی تغییر کرده است. فهرست را به‌روز کنید.")
        name = product["name"]
        left = product["stock_packs"] * size + product["loose_units"] - count
        if left < 0:
            raise HTTPException(409, f"موجودی {name} کافی نیست")
        conn.execute("UPDATE products SET stock_packs=?,loose_units=? WHERE id=?",
                     (*divmod(left, size), line.product_id))
    elif not name or not price:
        raise HTTPException(400, "نام و قیمت محصول متفرقه را وارد کنید")
    return (line.product_id or 0, name, packs, pieces, size, price, count * price, line.color.strip())


def digest(code):
    return hashlib.sha256(code.encode()).hexdigest()


def register(app, db, admin, owner, settings, logo_path, cleanup, notify_update):
    with db() as conn:
        migrate(conn)

    def authenticated_agent(authorization: str = Header(default="")):
        with db() as conn:
            agent = conn.execute("SELECT id,name,role FROM sales_agents WHERE digest=? AND active=1",
                                 (digest(authorization.removeprefix("Bearer ")),)).fetchone()
            if not agent:
                raise HTTPException(401, "کد بازاریاب معتبر نیست یا دسترسی لغو شده است")
            return dict(agent)

    def manager(agent=Depends(authenticated_agent)):
        if agent["role"]!="manager":
            raise HTTPException(403,"حسابداری فقط برای مدیر فعال است")
        return agent

    accounting.register(app,db,owner,manager)

    @app.get("/api/admin/sales.apk", dependencies=[Depends(admin)])
    def apk():
        return FileResponse(Path(__file__).resolve().parents[1] / "android" / "haknegar-sales.apk",
                            filename="haknegar-sales.apk", media_type="application/vnd.android.package-archive")

    @app.get("/api/admin/agents", dependencies=[Depends(owner)])
    def agents():
        with db() as conn:
            return [dict(a) for a in conn.execute("SELECT id,name,role FROM sales_agents WHERE active=1 ORDER BY id DESC")]

    @app.post("/api/admin/agents", dependencies=[Depends(owner)])
    def add_agent(payload: Agent):
        if not payload.name.strip():
            raise HTTPException(400, "نام بازاریاب لازم است")
        code = secrets.token_hex(12)
        with db() as conn:
            conn.execute("INSERT INTO sales_agents(name,digest,role) VALUES (?,?,?)", (payload.name.strip(), digest(code),payload.role))
        return {"code": code}

    @app.delete("/api/admin/agents/{agent_id}", dependencies=[Depends(owner)])
    def disable_agent(agent_id: int):
        with db() as conn:
            conn.execute("UPDATE sales_agents SET active=0 WHERE id=?", (agent_id,))
        return {"ok": True}

    @app.get("/api/sales/me")
    def profile(agent=Depends(authenticated_agent)):
        return agent

    @app.get("/api/sales/orders")
    def history(response: Response,agent=Depends(authenticated_agent)):
        response.headers["Cache-Control"]="private, no-store"
        with db() as conn:
            query = """SELECT id,order_number,invoice_number,shop_name,mobile,city,address,instagram,
                shop_phone,status,created_at,notes,payment_method,payment_status,total_price,estimated_ready_date
                FROM orders"""
            args = ()
            if agent["role"] != "manager":
                query += " WHERE id IN (SELECT order_id FROM sales_orders WHERE agent_id=?)"
                args = (agent["id"],)
            return [order_data(conn,row) for row in conn.execute(query+" ORDER BY id DESC", args)]

    def save_invoice(oid, edit, agent=None):
        with db() as conn:
            conn.execute("BEGIN IMMEDIATE")
            updated = edit_invoice(conn, oid, edit, agent)
            revision = order_data(conn, updated)["revision"]
        notify_update(updated)
        return {"ok": True, "revision": revision}

    @app.put("/api/admin/orders/{oid}/invoice", dependencies=[Depends(admin)])
    def admin_edit(oid: int, edit: InvoiceEdit):
        return save_invoice(oid, edit)

    @app.put("/api/sales/orders/{oid}/invoice")
    def sales_edit(oid: int, edit: InvoiceEdit, agent=Depends(authenticated_agent)):
        return save_invoice(oid, edit, agent)

    @app.put("/api/sales/orders/{oid}/sync-invoice")
    def sync_invoice(oid: int, payload: OfflineEdit, agent=Depends(authenticated_agent)):
        with db() as conn:
            conn.execute("BEGIN IMMEDIATE")
            def receipt(request_id):
                return conn.execute("""SELECT revision FROM invoice_receipts
                    WHERE agent_id=? AND request_id=? AND order_id=?""",
                    (agent["id"],request_id,oid)).fetchone()

            saved = receipt(payload.request_id)
            if saved:
                return {"request_id":payload.request_id, "revision":saved["revision"], "ok":True}
            # A previous save may have committed while the phone was replacing its pending copy.
            edit = payload.invoice
            for previous in reversed(payload.previous):
                saved = receipt(previous)
                if saved:
                    edit = edit.model_copy(update={"revision":saved["revision"]})
                    break
            updated = edit_invoice(conn,oid,edit,agent)
            revision = order_data(conn,updated)["revision"]
            conn.execute("INSERT INTO invoice_receipts VALUES (?,?,?,?)",
                         (agent["id"],payload.request_id,oid,revision))
        notify_update(updated)
        return {"request_id":payload.request_id,"revision":revision,"ok":True}

    @app.post("/api/sales/orders")
    def submit(payload: str = Form(...), photos: list[UploadFile] = File(default=[]),
               agent=Depends(authenticated_agent)):
        try:
            sale = Sale.model_validate_json(payload)
        except ValidationError:
            raise HTTPException(400, "تعداد، قیمت، نام مشتری و مشخصات کالاها را بررسی کنید")
        if not sale.customer.strip() or len(photos) > 6:
            raise HTTPException(400, "نام مشتری لازم است و حداکثر ۶ عکس مجاز است")
        images = [prepare_image(photo) for photo in photos]
        with db() as conn:
            conn.execute("BEGIN IMMEDIATE")
            existing = conn.execute("""SELECT o.order_number,o.total_price FROM orders o
              JOIN sales_orders s ON s.order_id=o.id WHERE s.agent_id=? AND s.request_id=?""",
              (agent["id"], sale.request_id)).fetchone()
            if existing:
                return {**dict(existing), "request_id": sale.request_id}
            lines = [reserve(conn, line) for line in sale.items]
            total = sum(line[6] for line in lines)
            if total > 9007199254740991:
                raise HTTPException(400, "مبلغ سفارش بیش از حد مجاز است")
            number = "HJ-S-" + secrets.token_hex(8).upper()
            oid = conn.execute("""INSERT INTO orders(order_number,mobile,shop_name,address,city,shop_phone,
              notes,payment_method,payment_status,status,total_price,created_at)
              VALUES (?,'',?,'','','',?,'sales','pending','new',?,?)""",
              (number, sale.customer.strip(), sale.notes, total, datetime.now(timezone.utc).isoformat())).lastrowid
            conn.execute("INSERT INTO sales_orders VALUES (?,?,?,?)", (oid, agent["id"], sale.request_id, sale.engraving))
            conn.executemany("""INSERT INTO order_items(order_id,product_id,product_name,packs,pieces,
              units_per_pack,unit_price,line_total,color) VALUES (?,?,?,?,?,?,?,?,?)""",
              [(oid, *line) for line in lines])
            conn.executemany("INSERT INTO engraving_photos VALUES (?,?,?)",
                             [(oid, pos, image) for pos, image in enumerate(images)])
            return {"order_number": number, "total_price": total, "request_id": sale.request_id}

    @app.get("/api/admin/orders/{oid}/engraving/{position}", dependencies=[Depends(admin)])
    def photo(oid: int, position: int):
        with db() as conn:
            image = conn.execute("SELECT jpeg FROM engraving_photos WHERE order_id=? AND position=?",
                                 (oid, position)).fetchone()
            if not image:
                raise HTTPException(404, "عکس پیدا نشد")
            return Response(image[0], media_type="image/jpeg", headers={"Cache-Control": "private, no-store"})

    def render(query, args, period=None,encoded=False):
        cleanup()
        with db() as conn:
            rows = [order_data(conn, row) for row in conn.execute(query, args)]
            if not rows:
                raise HTTPException(404, "سفارشی پیدا نشد")
            def attachments(order):
                for row in conn.execute("SELECT jpeg FROM engraving_photos WHERE order_id=? ORDER BY position",
                                        (order["id"],)):
                    yield io.BytesIO(row[0])
                logo = logo_path(order["logo_url"])
                if logo and logo.is_file() and logo.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp"):
                    yield logo
            content = order_pdf(rows, settings(), attachments, period)
        headers = {"Cache-Control": "private, no-store"}
        if period:
            return report_response(content,"orders",encoded)
        return Response(content, media_type="application/pdf", headers=headers)

    @app.get("/api/admin/orders/{oid}/invoice.pdf", dependencies=[Depends(admin)])
    def invoice(oid: int):
        return render("SELECT * FROM orders WHERE id=?", (oid,))

    def range_report(start, end, agent_id=None,encoded=False):
        accounting.validate(start,end)
        def midnight(day):
            return datetime.combine(day, time.min, tzinfo=TEHRAN).astimezone(timezone.utc).isoformat()
        args = [midnight(start), midnight(end + timedelta(days=1))]
        query = "SELECT * FROM orders WHERE created_at>=? AND created_at<?"
        if agent_id is not None:
            query += " AND id IN (SELECT order_id FROM sales_orders WHERE agent_id=?)"
            args.append(agent_id)
        return render(query+" ORDER BY created_at,id", args, (start,end),encoded)

    @app.get("/api/sales/order-sheet")
    @app.get("/api/sales/report.pdf")
    def mobile_report(start: date, end: date, encoded: bool=False, agent=Depends(authenticated_agent)):
        return range_report(start,end,None if agent["role"]=="manager" else agent["id"],encoded)

    @app.get("/api/admin/order-sheet", dependencies=[Depends(admin)])
    @app.get("/api/admin/report.pdf", dependencies=[Depends(admin)])
    def report(start: date, end: date,encoded: bool=False):
        return range_report(start,end,encoded=encoded)
