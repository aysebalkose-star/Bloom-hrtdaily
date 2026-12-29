package com.hrtdaily.app;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.provider.DocumentsContract;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** What the phone does for web/native.js: buying, review requests and saving files. Same calls as ios/App/App/HrtDailyPlugin.swift. */
@CapacitorPlugin(name = "HrtDaily")
public class HrtDailyPlugin extends Plugin {

    private Store store;
    private String fileText; // waiting while the person picks where to save it

    @Override
    public void load() {
        store = StoreFactory.create(getContext(), this::changed);
    }

    private void changed() {
        notifyListeners("purchasesChanged", new JSObject());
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
