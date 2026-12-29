package com.hrtdaily.app;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.DocumentsContract;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;

/**
 * What the phone does for web/native.js: buying, review requests, reminders, the widget, the lock,
 * saving files and printing. Same calls as ios/App/App/HrtDailyPlugin.swift.
 */
@CapacitorPlugin(name = "HrtDaily")
public class HrtDailyPlugin extends Plugin {

    private Store store;
    private static WeakReference<HrtDailyPlugin> open = new WeakReference<>(null);
    private WebView printing; // kept until Android has finished with it
    private String fileText; // waiting while the person picks where to save it

    @Override
    public void load() {
        open = new WeakReference<>(this);
        store = StoreFactory.create(getContext(), this::changed);
    }

    private void changed() {
        notifyListeners("purchasesChanged", new JSObject());
    }

    /** "Taken" was tapped on a reminder. If the app is running it adds the dose now, otherwise when it next opens. */
    static void doseTaken() {
        HrtDailyPlugin plugin = open.get();
        if (plugin != null) plugin.notifyListeners("taken", new JSObject());
    }

    /** Notices a subscription that ended, or was bought elsewhere, while the app was in the background. */
    @Override
    protected void handleOnResume() {
        changed();
    }

    @PluginMethod
    public void product(PluginCall call) {
        store.price(answer(call, "price"));
    }

    @PluginMethod
    public void status(PluginCall call) {
        store.status(answer(call, "status"));
    }

    @PluginMethod
    public void restore(PluginCall call) {
        store.status(answer(call, "status"));
    }

    @PluginMethod
    public void buy(PluginCall call) {
        getActivity().runOnUiThread(() -> store.buy(getActivity(), answer(call, "status")));
    }

    @PluginMethod
    public void manage(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            store.manage(getActivity());
            call.resolve();
        });
    }

    /** web/reviews.js decides when to call this. */
    @PluginMethod
    public void askForReview(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            store.askForReview(getActivity());
            call.resolve();
        });
    }

    @PluginMethod
    public void keepReminders(PluginCall call) {
        try {
            Reminders.keep(getContext(), call.getArray("reminders"));
            call.resolve();
        } catch (JSONException e) {
            call.reject("Reminders could not be read", e);
        }
    }

    @PluginMethod
    public void clearReminders(PluginCall call) {
        getContext().getSystemService(NotificationManager.class).cancelAll();
        call.resolve();
    }

    @PluginMethod
    public void takenDoses(PluginCall call) {
        call.resolve(new JSObject().put("doses", Kept.list(getContext(), Kept.TAKEN)));
    }

    @PluginMethod
    public void takenSaved(PluginCall call) {
        try {
            Reminders.forgetTaken(getContext(), call.getArray("ids"));
            call.resolve();
        } catch (JSONException e) {
            call.reject("Doses could not be read", e);
        }
    }

    @PluginMethod
    public void keepWidget(PluginCall call) {
        JSArray list = call.getArray("treatments");
        if (!list.toString().equals(Kept.list(getContext(), Kept.WIDGET).toString())) {
            Kept.save(getContext(), Kept.WIDGET, list);
            NextWidget.redraw(getContext());
        }
        call.resolve();
    }

    /** Android's own "add to Home Screen" box. Gives {asked: false} on phones that don't have one. */
    @PluginMethod
    public void addWidget(PluginCall call) {
        boolean asked = getContext().getSystemService(AppWidgetManager.class)
            .requestPinAppWidget(new ComponentName(getContext(), NextWidget.class), null, null);
        call.resolve(new JSObject().put("asked", asked));
    }

    @PluginMethod
    public void lockInfo(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            JSObject info = new JSObject();
            AppLock lock = ((MainActivity) getActivity()).lock;
            String name = lock == null ? null : lock.name();
            if (name != null) info.put("name", name).put("on", AppLock.isOn(getContext()));
            call.resolve(info);
        });
    }

    @PluginMethod
    public void setLock(PluginCall call) {
        getActivity().runOnUiThread(() -> ((MainActivity) getActivity()).lock.set(call.getBoolean("on", false), () -> lockInfo(call)));
    }

    /** Android's own print screen, which can also save a PDF. */
    @PluginMethod
    public void printPage(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            printing = new WebView(getActivity());
            printing.setWebViewClient(new WebViewClient() {
                @Override
                public void onPageFinished(WebView view, String url) {
                    String name = call.getString("name");
                    ((PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE))
                        .print(name, view.createPrintDocumentAdapter(name), new PrintAttributes.Builder().build());
                    call.resolve();
                }
            });
            printing.loadDataWithBaseURL(null, call.getString("html"), "text/html", "utf-8", null);
        });
    }

    /** Android's own "save to" screen. Gives {saved: false} if the person backs out. */
    @PluginMethod
    public void saveFile(PluginCall call) {
        fileText = call.getString("text", "");
        call.getData().remove("text"); // Android limits what an app may keep in memory while another screen is open
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(call.getString("type"))
            .putExtra(Intent.EXTRA_TITLE, call.getString("name"));
        try {
            startActivityForResult(call, intent, "placeChosen");
        } catch (RuntimeException e) {
            call.reject("This phone has no place to save files", e);
        }
    }

    @ActivityCallback
    private void placeChosen(PluginCall call, ActivityResult result) {
        String text = fileText;
        fileText = null;
        Uri place = result.getData() == null ? null : result.getData().getData();
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || place == null) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        new Thread(() -> {
            try {
                if (text == null) throw new IllegalStateException("The app was closed while choosing a place");
                try (OutputStream out = getContext().getContentResolver().openOutputStream(place, "wt")) {
                    out.write(text.getBytes(StandardCharsets.UTF_8));
                }
                call.resolve(new JSObject().put("saved", true));
            } catch (Exception e) {
                try {
                    DocumentsContract.deleteDocument(getContext().getContentResolver(), place); // don't leave an empty file behind
                } catch (Exception ignored) {}
                call.reject("The file could not be saved", e);
            }
        }).start();
    }

    private static Store.Reply answer(PluginCall call, String key) {
        return new Store.Reply() {
            @Override
            public void ok(String value) {
                call.resolve(new JSObject().put(key, value));
            }

            @Override
            public void failed(String reason) {
                call.reject(reason);
            }
        };
    }
}
