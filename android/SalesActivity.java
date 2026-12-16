package ir.jaabehaknegar.sales;

import android.app.Activity;
import java.io.*;
import java.util.Map;
import java.util.HashMap;
import javax.net.ssl.HttpsURLConnection;
import android.content.*;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.webkit.*;
import android.widget.Toast;

public class SalesActivity extends Activity {
    private static final String HOME = "https://jaabehaknegar.ir/sales";
    private WebView web;
    private ValueCallback<Uri[]> pending;
    private static final int CAPTURE = 41, PICK = 42;
    private static final int GRANTS = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(0xff291912);
        web = new WebView(this);
        setContentView(web);
        WebSettings settings = web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        OrderSync.attach(web);
        web.addJavascriptInterface(new SalesBridge(), "SalesDevice");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) {
                return !HOME.equals(r.getUrl().toString());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest r) {
                Uri uri=r.getUrl();
                String path=uri.getPath();
                if (!"https".equals(uri.getScheme()) || !"jaabehaknegar.ir".equals(uri.getHost()) ||
                    path==null || path.contains("..") || (r.isForMainFrame() && !HOME.equals(uri.toString()))) return blocked();
                if (path.startsWith("/api/") || path.startsWith("/uploads/")) return null;
                if (path.equals("/sales")) path="/index.html";
                String mime=path.endsWith(".js") ? "application/javascript" :
                    path.endsWith(".css") ? "text/css" : path.endsWith(".html") ? "text/html" :
                    path.endsWith(".woff2") ? "font/woff2" : path.endsWith(".woff") ? "font/woff" :
                    path.endsWith(".ttf") ? "font/ttf" : path.endsWith(".webp") ? "image/webp" : "image/png";
                try {
                    WebResourceResponse result = new WebResourceResponse(mime, "UTF-8", getAssets().open(path.substring(1)));
                    if (path.endsWith(".html")) {
                        Map<String,String> headers=new HashMap<String,String>();
                        headers.put("Content-Security-Policy","default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-src 'none'; object-src 'none'; base-uri 'none'");
                        headers.put("Cache-Control","no-store");
                        result.setResponseHeaders(headers);
                    }
                    return result;
                } catch(IOException missing) { return blocked(); }
            }
            private WebResourceResponse blocked() {
                return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",null,new ByteArrayInputStream(new byte[0]));
            }
        });
        OrderSync.kick(getApplicationContext(),"",false);
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (!HOME.equals(w.getUrl())) return false;
                if (pending != null) pending.onReceiveValue(null);
                pending = callback;
                boolean camera = params.isCaptureEnabled();
                Intent intent;
                if (camera) {
                    CaptureProvider.file(SalesActivity.this).delete();
                    intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                    intent.putExtra(MediaStore.EXTRA_OUTPUT, CaptureProvider.PHOTO);
                    intent.setClipData(ClipData.newRawUri("photo", CaptureProvider.PHOTO));
                    intent.addFlags(GRANTS);
                } else {
                    intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE);
                    intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                }
                try { startActivityForResult(intent, camera ? CAPTURE : PICK); }
                catch (RuntimeException e) {
                    pending = null;
                    callback.onReceiveValue(null);
                    Toast.makeText(SalesActivity.this, "دوربین یا گالری در دسترس نیست", Toast.LENGTH_LONG).show();
                }
                return true;
            }
        });
        web.loadUrl(HOME);
    }
    private static final int REPORT = 43;
    private String reportPath, reportKey;

    private class SalesBridge {
        @JavascriptInterface public boolean store(String json) {
            Context app=getApplicationContext();
            if (!OrderSync.save(app,json)) return false;
            OrderSync.kick(app,"",false);
            return true;
        }
        @JavascriptInterface public boolean discardEdit(String key,String id) {
            return OrderSync.discardEdit(getApplicationContext(),key,id);
        }
        @JavascriptInterface public String list(String key) {
            return OrderSync.pending(getApplicationContext(),key);
        }
        @JavascriptInterface public void sync(String key,boolean manual) {
            OrderSync.kick(getApplicationContext(),key,manual);
        }
        @JavascriptInterface public void report(final String key,final String start,final String end,final boolean accounting) {
            if (!key.matches("[a-f0-9]{24}") || !start.matches("\\d{4}-\\d{2}-\\d{2}") ||
                    !end.matches("\\d{4}-\\d{2}-\\d{2}")) return;
            runOnUiThread(new Runnable(){ public void run(){
                reportPath=(accounting ? "accounting/statement" : "order-sheet")+"?start="+start+"&end="+end+"&encoded=true";
                reportKey=key;
                Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/pdf");
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.putExtra(Intent.EXTRA_TITLE,(accounting?"statement-":"orders-")+start+"-"+end+".pdf");
                try { startActivityForResult(i,REPORT); }
                catch(ActivityNotFoundException e){ message("امکان انتخاب فایل وجود ندارد"); }
            }});
        }
    }
    private void message(final String value) {
        runOnUiThread(new Runnable(){public void run(){
            Toast.makeText(getApplicationContext(),value,Toast.LENGTH_LONG).show();
        }});
    }
    private void download(final Uri dest, final String path, final String key) {
        new Thread(new Runnable(){ public void run(){
            HttpsURLConnection c=null;
            try {
                c=OrderSync.connect(path,key);
                int status=c.getResponseCode();
                if(status!=200){
                    message(status==404?"سفارشی در این بازه پیدا نشد":status==401?"کد ورود را بررسی کنید":"دریافت گزارش ممکن نشد");
                    return;
                }
                byte[] pdf;
                try(InputStream in=c.getInputStream(); ByteArrayOutputStream bytes=new ByteArrayOutputStream()){
                    byte[] buf=new byte[16384];
                    int n;
                    while((n=in.read(buf))!=-1) bytes.write(buf,0,n);
                    if (c.getContentType()!=null && c.getContentType().startsWith("application/json")) {
                        String value=new org.json.JSONObject(bytes.toString("UTF-8")).getString("pdf");
                        pdf=android.util.Base64.decode(value,android.util.Base64.DEFAULT);
                    } else pdf=bytes.toByteArray();
                }
                if (pdf.length<5 || !new String(pdf,0,5,"US-ASCII").equals("%PDF-"))
                    throw new IOException("invalid document");
                try(OutputStream out=getContentResolver().openOutputStream(dest,"wt")) {
                    out.write(pdf);
                }
                message("گزارش ذخیره شد");
            } catch(Exception e) { message("گزارش ذخیره نشد. اتصال و فضای گوشی را بررسی کنید."); }
            finally { if (c!=null) c.disconnect(); }
        }}).start();
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == REPORT) {
            if (result==RESULT_OK && data!=null && data.getData()!=null && reportKey!=null)
                download(data.getData(),reportPath,reportKey);
            reportKey=null;
            return;
        }
        if (request == CAPTURE) revokeUriPermission(CaptureProvider.PHOTO, GRANTS);
        if (pending == null) return;
        Uri[] files = null;
        if (result == RESULT_OK) {
            if (request == CAPTURE && CaptureProvider.file(this).length() > 0) files = new Uri[]{CaptureProvider.PHOTO};
            else if (request == PICK && data != null) {
                ClipData clip = data.getClipData();
                if (clip != null) {
                    files = new Uri[clip.getItemCount()];
                    for (int i=0; i<files.length; i++) files[i] = clip.getItemAt(i).getUri();
                } else if (data.getData() != null) files = new Uri[]{data.getData()};
                if (files != null) for (Uri uri : files) {
                    if (uri == null || !"content".equals(uri.getScheme()) || CaptureProvider.PHOTO.getAuthority().equals(uri.getAuthority())) {
                        files = null;
                        break;
                    }
                }
            }
        }
        pending.onReceiveValue(files);
        pending = null;
    }
    @Override public void onBackPressed() {
        web.evaluateJavascript("if (window.salesBack) window.salesBack(); else false", new ValueCallback<String>() {
            public void onReceiveValue(String handled) {
                if (!"true".equals(handled)) finish();
            }
        });
    }
    @Override public void onDestroy() {
        web.removeJavascriptInterface("SalesDevice");
        web.destroy();
        CaptureProvider.file(this).delete();
        super.onDestroy();
    }
}
