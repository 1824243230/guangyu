package com.guangyu.gallery;

import java.io.File;
import java.nio.file.Files;
import java.util.Arrays;

public class CaptureDraftTest {
    public static void main(String[] args) throws Exception {
        File directory = Files.createTempDirectory("guangyu-capture").toFile();

        File cancelled = CaptureDraft.create(directory);
        assert !CaptureDraft.shouldRecover(cancelled, null);
        CaptureDraft.discard(cancelled);
        assert directory.list().length == 0;

        File abandoned = CaptureDraft.create(directory);
        assert abandoned.setLastModified(1000L);
        assert !CaptureDraft.shouldRecover(abandoned, abandoned.getName());
        assert abandoned.exists();
        assert !CaptureDraft.shouldRecover(abandoned, null);
        assert directory.list().length == 0;

        File confirmed = CaptureDraft.create(directory);
        byte[] original = new byte[]{1, 2, 3};
        Files.write(confirmed.toPath(), original);
        assert !CaptureDraft.shouldRecover(confirmed, null);
        CaptureDraft.confirm(confirmed);
        // If MediaStore cannot accept the photo, the private original remains recoverable.
        assert confirmed.setLastModified(1000L);
        assert !CaptureDraft.shouldRecover(confirmed, confirmed.getName());
        assert CaptureDraft.shouldRecover(confirmed, null);
        assert Arrays.equals(original, Files.readAllBytes(confirmed.toPath()));
        CaptureDraft.discard(confirmed);
        assert directory.list().length == 0;
        assert directory.delete();
        System.out.println("Capture draft cancellation, stale cleanup, recovery and byte preservation passed");
    }
}
