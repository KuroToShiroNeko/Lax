package com.lax.notes.widget;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import com.lax.notes.R;

/**
 * Broadcasts event-driven AppWidget updates with zero polling.
 */
public final class LaxWidgetUpdater {
    private LaxWidgetUpdater() {}

    public static void refreshAllWidgets(Context context) {
        Context appCtx = context.getApplicationContext();
        AppWidgetManager manager = AppWidgetManager.getInstance(appCtx);
        if (manager == null) return;

        int[] captureIds = manager.getAppWidgetIds(
            new ComponentName(appCtx, QuickCaptureWidgetProvider.class)
        );
        if (captureIds != null && captureIds.length > 0) {
            QuickCaptureWidgetProvider.updateWidgets(appCtx, manager, captureIds);
        }

        int[] taskIds = manager.getAppWidgetIds(
            new ComponentName(appCtx, TasksWidgetProvider.class)
        );
        if (taskIds != null && taskIds.length > 0) {
            manager.notifyAppWidgetViewDataChanged(taskIds, R.id.widget_tasks_list);
            TasksWidgetProvider.updateWidgets(appCtx, manager, taskIds);
        }

        int[] noteIds = manager.getAppWidgetIds(
            new ComponentName(appCtx, PinnedNoteWidgetProvider.class)
        );
        if (noteIds != null && noteIds.length > 0) {
            PinnedNoteWidgetProvider.updateWidgets(appCtx, manager, noteIds);
        }
    }
}
