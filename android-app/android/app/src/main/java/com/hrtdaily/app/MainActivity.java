package com.hrtdaily.app;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    AppLock lock;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(HrtDailyPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        if (getBridge() != null) lock = new AppLock(this);
    }

    @Override
    public void onResume() {
        super.onResume();
        if (lock != null) lock.onResume();
    }

    @Override
    public void onStop() {
        super.onStop();
        if (lock != null) lock.onStop();
    }

    /** Screens that give something back, like choosing where to save. Links and the store come through here with -1. */
    @Override
    public void startActivityForResult(Intent intent, int requestCode, Bundle options) {
        if (requestCode >= 0 && lock != null) lock.pickerOpened();
        super.startActivityForResult(intent, requestCode, options);
    }
}
