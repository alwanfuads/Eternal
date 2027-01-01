package io.github.alwanfuads.eternalrealms;

import java.io.File;

/** drives Patch from tests/patch.test.ts: `PatchRun <folder> <address>` prints what happened */
final class PatchRun {
    public static void main(String[] a) throws Exception {
        Patch p = new Patch(new File(a[0]), a[1]); long[] last = {0, 0};
        try { Patch.Release r = p.newest(); System.out.println("need " + p.missing(r).size()); p.install(r, (d, t) -> { synchronized (last) { last[0] = Math.max(last[0], d); last[1] = t; } }); System.out.println("bytes " + last[0] + " " + last[1]); } catch (java.io.IOException e) { System.out.println("error " + e.getMessage()); }
        System.out.println("playable " + p.playable()); if (p.installed() != null) { System.out.println("version " + p.installed().version); try (var in = p.read("index.html")) { System.out.println("index " + new String(in.readAllBytes())); } System.out.println("stray " + (p.read("../release.txt") != null)); }
    }
}
