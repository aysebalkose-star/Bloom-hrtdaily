package com.hrtdaily.app;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClient.BillingResponseCode;
import com.android.billingclient.api.BillingClient.ProductType;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.google.android.play.core.review.ReviewManager;
import com.google.android.play.core.review.ReviewManagerFactory;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * The monthly subscription, through Google Play. The price is set in Play Console, not here.
 * Google Play keeps the record on the person's Google account, so the app needs no accounts or server.
 */
class PlayStore implements Store {

    /** Must match the subscription's product ID in Play Console. The iPhone app uses the same one. */
    static final String PRODUCT_ID = "com.hrtdaily.app.unlimited.monthly";

    private final Runnable onChange;
    private final SharedPreferences saved;
    private final BillingClient client;
    private final List<Reply> waiting = new ArrayList<>();
    private boolean connecting;
    private Reply buying;

    PlayStore(Context context, Runnable onChange) {
        this.onChange = onChange;
        saved = context.getSharedPreferences("store", Context.MODE_PRIVATE);
        client = BillingClient.newBuilder(context)
            .setListener(this::onPurchasesUpdated)
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .enableAutoServiceReconnection()
            .build();
    }

    @Override
    public void price(Reply reply) {
        details(reply, details -> reply.ok(monthly(details).getPricingPhases().getPricingPhaseList().get(0).getFormattedPrice()));
    }

    @Override
    public void status(Reply reply) {
        connected(reply, () -> {
            QueryPurchasesParams params = QueryPurchasesParams.newBuilder().setProductType(ProductType.SUBS).build();
            client.queryPurchasesAsync(params, (result, purchases) -> {
                // Only trust "nothing bought" when Google Play really answered.
                if (result.getResponseCode() == BillingResponseCode.OK) reply.ok(read(purchases));
                else reply.failed(explain(result));
            });
        });
    }

    @Override
    public void buy(Activity activity, Reply reply) {
        details(reply, details -> activity.runOnUiThread(() -> {
            BillingFlowParams.ProductDetailsParams product = BillingFlowParams.ProductDetailsParams.newBuilder()
                .setProductDetails(details)
                .setOfferToken(monthly(details).getOfferToken())
                .build();
            BillingFlowParams params = BillingFlowParams.newBuilder()
                .setProductDetailsParamsList(Collections.singletonList(product))
                .build();
            synchronized (this) {
                buying = reply;
            }
            BillingResult result = client.launchBillingFlow(activity, params);
            if (result.getResponseCode() != BillingResponseCode.OK) onPurchasesUpdated(result, null);
        }));
    }

    @Override
    public void manage(Activity activity) {
        Uri page = Uri.parse("https://play.google.com/store/account/subscriptions?sku=" + PRODUCT_ID + "&package=" + activity.getPackageName());
        activity.startActivity(new Intent(Intent.ACTION_VIEW, page));
    }

    @Override
    public void askForReview(Activity activity) {
        ReviewManager reviews = ReviewManagerFactory.create(activity);
        reviews.requestReviewFlow().addOnCompleteListener(request -> {
            if (request.isSuccessful() && !activity.isFinishing()) reviews.launchReviewFlow(activity, request.getResult());
        });
    }

    private void onPurchasesUpdated(BillingResult result, List<Purchase> purchases) {
        Reply reply;
        synchronized (this) {
            reply = buying;
            buying = null;
        }
        if (reply == null) { // for example, a payment that went through later
            onChange.run();
            return;
        }
        switch (result.getResponseCode()) {
            case BillingResponseCode.OK:
                if (purchases == null) status(reply);
                else reply.ok(read(purchases));
                break;
            case BillingResponseCode.ITEM_ALREADY_OWNED:
                status(reply);
                break;
            case BillingResponseCode.USER_CANCELED:
                reply.ok("cancelled");
                break;
            default:
                reply.failed(explain(result));
        }
    }

    private String read(List<Purchase> purchases) {
        // Google Play lists only live subscriptions, so remember having seen one to tell "ended" from "never bought".
        String status = saved.getBoolean("subscribed", false) ? "ended" : "none";
        for (Purchase purchase : purchases) {
            if (!purchase.getProducts().contains(PRODUCT_ID)) continue;
            if (purchase.getPurchaseState() == Purchase.PurchaseState.PURCHASED) {
                saved.edit().putBoolean("subscribed", true).apply();
                acknowledge(purchase);
                return "owned";
            }
            if (purchase.getPurchaseState() == Purchase.PurchaseState.PENDING) status = "pending";
        }
        return status;
    }

    /** Google refunds a purchase that isn't acknowledged within three days. If this fails, the next check tries again. */
    private void acknowledge(Purchase purchase) {
        if (purchase.isAcknowledged()) return;
        client.acknowledgePurchase(
            AcknowledgePurchaseParams.newBuilder().setPurchaseToken(purchase.getPurchaseToken()).build(),
            result -> {}
        );
    }

    private interface WithDetails {
        void use(ProductDetails details);
    }

    private void details(Reply reply, WithDetails next) {
        connected(reply, () -> {
            QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder()
                .setProductList(
                    Collections.singletonList(
                        QueryProductDetailsParams.Product.newBuilder().setProductId(PRODUCT_ID).setProductType(ProductType.SUBS).build()
                    )
                )
                .build();
            client.queryProductDetailsAsync(params, (result, found) -> {
                List<ProductDetails> list = found.getProductDetailsList();
                if (result.getResponseCode() != BillingResponseCode.OK) reply.failed(explain(result));
                else if (list.isEmpty() || monthly(list.get(0)) == null) reply.failed("The subscription isn't set up in Play Console");
                else next.use(list.get(0));
            });
        });
    }

    /** The normal monthly price, never a special offer, so the price shown is always the price charged. */
    private static ProductDetails.SubscriptionOfferDetails monthly(ProductDetails details) {
        List<ProductDetails.SubscriptionOfferDetails> offers = details.getSubscriptionOfferDetails();
        if (offers == null) return null;
        for (ProductDetails.SubscriptionOfferDetails offer : offers) {
            if (offer.getOfferId() == null && "P1M".equals(offer.getPricingPhases().getPricingPhaseList().get(0).getBillingPeriod())) return offer;
        }
        return null;
    }

    /** Runs `next` once Google Play is reachable. Calls made while still connecting wait their turn. */
    private void connected(Reply reply, Runnable next) {
        if (client.isReady()) {
            next.run();
            return;
        }
        synchronized (this) {
            waiting.add(
                new Reply() {
                    @Override
                    public void ok(String value) {
                        next.run();
                    }

                    @Override
                    public void failed(String reason) {
                        reply.failed(reason);
                    }
                }
            );
            if (connecting) return;
            connecting = true;
        }
        client.startConnection(
            new BillingClientStateListener() {
                @Override
                public void onBillingSetupFinished(BillingResult result) {
                    boolean ok = result.getResponseCode() == BillingResponseCode.OK;
                    for (Reply each : takeWaiting()) {
                        if (ok) each.ok("");
                        else each.failed(explain(result));
                    }
                }

                @Override
                public void onBillingServiceDisconnected() {
                    for (Reply each : takeWaiting()) each.failed("Google Play disconnected");
                }
            }
        );
    }

    private synchronized List<Reply> takeWaiting() {
        List<Reply> all = new ArrayList<>(waiting);
        waiting.clear();
        connecting = false;
        return all;
    }

    private static String explain(BillingResult result) {
        return "Google Play " + result.getResponseCode() + ": " + result.getDebugMessage();
    }
}
