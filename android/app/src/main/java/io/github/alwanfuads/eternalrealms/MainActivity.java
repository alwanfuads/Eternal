package io.github.alwanfuads.eternalrealms;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Arrays;
import java.util.Collection;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Full-screen WebView. A launcher page brings the game up to date (see Patch), then the game runs from the device, also without internet. */
public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net", LAUNCHER = "https://" + HOST + "/launcher/index.html", GAME = "https://" + HOST + "/index.html";
    private static final Map<String, String> TYPES = Map.of(
            "html", "text/html", "js", "text/javascript", "css", "text/css", "json", "application/json", "webp", "image/webp",
            "png", "image/png", "glb", "model/gltf-binary", "ktx2", "image/ktx2", "wasm", "application/wasm", "mp3", "audio/mpeg");
    /** time in the background after which the game looks for an update again */
    private static final long STALE = 15 * 60_000;

    private final ExecutorService work = Executors.newSingleThreadExecutor();
    private WebView web; private Patch patch; private boolean launching, asked; private long left, drawn; private PermissionRequest microphone;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        patch = new Patch(getFilesDir(), BuildConfig.PATCH_URL);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.dark));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " EternalRealmsApp/" + BuildConfig.VERSION_CODE);
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        setContentView(web);
        launch();
    }

    // ---- update

    private void launch() { launching = true; asked = false; web.loadUrl(LAUNCHER); }

    private void play() { if (isDestroyed()) return; launching = false; web.loadUrl(GAME); }

    /** the launcher page is showing: look for a new release, fetch what differs, play */
    private void update() {
        say("Checking for updates", "");
        work.execute(() -> {
            try {
                Patch.Release r = patch.newest();
                if (r.shell > BuildConfig.VERSION_CODE) { ask("A new version of the app is required", "Download and install it once. Your progress is kept.", "get"); return; }
                Collection<Patch.Entry> need = patch.missing(r);
                if (!need.isEmpty()) {
                    if (getFilesDir().getUsableSpace() < Patch.room(need) + (64L << 20)) { ask("Not enough storage", "Free up at least " + mb(Patch.room(need) + (64L << 20)) + " and try again.", "retry"); return; }
                    String what = patch.installed() == null ? "Downloading game data" : "Updating to version " + r.version;
                    patch.install(r, (done, total) -> { long now = SystemClock.uptimeMillis(); synchronized (this) { if (now - drawn < 90 && done < total) return; drawn = now; } say(what, mb(done) + " / " + mb(total), total == 0 ? 1 : (double) done / total); });
                } else if (!r.same(patch.installed())) patch.install(r, (done, total) -> { });
                say("Version " + r.version, "Up to date", 1); runOnUiThread(() -> web.postDelayed(this::play, 350));
            } catch (IOException e) {
                // without a connection the installed game still runs
                if (patch.playable()) { say("Offline", "Playing version " + patch.installed().version, 1); runOnUiThread(() -> web.postDelayed(this::play, 900)); }
                else ask("Download interrupted", "Check your internet connection and try again. Finished files are kept.", "retry");
            }
        });
    }

    /** back from a long pause: an open game is not interrupted, only told */
    private void lookAgain() {
        work.execute(() -> {
            try {
                Patch.Release r = patch.newest(); if (r.same(patch.installed()) || asked) return;
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed() || launching || asked) return; asked = true;
                    new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert).setTitle("Update available").setMessage("Version " + r.version + " is ready. Update now?").setPositiveButton("Update", (d, w) -> launch()).setNegativeButton("Later", null).show();
                });
            } catch (IOException ignored) { /* no connection: next time */ }
        });
    }

    private static String mb(long n) { return String.format(java.util.Locale.ROOT, "%.1f MB", n / 1e6); }
    private void say(String status, String detail) { say(status, detail, -1); }
    private void say(String status, String detail, double f) { call("progress", status, detail, String.valueOf(f)); }
    private void ask(String title, String text, String action) { call("ask", title, text, action); }
    private void call(String name, String... args) {
        StringBuilder s = new StringBuilder("window.launcher&&launcher." + name + "("); for (int i = 0; i < args.length; i++) s.append(i > 0 ? "," : "").append(org.json.JSONObject.quote(args[i])); String js = s.append(")").toString();
        runOnUiThread(() -> { if (!isDestroyed() && launching) web.evaluateJavascript(js, null); });
    }

    // ---- life of the activity

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override
    protected void onPause() { left = SystemClock.elapsedRealtime(); web.onPause(); super.onPause(); }

    @Override
    protected void onResume() { super.onResume(); web.onResume(); if (!launching && left > 0 && SystemClock.elapsedRealtime() - left > STALE) lookAgain(); }

    @Override
    protected void onDestroy() { work.shutdownNow(); web.destroy(); super.onDestroy(); }

    /** back closes an open map or panel first; otherwise the world stays in memory */
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("!!(window.eternalBack && window.eternalBack())", handled -> { if (!"true".equals(handled)) moveTaskToBack(true); });
    }

    // ---- microphone for the voice chat, asked for only when the player turns it on

    private final class Chrome extends WebChromeClient {
        @Override
        public void onPermissionRequest(PermissionRequest r) {
            if (!HOST.equals(r.getOrigin().getHost()) || !Arrays.equals(r.getResources(), new String[] {PermissionRequest.RESOURCE_AUDIO_CAPTURE})) { r.deny(); return; }
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) { r.grant(r.getResources()); return; }
            if (microphone != null) microphone.deny(); microphone = r; requestPermissions(new String[] {Manifest.permission.RECORD_AUDIO}, 1);
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        super.onRequestPermissionsResult(code, names, results); PermissionRequest r = microphone; microphone = null; if (r == null) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) r.grant(r.getResources()); else r.deny();
    }

    // ---- files

    private final class Client extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            if (!HOST.equals(u.getHost()) || u.getPath() == null) return null;
            String path = u.getPath().substring(1), type = TYPES.getOrDefault(path.substring(path.lastIndexOf('.') + 1), "application/octet-stream");
            try {
                InputStream in = path.startsWith("launcher/") ? getAssets().open(path) : patch.read(path);
                if (in != null) return new WebResourceResponse(type, type.startsWith("text/") || type.endsWith("json") ? "utf-8" : null, 200, "OK", Map.of("Cache-Control", "no-cache"), in);
            } catch (IOException ignored) { /* answered below */ }
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Map.of(), new ByteArrayInputStream(new byte[0]));
        }

        @Override
        public void onPageFinished(WebView view, String url) { if (launching && LAUNCHER.equals(url)) update(); }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            if (HOST.equals(u.getHost())) {
                // the two buttons of the launcher are plain links
                if (launching && "/launcher/retry".equals(u.getPath())) { update(); return true; }
                if (launching && "/launcher/get".equals(u.getPath())) { show(Uri.parse(BuildConfig.SITE_URL)); return true; }
                return false;
            }
            show(u); return true;
        }

        private void show(Uri u) { try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException ignored) { } }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) { recreate(); return true; }
    }
}
