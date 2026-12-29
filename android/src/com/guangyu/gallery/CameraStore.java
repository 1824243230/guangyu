package com.guangyu.gallery;

import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.MediaStore.Images.Media;
import android.webkit.MimeTypeMap;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** A camera app cannot directly open another app's IS_PENDING MediaStore row. */
final class CameraStore {
    static final ExecutorService IO = Executors.newSingleThreadExecutor();

    static void recover(Context context, Uri active) {
        File[] files = CameraProvider.directory(context).listFiles();
        if (files == null) return;
        String activeName = active == null ? null : active.getLastPathSegment();
        for (File file : files) {
            if (CaptureDraft.shouldRecover(file, activeName)) {
                save(context.getContentResolver(), file, true);
            }
        }
    }

    static Uri save(ContentResolver resolver, File photo, boolean recovering) {
        try {
            BitmapFactory.Options info = new BitmapFactory.Options();
            info.inJustDecodeBounds = true;
            try (InputStream input = Files.newInputStream(photo.toPath())) {
                BitmapFactory.decodeStream(input, null, info);
            }
            if (info.outWidth <= 0 || info.outHeight <= 0 || info.outMimeType == null) {
                photo.delete();
                return null;
            }
            String ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(info.outMimeType);
            String id = photo.getName().replace(".jpg", "");
            String name = "GY_" + id + "." + (ext == null ? "jpg" : ext);
            Uri saved = publish(resolver, name, info.outMimeType, recovering, out -> Files.copy(photo.toPath(), out));
            // Preserve a confirmed original on low storage or other transient errors.
            if (saved != null) photo.delete();
            return saved;
        } catch (IOException | RuntimeException e) {
            return null;
        }
    }

    interface WriteImage {
        void write(OutputStream out) throws IOException;
    }

    // Only camera recovery may reopen a row. Every user export gets a new row,
    // so matching a previous filename cannot truncate a photo in the gallery.
    static Uri publish(ContentResolver resolver, String name, String mime, boolean recovering, WriteImage image) {
        Uri row = null;
        boolean published = false;
        try {
            Uri collection = Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
            if (recovering) {
                // Match only the UUID of our own interrupted operation, even after publication.
                try (Cursor found = resolver.query(MediaStore.setIncludePending(collection),
                        new String[]{Media._ID, Media.IS_PENDING}, Media.DISPLAY_NAME + "=?",
                        new String[]{name}, null)) {
                    if (found != null && found.moveToFirst()) {
                        row = ContentUris.withAppendedId(collection, found.getLong(0));
                        published = found.getInt(1) == 0;
                        if (published) return row;
                    }
                }
            }
            ContentValues fields = new ContentValues();
            if (row == null) {
                fields.put(Media.DISPLAY_NAME, name);
                fields.put(Media.MIME_TYPE, mime);
                fields.put(Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Guangyu");
                fields.put(Media.IS_PENDING, 1);
                row = resolver.insert(collection, fields);
                if (row == null) return null;
            }
            try (OutputStream out = resolver.openOutputStream(row, "wt")) {
                if (out == null) return null;
                image.write(out);
            }
            fields.clear();
            fields.put(Media.IS_PENDING, 0);
            published = resolver.update(row, fields, null, null) == 1;
            return published ? row : null;
        } catch (IOException | RuntimeException e) {
            return null;
        } finally {
            if (row != null && !published) {
                try {
                    resolver.delete(row, Media.IS_PENDING + "=1", null);
                } catch (RuntimeException ignored) {
                    // Android expires abandoned pending rows even if storage has been unmounted.
                }
            }
        }
    }
}
