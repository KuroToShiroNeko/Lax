package com.lax.notes.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import com.lax.notes.R;

/**
 * Widget 2: Interactive Nothing OS Daily Checklist Widget (2x2 / 4x2 / 4x4).
 * Supports direct checkbox toggles on the Home/Lock screen with immediate local persistence.
 */
public class TasksWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_TOGGLE_TASK =
        "com.lax.notes.widget.ACTION_TOGGLE_TASK";
    public static final String EXTRA_TASK_NOTE_ID = "task_note_id";
    public static final String EXTRA_TASK_LINE_INDEX = "task_line_index";

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent == null || context == null) return;
        if (ACTION_TOGGLE_TASK.equals(intent.getAction())) {
            String noteId = intent.getStringExtra(EXTRA_TASK_NOTE_ID);
            int lineIndex = intent.getIntExtra(EXTRA_TASK_LINE_INDEX, -1);
            if (
                noteId != null &&
                !noteId.isEmpty() &&
                lineIndex >= 0 &&
                LaxWidgetStore.toggleTaskInSnapshot(context, noteId, lineIndex)
            ) {
                LaxWidgetUpdater.refreshAllWidgets(context);
                LaxWidgetPlugin.dispatchNativeToggleEvent();
            }
        }
    }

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

    public static void updateWidgets(
        Context context,
        AppWidgetManager appWidgetManager,
        int[] appWidgetIds
    ) {
        LaxWidgetStore.Snapshot snapshot = LaxWidgetStore.loadSnapshot(context);
        int total = snapshot.tasks.size();
        int done = 0;
        for (LaxWidgetStore.WidgetTask task : snapshot.tasks) {
            if (task.checked) done++;
        }

        for (int appWidgetId : appWidgetIds) {
            RemoteViews views = new RemoteViews(
                context.getPackageName(),
                R.layout.widget_tasks
            );

            views.setTextViewText(
                R.id.widget_tasks_counter,
                snapshot.vaultLocked ? "LOCKED" : done + "/" + total
            );

            PendingIntent openTasksIntent = LaxWidgetIntents.createLaunchPendingIntent(
                context,
                2001,
                "tasks",
                null,
                null
            );
            PendingIntent addTaskIntent = LaxWidgetIntents.createLaunchPendingIntent(
                context,
                2002,
                "quick_capture",
                "task",
                null
            );

            views.setOnClickPendingIntent(R.id.widget_tasks_header, openTasksIntent);
            views.setOnClickPendingIntent(R.id.widget_tasks_add, addTaskIntent);
            views.setOnClickPendingIntent(
                R.id.widget_tasks_empty,
                snapshot.vaultLocked ? openTasksIntent : addTaskIntent
            );

            if (snapshot.vaultLocked || total == 0) {
                views.setViewVisibility(R.id.widget_tasks_list, View.GONE);
                views.setViewVisibility(R.id.widget_tasks_empty, View.VISIBLE);
                views.setTextViewText(
                    R.id.widget_tasks_empty,
                    snapshot.vaultLocked
                        ? "VAULT LOCKED\n• TAP TO UNLOCK •"
                        : "NO TASKS FOR TODAY\n• TAP TO ADD •"
                );
            } else {
                views.setViewVisibility(R.id.widget_tasks_empty, View.GONE);
                views.setViewVisibility(R.id.widget_tasks_list, View.VISIBLE);

                Intent svcIntent = new Intent(context, TasksWidgetService.class);
                svcIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
                svcIntent.setData(
                    Uri.parse(svcIntent.toUri(Intent.URI_INTENT_SCHEME))
                );
                views.setRemoteAdapter(R.id.widget_tasks_list, svcIntent);
                views.setEmptyView(R.id.widget_tasks_list, R.id.widget_tasks_empty);

                Intent toggleTemplate = new Intent(
                    context,
                    TasksWidgetProvider.class
                );
                toggleTemplate.setAction(ACTION_TOGGLE_TASK);
                int templateFlags =
                    Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                        ? PendingIntent.FLAG_UPDATE_CURRENT |
                        PendingIntent.FLAG_MUTABLE
                        : PendingIntent.FLAG_UPDATE_CURRENT;
                PendingIntent templatePending = PendingIntent.getBroadcast(
                    context,
                    2100 + appWidgetId,
                    toggleTemplate,
                    templateFlags
                );
                views.setPendingIntentTemplate(
                    R.id.widget_tasks_list,
                    templatePending
                );
            }

            appWidgetManager.updateAppWidget(appWidgetId, views);
        }
    }
}
