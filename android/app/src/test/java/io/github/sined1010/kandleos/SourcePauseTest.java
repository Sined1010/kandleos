package io.github.sined1010.kandleos;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.fail;

import java.util.ArrayList;
import java.util.List;

import org.junit.Test;

/** Mirrors the 429 pause in src/data/http.ts: 30 s, doubling up to 5 min, per source. */
public class SourcePauseTest {
    private long now = 1_000_000;
    private final List<String> asked = new ArrayList<>();
    private String reply = "HTTP 429";
    private final SourcePause pause = new SourcePause(() -> now);

    private void ask(String source) {
        try {
            pause.fetch(source, () -> {
                asked.add(source);
                if (reply != null) throw new Exception(reply);
                return "bars";
            });
        } catch (Exception e) {
            // a paused source fails like a refusing one, so the alarm keeps its checkedUntil
            if (!e.getMessage().startsWith("HTTP")) fail(e.getMessage());
        }
    }

    private long count(String source) {
        return asked.stream().filter(source::equals).count();
    }

    @Test
    public void aRefusingSourceIsNotAskedDuringItsPauseAndTheOthersAre() {
        ask("yahoo");
        ask("yahoo");
        ask("binance");
        assertEquals(List.of("yahoo", "binance"), asked);
        now += 30_000;
        ask("yahoo"); // refused again: now 60 s
        now += 59_000;
        ask("yahoo");
        assertEquals(2, count("yahoo"));
        now += 1_000;
        reply = null;
        ask("yahoo");
        reply = "HTTP 429";
        ask("yahoo"); // a fresh refusal starts at 30 s again
        now += 30_000;
        ask("yahoo");
        assertEquals(5, count("yahoo"));
        for (int i = 0; i < 10; i++) {
            now += 300_000;
            ask("yahoo");
        }
        assertEquals(15, count("yahoo"));
    }

    @Test
    public void otherErrorsDoNotPause() {
        reply = "HTTP 503";
        ask("yahoo");
        ask("yahoo");
        assertEquals(2, count("yahoo"));
    }

    @Test
    public void aPausedSourceThrowsTheRefusalWithoutAsking() {
        ask("yahoo");
        try {
            pause.fetch("yahoo", () -> "bars");
            fail("expected the pause");
        } catch (Exception e) {
            assertEquals("HTTP 429", e.getMessage());
        }
    }

    @Test
    public void aSlowAnswerFromBeforeANewerRefusalDoesNotLiftIt() throws Exception {
        reply = null;
        pause.fetch("yahoo", () -> {
            reply = "HTTP 429";
            ask("yahoo"); // refused while the first request is still out
            return "bars";
        });
        ask("yahoo");
        assertEquals(1, count("yahoo"));
    }

    @Test
    public void aPauseLongOverStartsAgainAt30Seconds() {
        ask("yahoo"); // 30 s
        now += 30_000;
        ask("yahoo"); // 60 s
        now += 3_600_000;
        ask("yahoo"); // hours later: 30 s again
        now += 30_000;
        ask("yahoo");
        assertEquals(4, count("yahoo"));
    }
}
