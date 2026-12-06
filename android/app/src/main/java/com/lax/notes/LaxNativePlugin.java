package com.lax.notes;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileOutputStream;
import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.List;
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
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private SpeechRecognizer speechRecognizer;
    private Runnable readinessWatchdog;
    private boolean voiceSessionActive = false;
    private boolean recognizerReady = false;
    private boolean voiceFallbackLaunched = false;
    private PluginCall pendingVoiceCall;

    private TextToSpeech textToSpeech;
    private boolean ttsReady = false;
    private final List<String> ttsQueue = new ArrayList<>();
    private int ttsIndex = 0;
    private float ttsPendingRate = 1.0f;
    private int ttsSessionToken = 0;

    @Override
    public void load() {
        activeInstance = new WeakReference<>(this);
    }

    @Override
    protected void handleOnDestroy() {
        cancelWatchdog();
        destroyRecognizerOnMainThread();
        shutdownTts();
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
        } catch (Throwable err) {
            call.reject("Failed to export file: " + err.getMessage());
        }
    }

    @PluginMethod
    public void minimizeApp(PluginCall call) {
        AppCompatActivity activity = getActivity();
        if (activity != null && !activity.isFinishing()) {
            activity.runOnUiThread(() -> activity.moveTaskToBack(true));
        }
        call.resolve();
    }

    @PluginMethod
    public void startVoiceDictation(PluginCall call) {
        AppCompatActivity activity = getActivity();
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) {
            emitVoiceError("Voice input unavailable while app is closing.");
            emitVoiceEnd();
            if (call != null) call.reject("Activity unavailable.");
            return;
        }

        activity.runOnUiThread(() -> {
            try {
                boolean hasRecordAudio =
                    ContextCompat.checkSelfPermission(
                        activity,
                        Manifest.permission.RECORD_AUDIO
                    ) == PackageManager.PERMISSION_GRANTED;

                if (!hasRecordAudio && getPermissionState("microphone") != PermissionState.GRANTED) {
                    pendingVoiceCall = call;
                    requestPermissionForAlias("microphone", call, "microphonePermsCallback");
                    return;
                }
                beginNativeDictation(call);
            } catch (Throwable err) {
                emitVoiceError(
                    err.getMessage() != null ? err.getMessage() : "Unable to start voice capture."
                );
                emitVoiceEnd();
                if (call != null) call.reject("Voice dictation failed.");
            }
        });
    }

    @PermissionCallback
    public void microphonePermsCallback(PluginCall call) {
        PluginCall activeCall = call != null ? call : pendingVoiceCall;
        pendingVoiceCall = null;
        AppCompatActivity activity = getActivity();
        boolean granted =
            getPermissionState("microphone") == PermissionState.GRANTED ||
            (activity != null &&
                ContextCompat.checkSelfPermission(
                    activity,
                    Manifest.permission.RECORD_AUDIO
                ) == PackageManager.PERMISSION_GRANTED);

        if (granted) {
            beginNativeDictation(activeCall);
            return;
        }
        emitVoiceError("Microphone permission denied.");
        emitVoiceEnd();
        if (activeCall != null) {
            activeCall.reject("Microphone permission denied.");
        }
    }

    private void beginNativeDictation(PluginCall call) {
        AppCompatActivity activity = getActivity();
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) {
            emitVoiceError("Activity unavailable for voice capture.");
            emitVoiceEnd();
            if (call != null) call.reject("Activity unavailable.");
            return;
        }

        activity.runOnUiThread(() -> {
            cancelWatchdog();
            destroyRecognizerImmediate();
            voiceSessionActive = true;
            recognizerReady = false;
            voiceFallbackLaunched = false;
            pendingVoiceCall = call;

            if (!SpeechRecognizer.isRecognitionAvailable(activity)) {
                launchSystemSpeechDialog(activity, call);
                return;
            }

            try {
                speechRecognizer = SpeechRecognizer.createSpeechRecognizer(activity);
                if (speechRecognizer == null) {
                    launchSystemSpeechDialog(activity, call);
                    return;
                }
                speechRecognizer.setRecognitionListener(new RecognitionListener() {
                    @Override
                    public void onReadyForSpeech(Bundle params) {
                        recognizerReady = true;
                        cancelWatchdog();
                    }

                    @Override public void onBeginningOfSpeech() {
                        recognizerReady = true;
                        cancelWatchdog();
                    }

                    @Override public void onRmsChanged(float rmsdB) {}
                    @Override public void onBufferReceived(byte[] buffer) {}
                    @Override public void onEndOfSpeech() {}

                    @Override
                    public void onError(int error) {
                        cancelWatchdog();
                        if (!voiceSessionActive || voiceFallbackLaunched) return;

                        boolean shouldFallbackToDialog =
                            error == SpeechRecognizer.ERROR_CLIENT ||
                            error == SpeechRecognizer.ERROR_AUDIO ||
                            error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ||
                            error == 10 || // ERROR_TOO_MANY_REQUESTS
                            error == 11 || // ERROR_SERVER_DISCONNECTED
                            error == 12 || // ERROR_LANGUAGE_NOT_SUPPORTED
                            error == 13 || // ERROR_LANGUAGE_UNAVAILABLE
                            error == 15;   // ERROR_CANNOT_CHECK_SUPPORT

                        if (!recognizerReady && shouldFallbackToDialog && canResolveSpeechIntent(activity)) {
                            launchSystemSpeechDialog(activity, pendingVoiceCall);
                            return;
                        }

                        voiceSessionActive = false;
                        destroyRecognizerImmediate();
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
                                msg = "Voice input unavailable (code " + error + ").";
                        }
                        emitVoiceError(msg);
                        emitVoiceEnd();
                    }

                    @Override
                    public void onResults(Bundle results) {
                        cancelWatchdog();
                        voiceSessionActive = false;
                        ArrayList<String> matches = results != null
                            ? results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            : null;
                        if (matches != null && !matches.isEmpty() && matches.get(0) != null) {
                            JSObject obj = new JSObject();
                            obj.put("text", matches.get(0));
                            notifyListeners("voiceResult", obj);
                        }
                        destroyRecognizerImmediate();
                        emitVoiceEnd();
                    }

                    @Override
                    public void onPartialResults(Bundle partialResults) {
                        if (!voiceSessionActive) return;
                        ArrayList<String> matches = partialResults != null
                            ? partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            : null;
                        if (matches != null && !matches.isEmpty() && matches.get(0) != null) {
                            JSObject obj = new JSObject();
                            obj.put("text", matches.get(0));
                            notifyListeners("voicePartial", obj);
                        }
                    }

                    @Override public void onEvent(int eventType, Bundle params) {}
                });

                Intent intent = buildSpeechIntent(activity);
                speechRecognizer.startListening(intent);
                if (call != null) {
                    call.resolve();
                }

                // Fallback to native Android speech prompt if headless recognizer stalls
                readinessWatchdog = () -> {
                    if (voiceSessionActive && !recognizerReady && !voiceFallbackLaunched) {
                        if (canResolveSpeechIntent(activity)) {
                            launchSystemSpeechDialog(activity, pendingVoiceCall);
                        } else {
                            voiceSessionActive = false;
                            destroyRecognizerImmediate();
                            emitVoiceError("Speech recognition service did not respond.");
                            emitVoiceEnd();
                        }
                    }
                };
                mainHandler.postDelayed(readinessWatchdog, 2400L);
            } catch (Throwable err) {
                launchSystemSpeechDialog(activity, call);
            }
        });
    }

    private Intent buildSpeechIntent(Activity activity) {
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(
            RecognizerIntent.EXTRA_LANGUAGE_MODEL,
            RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
        );
        intent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, activity.getPackageName());
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag());
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        return intent;
    }

    private boolean canResolveSpeechIntent(Activity activity) {
        try {
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            return intent.resolveActivity(activity.getPackageManager()) != null;
        } catch (Throwable ignored) {
            return false;
        }
    }

    private void launchSystemSpeechDialog(AppCompatActivity activity, PluginCall call) {
        if (voiceFallbackLaunched) return;
        voiceFallbackLaunched = true;
        cancelWatchdog();
        destroyRecognizerImmediate();

        if (!canResolveSpeechIntent(activity)) {
            voiceSessionActive = false;
            emitVoiceError("No speech recognition service is installed or enabled on this device.");
            emitVoiceEnd();
            if (call != null) {
                try {
                    call.reject("Speech recognition unavailable.");
                } catch (Throwable ignored) {}
            }
            return;
        }

        try {
            Intent speechIntent = buildSpeechIntent(activity);
            speechIntent.putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak your note...");
            if (call != null) {
                startActivityForResult(call, speechIntent, "speechIntentCallback");
            } else {
                voiceSessionActive = false;
                emitVoiceError("Unable to open voice prompt.");
                emitVoiceEnd();
            }
        } catch (Throwable err) {
            voiceSessionActive = false;
            emitVoiceError(
                err.getMessage() != null ? err.getMessage() : "Unable to launch voice input."
            );
            emitVoiceEnd();
        }
    }

    @ActivityCallback
    public void speechIntentCallback(PluginCall call, ActivityResult result) {
        voiceSessionActive = false;
        pendingVoiceCall = null;
        try {
            if (result != null && result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
                ArrayList<String> matches = result.getData().getStringArrayListExtra(
                    RecognizerIntent.EXTRA_RESULTS
                );
                if (matches != null && !matches.isEmpty() && matches.get(0) != null) {
                    JSObject obj = new JSObject();
                    obj.put("text", matches.get(0));
                    notifyListeners("voiceResult", obj);
                }
            } else if (result != null && result.getResultCode() != Activity.RESULT_CANCELED) {
                emitVoiceError("Voice capture did not return text.");
            }
        } catch (Throwable err) {
            emitVoiceError(
                err.getMessage() != null ? err.getMessage() : "Voice capture failed."
            );
        } finally {
            emitVoiceEnd();
            if (call != null) {
                try {
                    call.resolve();
                } catch (Throwable ignored) {}
            }
        }
    }

    @PluginMethod
    public void stopVoiceDictation(PluginCall call) {
        cancelWatchdog();
        voiceSessionActive = false;
        AppCompatActivity activity = getActivity();
        if (activity != null && !activity.isFinishing()) {
            activity.runOnUiThread(() -> {
                if (speechRecognizer != null) {
                    try {
                        speechRecognizer.stopListening();
                    } catch (Throwable ignored) {
                        // ignore
                    }
                }
            });
        }
        if (call != null) call.resolve();
    }

    @PluginMethod
    public void isTtsAvailable(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("available", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void speakText(PluginCall call) {
        String text = call.getString("text", "");
        Double rateVal = call.getDouble("rate", 1.0);
        if (text == null || text.trim().isEmpty()) {
            call.reject("Nothing to speak.");
            return;
        }
        AppCompatActivity activity = getActivity();
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) {
            call.reject("Activity unavailable for speech.");
            return;
        }

        final float rate = rateVal != null ? Math.max(0.5f, Math.min(2.0f, rateVal.floatValue())) : 1.0f;
        final List<String> chunks = splitTtsChunks(text.trim(), 3200);

        activity.runOnUiThread(() -> {
            ttsSessionToken += 1;
            final int activeToken = ttsSessionToken;
            ttsQueue.clear();
            ttsQueue.addAll(chunks);
            ttsIndex = 0;
            ttsPendingRate = rate;

            if (textToSpeech != null && ttsReady) {
                startQueuedTtsChunk(activeToken);
                call.resolve();
                return;
            }

            try {
                if (textToSpeech != null) {
                    try {
                        textToSpeech.shutdown();
                    } catch (Throwable ignored) {}
                    textToSpeech = null;
                    ttsReady = false;
                }
                textToSpeech = new TextToSpeech(activity.getApplicationContext(), (status) -> {
                    mainHandler.post(() -> {
                        if (activeToken != ttsSessionToken) return;
                        if (status != TextToSpeech.SUCCESS || textToSpeech == null) {
                            ttsReady = false;
                            emitTtsError("Android Text-to-Speech engine failed to initialize.");
                            return;
                        }
                        configureTtsEngine(textToSpeech);
                        ttsReady = true;
                        startQueuedTtsChunk(activeToken);
                    });
                });
                call.resolve();
            } catch (Throwable err) {
                emitTtsError(
                    err.getMessage() != null ? err.getMessage() : "Unable to start Android TTS."
                );
                call.reject("Unable to start TTS.");
            }
        });
    }

    @PluginMethod
    public void stopSpeaking(PluginCall call) {
        ttsSessionToken += 1;
        ttsQueue.clear();
        ttsIndex = 0;
        mainHandler.post(() -> {
            if (textToSpeech != null) {
                try {
                    textToSpeech.stop();
                } catch (Throwable ignored) {}
            }
        });
        if (call != null) call.resolve();
    }

    private void configureTtsEngine(TextToSpeech tts) {
        try {
            int langRes = tts.setLanguage(Locale.getDefault());
            if (
                langRes == TextToSpeech.LANG_MISSING_DATA ||
                langRes == TextToSpeech.LANG_NOT_SUPPORTED
            ) {
                tts.setLanguage(Locale.US);
            }
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override
                public void onStart(String utteranceId) {}

                @Override
                public void onDone(String utteranceId) {
                    mainHandler.post(() -> {
                        int expectedToken = parseTokenFromUtterance(utteranceId);
                        if (expectedToken != ttsSessionToken) return;
                        ttsIndex += 1;
                        if (ttsIndex < ttsQueue.size()) {
                            startQueuedTtsChunk(expectedToken);
                        } else {
                            notifyListeners("ttsEnd", new JSObject());
                        }
                    });
                }

                @Override
                public void onError(String utteranceId) {
                    mainHandler.post(() -> {
                        if (parseTokenFromUtterance(utteranceId) == ttsSessionToken) {
                            emitTtsError("Android speech playback interrupted.");
                        }
                    });
                }
            });
        } catch (Throwable ignored) {}
    }

    private void startQueuedTtsChunk(int token) {
        if (token != ttsSessionToken || textToSpeech == null || ttsIndex >= ttsQueue.size()) {
            if (token == ttsSessionToken) {
                notifyListeners("ttsEnd", new JSObject());
            }
            return;
        }
        try {
            textToSpeech.setSpeechRate(ttsPendingRate);
            String utteranceId = "lax-tts-" + token + "-" + ttsIndex;
            textToSpeech.speak(
                ttsQueue.get(ttsIndex),
                ttsIndex == 0 ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD,
                null,
                utteranceId
            );
        } catch (Throwable err) {
            emitTtsError(
                err.getMessage() != null ? err.getMessage() : "Speech synthesis failed."
            );
        }
    }

    private int parseTokenFromUtterance(String utteranceId) {
        if (utteranceId == null || !utteranceId.startsWith("lax-tts-")) return -1;
        try {
            String[] parts = utteranceId.split("-");
            return parts.length >= 3 ? Integer.parseInt(parts[2]) : -1;
        } catch (Throwable ignored) {
            return -1;
        }
    }

    private static List<String> splitTtsChunks(String text, int maxLen) {
        List<String> out = new ArrayList<>();
        String[] sentences = text.split("(?<=[.!?])\\s+");
        StringBuilder buf = new StringBuilder();
        for (String sentence : sentences) {
            if (sentence.isEmpty()) continue;
            if (sentence.length() > maxLen) {
                if (buf.length() > 0) {
                    out.add(buf.toString().trim());
                    buf.setLength(0);
                }
                int start = 0;
                while (start < sentence.length()) {
                    int end = Math.min(sentence.length(), start + maxLen);
                    out.add(sentence.substring(start, end));
                    start = end;
                }
                continue;
            }
            if (buf.length() + sentence.length() + 1 > maxLen && buf.length() > 0) {
                out.add(buf.toString().trim());
                buf.setLength(0);
            }
            if (buf.length() > 0) buf.append(' ');
            buf.append(sentence);
        }
        if (buf.length() > 0) {
            out.add(buf.toString().trim());
        }
        return out;
    }

    private void shutdownTts() {
        ttsSessionToken += 1;
        ttsQueue.clear();
        if (textToSpeech != null) {
            try {
                textToSpeech.stop();
                textToSpeech.shutdown();
            } catch (Throwable ignored) {}
            textToSpeech = null;
            ttsReady = false;
        }
    }

    private void cancelWatchdog() {
        if (readinessWatchdog != null) {
            mainHandler.removeCallbacks(readinessWatchdog);
            readinessWatchdog = null;
        }
    }

    private void destroyRecognizerOnMainThread() {
        AppCompatActivity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(this::destroyRecognizerImmediate);
        } else {
            destroyRecognizerImmediate();
        }
    }

    private void destroyRecognizerImmediate() {
        if (speechRecognizer != null) {
            try {
                speechRecognizer.destroy();
            } catch (Throwable ignored) {
                // ignore
            }
            speechRecognizer = null;
        }
    }

    private void emitVoiceError(String message) {
        try {
            JSObject obj = new JSObject();
            obj.put("message", message);
            notifyListeners("voiceError", obj);
        } catch (Throwable ignored) {}
    }

    private void emitVoiceEnd() {
        try {
            notifyListeners("voiceEnd", new JSObject());
        } catch (Throwable ignored) {}
    }

    private void emitTtsError(String message) {
        try {
            JSObject obj = new JSObject();
            obj.put("message", message);
            notifyListeners("ttsError", obj);
        } catch (Throwable ignored) {}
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
