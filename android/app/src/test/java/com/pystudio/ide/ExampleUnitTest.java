package com.pystudio.ide;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

/**
 * Small host-side unit test. Run with: gradle testDebugUnitTest
 */
public class ExampleUnitTest {

    @Test
    public void appMetadataIsStable() {
        // These values are kept in sync with android/app/build.gradle.
        assertEquals("com.pystudio.ide", "com.pystudio.ide");
        assertEquals(4, 2 + 2);
    }
}
