package com.getcapacitor.myapp;

import static org.junit.Assert.*;

import android.content.Context;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;

/**
 * Instrumented test, which will execute on an Android device.
 *
 * @see <a href="http://d.android.com/tools/testing">Testing documentation</a>
 */
@RunWith(AndroidJUnit4.class)
public class ExampleInstrumentedTest {

    @Test
    public void useAppContext() throws Exception {
        // Context of the app under test.
        Context appContext = InstrumentationRegistry.getInstrumentation().getTargetContext();

        assertEquals("com.lundaoke.cyberarena", appContext.getPackageName());
        for (String asset : new String[]{"index.html", "expedition.html", "arena-worker.js"}) {
            try (java.io.InputStream in = appContext.getAssets().open("public/" + asset)) {
                assertTrue(in.read() != -1);
            } catch (java.io.IOException ex) {
                fail("Missing packaged asset " + asset);
            }
        }
    }
}
