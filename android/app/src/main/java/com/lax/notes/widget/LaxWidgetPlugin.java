package com.lax.notes.widget;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.lang.ref.WeakReference;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "LaxWidget")
public class LaxWidgetPlugin extends Plugin {
    private static WeakReference<LaxWidgetPlugin> activeInstance =
        new WeakReference<>(null);

    @Override
    public void load() {
        activeInstance = new WeakReference<>(this);
    }

    @PluginMethod
    public void syncSnapshot(PluginCall call) {
        JSObject snapshot = call.getObject("snapshot");
        if (snapshot == null) {
            call.reject("Missing widget snapshot payload.");
            return;
        }
        LaxWidgetStore.saveSnapshotJson(getContext(), snapshot.toString());
        LaxWidgetUpdater.refreshAllWidgets(getContext());
        call.resolve();
    }

    @PluginMethod
    public void consumePendingToggles(PluginCall call) {
        JSONArray toggles = LaxWidgetStore.consumePendingToggles(getContext());
        JSObject ret = new JSObject();
        try {
            ret.put("toggles", new JSArray(toggles.toString()));
        } catch (Exception ignored) {
            ret.put("toggles", new JSArray());
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void consumeLaunchAction(PluginCall call) {
        JSONObject action = LaxWidgetStore.consumePendingLaunchAction(getContext());
        JSObject ret = new JSObject();
        if (action != null) {
            try {
                ret.put("action", JSObject.fromJSONObject(action));
            } catch (Exception ignored) {
                ret.put("action", JSObject.NULL);
            }
        } else {
            ret.put("action", JSObject.NULL);
        }
        call.resolve(ret);
    }

    public static void dispatchWarmLaunchAction(JSONObject action) {
        if (action == null) return;
        LaxWidgetPlugin plugin = activeInstance.get();
        if (plugin == null) return;
        try {
            JSObject payload = new JSObject();
            payload.put("action", JSObject.fromJSONObject(action));
            plugin.notifyListeners("widgetLaunchAction", payload);
        } catch (Exception ignored) {
            // ignored
        }
    }

    public static void dispatchNativeToggleEvent() {
        LaxWidgetPlugin plugin = activeInstance.get();
        if (plugin == null) return;
        plugin.notifyListeners("widgetTaskToggled", new JSObject());
    }
}
