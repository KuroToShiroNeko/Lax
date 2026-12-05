package com.lax.notes.widget;

import android.content.Context;
import android.content.Intent;
import android.graphics.Paint;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import androidx.core.content.ContextCompat;
import com.lax.notes.R;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public class TasksWidgetService extends RemoteViewsService {
    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new TasksRemoteViewsFactory(getApplicationContext());
    }

    private static final class TasksRemoteViewsFactory
        implements RemoteViewsFactory {
        private final Context context;
        private List<LaxWidgetStore.WidgetTask> items = new ArrayList<>();

        TasksRemoteViewsFactory(Context context) {
            this.context = context;
        }

        @Override
        public void onCreate() {
            reload();
        }

        @Override
        public void onDataSetChanged() {
            reload();
        }

        private void reload() {
            LaxWidgetStore.Snapshot snap = LaxWidgetStore.loadSnapshot(context);
            if (snap.vaultLocked) {
                items = Collections.emptyList();
                return;
            }
            // Show open tasks first, then completed tasks for immediate visual scan
            List<LaxWidgetStore.WidgetTask> open = new ArrayList<>();
            List<LaxWidgetStore.WidgetTask> done = new ArrayList<>();
            for (LaxWidgetStore.WidgetTask t : snap.tasks) {
                if (t.checked) done.add(t);
                else open.add(t);
            }
            List<LaxWidgetStore.WidgetTask> merged = new ArrayList<>(
                open.size() + done.size()
            );
            merged.addAll(open);
            merged.addAll(done);
            items = merged;
        }

        @Override
        public void onDestroy() {
            items = Collections.emptyList();
        }

        @Override
        public int getCount() {
            return items.size();
        }

        @Override
        public RemoteViews getViewAt(int position) {
            if (position < 0 || position >= items.size()) return null;
            LaxWidgetStore.WidgetTask task = items.get(position);

            RemoteViews row = new RemoteViews(
                context.getPackageName(),
                R.layout.widget_tasks_item
            );

            String label = task.text;
            if (task.dueDate != null && !task.dueDate.isEmpty() && !task.checked) {
                label = label + "  • " + task.dueDate;
            }
            row.setTextViewText(R.id.widget_task_text, label);
            row.setImageViewResource(
                R.id.widget_task_checkbox,
                task.checked
                    ? R.drawable.widget_checkbox_checked
                    : R.drawable.widget_checkbox_unchecked
            );

            int textColor = ContextCompat.getColor(
                context,
                task.checked
                    ? R.color.widget_text_secondary
                    : R.color.widget_text_primary
            );
            row.setTextColor(R.id.widget_task_text, textColor);
            row.setInt(
                R.id.widget_task_text,
                "setPaintFlags",
                task.checked
                    ? (Paint.ANTI_ALIAS_FLAG | Paint.STRIKE_THRU_TEXT_FLAG)
                    : Paint.ANTI_ALIAS_FLAG
            );

            Intent fillIntent = new Intent();
            fillIntent.putExtra(
                TasksWidgetProvider.EXTRA_TASK_NOTE_ID,
                task.noteId
            );
            fillIntent.putExtra(
                TasksWidgetProvider.EXTRA_TASK_LINE_INDEX,
                task.lineIndex
            );
            row.setOnClickFillInIntent(R.id.widget_task_row, fillIntent);

            return row;
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 1;
        }

        @Override
        public long getItemId(int position) {
            if (position < 0 || position >= items.size()) return position;
            LaxWidgetStore.WidgetTask t = items.get(position);
            return (t.noteId + ":" + t.lineIndex).hashCode();
        }

        @Override
        public boolean hasStableIds() {
            return true;
        }
    }
}
