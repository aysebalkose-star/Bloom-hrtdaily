package com.hrtdaily.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Buying and review requests for web/native.js. Same calls as ios/App/App/HrtDailyPlugin.swift. */
@CapacitorPlugin(name = "HrtDaily")
public class HrtDailyPlugin extends Plugin {

    private Store store;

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
