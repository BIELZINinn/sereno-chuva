package app.sereno.chuva;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

/**
 * O despertador. Primeiro abre o amanhecer com passarinhos; se ninguém
 * responder, toca o alarme do próprio celular, subindo aos poucos.
 */
public class AlarmService extends Service {
    static final String ACTION_SEEN = "app.sereno.chuva.ALARM_SEEN";
    private static final String ACTION_STOP = "app.sereno.chuva.ALARM_STOP";
    private static final String CHANNEL = "sereno_alarm";
    private static final int NOTIF = 18;
    private static final long WAIT_IF_UNSEEN = 20_000;
    private static final long WAIT_IF_SEEN = 90_000;

    private static boolean running;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable ring = this::ring;
    private MediaPlayer player;
    private PowerManager.WakeLock wakeLock;
    private float volume = 0.05f;

    static void send(Context ctx, String action) {
        if (running) ctx.startService(new Intent(ctx, AlarmService.class).setAction(action));
    }

    static void fire(Context ctx) {
        ContextCompat.startForegroundService(ctx, new Intent(ctx, AlarmService.class));
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;
        if (ACTION_STOP.equals(action)) {
            MainActivity.run("window.SerenoApp && document.getElementById('dawn-ok').click()");
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_SEEN.equals(action)) {
            if (player == null) {
                handler.removeCallbacks(ring);
                handler.postDelayed(ring, WAIT_IF_SEEN);
            }
            return START_NOT_STICKY;
        }
        running = true;
        startForeground(NOTIF, notification());
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "sereno:alarm");
        wakeLock.acquire(15 * 60 * 1000L);
        handler.postDelayed(ring, WAIT_IF_UNSEEN);
        handler.postDelayed(this::stopSelf, 12 * 60 * 1000L);
        // se o app já estiver aberto, começa o amanhecer na hora
        if (MainActivity.run("window.SerenoApp && SerenoApp.wake()")) {
            handler.removeCallbacks(ring);
            handler.postDelayed(ring, WAIT_IF_SEEN);
        }
        return START_NOT_STICKY;
    }

    private Notification notification() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Despertador", NotificationManager.IMPORTANCE_HIGH);
            ch.setSound(null, null);
            getSystemService(NotificationManager.class).createNotificationChannel(ch);
        }
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent open = PendingIntent.getActivity(this, 30,
                new Intent(this, MainActivity.class)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
                        .putExtra("wake", true),
                flags);
        PendingIntent stop = PendingIntent.getService(this, 31,
                new Intent(this, AlarmService.class).setAction(ACTION_STOP), flags);
        return new NotificationCompat.Builder(this, CHANNEL)
                .setContentTitle("Bom dia")
                .setContentText("Toque para ver o amanhecer")
                .setSmallIcon(R.drawable.ic_moon)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setContentIntent(open)
                .setFullScreenIntent(open, true)
                .setOngoing(true)
                .addAction(0, "Acordei", stop)
                .build();
    }

    private void ring() {
        if (player != null) return;
        Uri sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        if (sound == null) sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
        try {
            MediaPlayer p = new MediaPlayer();
            p.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build());
            p.setDataSource(this, sound);
            p.setLooping(true);
            p.prepare();
            p.setVolume(volume, volume);
            p.start();
            player = p;
            handler.post(this::louder);
        } catch (Exception e) {
            android.util.Log.e("Sereno", "alarme sem som", e);
        }
    }

    private void louder() {
        if (player == null) return;
        player.setVolume(volume, volume);
        if (volume < 1f) {
            volume = Math.min(1f, volume + 0.03f);
            handler.postDelayed(this::louder, 2000);
        }
    }

    @Override
    public void onDestroy() {
        running = false;
        handler.removeCallbacksAndMessages(null);
        if (player != null) {
            player.release();
            player = null;
        }
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
