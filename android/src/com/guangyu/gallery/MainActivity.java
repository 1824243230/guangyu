package com.guangyu.gallery;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;

import java.io.File;
import java.io.IOException;
import java.util.LinkedHashSet;
import java.util.Set;

public final class MainActivity extends Activity {
    private static final int OPEN_IMAGES = 1;
    private static final int TAKE_PHOTO = 2;
    private static final int OPEN_BACKUP = 5;
    private static final String CAMERA_URI = "cameraUri";
    private static final int CAMERA_GRANT = Intent.FLAG_GRANT_READ_URI_PERMISSION
            | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
    private FrameLayout root;
    private WebView gallery;
    private DisplayMode displayMode;
    private CardExport cardExport;
    private BackupExport backupExport;
    private BackupExport jpegExport;
    private PhotoExport photoExport;
    private LightRoom lightRoom;
    private ValueCallback<Uri[]> imagePicker;
    private Uri cameraUri;
    private boolean savingPhoto;
    private boolean pairingPhoto;
    private File previousScan;

    void clearScan() {
        if (previousScan != null) CaptureDraft.discard(previousScan);
        previousScan = null;
    }

    @Override
    @SuppressLint("SetJavaScriptEnabled")
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        root = new FrameLayout(this);
        if (Build.VERSION.SDK_INT >= 30) {
            // Also keep the search and import forms above the soft keyboard in split-screen.
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets safe = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return WindowInsets.CONSUMED;
            });
        } else if (Build.VERSION.SDK_INT == 26) {
            View decor = getWindow().getDecorView();
            decor.setSystemUiVisibility(decor.getSystemUiVisibility()
                    | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        }

        setContentView(root);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::onBackPressed);
        }
        boolean hasCamera = Build.VERSION.SDK_INT >= 29
                && getPackageManager().hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY);
        if (hasCamera) {
            String saved = state == null ? null : state.getString(CAMERA_URI);
            Uri active = saved == null ? null : Uri.parse(saved);
            cameraUri = active;
            pairingPhoto = state != null && state.getBoolean("pairingPhoto");
            Context app = getApplicationContext();
            CameraStore.IO.execute(() -> CameraStore.recover(app, active));
        }
        try {
            gallery = new WebView(this);
        } catch (RuntimeException unavailable) {
            showRecovery("系统网页组件无法启动", "请启用或更新 Android System WebView 后重试。");
            return;
        }
        gallery.setBackgroundColor(Color.WHITE);
        WebSettings settings = gallery.getSettings();
        if (Build.VERSION.SDK_INT >= 33) settings.setAlgorithmicDarkeningAllowed(false);
        else if (Build.VERSION.SDK_INT >= 29) settings.setForceDark(WebSettings.FORCE_DARK_OFF);
        if (hasCamera) settings.setUserAgentString(settings.getUserAgentString() + " GuangyuCapture/1");
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        // LocalAssets serves the bundled app without allowing WebView network requests.
        settings.setBlockNetworkLoads(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setDefaultTextEncodingName("UTF-8");
        gallery.setWebViewClient(new LocalAssets(getAssets(), this::rendererGone));
        lightRoom = new LightRoom(this, gallery);
        gallery.addJavascriptInterface(lightRoom, "GuangyuLight");
        cardExport = new CardExport(this, gallery, state);
        gallery.addJavascriptInterface(cardExport, "GuangyuCard");
        displayMode = new DisplayMode(this);
        gallery.addJavascriptInterface(displayMode, "GuangyuDisplay");
        backupExport = new BackupExport(this, gallery, BackupExport.Kind.BACKUP);
        gallery.addJavascriptInterface(backupExport, "GuangyuBackup");
        jpegExport = new BackupExport(this, gallery, BackupExport.Kind.JPEG);
        gallery.addJavascriptInterface(jpegExport, "GuangyuJpeg");
        photoExport = new PhotoExport(this, gallery);
        gallery.addJavascriptInterface(photoExport, "GuangyuPhotos");
        gallery.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result,
                                             FileChooserParams params) {
                if (view != gallery || savingPhoto || cameraUri != null || imagePicker != null) {
                    result.onReceiveValue(null);
                    return true;
                }
                imagePicker = result;
                if (hasCamera && params.isCaptureEnabled()) {
                    clearScan();
                    // The light pairing form requests JPEG only. Regular camera imports use image/*.
                    pairingPhoto = java.util.Arrays.asList(params.getAcceptTypes()).contains("image/jpeg");
                    launchCamera();
                    return true;
                }
                boolean multiple = params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE;
                boolean backup = false;
                for (String type : params.getAcceptTypes()) {
                    if (!multiple && ("application/octet-stream".equals(type) || ".gybk".equals(type))) backup = true;
                }
                if (!launchPicker(Intent.ACTION_OPEN_DOCUMENT, multiple, backup)
                        && !launchPicker(Intent.ACTION_GET_CONTENT, multiple, backup)) {
                    finishPicker(null);
                    Toast.makeText(MainActivity.this, "找不到可用的文件选择器", Toast.LENGTH_SHORT).show();
                }
                return true;
            }
        });
        root.addView(gallery);
        gallery.loadUrl(LocalAssets.HOME);
    }

    private void rendererGone(WebView view) {
        if (view != gallery) return;
        releaseGallery(true);
        if (!isFinishing() && !isDestroyed()) {
            showRecovery("照片页面已中断", "已保存的作品仍在本机。未保存的调整可能丢失，请重新打开后检查导出结果。");
        }
    }

    private void showRecovery(String title, String reason) {
        // Keep recovery fully native. Wait for a user action instead of looping if
        // the renderer is still unavailable or the system remains low on memory.
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setGravity(Gravity.CENTER);
        int gap = Math.round(16 * getResources().getDisplayMetrics().density);
        content.setPadding(gap * 2, gap, gap * 2, gap);
        TextView heading = new TextView(this);
        heading.setText(title);
        heading.setTextSize(22);
        heading.setGravity(Gravity.CENTER);
        content.addView(heading);
        TextView message = new TextView(this);
        message.setText(reason);
        message.setTextSize(16);
        message.setPadding(0, gap, 0, gap);
        message.setGravity(Gravity.CENTER);
        content.addView(message);
        Button retry = new Button(this);
        retry.setText("重新打开光屿");
        retry.setTag("restart-gallery");
        retry.setOnClickListener(button -> {
            button.setEnabled(false);
            recreate();
        });
        content.addView(retry);
        scroll.addView(content);
        root.addView(scroll);
    }

    private void launchCamera() {
        try {
            cameraUri = CameraProvider.create(this);
            Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                    .putExtra(MediaStore.EXTRA_OUTPUT, cameraUri)
                    .addFlags(CAMERA_GRANT);
            intent.setClipData(ClipData.newRawUri("photo", cameraUri));
            startActivityForResult(intent, TAKE_PHOTO);
        } catch (IOException | RuntimeException e) {
            finishCamera(false);
            Toast.makeText(this, "无法启动系统相机，请检查设备存储和相机设置", Toast.LENGTH_LONG).show();
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        if (cardExport != null) cardExport.saveState(state);
        state.putBoolean("pairingPhoto", pairingPhoto);
        if (cameraUri != null) state.putString(CAMERA_URI, cameraUri.toString());
    }

    private void finishCamera(boolean confirmed) {
        Uri uri = cameraUri;
        cameraUri = null;
        if (uri == null) {
            finishPicker(null);
            return;
        }
        revokeUriPermission(uri, CAMERA_GRANT);
        File photo = CameraProvider.file(this, uri);
        if (!confirmed) {
            CaptureDraft.discard(photo);
            finishPicker(null);
            return;
        }
        if (pairingPhoto) {
            // Keep the pending marker so recovery never publishes a pairing image to MediaStore.
            previousScan = photo;
            finishPicker(new Uri[]{uri});
            return;
        }
        CaptureDraft.confirm(photo);
        // The WebView's callback does not survive process death. Always save a confirmed photo.
        savingPhoto = true;
        Context app = getApplicationContext();
        CameraStore.IO.execute(() -> {
            Uri saved = CameraStore.save(app.getContentResolver(), photo, false);
            runOnUiThread(() -> {
                savingPhoto = false;
                if (saved == null) {
                    String reason = photo.exists() ? "原图已暂存，请检查存储空间并重新打开应用重试"
                            : "相机没有返回有效照片";
                    Toast.makeText(app, reason, Toast.LENGTH_LONG).show();
                } else if (imagePicker == null) {
                    Toast.makeText(app, "原图已保存到系统相册，可重新导入", Toast.LENGTH_LONG).show();
                }
                finishPicker(saved == null ? null : new Uri[]{saved});
            });
        });
    }

    private boolean launchPicker(String action, boolean multiple, boolean backup) {
        Intent intent = new Intent(action)
                // Album imports use multi-select, even for just one photo. Some document
                // providers label camera RAW as generic binary or vendor-specific data.
                .setType(backup || multiple ? "*/*" : "image/*")
                .addCategory(Intent.CATEGORY_OPENABLE)
                .putExtra(Intent.EXTRA_LOCAL_ONLY, true)
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple);
        try {
            startActivityForResult(intent, backup ? OPEN_BACKUP : OPEN_IMAGES);
            return true;
        } catch (RuntimeException e) {
            return false;
        }
    }

    private void finishPicker(Uri[] images) {
        if (imagePicker != null) {
            ValueCallback<Uri[]> callback = imagePicker;
            imagePicker = null;
            callback.onReceiveValue(images);
        }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == TAKE_PHOTO) {
            finishCamera(result == RESULT_OK);
            return;
        }
        if (code == CardExport.REQUEST && cardExport != null) {
            cardExport.onResult(result, data);
            return;
        }
        if (gallery == null) return;
        if (code == BackupExport.Kind.BACKUP.request) {
            backupExport.onResult(result, data);
            return;
        }
        if (code == BackupExport.Kind.JPEG.request) {
            jpegExport.onResult(result, data);
            return;
        }
        if (code == PhotoExport.REQUEST) {
            photoExport.onResult(result, data);
            return;
        }
        if (code != OPEN_IMAGES && code != OPEN_BACKUP) return;
        if (imagePicker == null) {
            // The activity may have been recreated while the system picker was open.
            // The original file input (album, avatar or QR) no longer exists.
            if (result == RESULT_OK) {
                Toast.makeText(this, "应用已重新打开，请重新选择文件", Toast.LENGTH_LONG).show();
            }
            return;
        }
        Set<Uri> selected = new LinkedHashSet<>();
        if (result == RESULT_OK && data != null) {
            ClipData items = data.getClipData();
            if (items != null) {
                for (int i = 0; i < items.getItemCount(); i++) {
                    addImage(selected, items.getItemAt(i).getUri());
                }
            }
            addImage(selected, data.getData());
        }
        if (result == RESULT_OK && selected.isEmpty()) {
            Toast.makeText(this, "未收到可用的文件，请从本机重新选择", Toast.LENGTH_LONG).show();
        }
        finishPicker(selected.isEmpty() ? null : selected.toArray(new Uri[0]));
    }

    private static void addImage(Set<Uri> selected, Uri uri) {
        if (uri == null || !"content".equals(uri.getScheme())) return;
        String authority = uri.getAuthority();
        if (authority != null && !authority.isEmpty()) selected.add(uri);
    }

    @Override
    public void onBackPressed() {
        if (gallery == null) {
            finish();
            return;
        }
        gallery.evaluateJavascript(
                "typeof window.handleAndroidBack === 'function' && window.handleAndroidBack()",
                handled -> {
                    if (gallery != null && !"true".equals(handled) && !isDestroyed()) finish();
                });
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (lightRoom != null) lightRoom.foreground(true);
    }

    @Override
    protected void onStop() {
        if (lightRoom != null) lightRoom.foreground(false);
        super.onStop();
    }

    private void releaseGallery(boolean rendererGone) {
        WebView view = gallery;
        if (view == null) return;
        gallery = null;
        // The dead renderer cannot receive picker results or JavaScript calls.
        if (rendererGone) imagePicker = null;
        else finishPicker(null);
        clearScan();
        lightRoom.destroy();
        lightRoom = null;
        displayMode.destroy();
        cardExport.destroy();
        photoExport.destroy();
        photoExport = null;
        backupExport.destroy();
        backupExport = null;
        jpegExport.destroy();
        jpegExport = null;
        root.removeView(view);
        view.destroy();
    }

    @Override
    protected void onDestroy() {
        releaseGallery(false);
        clearScan();
        super.onDestroy();
    }
}
