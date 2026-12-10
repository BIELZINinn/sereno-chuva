package app.sereno.chuva;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import java.lang.ref.WeakReference;

public class MainActivity extends AppCompatActivity {
    private static WeakReference<MainActivity> current = new WeakReference<>(null);

    private WebView web;
    private boolean ready;
    private String pending;
    private int topInset;

    /** Permite que a notificação mande um comando sem abrir a tela. */
    static boolean run(String script) {
        MainActivity a = current.get();
        if (a == null || a.web == null || !a.ready) return false;
        a.web.post(() -> a.web.evaluateJavascript(script, null));
        return true;
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        setTheme(R.style.Theme_Sereno);
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(0xFF0A0C1A);
        getWindow().setNavigationBarColor(0xFF0B0D1C);

        web = new WebView(this);
        web.setBackgroundColor(0xFF0A0C1A);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        // a moldura cresce quando o teclado aparece, para não esconder o que se digita
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(0xFF0A0C1A);
        frame.addView(web);
        setContentView(frame);
        fullScreen(frame);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(), "SerenoAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                ready = true;
                sendInset();
                runPending();
            }
        });
        current = new WeakReference<>(this);
        web.loadUrl("file:///android_asset/www/index.html");

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                web.evaluateJavascript("window.SerenoApp ? SerenoApp.back() : false", used -> {
                    // na primeira tela, voltar só minimiza: o som continua tocando
                    if (!"true".equals(used)) moveTaskToBack(true);
                });
            }
        });

        if (Build.VERSION.SDK_INT >= 33) {
            requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 1);
        }
        if (savedInstanceState == null) capture(getIntent());
    }

    /** O app ocupa a tela inteira; arrastar da borda mostra as barras por um instante. */
    private void fullScreen(FrameLayout frame) {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams p = getWindow().getAttributes();
            p.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(p);
        }
        ViewCompat.setOnApplyWindowInsetsListener(frame, (v, insets) -> {
            v.setPadding(0, 0, 0, insets.getInsets(WindowInsetsCompat.Type.ime()).bottom);
            Insets cutout = insets.getInsets(WindowInsetsCompat.Type.displayCutout());
            topInset = Math.round(cutout.top / getResources().getDisplayMetrics().density);
            sendInset();
            return insets;
        });
        hideBars();
    }

    private void hideBars() {
        WindowInsetsControllerCompat bars =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsetsCompat.Type.systemBars());
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideBars();
    }

    /* avisa a página do tamanho do recorte da câmera */
    private void sendInset() {
        run("document.documentElement.style.setProperty('--safe-t','" + topInset + "px')");
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        capture(intent);
        runPending();
    }

    /** "Hora de Dormir": pelo segundo ícone, pelo atalho ou pelo link sereno://dormir */
    private boolean isBedtime(Intent intent) {
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return false;
        if ("app.sereno.chuva.BEDTIME".equals(intent.getAction())) return true;
        if (intent.getData() != null && "sereno".equals(intent.getData().getScheme())) return true;
        return intent.getComponent() != null && intent.getComponent().getClassName().endsWith(".HoraDeDormir");
    }

    private void capture(Intent intent) {
        if (intent == null) return;
        if (isBedtime(intent)) {
            pending = "SerenoApp.bedtime()";
        } else if (intent.getBooleanExtra("wake", false)) {
            pending = "SerenoApp.wake()";
            overLockScreen(true);
            AlarmService.send(this, AlarmService.ACTION_SEEN);
        } else if (intent.getBooleanExtra("play", false)) {
            pending = "SerenoApp.play()";
        }
    }

    private void runPending() {
        if (!ready || pending == null) return;
        String script = pending;
        pending = null;
        run("window.SerenoApp && " + script);
    }

    private void overLockScreen(boolean on) {
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(on);
            setTurnScreenOn(on);
        } else {
            int flags = WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                    | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON;
            if (on) getWindow().addFlags(flags);
            else getWindow().clearFlags(flags);
        }
        if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    public class Bridge {
        @JavascriptInterface
        public void setPlaying(boolean on, String what) {
            runOnUiThread(() -> {
                if (on) PlaybackService.start(MainActivity.this, what);
                else stopService(new Intent(MainActivity.this, PlaybackService.class));
            });
        }

        @JavascriptInterface
        public void setArt(String dataUrl) {
            try {
                byte[] jpg = Base64.decode(dataUrl.substring(dataUrl.indexOf(',') + 1), Base64.DEFAULT);
                runOnUiThread(() -> PlaybackService.setArt(BitmapFactory.decodeByteArray(jpg, 0, jpg.length)));
            } catch (IllegalArgumentException e) {
                android.util.Log.w("Sereno", "figura inválida", e);
            }
        }

        @JavascriptInterface
        public void setShake(boolean on) {
            runOnUiThread(() -> PlaybackService.listenShake(on));
        }

        @JavascriptInterface
        public void keepScreen(boolean on) {
            runOnUiThread(() -> {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }

        @JavascriptInterface
        public void setAlarm(String atMillis, boolean on) {
            long at = 0;
            try {
                at = Long.parseLong(atMillis);
            } catch (NumberFormatException ignored) {
            }
            AlarmHelper.save(MainActivity.this, at, on);
        }

        @JavascriptInterface
        public void alarmDone() {
            runOnUiThread(() -> {
                stopService(new Intent(MainActivity.this, AlarmService.class));
                overLockScreen(false);
            });
        }
    }

    @Override
    protected void onDestroy() {
        stopService(new Intent(this, PlaybackService.class));
        if (current.get() == this) current = new WeakReference<>(null);
        if (web != null) {
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
