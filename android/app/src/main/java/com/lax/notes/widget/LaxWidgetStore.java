package com.lax.notes.widget;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Thread-safe SharedPreferences store shared between Capacitor's WebView bridge
 * and background Android AppWidgetProviders (Home & Lock screen).
 */
public final class LaxWidgetStore {
    private static final String PREFS_NAME = "lax_widget_bridge_v1";
    private static final String KEY_SNAPSHOT_JSON = "snapshot_json";
    private static final String KEY_PENDING_TOGGLES = "pending_toggles_json";
    private static final String KEY_PENDING_LAUNCH = "pending_launch_action";
    private static final String KEY_PINNED_NOTE_PREFIX = "pinned_note_";
    public static final String AUTO_DAILY_SENTINEL = "__AUTO_DAILY__";

    private LaxWidgetStore() {}

    public static final class WidgetNote {
        public final String id;
        public final String title;
        public final String preview;
        public final String updatedLabel;
        public final boolean pinned;
        public final boolean isDaily;

        public WidgetNote(
            String id,
            String title,
            String preview,
            String updatedLabel,
            boolean pinned,
            boolean isDaily
        ) {
            this.id = id;
            this.title = title;
            this.preview = preview;
            this.updatedLabel = updatedLabel;
            this.pinned = pinned;
            this.isDaily = isDaily;
        }
    }

    public static final class WidgetTask {
        public final String noteId;
        public final String noteTitle;
        public final int lineIndex;
        public final String text;
        public final boolean checked;
        public final String dueDate;
        public final String priority;

        public WidgetTask(
            String noteId,
            String noteTitle,
            int lineIndex,
            String text,
            boolean checked,
            String dueDate,
            String priority
        ) {
            this.noteId = noteId;
            this.noteTitle = noteTitle;
            this.lineIndex = lineIndex;
            this.text = text;
            this.checked = checked;
            this.dueDate = dueDate;
            this.priority = priority;
        }
    }

    public static final class Snapshot {
        public final boolean vaultLocked;
        public final List<WidgetNote> notes;
        public final List<WidgetTask> tasks;
        public final String todayIso;

        public Snapshot(
            boolean vaultLocked,
            List<WidgetNote> notes,
            List<WidgetTask> tasks,
            String todayIso
        ) {
            this.vaultLocked = vaultLocked;
            this.notes = notes;
            this.tasks = tasks;
            this.todayIso = todayIso;
        }
    }

    private static SharedPreferences prefs(Context context) {
        return context
            .getApplicationContext()
            .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static synchronized void saveSnapshotJson(
        Context context,
        String json
    ) {
        prefs(context).edit().putString(KEY_SNAPSHOT_JSON, json).apply();
    }

    public static synchronized Snapshot loadSnapshot(Context context) {
        String raw = prefs(context).getString(KEY_SNAPSHOT_JSON, null);
        List<WidgetNote> notes = new ArrayList<>();
        List<WidgetTask> tasks = new ArrayList<>();
        if (raw == null || raw.isEmpty()) {
            return new Snapshot(false, notes, tasks, "");
        }
        try {
            JSONObject root = new JSONObject(raw);
            boolean locked = root.optBoolean("vaultLocked", false);
            String todayIso = root.optString("todayIso", "");
            if (locked) {
                return new Snapshot(true, notes, tasks, todayIso);
            }

            JSONArray notesArr = root.optJSONArray("notes");
            if (notesArr != null) {
                for (int i = 0; i < notesArr.length(); i++) {
                    JSONObject item = notesArr.optJSONObject(i);
                    if (item == null) continue;
                    notes.add(
                        new WidgetNote(
                            item.optString("id", ""),
                            item.optString("title", "Untitled"),
                            item.optString("preview", ""),
                            item.optString("updatedLabel", ""),
                            item.optBoolean("pinned", false),
                            item.optBoolean("isDaily", false)
                        )
                    );
                }
            }

            JSONArray tasksArr = root.optJSONArray("tasks");
            if (tasksArr != null) {
                for (int i = 0; i < tasksArr.length(); i++) {
                    JSONObject item = tasksArr.optJSONObject(i);
                    if (item == null) continue;
                    tasks.add(
                        new WidgetTask(
                            item.optString("noteId", ""),
                            item.optString("noteTitle", ""),
                            item.optInt("lineIndex", -1),
                            item.optString("text", ""),
                            item.optBoolean("checked", false),
                            item.optString("dueDate", ""),
                            item.optString("priority", "none")
                        )
                    );
                }
            }
            return new Snapshot(false, notes, tasks, todayIso);
        } catch (Exception ignored) {
            return new Snapshot(false, notes, tasks, "");
        }
    }

    /**
     * Toggles a task directly in the native snapshot AND queues the mutation for
     * deterministic writeback to the app's Markdown/IndexedDB source.
     */
    public static synchronized boolean toggleTaskInSnapshot(
        Context context,
        String noteId,
        int lineIndex
    ) {
        if (noteId == null || noteId.isEmpty() || lineIndex < 0) return false;
        SharedPreferences sp = prefs(context);
        String raw = sp.getString(KEY_SNAPSHOT_JSON, null);
        if (raw == null || raw.isEmpty()) return false;

        try {
            JSONObject root = new JSONObject(raw);
            if (root.optBoolean("vaultLocked", false)) return false;

            JSONArray tasksArr = root.optJSONArray("tasks");
            if (tasksArr == null) return false;

            boolean matched = false;
            boolean nextChecked = false;
            String matchedText = "";
            for (int i = 0; i < tasksArr.length(); i++) {
                JSONObject item = tasksArr.optJSONObject(i);
                if (item == null) continue;
                if (
                    noteId.equals(item.optString("noteId")) &&
                    lineIndex == item.optInt("lineIndex", -1)
                ) {
                    nextChecked = !item.optBoolean("checked", false);
                    matchedText = item.optString("text", "");
                    item.put("checked", nextChecked);
                    matched = true;
                    break;
                }
            }
            if (!matched) return false;

            JSONArray pendingArr;
            String existingPending = sp.getString(KEY_PENDING_TOGGLES, null);
            if (existingPending != null && !existingPending.isEmpty()) {
                pendingArr = new JSONArray(existingPending);
            } else {
                pendingArr = new JSONArray();
            }

            // Replace any prior unconsumed toggle for the exact same task line
            JSONArray filtered = new JSONArray();
            for (int i = 0; i < pendingArr.length(); i++) {
                JSONObject entry = pendingArr.optJSONObject(i);
                if (entry == null) continue;
                if (
                    !(noteId.equals(entry.optString("noteId")) &&
                    lineIndex == entry.optInt("lineIndex", -1))
                ) {
                    filtered.put(entry);
                }
            }

            JSONObject toggleObj = new JSONObject();
            toggleObj.put("noteId", noteId);
            toggleObj.put("lineIndex", lineIndex);
            toggleObj.put("taskText", matchedText);
            toggleObj.put("checked", nextChecked);
            toggleObj.put("toggledAt", System.currentTimeMillis());
            filtered.put(toggleObj);

            sp
                .edit()
                .putString(KEY_SNAPSHOT_JSON, root.toString())
                .putString(KEY_PENDING_TOGGLES, filtered.toString())
                .commit();
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    public static synchronized JSONArray consumePendingToggles(Context context) {
        SharedPreferences sp = prefs(context);
        String raw = sp.getString(KEY_PENDING_TOGGLES, null);
        sp.edit().remove(KEY_PENDING_TOGGLES).apply();
        if (raw == null || raw.isEmpty()) {
            return new JSONArray();
        }
        try {
            return new JSONArray(raw);
        } catch (Exception ignored) {
            return new JSONArray();
        }
    }

    public static synchronized void setPinnedNoteId(
        Context context,
        int appWidgetId,
        String noteIdOrSentinel
    ) {
        prefs(context)
            .edit()
            .putString(
                KEY_PINNED_NOTE_PREFIX + appWidgetId,
                noteIdOrSentinel == null || noteIdOrSentinel.isEmpty()
                    ? AUTO_DAILY_SENTINEL
                    : noteIdOrSentinel
            )
            .commit();
    }

    public static synchronized String getPinnedNoteId(
        Context context,
        int appWidgetId
    ) {
        return prefs(context).getString(
            KEY_PINNED_NOTE_PREFIX + appWidgetId,
            AUTO_DAILY_SENTINEL
        );
    }

    public static synchronized void removePinnedNoteConfig(
        Context context,
        int appWidgetId
    ) {
        prefs(context)
            .edit()
            .remove(KEY_PINNED_NOTE_PREFIX + appWidgetId)
            .apply();
    }

    public static synchronized void setPendingLaunchAction(
        Context context,
        JSONObject action
    ) {
        if (action == null) return;
        prefs(context)
            .edit()
            .putString(KEY_PENDING_LAUNCH, action.toString())
            .commit();
    }

    public static synchronized JSONObject consumePendingLaunchAction(
        Context context
    ) {
        SharedPreferences sp = prefs(context);
        String raw = sp.getString(KEY_PENDING_LAUNCH, null);
        sp.edit().remove(KEY_PENDING_LAUNCH).apply();
        if (raw == null || raw.isEmpty()) return null;
        try {
            return new JSONObject(raw);
        } catch (Exception ignored) {
            return null;
        }
    }
}
