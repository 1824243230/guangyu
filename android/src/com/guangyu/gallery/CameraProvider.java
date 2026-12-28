package com.guangyu.gallery;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;

/** Only the camera receiving a one-shot URI grant can open this private output. */
public final class CameraProvider extends ContentProvider {
    private static final String AUTHORITY = "com.guangyu.gallery.camera";
    private static final String NAME = OpenableColumns.DISPLAY_NAME;
    private static final String SIZE = OpenableColumns.SIZE;

    static File directory(Context context) {
        return new File(context.getNoBackupFilesDir(), "camera");
    }

    static Uri create(Context context) throws IOException {
        File photo = CaptureDraft.create(directory(context));
        return Uri.parse("content://" + AUTHORITY + "/" + photo.getName());
    }

    static File file(Context context, Uri uri) {
        String path = uri.getEncodedPath();
        if (!AUTHORITY.equals(uri.getEncodedAuthority()) || path == null
                || !path.matches("/[0-9a-f-]{36}\\.jpg")) {
            throw new IllegalArgumentException("Unknown camera output");
        }
        return new File(directory(context), path.substring(1));
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        // The caller cannot create files or reopen the output once it is consumed.
        return ParcelFileDescriptor.open(file(getContext(), uri),
                ParcelFileDescriptor.parseMode(mode) & ~ParcelFileDescriptor.MODE_CREATE);
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String filter, String[] args, String order) {
        File photo = file(getContext(), uri);
        if (projection == null) projection = new String[]{NAME, SIZE};
        MatrixCursor cursor = new MatrixCursor(projection, 1);
        if (photo.isFile()) {
            MatrixCursor.RowBuilder row = cursor.newRow();
            for (String key : projection) {
                if (NAME.equals(key)) row.add(photo.getName());
                else if (SIZE.equals(key)) row.add(photo.length());
                else row.add(null);
            }
        }
        return cursor;
    }

    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri uri) { return "image/jpeg"; }
    @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues values, String where, String[] args) { return 0; }
    @Override public int delete(Uri uri, String where, String[] args) { return 0; }
}
