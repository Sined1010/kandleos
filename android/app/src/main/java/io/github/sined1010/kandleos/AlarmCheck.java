package io.github.sined1010.kandleos;

import java.text.NumberFormat;
import java.util.List;
import java.util.Locale;

/**
 * Same rules as src/shared/alarms.ts hit(), src/shared/lineAlarm.ts linePrice() and src/shared/boxAlarm.ts: keep both in
 * step; both are tested against src/shared/alarm-cases.txt. Times in seconds. A line alarm comes with a table of points (the app works out where the line runs); this only reads it.
 */
public final class AlarmCheck {
    private AlarmCheck() {}

    /** A bar: start time, high, low. */
    public static final class Bar {
        public final long time;
        public final double high, low;

        public Bar(long time, double high, double low) {
            this.time = time;
            this.high = high;
            this.low = low;
        }
    }

    /**
     * Start time of the first bar at or after {@code from} that reached {@code price}
     * (high for "above", low for "below"), or -1. An alarm that already went off never fires again.
     */
    public static long hit(String op, double price, long from, boolean triggered, List<Bar> bars) {
        if (triggered) return -1;
        for (Bar b : bars) {
            if (b.time < from) continue;
            if ("above".equals(op) ? b.high >= price : b.low <= price) return b.time;
        }
        return -1;
    }

    /** Price of the line table at {@code t}, straight between points; NaN outside the table. */
    public static double linePrice(long[] kt, double[] kp, long t) {
        if (kt.length == 0 || t < kt[0] || t > kt[kt.length - 1]) return Double.NaN;
        for (int i = 1; i < kt.length; i++) {
            if (t <= kt[i]) {
                if (kt[i] == kt[i - 1]) return kp[i];
                return kp[i - 1] + (kp[i] - kp[i - 1]) * (t - kt[i - 1]) / (double) (kt[i] - kt[i - 1]);
            }
        }
        return kp[0];
    }

    /** Like {@link #hit}, but against the line where it is at each bar; bars outside the table do not count. */
    public static long hitLine(String op, long from, List<Bar> bars, long[] kt, double[] kp) {
        for (Bar b : bars) {
            if (b.time < from) continue;
            double price = linePrice(kt, kp, b.time);
            if (Double.isNaN(price)) continue;
            if ("above".equals(op) ? b.high >= price : b.low <= price) return b.time;
        }
        return -1;
    }

    /**
     * A position box's target or stop (src/shared/boxAlarm.ts scanBox): the first bar reaching the line from the bar
     * that touches the entry on when the pair waits for it, except a {@code near} side in that very bar: it lies between
     * the arming price and the entry and was crossed on the way), and when the entry was first touched.
     * Returns {hit time, entry time}, -1 for none.
     */
    public static long[] boxScan(String op, long from, List<Bar> bars, long[] kt, double[] kp, double entry, boolean wait, boolean near, long entryAt) {
        // A stored entry only opens the bars when it lies before them (boxAlarm.ts scanBox): one from the bar read again
        // or from inside a bar is found again in the bars.
        long seen = entryAt >= 0 && entryAt < from ? entryAt : -1;
        for (Bar b : bars) {
            if (b.time < from) continue;
            boolean waiting = wait && seen < 0;
            if (seen < 0 && b.low <= entry && entry <= b.high) seen = b.time;
            if (wait && seen < 0) continue;
            if (waiting && near) continue;
            double price = linePrice(kt, kp, b.time);
            if (Double.isNaN(price)) continue;
            if ("above".equals(op) ? b.high >= price : b.low <= price) return new long[] {b.time, earlier(entryAt, seen)};
        }
        return new long[] {-1, earlier(entryAt, seen)};
    }

    private static long earlier(long a, long b) {
        if (a < 0) return b;
        if (b < 0) return a;
        return Math.min(a, b);
    }

    /**
     * The earliest entry touch of the box's sides that still counts for the deciding hit at {@code hit}: up to the end
     * of the hit's 5-minute bar, a later touch is too late for this trade. -1 for none (boxAlarm.ts entrySeen).
     */
    public static long entrySeen(long[] entries, long hit) {
        long seen = -1;
        for (long e : entries) if (e >= 0 && e < hit + 300) seen = seen < 0 ? e : Math.min(seen, e);
        return seen;
    }

    /** Which side of a box decided (boxAlarm.ts pairWinner): 0 none, 1 target, 2 stop; the stop on a tie. */
    public static int pairWinner(long target, long stop) {
        if (target < 0) return stop < 0 ? 0 : 2;
        if (stop < 0) return 1;
        return target < stop ? 1 : 2;
    }

    /** Price with the app's decimals (src/renderer/src/lib/format.ts formatPrice). */
    public static String formatPrice(double p, Locale locale) {
        NumberFormat f = NumberFormat.getNumberInstance(locale);
        f.setMinimumFractionDigits(2);
        f.setMaximumFractionDigits(p < 1 ? 6 : p < 10 ? 4 : 2);
        // As the app's toLocaleString: half way rounds up, and on the shortest decimal form of the number (10.135, not the
        // 10.13499… binary stores); Java's default rounds the binary value to the even digit.
        f.setRoundingMode(java.math.RoundingMode.HALF_UP);
        return f.format(java.math.BigDecimal.valueOf(p));
    }
}
