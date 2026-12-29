package com.hrtdaily.app;

import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricManager.Authenticators;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import java.util.function.Consumer;

/**
 * Optional: asks for a fingerprint, face or the phone's screen lock before showing anyone's entries.
 * Same behaviour as ios/App/App/AppLock.swift.
 */
final class AppLock {

    private static final int ALLOWED = Authenticators.BIOMETRIC_WEAK | Authenticators.DEVICE_CREDENTIAL;
    private static final long PICKING = 120000; // time to choose a file without having to unlock again

    private final MainActivity activity;
    private View cover;
    private boolean unlocked, asking;
    private boolean declined; // don't ask again by itself after a cancel; the button does
    private boolean picking; // our own "save to" or "open" screen is in front
    private long leftAt;

    AppLock(MainActivity activity) {
        this.activity = activity;
        hidePreview();
        if (isOn(activity)) showCover();
    }

    static boolean isOn(Context context) {
        return Kept.prefs(context).getBoolean("lock", false);
    }

    /** What the person's phone offers. Null when it has no screen lock, so there is nothing to lock with. */
    String name() {
        BiometricManager manager = BiometricManager.from(activity);
        if (manager.canAuthenticate(ALLOWED) != BiometricManager.BIOMETRIC_SUCCESS) return null;
        if (manager.canAuthenticate(Authenticators.BIOMETRIC_WEAK) != BiometricManager.BIOMETRIC_SUCCESS) return "screen lock";
        PackageManager has = activity.getPackageManager();
        boolean finger = has.hasSystemFeature(PackageManager.FEATURE_FINGERPRINT);
        boolean face = Build.VERSION.SDK_INT >= 29 && has.hasSystemFeature(PackageManager.FEATURE_FACE);
        return finger && face ? "fingerprint or face" : face ? "face" : "fingerprint";
    }

    /** Turning the lock on or off needs the same check as opening the app. */
    void set(boolean on, Runnable done) {
        if (on == isOn(activity) || asking) {
            done.run();
            return;
        }
        check("Change the lock on HRT Daily", ok -> {
            if (ok) {
                turn(on);
                unlocked = true;
            }
            done.run();
        });
    }

    private void turn(boolean on) {
        Kept.prefs(activity).edit().putBoolean("lock", on).commit();
        hidePreview();
        NextWidget.redraw(activity);
    }

    void pickerOpened() {
        picking = true;
    }

    void onStop() {
        leftAt = SystemClock.elapsedRealtime();
        if (asking) return;
        declined = false;
        if (!picking) unlocked = false;
        if (isOn(activity)) showCover();
    }

    void onResume() {
        if (picking && SystemClock.elapsedRealtime() - leftAt > PICKING) unlocked = false;
        picking = false;
        if (!isOn(activity) || unlocked) hideCover();
        else if (!asking && !declined) unlock();
    }

    private void unlock() {
        if (asking) return;
        // If the phone's screen lock has been switched off since, there is nothing left to ask for.
        if (name() == null) {
            turn(false);
            hideCover();
            return;
        }
        check("Open HRT Daily", ok -> {
            unlocked = ok;
            declined = !ok;
            if (ok) hideCover();
        });
    }

    private void check(String title, Consumer<Boolean> answer) {
        asking = true;
        new BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), new BiometricPrompt.AuthenticationCallback() {
            @Override
            public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                asking = false;
                answer.accept(true);
            }

            @Override
            public void onAuthenticationError(int code, @NonNull CharSequence message) {
                asking = false;
                answer.accept(false);
            }
        }).authenticate(new BiometricPrompt.PromptInfo.Builder().setTitle(title).setAllowedAuthenticators(ALLOWED).setConfirmationRequired(false).build());
    }

    /** Keeps entries out of the picture Android shows in the list of recent apps. */
    private void hidePreview() {
        boolean on = isOn(activity);
        if (Build.VERSION.SDK_INT >= 33) activity.setRecentsScreenshotEnabled(!on);
        else if (on) activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        else activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
    }

    private void showCover() {
        if (cover != null) return;
        View web = activity.getBridge().getWebView();
        activity.getSystemService(InputMethodManager.class).hideSoftInputFromWindow(web.getWindowToken(), 0);
        web.setVisibility(View.INVISIBLE); // also hides it from screen readers
        cover = View.inflate(activity, R.layout.locked, null);
        cover.findViewById(R.id.unlock).setOnClickListener(v -> unlock());
        activity.addContentView(cover, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private void hideCover() {
        if (cover == null) return;
        ((ViewGroup) cover.getParent()).removeView(cover);
        cover = null;
        activity.getBridge().getWebView().setVisibility(View.VISIBLE);
    }
}
