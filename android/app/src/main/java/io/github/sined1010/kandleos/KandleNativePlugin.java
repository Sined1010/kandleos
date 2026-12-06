package io.github.sined1010.kandleos;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.PermissionState;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import android.Manifest;

import androidx.core.app.NotificationManagerCompat;

import com.getcapacitor.JSArray;
import org.json.JSONArray;
import android.os.Build;

/** KandleOS's own native bits (src/mobile/native.ts): key storage; alarms come in later. */
@CapacitorPlugin(
        name = "KandleNative",
        permissions = @Permission(strings = {Manifest.permission.POST_NOTIFICATIONS}, alias = "notifications"))
public class KandleNativePlugin extends Plugin {
    private SecureStore secure;

    @Override
    public void load() {
        secure = new SecureStore(getContext());
    }

    @PluginMethod
    public void secureGet(PluginCall call) {
        String name = call.getString("name");
        if (name == null) { call.reject("name missing"); return; }
        JSObject ret = new JSObject();
        ret.put("value", secure.get(name));
        call.resolve(ret);
    }

    @PluginMethod
    public void secureSet(PluginCall call) {
        String name = call.getString("name");
        String value = call.getString("value");
        if (name == null || value == null) { call.reject("name or value missing"); return; }
        try {
            secure.set(name, value);
            call.resolve();
        } catch (Exception e) {
            call.reject("could not store key", e);
        }
    }

    @PluginMethod
    public void secureRemove(PluginCall call) {
        String name = call.getString("name");
        if (name == null) { call.reject("name missing"); return; }
        secure.remove(name);
        call.resolve();
    }

    @PluginMethod
    public void showNotification(PluginCall call) {
        Integer id = call.getInt("id");
        String title = call.getString("title");
        String body = call.getString("body", "");
        if (id == null || title == null) { call.reject("id or title missing"); return; }
        Notifier.show(getContext(), id, title, body);
        call.resolve();
    }

    /** Removes a notification; a re-armed alarm would otherwise fire silently into its old one (setOnlyAlertOnce). */
    @PluginMethod
    public void cancelNotification(PluginCall call) {
        Integer id = call.getInt("id");
        if (id == null) { call.reject("id missing"); return; }
        NotificationManagerCompat.from(getContext()).cancel(id);
        call.resolve();
    }

    /** Asks once for the notification permission (Android 13+); resolves with whether it is granted. */
    @PluginMethod
    public void requestNotify(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias("notifications", call, "notifyAnswered");
    }

    /** The armed alarms (with their source) and the instant switch; schedules or stops the background checks. */
    @PluginMethod
    public void setAlarms(PluginCall call) {
        JSArray list = call.getArray("alarms", new JSArray());
        boolean instant = Boolean.TRUE.equals(call.getBoolean("instant", false));
        AlarmStore store = new AlarmStore(getContext());
        store.setArmed(list, instant);
        boolean any = store.armed().length() > 0;
        if (any) AlarmWorker.schedule(getContext());
        else AlarmWorker.cancel(getContext());
        // Only the service stops itself, after its startForeground (stopping it from here before that crashes
        // the app on Android 9+). A running service is started again so it rereads the list and may end.
        if ((any && instant) || AlarmService.running) AlarmService.start(getContext());
        call.resolve();
    }

    /** Triggers found in the background since the last call; the app merges them (shared/alarms.ts). */
    @PluginMethod
    public void takeTriggered(PluginCall call) {
        JSONArray t = new AlarmStore(getContext()).takeTriggered();
        JSObject ret = new JSObject();
        ret.put("list", t);
        call.resolve(ret);
    }

    /** Background check "analysis done?" for a run this phone started on the PC (AnalysisWorker). */
    @PluginMethod
    public void watchAnalysis(PluginCall call) {
        String symbol = call.getString("symbol");
        Long started = call.getLong("started");
        if (symbol == null || started == null) { call.reject("symbol or started missing"); return; }
        AnalysisWorker.watch(getContext(), symbol, started);
        call.resolve();
    }

    /** The app saw the run end itself: no check, no notification. */
    @PluginMethod
    public void unwatchAnalysis(PluginCall call) {
        AnalysisWorker.cancel(getContext());
        call.resolve();
    }

    /**
     * After pairing with a pasted code: the code carries the pairing secret, so it should not stay on the clipboard.
     * Only the clip's type is looked at, not its text: reading it would show Android 12+'s "pasted from your clipboard".
     * shortcut: text copied after the code (seconds earlier) is cleared too; compare the text if users mind the notice.
     */
    @PluginMethod
    public void clearClipboard(PluginCall call) {
        android.content.ClipboardManager cm = (android.content.ClipboardManager) getContext().getSystemService(android.content.Context.CLIPBOARD_SERVICE);
        android.content.ClipDescription d = cm == null ? null : cm.getPrimaryClipDescription();
        if (d != null && d.hasMimeType(android.content.ClipDescription.MIMETYPE_TEXT_PLAIN)) {
            if (Build.VERSION.SDK_INT >= 28) cm.clearPrimaryClip();
            else cm.setPrimaryClip(android.content.ClipData.newPlainText("", ""));
        }
        call.resolve();
    }

    /**
     * The chart as a picture for sharing (src/mobile/share.ts): what the screen shows inside the WebView's rectangle
     * x/y/width/height (CSS pixels, dpr = window.devicePixelRatio), drawings and labels included. Kept only in the app's
     * cache (overwritten each time, never in the gallery); resolves with the file's uri.
     */
    @PluginMethod
    public void snapshot(PluginCall call) {
        Double x = call.getDouble("x"), y = call.getDouble("y"), w = call.getDouble("width"), h = call.getDouble("height"), dpr = call.getDouble("dpr");
        if (x == null || y == null || w == null || h == null || dpr == null || !(dpr > 0)) { call.reject("rectangle missing"); return; }
        getActivity().runOnUiThread(() -> {
            android.view.Window win = getActivity().getWindow();
            android.view.View decor = win.getDecorView();
            int[] at = new int[2];
            getBridge().getWebView().getLocationInWindow(at);
            int left = Math.max(0, at[0] + (int) Math.round(x * dpr));
            int top = Math.max(0, at[1] + (int) Math.round(y * dpr));
            int right = Math.min(decor.getWidth(), at[0] + (int) Math.round((x + w) * dpr));
            int bottom = Math.min(decor.getHeight(), at[1] + (int) Math.round((y + h) * dpr));
            if (right <= left || bottom <= top) { call.reject("rectangle outside the window"); return; }
            // Every way out answers the call: a call left open would keep the page in its picture state (controls hidden).
            android.graphics.Bitmap bmp;
            try {
                bmp = android.graphics.Bitmap.createBitmap(right - left, bottom - top, android.graphics.Bitmap.Config.ARGB_8888);
            } catch (OutOfMemoryError e) {
                call.reject("no memory for the picture");
                return;
            }
            // A window without a screen (display off, app just leaving) throws here; uncaught it closed the app.
            try {
                android.view.PixelCopy.request(win, new android.graphics.Rect(left, top, right, bottom), bmp, result -> {
                    if (result != android.view.PixelCopy.SUCCESS) { bmp.recycle(); call.reject("PixelCopy " + result); return; }
                    // PNG off the main thread: a full-screen picture takes a moment.
                    new Thread(() -> {
                        java.io.File file = new java.io.File(getContext().getCacheDir(), "kandleos-chart.png");
                        try (java.io.FileOutputStream out = new java.io.FileOutputStream(file)) {
                            bmp.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, out);
                            JSObject ret = new JSObject();
                            ret.put("uri", android.net.Uri.fromFile(file).toString());
                            call.resolve(ret);
                        } catch (java.io.IOException | RuntimeException e) {
                            call.reject("could not write the picture", e);
                        } finally {
                            bmp.recycle();
                        }
                    }).start();
                }, new android.os.Handler(android.os.Looper.getMainLooper()));
            } catch (IllegalArgumentException e) {
                bmp.recycle();
                call.reject("no screen to read: " + e.getMessage());
            }
        });
    }

    @PermissionCallback
    private void notifyAnswered(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", getPermissionState("notifications") == PermissionState.GRANTED);
        call.resolve(ret);
    }
}
