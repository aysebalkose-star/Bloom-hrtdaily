package com.hrtdaily.app;

import android.app.Activity;

/** Where the subscription is bought: Google Play in the real app, a pretend store in the test app. */
interface Store {
    interface Reply {
        void ok(String value);
        void failed(String reason);
    }

    /** The price for one month, written the way the person's country writes it. */
    void price(Reply reply);

    /** "owned", "pending" (waiting for payment), "ended" (had one, now over) or "none" (never had one). */
    void status(Reply reply);

    /** As status(), or "cancelled" if the person backs out. */
    void buy(Activity activity, Reply reply);

    /** Opens the page where the person can cancel. */
    void manage(Activity activity);

    /** Shows the store's own review prompt. The store decides whether it really appears, and never says. */
    void askForReview(Activity activity);
}
