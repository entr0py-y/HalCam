package com.halcam.app;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.res.AssetFileDescriptor;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.media.MediaCodec;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import android.net.Uri;
import android.os.Build;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.SizeF;
import android.view.WindowManager;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.util.ArrayList;

/** The few things a web page can't do. Called from src/native.ts. */
@CapacitorPlugin(name = "Hal")
public class HalPlugin extends Plugin {

    /** Back lenses as { id, mm }, where mm is the 35mm-equivalent focal length. */
    @PluginMethod
    public void lenses(PluginCall call) {
        try {
            CameraManager cameras = (CameraManager) getContext().getSystemService(Context.CAMERA_SERVICE);
            JSArray list = new JSArray();
            for (String id : cameras.getCameraIdList()) {
                CameraCharacteristics c = cameras.getCameraCharacteristics(id);
                Integer facing = c.get(CameraCharacteristics.LENS_FACING);
                float[] focal = c.get(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS);
                SizeF size = c.get(CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE);
                if (facing == null || facing != CameraCharacteristics.LENS_FACING_BACK || focal == null || focal.length == 0 || size == null) continue;
                JSObject lens = new JSObject();
                lens.put("id", id);
                lens.put("mm", Math.round(focal[0] * 43.27 / Math.hypot(size.getWidth(), size.getHeight())));
                list.put(lens);
            }
            JSObject result = new JSObject();
            result.put("lenses", list);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Could not list the lenses", e);
        }
    }

    private OnBackPressedCallback back;

    @PluginMethod
    public void catchBack(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            if (back != null) back.remove();
            back = null;
            if (on) {
                // Added last, so it is asked before Capacitor's own back handling.
                back = new OnBackPressedCallback(true) {
                    @Override
                    public void handleOnBackPressed() {
                        notifyListeners("back", new JSObject());
                    }
                };
                getActivity().getOnBackPressedDispatcher().addCallback(back);
            }
            call.resolve();
        });
    }

    void shutter() {
        notifyListeners("shutter", new JSObject());
    }

    /** Saves a JPEG to Pictures/HalCam, or writes over the one at `uri` if it still exists. */
    @PluginMethod
    public void save(PluginCall call) {
        String data = call.getString("data"), name = call.getString("name"), old = call.getString("uri");
        if (data == null || name == null) { call.reject("data and name are required"); return; }
        byte[] bytes = Base64.decode(data, Base64.DEFAULT);
        if (old != null) {
            try (OutputStream out = files().openOutputStream(Uri.parse(old), "wt")) {
                if (out == null) throw new IOException("missing");
                out.write(bytes);
                resolveUri(call, Uri.parse(old));
                return;
            } catch (Exception gone) {
                // Deleted from the gallery, so save it as a new photo.
            }
        }
        try {
            resolveUri(call, publish(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), name, "image/jpeg", uri -> {
                try (OutputStream out = files().openOutputStream(uri)) { out.write(bytes); }
            }));
        } catch (Exception e) {
            call.reject("Could not save the photo", e);
        }
    }

    private ActivityResultLauncher<IntentSenderRequest> asker;
    private PluginCall asking;
    private JSArray asked;

    @Override
    public void load() {
        asker = bridge.registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), answer -> {
            if (asking != null) removed(asking, answer.getResultCode() == Activity.RESULT_OK ? new JSArray() : asked, false);
            asking = null;
        });
    }

    /** Deletes pictures and videos from the phone. Ones that no longer count as HalCam's, such as after a reinstall, Android asks about first. */
    @PluginMethod
    public void remove(PluginCall call) {
        ArrayList<Uri> others = new ArrayList<>();
        JSArray names = new JSArray();
        try {
            JSArray things = call.getArray("things");
            for (int i = 0; i < things.length(); i++) {
                Uri uri = Uri.parse(things.getJSONObject(i).getString("uri"));
                try {
                    files().delete(uri, null, null);
                } catch (SecurityException notOurs) {
                    others.add(uri);
                    names.put(uri.toString());
                }
            }
            if (others.isEmpty()) { removed(call, new JSArray(), false); return; }
            if (Build.VERSION.SDK_INT < 30) { removed(call, new JSArray(), true); return; }
            asking = call;
            asked = names;
            asker.launch(new IntentSenderRequest.Builder(MediaStore.createDeleteRequest(files(), others).getIntentSender()).build());
        } catch (Exception e) {
            asking = null;
            call.reject("Could not delete it from the gallery", e);
        }
    }

    private void removed(PluginCall call, JSArray kept, boolean locked) {
        JSObject result = new JSObject();
        result.put("kept", kept);
        result.put("locked", locked);
        call.resolve(result);
    }

    @PluginMethod
    public void share(PluginCall call) {
        Uri uri = Uri.parse(call.getString("uri", ""));
        try (AssetFileDescriptor f = files().openAssetFileDescriptor(uri, "r")) {
            if (f == null) throw new IOException("missing");
            Intent send = new Intent(Intent.ACTION_SEND).setType(call.getString("type", "image/jpeg")).putExtra(Intent.EXTRA_STREAM, uri);
            send.setClipData(ClipData.newRawUri("", uri));
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(Intent.createChooser(send, null));
            call.resolve();
        } catch (Exception e) {
            call.reject("Not in the gallery any more", e);
        }
    }

    private MediaMuxer muxer;
    private int pictureTrack, soundTrack;

    private File clip() {
        return new File(getContext().getCacheDir(), "clip.mp4");
    }

    private static ByteBuffer bytes(PluginCall call, String key) {
        return ByteBuffer.wrap(Base64.decode(call.getString(key, ""), Base64.DEFAULT));
    }

    /** Starts an MP4 from the encoder settings the web side already has. */
    @PluginMethod
    public void videoOpen(PluginCall call) {
        try {
            closeMuxer();
            muxer = new MediaMuxer(clip().getPath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            muxer.setOrientationHint(call.getInt("turn", 0));
            MediaFormat picture = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, call.getInt("width", 0), call.getInt("height", 0));
            picture.setByteBuffer("csd-0", bytes(call, "sps"));
            picture.setByteBuffer("csd-1", bytes(call, "pps"));
            pictureTrack = muxer.addTrack(picture);
            soundTrack = -1;
            if (call.getString("aac") != null) {
                MediaFormat sound = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, call.getInt("rate", 48000), call.getInt("channels", 1));
                sound.setByteBuffer("csd-0", bytes(call, "aac"));
                soundTrack = muxer.addTrack(sound);
            }
            muxer.start();
            call.resolve();
        } catch (Exception e) {
            closeMuxer();
            call.reject("Could not start the video file", e);
        }
    }

    @PluginMethod
    public void videoAppend(PluginCall call) {
        try {
            if (muxer == null) throw new IOException("No video is open");
            ByteBuffer data = bytes(call, "data");
            JSArray sizes = call.getArray("sizes"), times = call.getArray("times"), kinds = call.getArray("kinds");
            MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
            for (int i = 0, at = 0; i < sizes.length(); i++) {
                int size = sizes.getInt(i), kind = kinds.getInt(i);
                info.set(at, size, times.getLong(i), kind == 0 ? 0 : MediaCodec.BUFFER_FLAG_KEY_FRAME);
                int track = kind == 2 ? soundTrack : pictureTrack;
                if (track >= 0) muxer.writeSampleData(track, data, info);
                at += size;
                data.clear();
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not write the video", e);
        }
    }

    @PluginMethod
    public void videoFinish(PluginCall call) {
        try {
            if (muxer == null) throw new IOException("No video is open");
            muxer.stop();
            closeMuxer();
            resolveUri(call, publish(MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), call.getString("name"), "video/mp4", uri -> {
                try (InputStream in = new FileInputStream(clip()); OutputStream out = files().openOutputStream(uri)) { in.transferTo(out); }
            }));
        } catch (Exception e) {
            call.reject("Could not save the video", e);
        } finally {
            closeMuxer();
            clip().delete();
        }
    }

    @PluginMethod
    public void videoCancel(PluginCall call) {
        closeMuxer();
        clip().delete();
        call.resolve();
    }

    private void closeMuxer() {
        if (muxer != null) try { muxer.release(); } catch (IllegalStateException e) { /* it never got a sample */ }
        muxer = null;
    }

    private interface Writer { void write(Uri uri) throws Exception; }

    /** Adds a file to the gallery. It stays hidden until fully written, and is removed if writing fails. */
    private Uri publish(Uri collection, String name, String type, Writer writer) throws Exception {
        ContentValues info = new ContentValues();
        info.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        info.put(MediaStore.MediaColumns.MIME_TYPE, type);
        info.put(MediaStore.MediaColumns.RELATIVE_PATH, "Pictures/HalCam");
        info.put(MediaStore.MediaColumns.DATE_TAKEN, System.currentTimeMillis());
        info.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri uri = files().insert(collection, info);
        if (uri == null) throw new IOException("The gallery refused the file");
        try {
            writer.write(uri);
            ContentValues done = new ContentValues();
            done.put(MediaStore.MediaColumns.IS_PENDING, 0);
            files().update(uri, done, null, null);
            return uri;
        } catch (Exception e) {
            files().delete(uri, null, null);
            throw e;
        }
    }

    private ContentResolver files() {
        return getContext().getContentResolver();
    }

    private void resolveUri(PluginCall call, Uri uri) {
        JSObject result = new JSObject();
        result.put("uri", uri.toString());
        call.resolve(result);
    }

    @PluginMethod
    public void openUrl(PluginCall call) {
        try {
            Intent view = new Intent(Intent.ACTION_VIEW, Uri.parse(call.getString("url", "")));
            view.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(view);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not open the link", e);
        }
    }

    @PluginMethod
    public void shareText(PluginCall call) {
        try {
            Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, call.getString("text", ""));
            getActivity().startActivity(Intent.createChooser(send, null));
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not share", e);
        }
    }

    /** The text that was last copied, or nothing. */
    @PluginMethod
    public void paste(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            ClipData copied = getContext().getSystemService(ClipboardManager.class).getPrimaryClip();
            CharSequence text = copied == null || copied.getItemCount() == 0 ? "" : copied.getItemAt(0).coerceToText(getContext());
            JSObject result = new JSObject();
            result.put("text", text == null ? "" : text.toString());
            call.resolve(result);
        });
    }

    /** Runs the vibration motor. The patterns live in src/haptics.ts. */
    @PluginMethod
    public void buzz(PluginCall call) {
        try {
            JSArray times = call.getArray("times"), force = call.getArray("force");
            long[] t = new long[times.length()];
            int[] f = new int[t.length];
            for (int i = 0; i < t.length; i++) { t[i] = times.getLong(i); f[i] = force.getInt(i); }
            Vibrator motor = getContext().getSystemService(Vibrator.class);
            VibrationEffect effect = VibrationEffect.createWaveform(t, f, -1);
            // Marked as media, so it still works when the phone's own touch vibration is turned off or down.
            if (Build.VERSION.SDK_INT >= 33) motor.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_MEDIA));
            else motor.vibrate(effect);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not vibrate", e);
        }
    }

    /** Full brightness while the white screen acts as the selfie flash. */
    @PluginMethod
    public void screenLight(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            WindowManager.LayoutParams p = getActivity().getWindow().getAttributes();
            p.screenBrightness = on ? 1f : WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
            getActivity().getWindow().setAttributes(p);
            call.resolve();
        });
    }
}
