package io.github.sined1010.kandleos;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.fail;
import static org.junit.Assert.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.time.Instant;

import org.junit.Test;

/** Alpaca's bars for the background check keep the regular session only, as the app does (alpaca.ts). */
public class AlarmFetchTest {
    private static long at(String iso) {
        return Instant.parse(iso).getEpochSecond();
    }

    @Test
    public void regularSessionInNewYorkTime() {
        // Thursday 2026-11-12, New York is UTC-5: 9:30 = 14:30 UTC, 16:00 = 21:00 UTC.
        assertFalse(AlarmFetch.regularUs(at("2026-11-12T14:25:00Z")));
        assertTrue(AlarmFetch.regularUs(at("2026-11-12T14:30:00Z")));
        assertTrue(AlarmFetch.regularUs(at("2026-11-12T20:55:00Z")));
        assertFalse(AlarmFetch.regularUs(at("2026-11-12T21:00:00Z")));
        // Summer time (UTC-4): 9:30 = 13:30 UTC.
        assertTrue(AlarmFetch.regularUs(at("2026-07-09T13:30:00Z")));
        // Saturday.
        assertFalse(AlarmFetch.regularUs(at("2026-11-14T15:00:00Z")));
    }

    @Test
    public void aReplyIsReadUpToItsLimit() throws Exception {
        assertEquals("hello", AlarmFetch.readAll(new ByteArrayInputStream("hello".getBytes("UTF-8")), 5));
        // A device that streams without end (another one on the Wi-Fi under the PC's address) must not fill the memory.
        InputStream endless = new InputStream() {
            @Override
            public int read() {
                return 'x';
            }
        };
        try {
            AlarmFetch.readAll(endless, 1 << 20);
            fail("read past the limit");
        } catch (java.io.IOException expected) {
            // stopped at the limit
        }
    }

    @Test
    public void yahooIsAskedFromTheLastCheckButAtMost59DaysBack() {
        long now = at("2026-11-29T12:00:00Z");
        assertEquals(now - 3600, AlarmFetch.yahooStart(now - 3600, now));
        // Yahoo keeps 5-minute bars for 60 days; an older start (an alarm left alone for months) asks for 59.
        assertEquals(now - 59 * 86400, AlarmFetch.yahooStart(now - 90 * 86400L, now));
        assertEquals(now - 59 * 86400, AlarmFetch.yahooStart(now - 59 * 86400, now));
    }
}
