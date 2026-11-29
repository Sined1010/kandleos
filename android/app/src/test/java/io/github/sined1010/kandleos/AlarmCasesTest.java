package io.github.sined1010.kandleos;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.fail;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;

import org.junit.Test;

/**
 * The alarm rules against the cases the TypeScript tests read too (src/shared/alarm-cases.txt, its twin is
 * src/shared/alarmCases.test.ts). build.gradle hands over the file's path and makes a change to it rerun this test.
 */
public class AlarmCasesTest {
    private static boolean none(String v) {
        return "-".equals(v);
    }

    private static String out(long v) {
        return v < 0 ? "-" : Long.toString(v);
    }

    private static List<AlarmCheck.Bar> bars(String v) {
        List<AlarmCheck.Bar> out = new ArrayList<>();
        if (none(v)) return out;
        for (String b : v.split(",")) {
            String[] x = b.split("/");
            out.add(new AlarmCheck.Bar(Long.parseLong(x[0]), Double.parseDouble(x[1]), Double.parseDouble(x[2])));
        }
        return out;
    }

    /** {times, prices}. */
    private static Object[] knots(String v) {
        String[] k = none(v) ? new String[0] : v.split(",");
        long[] kt = new long[k.length];
        double[] kp = new double[k.length];
        for (int i = 0; i < k.length; i++) {
            String[] x = k[i].split(":");
            kt[i] = Long.parseLong(x[0]);
            kp[i] = Double.parseDouble(x[1]);
        }
        return new Object[] {kt, kp};
    }

    /** A flat line at the box side's price, as the app sends it for a box. */
    private static Object[] flat(double price) {
        return new Object[] {new long[] {0, Long.MAX_VALUE / 2}, new double[] {price, price}};
    }

    private static String number(double v) {
        return Double.isNaN(v) ? "-" : BigDecimal.valueOf(v).stripTrailingZeros().toPlainString();
    }

    /** The number of inputs each rule's cases have (as in alarmCases.test.ts). */
    private static final Map<String, Integer> ARITY = new TreeMap<>();

    static {
        ARITY.put("hit", 5);
        ARITY.put("linePrice", 2);
        ARITY.put("hitLine", 4);
        ARITY.put("boxScan", 8);
        ARITY.put("pairWinner", 2);
        ARITY.put("entrySeen", 2);
        ARITY.put("formatPrice", 2);
        ARITY.put("notificationId", 1);
    }

    private static String run(String name, String[] a) {
        switch (name) {
            case "hit":
                return out(AlarmCheck.hit(a[0], Double.parseDouble(a[1]), Long.parseLong(a[2]), "triggered".equals(a[3]), bars(a[4])));
            case "linePrice": {
                Object[] k = knots(a[0]);
                return number(AlarmCheck.linePrice((long[]) k[0], (double[]) k[1], Long.parseLong(a[1])));
            }
            case "hitLine": {
                Object[] k = knots(a[2]);
                return out(AlarmCheck.hitLine(a[0], Long.parseLong(a[1]), bars(a[3]), (long[]) k[0], (double[]) k[1]));
            }
            case "boxScan": {
                Object[] k = flat(Double.parseDouble(a[2]));
                long[] r = AlarmCheck.boxScan(a[0], Long.parseLong(a[1]), bars(a[7]), (long[]) k[0], (double[]) k[1], Double.parseDouble(a[3]),
                        "wait".equals(a[4]), "near".equals(a[5]), none(a[6]) ? -1 : Long.parseLong(a[6]));
                return out(r[0]) + " " + out(r[1]);
            }
            case "pairWinner": {
                int w = AlarmCheck.pairWinner(none(a[0]) ? -1 : Long.parseLong(a[0]), none(a[1]) ? -1 : Long.parseLong(a[1]));
                return w == 1 ? "target" : w == 2 ? "stop" : "-";
            }
            case "entrySeen": {
                String[] e = a[0].split(",");
                long[] entries = new long[e.length];
                for (int i = 0; i < e.length; i++) entries[i] = none(e[i]) ? -1 : Long.parseLong(e[i]);
                return out(AlarmCheck.entrySeen(entries, Long.parseLong(a[1])));
            }
            case "formatPrice":
                return AlarmCheck.formatPrice(Double.parseDouble(a[0]), Locale.forLanguageTag(a[1]));
            case "notificationId":
                return Integer.toString(Notifier.idOf(a[0]));
            default:
                fail("no rule for \"" + name + "\"");
                return null;
        }
    }

    @Test
    public void theAlarmRulesGiveWhatTheSharedCasesSay() throws Exception {
        String path = System.getProperty("alarmCases");
        assertNotNull("build.gradle sets alarmCases", path);
        Set<String> used = new TreeSet<>();
        for (String raw : new String(Files.readAllBytes(Paths.get(path)), StandardCharsets.UTF_8).split("\r?\n")) {
            // A byte order mark (an editor may add one) is no part of the first line.
            String line = raw.replace("﻿", "").trim();
            if (line.isEmpty() || line.startsWith("#")) continue;
            String[] parts = line.split(" => ");
            assertEquals("malformed case: " + line, 2, parts.length);
            String[] words = parts[0].trim().split("\\s+");
            String[] args = new String[words.length - 1];
            System.arraycopy(words, 1, args, 0, args.length);
            assertNotNull("no rule for \"" + words[0] + "\": " + line, ARITY.get(words[0]));
            assertEquals("wrong number of inputs: " + line, (int) ARITY.get(words[0]), args.length);
            assertEquals(line, parts[1].trim(), run(words[0], args));
            used.add(words[0]);
        }
        assertEquals("a rule without a case", ARITY.keySet(), used);
    }
}
