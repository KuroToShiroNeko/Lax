package com.lax.notes.widget;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import com.lax.notes.MainActivity;
import org.json.JSONObject;

/**
 * Builds deep-link PendingIntents for opening Quick Capture, Tasks, Daily Note,
 * or specific Notes directly from Home/Lock screen widgets on cold or warm start.
 */
public final class LaxWidgetIntents {
    public static final String ACTION_WIDGET_DEEP_LINK = "com.lax.notes.ACTION_WIDGET_DEEP_LINK";
    public static final String EXTRA_ROUTE = "lax_widget_route";
    public static final String EXTRA_CAPTURE_MODE = "lax_widget_capture_mode";
    public static final String EXTRA_NOTE_ID = "lax_widget_note_id";

    private LaxWidgetIntents() {}

    public static PendingIntent createLaunchPendingIntent(
        Context context,
        int requestCode,
        String route,
        String captureMode,
        String noteId
    ) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction(ACTION_WIDGET_DEEP_LINK);
        intent.setFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK |
            Intent.FLAG_ACTIVITY_CLEAR_TOP |
            Intent.FLAG_ACTIVITY_SINGLE_TOP
        );
        intent.putExtra(EXTRA_ROUTE, route);
        if (captureMode != null && !captureMode.isEmpty()) {
            intent.putExtra(EXTRA_CAPTURE_MODE, captureMode);
        }
        if (noteId != null && !noteId.isEmpty()) {
            intent.putExtra(EXTRA_NOTE_ID, noteId);
        }

        // Unique data URI ensures Android never collapses distinct widget button PendingIntents
        String uriStr =
            "lax://widget/" +
            route +
            "?mode=" +
            (captureMode != null ? captureMode : "") +
            "&noteId=" +
            (noteId != null ? Uri.encode(noteId) : "") +
            "&rc=" +
            requestCode;
        intent.setData(Uri.parse(uriStr));

        return PendingIntent.getActivity(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    public static JSONObject extractLaunchPayload(Intent intent) {
        if (intent == null) return null;
        if (!ACTION_WIDGET_DEEP_LINK.equals(intent.getAction())) return null;
        String route = intent.getStringExtra(EXTRA_ROUTE);
        if (route == null || route.isEmpty()) return null;

        try {
            JSONObject obj = new JSONObject();
            obj.put("route", route);
            String mode = intent.getStringExtra(EXTRA_CAPTURE_MODE);
            if (mode != null && !mode.isEmpty()) {
                obj.put("captureMode", mode);
            }
            String noteId = intent.getStringExtra(EXTRA_NOTE_ID);
            if (noteId != null && !noteId.isEmpty()) {
                obj.put("noteId", noteId);
            }
            return obj;
        } catch (Exception ignored) {
            return null;
        }
    }
}
