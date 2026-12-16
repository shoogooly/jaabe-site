"""Income uses the last transition into delivered. Old deliveries are marked estimated."""
from datetime import datetime, date
from io import BytesIO

from fastapi import Depends, HTTPException, Response
from pydantic import BaseModel, Field
import jdatetime
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase.pdfmetrics import stringWidth

if __package__:
    from .order_pdf import report_response, TEHRAN, FONT, BROWN, GOLD, PAPER, rtl, jalali, number
else:
    from order_pdf import report_response, TEHRAN, FONT, BROWN, GOLD, PAPER, rtl, jalali, number


class Expense(BaseModel):
    request_id: str = Field(pattern=r"^[a-f0-9]{32}$")
    title: str = Field(min_length=1, max_length=120)
    amount: int = Field(strict=True, gt=0, le=10**13)
    day: date


def migrate(conn):
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS expenses(
            id INTEGER PRIMARY KEY, request_id TEXT NOT NULL UNIQUE, title TEXT NOT NULL,
            day TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0));
        CREATE INDEX IF NOT EXISTS expenses_day ON expenses(day);
        CREATE TABLE IF NOT EXISTS order_delivery(
            order_id INTEGER PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
            day TEXT NOT NULL);
        CREATE TRIGGER IF NOT EXISTS capture_delivery AFTER UPDATE OF status ON orders
        WHEN NEW.status='delivered' AND OLD.status<>'delivered'
        BEGIN
            INSERT OR REPLACE INTO order_delivery(order_id,day)
            VALUES(NEW.id,date('now','+210 minutes'));
        END;
    """)


def validate(start, end):
    if start>end or start.year<1900 or end.year>2200:
        raise HTTPException(400,"بازهٔ تاریخ معتبر نیست")


def statement(conn, start, end):
    validate(start,end)
    args = (start.isoformat(),end.isoformat())
    rows = [dict(row) for row in conn.execute("""
        SELECT COALESCE(NULLIF(o.invoice_number,''),o.order_number) AS ref, COALESCE(NULLIF(o.shop_name,''),o.mobile) AS title,
               o.total_price AS amount, 'income' AS kind, d.day IS NULL AS estimated,
               COALESCE(d.day,date(o.created_at,'+210 minutes')) AS business_day
        FROM orders o LEFT JOIN order_delivery d ON d.order_id=o.id
        WHERE o.status='delivered' AND COALESCE(d.day,date(o.created_at,'+210 minutes')) BETWEEN ? AND ?
        UNION ALL
        SELECT request_id,title,amount,'expense',0,day FROM expenses WHERE day BETWEEN ? AND ?
        ORDER BY business_day DESC,ref
    """,args+args)]
    income = sum(r["amount"] for r in rows if r["kind"]=="income")
    cost = sum(r["amount"] for r in rows if r["kind"]=="expense")
    a,b = [jdatetime.date.fromgregorian(date=day) for day in (start,end)]
    months = (b.year-a.year)*12+b.month-a.month+1
    return dict(rows=rows, income=income, expenses=cost, profit=income-cost, months=months,
                average=(income+months//2)//months, start=start, end=end)


def statement_pdf(data):
    buf=BytesIO()
    doc=Canvas(buf,pagesize=A4)
    doc.setTitle("صورت حساب حک نگار")
    w,h=A4
    def bar(y,height,color):
        doc.setFillColor(color)
        doc.rect(28,h-y-height,w-56,height,fill=1,stroke=0)
    def text(x,y,value,size=10,color=BROWN):
        doc.setFillColor(color)
        doc.setFont(FONT,size)
        doc.drawRightString(x,h-y,rtl(value))
    def header():
        bar(28,48,BROWN)
        text(w-40,58,"صورت حساب حک نگار",16,PAPER)
        text(275,57,"از "+jalali(data["start"])+" تا "+jalali(data["end"]),11,GOLD)
        bar(82,52,PAPER)
        for i,(name,key) in enumerate([("درآمد","income"),("هزینه","expenses"),("سود / زیان","profit"),("میانگین ماهانه","average")]):
            x=w-40-i*134
            text(x,101,name)
            amount=data[key]
            text(x,122,number(abs(amount))+(" زیان" if amount<0 else ""),11)
        text(w-30,152,"مبالغ به تومان   |   میانگین بر اساس "+number(data["months"])+" ماه شمسی شامل ماه‌های بدون درآمد و ماه‌های ناقص",9)
        bar(164,24,BROWN)
        for x,title in [(555,"تاریخ"),(450,"نوع"),(388,"شرح و شماره فاکتور"),(145,"مبلغ")]:
            text(x,180,title,10,PAPER)
        text(w-28,h-23,"تاریخ تقریبی بر اساس زمان ثبت سفارش‌های قدیمی است.",9)
        text(83,h-23,"صفحه "+number(doc.getPageNumber()),9)
    header()
    y=188
    for i,r in enumerate(data["rows"]):
        income=r["kind"]=="income"
        lines=[]
        line=""
        for char in r["title"]:
            if char=="\n" or stringWidth(rtl(line+char),FONT,10)>225:
                lines.append(line)
                line=""
            if char!="\n":
                line+=char
        lines.append(line)
        if income:
            lines.append(r["ref"])
        row_height=14*len(lines)+10
        if y+row_height>h-44:
            doc.showPage()
            header()
            y=188
        bar(y,row_height,PAPER if i%2 else "#FFFFFF")
        text(555,y+16,jalali(date.fromisoformat(r["business_day"]))+(" تقریبی" if r["estimated"] else ""),9)
        text(450,y+16,"درآمد" if income else "هزینه")
        for j,value in enumerate(lines):
            text(388,y+16+14*j,value)
        text(145,y+16,number(r["amount"]))
        y+=row_height
    if not data["rows"]:
        text(w-40,215,"در این بازه تراکنشی ثبت نشده است.")
    doc.save()
    return buf.getvalue()


def register(app,db,owner,manager):
    with db() as conn:
        migrate(conn)

    @app.post("/api/admin/accounting/expenses",dependencies=[Depends(owner)])
    @app.post("/api/sales/accounting/expenses",dependencies=[Depends(manager)])
    def expense(payload: Expense):
        validate(payload.day,payload.day)
        title=payload.title.strip()
        if not title:
            raise HTTPException(400,"عنوان هزینه لازم است")
        values=(payload.request_id,title,payload.amount,payload.day.isoformat())
        with db() as conn:
            conn.execute("INSERT OR IGNORE INTO expenses(request_id,title,amount,day) VALUES(?,?,?,?)",values)
            row=conn.execute("SELECT request_id,title,amount,day FROM expenses WHERE request_id=?",(payload.request_id,)).fetchone()
            if tuple(row)!=values:
                raise HTTPException(409,"شناسه هزینه تکراری است")
        return {"request_id":payload.request_id,"recorded":True}

    @app.get("/api/admin/accounting",dependencies=[Depends(owner)])
    @app.get("/api/sales/accounting",dependencies=[Depends(manager)])
    def ledger(start: date,end: date,response: Response):
        response.headers["Cache-Control"]="private, no-store"
        with db() as conn:
            return statement(conn,start,end)

    @app.get("/api/admin/accounting/statement",dependencies=[Depends(owner)])
    @app.get("/api/sales/accounting/statement",dependencies=[Depends(manager)])
    @app.get("/api/admin/accounting/report.pdf",dependencies=[Depends(owner)])
    @app.get("/api/sales/accounting/report.pdf",dependencies=[Depends(manager)])
    def report(start: date,end: date,encoded: bool=False):
        with db() as conn:
            data=statement(conn,start,end)
        return report_response(statement_pdf(data),"statement",encoded)
