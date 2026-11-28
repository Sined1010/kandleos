package io.github.sined1010.kandleos;

import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.Callable;

/**
 * Per source: after "too many requests" (HTTP 429) it is not asked for 30 s, doubling up to 5 min while it keeps
 * refusing; a successful fetch ends the pause (src/data/http.ts in the app: any non-429 answer, and per key). A paused source fails with the same
 * "HTTP 429", so the alarm keeps its checkedUntil: the pause delays a hit, it never skips one. Synchronized: the
 * instant-alarm service and the worker may check at the same time.
 */
final class SourcePause {
    interface Clock {
        long nowMs();
    }

    static final long FIRST_MS = 30_000;
    static final long MAX_MS = 5 * 60_000;
    private static final String TOO_MANY = "HTTP 429";

    private final Clock clock;
    /** source → {until, length} in ms. */
    private final Map<String, long[]> pauses = new HashMap<>();

    SourcePause(Clock clock) {
        this.clock = clock;
    }

    <T> T fetch(String source, Callable<T> fetch) throws Exception {
        long[] p;
        synchronized (this) {
            p = pauses.get(source);
            if (p != null && clock.nowMs() < p[0]) throw new Exception(TOO_MANY);
        }
        try {
            T got = fetch.call();
            // Only the pause seen when asking: a slow answer from before a newer 429 must not lift it.
            synchronized (this) {
                if (pauses.get(source) == p) pauses.remove(source);
            }
            return got;
        } catch (Exception e) {
            if (TOO_MANY.equals(e.getMessage())) {
                synchronized (this) {
                    // A pause long over (more than its own length ago) starts again at the first step.
                    boolean recent = p != null && clock.nowMs() - p[0] <= p[1];
                    long ms = recent ? Math.min(p[1] * 2, MAX_MS) : FIRST_MS;
                    pauses.put(source, new long[] {clock.nowMs() + ms, ms});
                }
            }
            throw e;
        }
    }
}
