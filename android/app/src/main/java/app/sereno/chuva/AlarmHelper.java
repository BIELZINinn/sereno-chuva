package app.sereno.chuva;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

public final class AlarmHelper {
    private AlarmHelper() {}

    static void save(Context ctx, long at, boolean on) {
        prefs(ctx).edit().putBoolean("alarmOn", on).putLong("alarmAt", at).apply();
        schedule(ctx, at, on);
    }

    /** Depois de reiniciar o celular, o despertador é marcado de novo. */
    static void restore(Context ctx) {
        SharedPreferences p = prefs(ctx);
        long at = p.getLong("alarmAt", 0);
        if (p.getBoolean("alarmOn", false) && at > System.currentTimeMillis()) schedule(ctx, at, true);
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences("sereno", Context.MODE_PRIVATE);
    }

    private static void schedule(Context ctx, long at, boolean on) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent fire = PendingIntent.getBroadcast(ctx, 9, new Intent(ctx, AlarmReceiver.class), flags);
        if (!on || at <= System.currentTimeMillis()) {
            am.cancel(fire);
            return;
        }
        if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, fire);
            return;
        }
        PendingIntent show = PendingIntent.getActivity(ctx, 10, new Intent(ctx, MainActivity.class), flags);
        am.setAlarmClock(new AlarmManager.AlarmClockInfo(at, show), fire);
    }
}
