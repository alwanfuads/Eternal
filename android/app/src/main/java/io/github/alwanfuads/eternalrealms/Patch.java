package io.github.alwanfuads.eternalrealms;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicLong;
import java.util.zip.GZIPInputStream;

/**
 * Keeps the game on the device equal to the newest release, fetching only what differs. Plain Java, so that it can be tested without a phone.
 * Files are stored under the SHA-256 of their content; the list of a release replaces the old one only when every file is there, so an
 * interrupted update neither breaks the installed game nor starts again from zero.
 */
final class Patch {
    /** one file of a release: hash and size of the content, size of the download */
    record Entry(String hash, long size, long packed) { }

    /** the list of a release: `eternal 1`, `version …`, `shell …`, then `file <hash> <size> <packed> <path>` */
    static final class Release {
        final String text, version; final int shell; final Map<String, Entry> files = new LinkedHashMap<>();

        Release(String text) throws IOException {
            this.text = text; String v = "?"; int s = 1; String[] lines = text.split("\n");
            if (!lines[0].trim().equals("eternal 1")) throw new IOException("Unknown release list");
            try {
                for (String line : lines) {
                    String[] w = line.trim().split(" ", 5);
                    if (w[0].equals("version") && w[1].matches("[\\w.-]{1,24}")) v = w[1];
                    else if (w[0].equals("shell")) s = Integer.parseInt(w[1]);
                    else if (w[0].equals("file")) {
                        if (!w[1].matches("[0-9a-f]{64}") || w[4].isEmpty()) throw new IOException("Damaged release list");
                        files.put(w[4], new Entry(w[1], Long.parseLong(w[2]), Long.parseLong(w[3])));
                    }
                }
            } catch (RuntimeException e) { throw new IOException("Damaged release list", e); }
            if (!files.containsKey("index.html")) throw new IOException("Incomplete release list");
            version = v; shell = s;
        }

        boolean same(Release o) { return o != null && files.equals(o.files); }
    }

    interface Progress { void at(long done, long total); }

    private static final int LIST_LIMIT = 1 << 20;
    private final File store, list; private final String base; private volatile Release installed;

    Patch(File root, String base) {
        this.base = base; store = new File(root, "store"); list = new File(root, "release.txt"); store.mkdirs();
        try (InputStream in = new FileInputStream(list)) { installed = new Release(read(in)); } catch (IOException ignored) { /* nothing installed yet */ }
    }

    Release installed() { return installed; }

    /** every file of the installed release is there */
    boolean playable() { return installed != null && missing(installed).isEmpty(); }

    Release newest() throws IOException {
        HttpURLConnection c = open("release.txt"); try (InputStream in = c.getInputStream()) { return new Release(read(in)); } finally { c.disconnect(); }
    }

    Collection<Entry> missing(Release r) {
        Map<String, Entry> out = new LinkedHashMap<>(); for (Entry e : r.files.values()) if (file(e).length() != e.size) out.put(e.hash, e); return out.values();
    }

    static long bytes(Collection<Entry> files) { long n = 0; for (Entry e : files) n += e.packed; return n; }

    /** room the files take once unpacked */
    static long room(Collection<Entry> files) { long n = 0; for (Entry e : files) n += e.size; return n; }

    void install(Release r, Progress progress) throws IOException {
        Collection<Entry> need = missing(r); long total = bytes(need); AtomicLong done = new AtomicLong(); progress.at(0, total);
        ExecutorService pool = Executors.newFixedThreadPool(4); List<Future<?>> jobs = new ArrayList<>();
        try {
            for (Entry e : need) jobs.add(pool.submit(() -> { fetch(e, done, () -> progress.at(done.get(), total)); return null; }));
            for (Future<?> j : jobs) j.get();
        } catch (ExecutionException e) { throw e.getCause() instanceof IOException io ? io : new IOException(e.getCause());
        } catch (InterruptedException e) { Thread.currentThread().interrupt(); throw new IOException("Interrupted", e);
        } finally { pool.shutdownNow(); }
        File next = new File(list.getPath() + ".new"); try (OutputStream out = new FileOutputStream(next)) { out.write(r.text.getBytes(StandardCharsets.UTF_8)); }
        Files.move(next.toPath(), list.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE); installed = r; sweep(r);
    }

    /** the content of a path of the installed release, or null */
    InputStream read(String path) throws IOException {
        Release r = installed; Entry e = r == null ? null : r.files.get(path); return e == null ? null : new BufferedInputStream(new FileInputStream(file(e)), 1 << 16);
    }

    private File file(Entry e) { return new File(store, e.hash); }

    private void fetch(Entry e, AtomicLong done, Runnable tick) throws IOException {
        IOException last = null;
        for (int attempt = 0; attempt < 3; attempt++) {
            long[] got = {0}; File part = new File(store, e.hash + ".part");
            try { pull(e, part, got, done, tick); Files.move(part.toPath(), file(e).toPath(), StandardCopyOption.REPLACE_EXISTING); return;
            } catch (IOException x) {
                last = x; done.addAndGet(-got[0]); part.delete(); if (Thread.currentThread().isInterrupted()) break;
                try { Thread.sleep(600L << attempt); } catch (InterruptedException i) { Thread.currentThread().interrupt(); break; }
            }
        }
        throw last;
    }

    private void pull(Entry e, File part, long[] got, AtomicLong done, Runnable tick) throws IOException {
        MessageDigest sha; try { sha = MessageDigest.getInstance("SHA-256"); } catch (NoSuchAlgorithmException x) { throw new IOException(x); }
        HttpURLConnection c = open("files/" + e.hash);
        try (InputStream raw = c.getInputStream(); InputStream counted = new Counted(raw, got, done, tick); InputStream in = new GZIPInputStream(counted, 1 << 15); OutputStream out = new FileOutputStream(part)) {
            byte[] b = new byte[1 << 16]; long size = 0;
            for (int n; (n = in.read(b)) > 0; ) { size += n; if (size > e.size) throw new IOException("File too long"); sha.update(b, 0, n); out.write(b, 0, n); if (Thread.currentThread().isInterrupted()) throw new IOException("Stopped"); }
            if (size != e.size || !hex(sha.digest()).equals(e.hash)) throw new IOException("Damaged download");
        } finally { c.disconnect(); }
    }

    private HttpURLConnection open(String path) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(base + path).openConnection(); c.setConnectTimeout(8000); c.setReadTimeout(15000); c.setUseCaches(false); c.setRequestProperty("Accept-Encoding", "identity");
        int code = c.getResponseCode(); if (code != 200) { c.disconnect(); throw new IOException("Server answered " + code); } return c;
    }

    private void sweep(Release r) {
        Set<String> keep = new HashSet<>(); for (Entry e : r.files.values()) keep.add(e.hash); File[] all = store.listFiles(); if (all != null) for (File f : all) if (!keep.contains(f.getName())) f.delete();
    }

    private static String read(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream(); byte[] b = new byte[8192]; for (int n; (n = in.read(b)) > 0; ) { out.write(b, 0, n); if (out.size() > LIST_LIMIT) throw new IOException("Release list too long"); } return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }

    private static String hex(byte[] d) { StringBuilder s = new StringBuilder(); for (byte x : d) s.append(Character.forDigit((x >> 4) & 15, 16)).append(Character.forDigit(x & 15, 16)); return s.toString(); }

    /** counts what arrives from the network */
    private static final class Counted extends InputStream {
        private final InputStream in; private final long[] got; private final AtomicLong done; private final Runnable tick;
        Counted(InputStream in, long[] got, AtomicLong done, Runnable tick) { this.in = in; this.got = got; this.done = done; this.tick = tick; }
        private int add(int n) { if (n > 0) { got[0] += n; done.addAndGet(n); tick.run(); } return n; }
        @Override public int read() throws IOException { int b = in.read(); if (b >= 0) add(1); return b; }
        @Override public int read(byte[] b, int o, int l) throws IOException { return add(in.read(b, o, l)); }
    }
}
