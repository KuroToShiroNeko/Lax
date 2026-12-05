package com.lax.notes.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import com.lax.notes.R;

/**
 * Widget 3: Pinned Note / Daily Scratchpad Widget (4x2 / 4x4).
 * Shows user-selected note or Auto: Today's Daily Note, opening directly in edit mode on tap.
 */
public class PinnedNoteWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(
        Context context,
        AppWidgetManager appWidgetManager,
        int[] appWidgetIds
    ) {
        updateWidgets(context, appWidgetManager, appWidgetIds);
    }

    @Override
    public void onAppWidgetOptionsChanged(
        Context context,
        AppWidgetManager appWidgetManager,
        int appWidgetId,
        Bundle newOptions
    ) {
        updateWidgets(context, appWidgetManager, new int[] { appWidgetId });
    }

    @Override
    public void onDeleted(Context context, int[] appWidgetIds) {
        for (int id : appWidgetIds) {
            LaxWidgetStore.removePinnedNoteConfig(context, id);
        }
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
                R.layout.widget_pinned_note
            );

            if (snapshot.vaultLocked) {
                views.setViewVisibility(R.id.widget_note_dot, View.VISIBLE);
                views.setTextViewText(R.id.widget_note_title, "VAULT LOCKED");
                views.setTextViewText(R.id.widget_note_timestamp, "");
                views.setTextViewText(
                    R.id.widget_note_body,
                    "Unlock Lax with your passphrase to view your pinned note."
                );
                PendingIntent openApp = LaxWidgetIntents.createLaunchPendingIntent(
                    context,
                    3000 + appWidgetId,
                    "daily",
                    null,
                    null
                );
                views.setOnClickPendingIntent(
                    R.id.widget_pinned_note_root,
                    openApp
                );
                appWidgetManager.updateAppWidget(appWidgetId, views);
                continue;
            }

            String selectedId = LaxWidgetStore.getPinnedNoteId(
                context,
                appWidgetId
            );
            LaxWidgetStore.WidgetNote target = resolveNote(snapshot, selectedId);

            if (target == null) {
                views.setViewVisibility(R.id.widget_note_dot, View.VISIBLE);
                views.setTextViewText(
                    R.id.widget_note_title,
                    snapshot.todayIso.isEmpty()
                        ? "DAILY NOTE"
                        : snapshot.todayIso
                );
                views.setTextViewText(R.id.widget_note_timestamp, "AUTO");
                views.setTextViewText(
                    R.id.widget_note_body,
                    "NO SCRATCHPAD YET • TAP TO START WRITING"
                );

                PendingIntent openDaily =
                    LaxWidgetIntents.createLaunchPendingIntent(
                        context,
                        3100 + appWidgetId,
                        "daily",
                        null,
                        null
                    );
                views.setOnClickPendingIntent(
                    R.id.widget_pinned_note_root,
                    openDaily
                );
            } else {
                views.setViewVisibility(
                    R.id.widget_note_dot,
                    (target.pinned || target.isDaily) ? View.VISIBLE : View.GONE
                );
                views.setTextViewText(
                    R.id.widget_note_title,
                    target.title.toUpperCase()
                );
                views.setTextViewText(
                    R.id.widget_note_timestamp,
                    target.updatedLabel
                );
                views.setTextViewText(
                    R.id.widget_note_body,
                    target.preview.isEmpty()
                        ? "Tap to edit this note..."
                        : target.preview
                );

                PendingIntent openNote =
                    LaxWidgetIntents.createLaunchPendingIntent(
                        context,
                        3200 + appWidgetId,
                        "note",
                        null,
                        target.id
                    );
                views.setOnClickPendingIntent(
                    R.id.widget_pinned_note_root,
                    openNote
                );
            }

            appWidgetManager.updateAppWidget(appWidgetId, views);
        }
    }

    private static LaxWidgetStore.WidgetNote resolveNote(
        LaxWidgetStore.Snapshot snapshot,
        String configuredId
    ) {
        if (
            configuredId != null &&
            !configuredId.isEmpty() &&
            !LaxWidgetStore.AUTO_DAILY_SENTINEL.equals(configuredId)
        ) {
            for (LaxWidgetStore.WidgetNote note : snapshot.notes) {
                if (configuredId.equals(note.id)) return note;
            }
        }
        // Auto mode: prefer Today's Daily Note, then first pinned note, then most recent note
        for (LaxWidgetStore.WidgetNote note : snapshot.notes) {
            if (
                note.isDaily &&
                !snapshot.todayIso.isEmpty() &&
                snapshot.todayIso.equals(note.title)
            ) {
                return note;
            }
        }
        for (LaxWidgetStore.WidgetNote note : snapshot.notes) {
            if (note.pinned) return note;
        }
        return snapshot.notes.isEmpty() ? null : snapshot.notes.get(0);
    }
}
