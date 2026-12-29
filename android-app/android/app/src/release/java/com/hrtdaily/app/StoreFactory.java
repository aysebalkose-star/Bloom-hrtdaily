package com.hrtdaily.app;

import android.content.Context;

class StoreFactory {

    static Store create(Context context, Runnable onChange) {
        return new PlayStore(context, onChange);
    }
}
