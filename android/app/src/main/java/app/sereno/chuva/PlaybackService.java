package app.sereno.chuva;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Bitmap;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.media.AudioManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaSessionCompat;
import android.support.v4.media.session.PlaybackStateCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

/** Mantém a chuva tocando com a tela apagada. */
public class PlaybackService extends Service {
    private static final String ACTION_PAUSE = "app.sereno.chuva.PAUSE";
    private static final String CHANNEL = "sereno_playback";
    private static final int NOTIF = 17;

    private static PlaybackService instance;
    private static boolean wantShake;
    private static Bitmap art;

    private MediaSessionCompat session;
    private String what = "Chuva tocando";

    private PowerManager.WakeLock wakeLock;
    private AudioManager audio;
    private boolean listening;
    private long firstHit;
    private int hits;

    // três sacudidas fortes em um segundo: "ainda estou acordado"
    private final SensorEventListener shake = new SensorEventListener() {
        @Override
        public void onSensorChanged(SensorEvent e) {
            float x = e.values[0], y = e.values[1], z = e.values[2];
            if (x * x + y * y + z * z < 22f * 22f) return;
            long now = android.os.SystemClock.elapsedRealtime();
            if (now - firstHit > 1000) {
                firstHit = now;
                hits = 0;
            }
            if (++hits == 3) MainActivity.run("window.SerenoApp && SerenoApp.shake()");
        }

        @Override
        public void onAccuracyChanged(Sensor sensor, int accuracy) {
        }
    };

    // ligação, outro app de música: a chuva dá licença
    private final AudioManager.OnAudioFocusChangeListener focus = change -> {
        if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            pause();
        }
    };

    // fone desconectado: não dispara a chuva no alto-falante
    private final BroadcastReceiver noisy = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            pause();
        }
    };

    static void setArt(Bitmap picture) {
        art = picture;
        if (instance != null) instance.show();
    }

    /* o player da tela de bloqueio, com a figura do lugar */
    private void show() {
        session.setMetadata(new MediaMetadataCompat.Builder()
                .putString(MediaMetadataCompat.METADATA_KEY_TITLE, "Sereno")
                .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, what)
                .putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, art)
                .build());
        startForeground(NOTIF, notification());
    }

    static void listenShake(boolean on) {
        wantShake = on;
        if (instance != null) instance.updateShake();
    }

    private void updateShake() {
        if (wantShake == listening) return;
        SensorManager sensors = (SensorManager) getSystemService(SENSOR_SERVICE);
        if (wantShake) {
            Sensor accelerometer = sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
            if (accelerometer == null) return;
            sensors.registerListener(shake, accelerometer, SensorManager.SENSOR_DELAY_UI);
        } else {
            sensors.unregisterListener(shake);
        }
        listening = wantShake;
    }

    static void start(Context ctx, String what) {
        Intent i = new Intent(ctx, PlaybackService.class).putExtra("what", what);
        try {
            ContextCompat.startForegroundService(ctx, i);
        } catch (IllegalStateException e) {
            // o Android não deixa iniciar com o app em segundo plano; o som segue sem a notificação
            android.util.Log.w("Sereno", "notificação não iniciada", e);
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Chuva", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Mantém a chuva tocando com a tela bloqueada");
            ch.setShowBadge(false);
            getSystemService(NotificationManager.class).createNotificationChannel(ch);
        }
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "sereno:rain");
        wakeLock.setReferenceCounted(false);
        audio = (AudioManager) getSystemService(AUDIO_SERVICE);
        audio.requestAudioFocus(focus, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
        ContextCompat.registerReceiver(this, noisy,
                new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY), ContextCompat.RECEIVER_NOT_EXPORTED);
        session = new MediaSessionCompat(this, "Sereno");
        session.setCallback(new MediaSessionCompat.Callback() {
            @Override
            public void onPause() {
                pause();
            }

            @Override
            public void onStop() {
                pause();
            }
        });
        session.setPlaybackState(new PlaybackStateCompat.Builder()
                .setActions(PlaybackStateCompat.ACTION_PAUSE | PlaybackStateCompat.ACTION_PLAY_PAUSE
                        | PlaybackStateCompat.ACTION_STOP)
                .setState(PlaybackStateCompat.STATE_PLAYING, PlaybackStateCompat.PLAYBACK_POSITION_UNKNOWN, 1f)
                .build());
        session.setActive(true);
        instance = this;
        updateShake();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_PAUSE.equals(intent.getAction())) {
            pause();
            return START_NOT_STICKY;
        }
        String text = intent != null ? intent.getStringExtra("what") : null;
        if (text != null) what = text;
        show();
        wakeLock.acquire(14 * 60 * 60 * 1000L);
        return START_NOT_STICKY;
    }

    private void pause() {
        if (!MainActivity.run("window.SerenoApp && SerenoApp.pause()")) stopSelf();
    }

    private Notification notification() {
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent open = PendingIntent.getActivity(this, 0,
                new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), flags);
        PendingIntent pause = PendingIntent.getService(this, 1,
                new Intent(this, PlaybackService.class).setAction(ACTION_PAUSE), flags);
        return new NotificationCompat.Builder(this, CHANNEL)
                .setContentTitle("Sereno")
                .setContentText(what)
                .setSmallIcon(R.drawable.ic_moon)
                .setContentIntent(open)
                .setOngoing(true)
                .setSilent(true)
                .setLargeIcon(art)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .addAction(android.R.drawable.ic_media_pause, "Pausar", pause)
                .setStyle(new androidx.media.app.NotificationCompat.MediaStyle()
                        .setMediaSession(session.getSessionToken())
                        .setShowActionsInCompactView(0))
                .build();
    }

    @Override
    public void onDestroy() {
        wantShake = false;
        updateShake();
        instance = null;
        session.release();
        unregisterReceiver(noisy);
        audio.abandonAudioFocus(focus);
        if (wakeLock.isHeld()) wakeLock.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
