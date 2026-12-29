package com.hrtdaily.app;

import android.content.Context;

/** Google Play only sells inside apps it has published, so the test app uses a pretend store. */
class StoreFactory {

    static Store create(Context context, Runnable onChange) {
        return new PretendStore(context, onChange);
    }
}
