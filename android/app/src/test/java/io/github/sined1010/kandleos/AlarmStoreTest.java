package io.github.sined1010.kandleos;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** record() books a hit only on the round the pass checked (Scan B3). */
public class AlarmStoreTest {
    @Test
    public void aHitBelongsToTheRoundThePassChecked() {
        assertTrue(AlarmStore.sameRound(1_700_000_000, 1_700_000_000));
        // Armed again in the app while the pass ran: a new start, the old round's hit must not land on it.
        assertFalse(AlarmStore.sameRound(1_700_000_900, 1_700_000_000));
    }

    @Test
    public void anAppWithoutTheStartTimeKeepsTheOldBehaviour() {
        // KandleOS 1.0.0 sends no createdAt: both sides read 0, as before this check.
        assertTrue(AlarmStore.sameRound(0, 0));
    }
}
