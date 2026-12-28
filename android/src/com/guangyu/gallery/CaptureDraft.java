package com.guangyu.gallery;

import java.io.File;
import java.io.IOException;
import java.util.UUID;

/** The camera can only see the JPEG. Its sibling stays private to the app. */
final class CaptureDraft {
    private static File pending(File photo) {
        return new File(photo.getParentFile(), photo.getName() + ".pending");
    }

    static File create(File directory) throws IOException {
        if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException();
        File photo = new File(directory, UUID.randomUUID() + ".jpg");
        // Reserve the marker before opening the camera, while storage is available.
        File marker = pending(photo);
        if (!marker.createNewFile()) throw new IOException();
        try {
            if (!photo.createNewFile()) throw new IOException();
            return photo;
        } catch (IOException error) {
            marker.delete();
            throw error;
        }
    }

    static void confirm(File photo) {
        // Removing an entry needs no free space for a new filename or file data.
        pending(photo).delete();
    }

    static void discard(File photo) {
        if (photo.delete() || !photo.exists()) pending(photo).delete();
    }

    static boolean shouldRecover(File file, String activeName) {
        String name = file.getName();
        if (name.equals(activeName)) return false;
        if (name.endsWith(".pending")) {
            File image = new File(file.getParent(), name.substring(0, name.length() - 8));
            if (!image.exists() && expired(file)) file.delete();
            return false;
        }
        if (!name.endsWith(".jpg") || !file.isFile()) return false;
        if (!pending(file).exists()) return true;
        if (expired(file)) discard(file);
        return false;
    }

    private static boolean expired(File file) {
        return System.currentTimeMillis() - file.lastModified() > 86400000L;
    }
}
