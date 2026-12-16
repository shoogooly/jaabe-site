package ir.jaabehaknegar.sales;

import android.app.job.*;
import android.content.*;
import android.util.Base64;
import org.json.*;
import java.io.*;
import java.net.*;
import java.util.*;
import java.util.concurrent.*;
import javax.net.ssl.HttpsURLConnection;

/** Durable private outbox. The only deletion path is a matching server receipt. */
public class OrderSync extends JobService {
    private static final ExecutorService worker = Executors.newSingleThreadExecutor();
    private static final int JOB = 419;
    private static volatile boolean stopped;
    private static final java.util.concurrent.atomic.AtomicBoolean queued = new java.util.concurrent.atomic.AtomicBoolean();
    private static volatile java.lang.ref.WeakReference<android.webkit.WebView> view;
    static void attach(android.webkit.WebView web) {
        view = new java.lang.ref.WeakReference<android.webkit.WebView>(web);
    }
    private static void changed(){
        final android.webkit.WebView web=view==null ? null : view.get();
        if(web!=null) web.post(new Runnable(){public void run(){
            if(web.isAttachedToWindow()) web.evaluateJavascript("window.dispatchEvent(new Event('sales-delivery'))",null);
        }});
    }
    private static File folder(Context context) {
        return new File(context.getFilesDir(), "outbox");
    }
    private static File[] entries(Context context) {
        File[] files = folder(context).listFiles(new FilenameFilter() {
            public boolean accept(File dir, String name) { return name.endsWith(".json"); }
        });
        if (files == null) return new File[0];
        Arrays.sort(files);
        return files;
    }
    private static byte[] read(InputStream stream, int limit) throws IOException {
        try (InputStream in = stream; ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
            byte[] buf = new byte[16384];
            int len;
            while ((len=in.read(buf))!=-1) {
                if (bytes.size()+len>limit) throw new IOException("size");
                bytes.write(buf,0,len);
            }
            return bytes.toByteArray();
        }
    }
    private static JSONObject load(File file) throws Exception {
        return new JSONObject(new String(read(new FileInputStream(file), 28*1024*1024),"UTF-8"));
    }
    private static SharedPreferences state(Context ctx) {
        return ctx.getSharedPreferences("delivery", MODE_PRIVATE);
    }
    static synchronized boolean save(Context ctx, String json) {
        File temp = null;
        try {
            JSONObject record = new JSONObject(json);
            String key = record.getString("key");
            String id = record.getJSONObject("payload").getString("request_id");
            if (!key.matches("[0-9a-f]{24}") || !id.matches("[0-9a-f]{32}")) return false;
            File dir = folder(ctx);
            if (!dir.isDirectory() && !dir.mkdirs()) return false;
            for (File file : entries(ctx)) if (file.getName().endsWith("-"+id+".json")) return true;
            boolean invoice = "edit".equals(record.optString("kind"));
            String name = invoice ? "edit-"+UUID.nameUUIDFromBytes(key.getBytes("UTF-8"))+"-"+record.getJSONObject("payload").getInt("order_id")
                                  : System.currentTimeMillis()+"-"+id;
            temp = new File(dir,name+".tmp");
            byte[] data = json.getBytes("UTF-8");
            if (data.length>28*1024*1024) return false;
            try (FileOutputStream stream = new FileOutputStream(temp)) {
                stream.write(data);
                stream.getFD().sync();
            }
            File target = new File(dir,name+".json");
            if (!temp.renameTo(target)) return false;
            if (invoice) state(ctx).edit().remove(target.getName()).commit();
        } catch (Exception e) { return false; }
        finally { if (temp!=null && temp.exists()) temp.delete(); }
        return true;
    }
    static String pending(Context ctx,String key) {
        JSONArray result = new JSONArray();
        for (File file : entries(ctx)) {
            try {
                JSONObject record = load(file);
                if (!key.equals(record.getString("key"))) continue;
                record.remove("key");
                record.put("photoCount",record.getJSONArray("photos").length());
                record.remove("photos");
                record.put("error",state(ctx).getString(file.getName(),""));
                result.put(record);
            } catch (Exception e) {
                if (file.exists()) return "null";
            }
        }
        return result.toString();
    }
    static HttpsURLConnection connect(String path, String key) throws Exception {
        HttpsURLConnection c=(HttpsURLConnection)new URL("https://jaabehaknegar.ir/api/sales/"+path).openConnection();
        c.setInstanceFollowRedirects(false);
        c.setConnectTimeout(12000);
        c.setReadTimeout(45000);
        c.setUseCaches(false);
        c.setRequestProperty("Authorization","Bearer "+key);
        return c;
    }
    // A replacement may arrive during the HTTP request. Only finish the exact revision sent.
    private static synchronized void finish(Context ctx,File file,String id,String error) throws Exception {
        if (!id.equals(load(file).getJSONObject("payload").getString("request_id"))) return;
        if (error!=null) {
            state(ctx).edit().putString(file.getName(),error).apply();
            return;
        }
        if (!file.delete()) throw new IOException("cleanup");
        state(ctx).edit().remove(file.getName()).apply();
    }
    static synchronized boolean discardEdit(Context ctx,String key,String id) {
        try {
            for (File file:entries(ctx)) {
                if (!file.getName().startsWith("edit-")) continue;
                JSONObject record=load(file);
                if (key.equals(record.getString("key")) && id.equals(record.getJSONObject("payload").getString("request_id"))
                        && state(ctx).contains(file.getName())) {
                    finish(ctx,file,id,null);
                    return true;
                }
            }
        } catch(Exception ignored) {}
        return false;
    }
    private static void send(Context ctx,File file) throws Exception {
        JSONObject data=load(file);
        JSONObject order=data.getJSONObject("payload");
        String id=order.getString("request_id");
        boolean expense="expense".equals(data.optString("kind"));
        boolean edit="edit".equals(data.optString("kind"));
        String path=edit ? "orders/"+order.getInt("order_id")+"/sync-invoice" : expense ? "accounting/expenses" : "orders";
        HttpsURLConnection c=connect(path,data.getString("key"));
        try {
            String boundary="sales-"+id;
            c.setRequestMethod(edit ? "PUT" : "POST");
            c.setDoOutput(true);
            if (expense || edit) {
                c.setRequestProperty("Content-Type","application/json");
                try(OutputStream out=c.getOutputStream()) {
                    out.write(order.toString().getBytes("UTF-8"));
                }
            } else {
                c.setRequestProperty("Content-Type","multipart/form-data; boundary="+boundary);
                c.setChunkedStreamingMode(16384);
                try (DataOutputStream out=new DataOutputStream(new BufferedOutputStream(c.getOutputStream()))) {
                    out.writeBytes("--"+boundary+"\r\nContent-Disposition: form-data; name=\"payload\"\r\n\r\n");
                    out.write(order.toString().getBytes("UTF-8"));
                    JSONArray photos=data.getJSONArray("photos");
                    for (int i=0;i<photos.length();i++) {
                        out.writeBytes("\r\n--"+boundary+"\r\nContent-Disposition: form-data; name=\"photos\"; filename=\"photo.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n");
                        out.write(Base64.decode(photos.getString(i),Base64.DEFAULT));
                    }
                    out.writeBytes("\r\n--"+boundary+"--\r\n");
                }
            }
            int status=c.getResponseCode();
            if (status==200) {
                JSONObject receipt=new JSONObject(new String(read(c.getInputStream(),65536),"UTF-8"));
                boolean confirmed=edit ? receipt.optBoolean("ok") && receipt.optString("revision").length()==64 : expense ? receipt.optBoolean("recorded") : receipt.optString("order_number").startsWith("HJ-S-");
                if (!id.equals(receipt.optString("request_id")) || !confirmed)
                    throw new IOException("receipt");
                finish(ctx,file,id,null);
            } else if (status==400 || status==401 || status==403 || status==409 || status==413 || status==422) {
                String message="نیاز به بررسی سفارش یا دسترسی بازاریاب";
                try {
                    Object detail=new JSONObject(new String(read(c.getErrorStream(),65536),"UTF-8")).opt("detail");
                    if (detail instanceof String) message=(String)detail;
                } catch (Exception ignored) {}
                finish(ctx,file,id,message);
            } else throw new IOException("network");
        } finally { c.disconnect(); }
    }
    // A persisted, network-constrained job survives activity destruction and reboot.
    static void schedule(Context ctx) {
        if (entries(ctx).length==0) return;
        JobScheduler scheduler=(JobScheduler)ctx.getSystemService(JOB_SCHEDULER_SERVICE);
        if (scheduler.getPendingJob(JOB)==null) {
            scheduler.schedule(new JobInfo.Builder(JOB,new ComponentName(ctx,OrderSync.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true)
                .setBackoffCriteria(30000,JobInfo.BACKOFF_POLICY_EXPONENTIAL).build());
        }
    }
    private static boolean flush(Context ctx,boolean job) {
        boolean retry=false;
        for (File f:entries(ctx)) {
            if (job && stopped) return true;
            if (state(ctx).contains(f.getName())) continue;
            try { send(ctx,f); changed(); }
            catch (Exception e) { retry=true; }
        }
        for (File f:entries(ctx)) if (!state(ctx).contains(f.getName())) return true;
        return retry;
    }
    static void kick(final Context ctx, String key, boolean manual) {
        if (manual) {
            for (File f:entries(ctx)) {
                try {
                    if (!f.getName().startsWith("edit-") && key.equals(load(f).getString("key"))) state(ctx).edit().remove(f.getName()).apply();
                } catch (Exception ignored) {}
            }
        }
        if (entries(ctx).length==0) return;
        try { schedule(ctx); } catch(RuntimeException ignored) { /* foreground retries remain available */ }
        if (queued.compareAndSet(false,true)) {
            worker.execute(new Runnable(){ public void run(){
                queued.set(false);
                flush(ctx,false);
            } });
        }
    }
    @Override public boolean onStartJob(final JobParameters params) {
        stopped=false;
        worker.execute(new Runnable(){public void run(){
            boolean retry=flush(OrderSync.this,true);
            if (!stopped) jobFinished(params,retry);
        }});
        return true;
    }
    @Override public boolean onStopJob(JobParameters params) { stopped=true;return true; }
}
