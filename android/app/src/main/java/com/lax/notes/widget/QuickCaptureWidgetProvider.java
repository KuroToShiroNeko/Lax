package com.lax.notes.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;
import com.lax.notes.R;

/**
 * Widget 1: Minimalist Nothing OS Quick-Capture Pill/Bar (2x1 / 2x2).
 * Zero-friction launchers directly into Note, Voice Dictation, or Checklist capture.
 */
public class QuickCaptureWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(
        Context context,
        AppWidgetManager appWidgetManager,
        int[] appWidgetIds
    ) {
        updateWidgets(context, appWidgetManager, appWidgetIds);
    }

    public static void updateWidgets(
        Context context,
        AppWidgetManager appWidgetManager,
        int[] appWidgetIds
    ) {
        LaxWidgetStore.Snapshot snapshot = LaxWidgetStore.loadSnapshot(context);

        for (int appWidgetId : appWidgetIds) {
            RemoteViews views = new RemoteViews(
                context.getPackageName(),
                R.layout.widget_quick_capture
            );

            views.setTextViewText(
                R.id.widget_capture_subtitle,
                snapshot.vaultLocked ? "Vault locked" : "Quick thought"
            );

            PendingIntent noteIntent = LaxWidgetIntents.createLaunchPendingIntent(
                context,
                1001,
                "quick_capture",
                "note",
                null
            );
            PendingIntent voiceIntent = LaxWidgetIntents.createLaunchPendingIntent(
                context,
                1002,
                "quick_capture",
                "voice",
                null
            );
            PendingIntent checklistIntent = LaxWidgetIntents.createLaunchPendingIntent(
                context,
                1003,
                "quick_capture",
                "task",
                null
            );

            views.setOnClickPendingIntent(R.id.widget_btn_new_note, noteIntent);
            views.setOnClickPendingIntent(R.id.widget_capture_root, noteIntent);
            views.setOnClickPendingIntent(R.id.widget_btn_voice, voiceIntent);
            views.setOnClickPendingIntent(R.id.widget_btn_checklist, checklistIntent);

            appWidgetManager.updateAppWidget(appWidgetId, views);
        }
    }
}
