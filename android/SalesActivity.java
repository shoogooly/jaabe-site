package ir.jaabehaknegar.sales;

import android.app.Activity;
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
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) {
                return !HOME.equals(r.getUrl().toString());
            }
            @Override public void onReceivedError(WebView w, WebResourceRequest r, WebResourceError error) {
                if (r.isForMainFrame()) {
                    w.loadData("<html dir=rtl lang=fa><meta name=viewport content='width=device-width'><body style='padding:40px;text-align:center'><p>اتصال به حک نگار برقرار نشد.</p><a href='"+HOME+"'>تلاش دوباره</a></body></html>", "text/html; charset=utf-8", "UTF-8");
                }
            }
        });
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
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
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
        web.destroy();
        CaptureProvider.file(this).delete();
        super.onDestroy();
    }
}
