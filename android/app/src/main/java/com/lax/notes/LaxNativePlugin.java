package com.lax.notes;

import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileOutputStream;
import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.Locale;

@CapacitorPlugin(
    name = "LaxNative",
    permissions = {
        @Permission(
            strings = { Manifest.permission.RECORD_AUDIO },
            alias = "microphone"
        )
    }
)
public class LaxNativePlugin extends Plugin {
    private static WeakReference<LaxNativePlugin> activeInstance =
        new WeakReference<>(null);
    private SpeechRecognizer speechRecognizer;

    @Override
    public void load() {
        activeInstance = new WeakReference<>(this);
    }

    @Override
    protected void handleOnDestroy() {
        destroyRecognizerOnMainThread();
        super.handleOnDestroy();
    }

    @PluginMethod
    public void shareExportFile(PluginCall call) {
        String rawName = call.getString("filename", "lax-export.bin");
        String dataBase64 = call.getString("dataBase64", "");
        String mimeType = call.getString("mimeType", "application/octet-stream");

        if (dataBase64 == null || dataBase64.isEmpty()) {
            call.reject("Missing file data.");
            return;
        }

        String safeName = (rawName == null ? "lax-export.bin" : rawName)
            .replaceAll("[^a-zA-Z0-9._-]", "_");
        if (safeName.isEmpty() || safeName.startsWith(".")) {
            safeName = "lax-export-" + System.currentTimeMillis();
        }

        String pure = dataBase64;
        int comma = dataBase64.indexOf(',');
        if (comma >= 0) {
            pure = dataBase64.substring(comma + 1);
        }

        try {
            byte[] bytes = Base64.decode(pure, Base64.DEFAULT);
            File exportDir = new File(getContext().getCacheDir(), "exports");
            if (!exportDir.exists()) {
                exportDir.mkdirs();
            }
            File outFile = new File(exportDir, safeName);
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                fos.write(bytes);
                fos.flush();
            }

            Uri uri = FileProvider.getUriForFile(
                getContext(),
                getContext().getPackageName() + ".fileprovider",
                outFile
            );

            Intent shareIntent = new Intent(Intent.ACTION_SEND);
            shareIntent.setType(mimeType);
            shareIntent.putExtra(Intent.EXTRA_STREAM, uri);
            shareIntent.putExtra(Intent.EXTRA_SUBJECT, safeName);
            shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(shareIntent, "Export from Lax");
            if (getActivity() != null) {
                getActivity().startActivity(chooser);
            } else {
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(chooser);
            }

            JSObject ret = new JSObject();
            ret.put("shared", true);
            ret.put("filename", safeName);
            call.resolve(ret);
        } catch (Exception err) {
            call.reject("Failed to export file: " + err.getMessage(), err);
        }
    }

    @PluginMethod
    public void minimizeApp(PluginCall call) {
        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> getActivity().moveTaskToBack(true));
        }
        call.resolve();
    }

    @PluginMethod
    public void startVoiceDictation(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "microphonePermsCallback");
            return;
        }
        beginNativeDictation(call);
    }

    @PermissionCallback
    private void microphonePermsCallback(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            beginNativeDictation(call);
        } else {
            emitVoiceError("Microphone permission denied.");
            emitVoiceEnd();
            call.reject("Microphone permission denied.");
        }
    }

    private void beginNativeDictation(PluginCall call) {
        if (getActivity() == null) {
            call.reject("Activity unavailable.");
            return;
        }
        getActivity().runOnUiThread(() -> {
            if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
                emitVoiceError("Speech recognition service unavailable on this device.");
                emitVoiceEnd();
                call.reject("Speech recognition unavailable.");
                return;
            }
            try {
                destroyRecognizerImmediate();
                speechRecognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
                speechRecognizer.setRecognitionListener(new RecognitionListener() {
                    @Override public void onReadyForSpeech(Bundle params) {}
                    @Override public void onBeginningOfSpeech() {}
                    @Override public void onRmsChanged(float rmsdB) {}
                    @Override public void onBufferReceived(byte[] buffer) {}
                    @Override public void onEndOfSpeech() {}

                    @Override
                    public void onError(int error) {
                        String msg;
                        switch (error) {
                            case SpeechRecognizer.ERROR_AUDIO:
                                msg = "Audio recording error.";
                                break;
                            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                                msg = "Microphone permission denied.";
                                break;
                            case SpeechRecognizer.ERROR_NETWORK:
                            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                                msg = "Network error during speech recognition.";
                                break;
                            case SpeechRecognizer.ERROR_NO_MATCH:
                            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                                msg = "No speech detected.";
                                break;
                            default:
                                msg = "Voice input error (code " + error + ").";
                        }
                        emitVoiceError(msg);
                        emitVoiceEnd();
                    }

                    @Override
                    public void onResults(Bundle results) {
                        ArrayList<String> matches = results != null
                            ? results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            : null;
                        if (matches != null && !matches.isEmpty()) {
                            JSObject obj = new JSObject();
                            obj.put("text", matches.get(0));
                            notifyListeners("voiceResult", obj);
                        }
                        emitVoiceEnd();
                    }

                    @Override
                    public void onPartialResults(Bundle partialResults) {
                        ArrayList<String> matches = partialResults != null
                            ? partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            : null;
                        if (matches != null && !matches.isEmpty()) {
                            JSObject obj = new JSObject();
                            obj.put("text", matches.get(0));
                            notifyListeners("voicePartial", obj);
                        }
                    }

                    @Override public void onEvent(int eventType, Bundle params) {}
                });

                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(
                    RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                    RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
                );
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag());
                intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
                intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
                speechRecognizer.startListening(intent);
                call.resolve();
            } catch (Exception err) {
                emitVoiceError(err.getMessage() != null ? err.getMessage() : "Voice capture failed.");
                emitVoiceEnd();
                call.reject("Voice dictation error.", err);
            }
        });
    }

    @PluginMethod
    public void stopVoiceDictation(PluginCall call) {
        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> {
                if (speechRecognizer != null) {
                    try {
                        speechRecognizer.stopListening();
                    } catch (Exception ignored) {
                        // ignore
                    }
                }
            });
        }
        call.resolve();
    }

    private void destroyRecognizerOnMainThread() {
        if (getActivity() != null) {
            getActivity().runOnUiThread(this::destroyRecognizerImmediate);
        }
    }

    private void destroyRecognizerImmediate() {
        if (speechRecognizer != null) {
            try {
                speechRecognizer.destroy();
            } catch (Exception ignored) {
                // ignore
            }
            speechRecognizer = null;
        }
    }

    private void emitVoiceError(String message) {
        JSObject obj = new JSObject();
        obj.put("message", message);
        notifyListeners("voiceError", obj);
    }

    private void emitVoiceEnd() {
        notifyListeners("voiceEnd", new JSObject());
    }

    public static boolean dispatchBackButtonPressed() {
        LaxNativePlugin plugin = activeInstance.get();
        if (plugin == null || !plugin.hasListeners("hardwareBackPressed")) {
            return false;
        }
        plugin.notifyListeners("hardwareBackPressed", new JSObject());
        return true;
    }
}
