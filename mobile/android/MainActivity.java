package com.zhuqie123.yanpi.preview;

import android.app.Activity;
import android.os.Bundle;
import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;
import android.webkit.*;
import android.widget.Toast;
import android.widget.FrameLayout;
import android.view.View;
import java.io.*;
import java.util.Collections;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private WebView web;
    private ValueCallback<Uri[]> pending;
    private String backup;

    private static WebResourceResponse blocked() {
        return new WebResourceResponse("text/plain","utf-8",404,"Not Found",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    @Override public void onCreate(Bundle state) {
        boolean dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        if (dark) setTheme(android.R.style.Theme_Material_NoActionBar);
        super.onCreate(state);
        web = new WebView(this);
        // WebView ignores padding on some Android releases. Inset its container instead.
        FrameLayout frame = new FrameLayout(this);
        int surface = dark ? 0xff131a26 : 0xfff6f8fb;
        frame.setBackgroundColor(surface);
        web.setBackgroundColor(surface);
        getWindow().setStatusBarColor(surface);
        getWindow().setNavigationBarColor(surface);
        frame.setSystemUiVisibility(dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        frame.addView(web);
        setContentView(frame);
        frame.setOnApplyWindowInsetsListener((view,insets) -> {
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                            insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptCookie(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!"https".equals(uri.getScheme())) return blocked();
                // Only the optional, user-configured AI API can require cross-origin fetch.
                if (!HOST.equals(uri.getHost())) return request.isForMainFrame() ? blocked() : null;
                String path = uri.getPath();
                if (path == null || !path.matches("/[a-z0-9-]+\\.(html|js|css|png|svg|webmanifest)")) return blocked();
                String mime = path.endsWith(".js") ? "text/javascript" :
                        path.endsWith(".css") ? "text/css" :
                        path.endsWith(".png") ? "image/png" :
                        path.endsWith(".svg") ? "image/svg+xml" :
                        path.endsWith(".webmanifest") ? "application/manifest+json" : "text/html";
                try {
                    return new WebResourceResponse(mime, mime.startsWith("image/") ? null : "utf-8",
                            getAssets().open(path.substring(1)));
                } catch (IOException e) { return blocked(); }
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                                       FileChooserParams params) {
                if (pending != null) pending.onReceiveValue(null);
                pending = callback;
                Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*")
                        .addCategory(Intent.CATEGORY_OPENABLE);
                startActivityForResult(pick, 1);
                return true;
            }
        });
        web.addJavascriptInterface(new Object() {
            @JavascriptInterface public boolean preview() {
                return getPackageName().endsWith(".preview");
            }
            @JavascriptInterface public void releases() {
                runOnUiThread(() -> {
                    try {
                        Uri url = Uri.parse("https://github.com/zhuqie123/Pi312-public/releases/latest");
                        startActivity(new Intent(Intent.ACTION_VIEW,url));
                    } catch (android.content.ActivityNotFoundException e) { toast("请安装浏览器后再打开发布页。"); }
                });
            }
            @JavascriptInterface public void save(String json) {
                runOnUiThread(() -> {
                    if (backup != null) return;
                    backup = json;
                    Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                            .addCategory(Intent.CATEGORY_OPENABLE).setType("application/json")
                            .putExtra(Intent.EXTRA_TITLE,"研pi备份.json");
                    startActivityForResult(intent, 2);
                });
            }
        }, "YanPiSave");
        web.loadUrl("https://" + HOST + "/index.html");
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code,result,data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (uri != null && !"content".equals(uri.getScheme())) uri = null;
        if (code == 1 && pending != null) {
            pending.onReceiveValue(uri == null ? null : new Uri[]{uri});
            pending = null;
        }
        if (code == 2 && backup != null) {
            String text = backup;
            backup = null;
            if (uri == null) return;
            final Uri target = uri;
            new Thread(() -> {
                try (OutputStream out = getContentResolver().openOutputStream(target,"wt")) {
                    if (out == null) throw new IOException();
                    out.write(text.getBytes("UTF-8"));
                    toast("已导出备份");
                } catch (IOException | SecurityException e) { toast("未能导出，请检查存储空间和权限。"); }
            }).start();
        }
    }
    private void toast(String text) {
        runOnUiThread(() -> Toast.makeText(this,text,Toast.LENGTH_SHORT).show());
    }
    @Override public void onBackPressed() {
        web.evaluateJavascript("(()=>{const d=document.querySelector('dialog[open]');if(d){d.close();return true}if(document.querySelector('article')||!document.querySelector('nav [data-go=library][aria-current=page]')){document.querySelector('#logo').click();return true}return false})()",
                handled -> { if (!"true".equals(handled)) moveTaskToBack(true); });
    }
    @Override protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
