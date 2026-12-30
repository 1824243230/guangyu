package com.guangyu.smoke;

import android.app.Activity;
import android.app.Instrumentation;
import android.app.UiAutomation;
import android.accessibilityservice.AccessibilityService;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.provider.MediaStore.Images.Media;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.WebView;

import org.json.JSONArray;
import java.io.ByteArrayOutputStream;
import java.io.Closeable;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.net.InetAddress;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.FutureTask;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.function.Predicate;
import java.util.function.Supplier;
import javax.net.ssl.SSLContext;

/** Runs only in the disposable AVD. This class and manifest never enter the release APK. */
public final class GallerySmoke extends Instrumentation {
    private WebView web;
    private String step;
    private String saved;
    private boolean noWebView;
    private final StringBuilder report = new StringBuilder();

    @Override public void onCreate(Bundle args) {
        super.onCreate(args);
        saved = args == null ? null : args.getString("reopen");
        noWebView = args != null && "true".equals(args.getString("noWebView"));
        start();
    }

    private static WebView find(View root) {
        if (root instanceof WebView) return (WebView) root;
        if (root instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) root;
            for (int i = 0; i < group.getChildCount(); i++) {
                WebView result = find(group.getChildAt(i));
                if (result != null) return result;
            }
        }
        return null;
    }

    private String evaluate(String script) throws Exception {
        ArrayBlockingQueue<String> answer = new ArrayBlockingQueue<>(1);
        runOnMainSync(() -> web.evaluateJavascript(script, value -> answer.offer(String.valueOf(value))));
        String result = answer.poll(30,TimeUnit.SECONDS);
        if (result == null) throw new AssertionError("No response from the installed WebView");
        return result;
    }

    private void expect(String label, String script) throws Exception {
        expect(label, script, 18000);
    }

    private void expect(String label, String script, int timeout) throws Exception {
        step = label;
        long deadline = SystemClock.uptimeMillis()+timeout;
        do {
            if ("true".equals(evaluate("Boolean("+script+")"))) {
                report.append(label).append(" OK\n");
                return;
            }
            SystemClock.sleep(150);
        } while (SystemClock.uptimeMillis()<deadline);
        throw new AssertionError("Failed "+label+" "+evaluate("[innerWidth,innerHeight,document.readyState,document.hasFocus(),"+
                "document.querySelector('#form-error')?.textContent,document.querySelector('#pe-info')?.textContent,"+
                "document.querySelector('.dv-tip')?.textContent,window.dngError]"));
    }

    private void click(String selector) throws Exception {
        step = "click "+selector;
        if (!"true".equals(evaluate("(()=>{const b=document.querySelector('"+selector+"');"+
                "if(!b || b.disabled) return false; b.click();return true;})()"))) {
            throw new AssertionError(step);
        }
    }

    // Use real input events for actions that require a user gesture, such as clipboard access.
    private void tap(String selector) throws Exception {
        step = "tap "+selector;
        final String node = "document.querySelector('"+selector+"')";
        evaluate(node+".scrollIntoView({block:'center'})");
        SystemClock.sleep(300);
        JSONArray css = new JSONArray(evaluate("(()=>{const r="+node+".getBoundingClientRect();"+
                "return [(r.x+r.width/2)/innerWidth,(r.y+r.height/2)/innerHeight]})()"));
        int[] location = new int[4];
        runOnMainSync(()->{
            web.getLocationOnScreen(location);
            location[2]=web.getWidth();
            location[3]=web.getHeight();
        });
        float x = (float)(location[0]+location[2]*css.getDouble(0));
        float y = (float)(location[1]+location[3]*css.getDouble(1));
        long start = SystemClock.uptimeMillis();
        for (int action : new int[]{MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP}) {
            MotionEvent event = MotionEvent.obtain(start,SystemClock.uptimeMillis(),action,x,y,0);
            event.setSource(InputDevice.SOURCE_TOUCHSCREEN);
            sendPointerSync(event);
            event.recycle();
            SystemClock.sleep(65);
        }
    }

    private static final class WindowState {
        final float brightness;
        final boolean awake;
        WindowState(float brightness, boolean awake) {
            this.brightness=brightness;
            this.awake=awake;
        }
    }

    private WindowState windowState(Activity app) {
        ArrayBlockingQueue<WindowState> state=new ArrayBlockingQueue<>(1);
        runOnMainSync(()->{
            WindowManager.LayoutParams attrs=app.getWindow().getAttributes();
            state.add(new WindowState(attrs.screenBrightness,
                    (attrs.flags & WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)!=0));
        });
        return state.remove();
    }

    private void expectWindow(Activity app, String label, WindowState expected) {
        step=label;
        long deadline=SystemClock.uptimeMillis()+5000;
        WindowState current;
        do {
            current=windowState(app);
            if (Math.abs(current.brightness-expected.brightness)<.001f && current.awake==expected.awake) {
                report.append(label).append(" OK\n");
                return;
            }
            SystemClock.sleep(100);
        } while (SystemClock.uptimeMillis()<deadline);
        throw new AssertionError(label+" brightness="+current.brightness+" awake="+current.awake);
    }

    private void cancelPicker() throws Exception {
        click("[data-action=import]");
        expect("album editor","document.querySelector('#sheet[open] #files')");
        evaluate("document.querySelector('#albumTitle').value='漫展试拍';"+
                "for(const type of ['cancel','change'])document.querySelector('#files').addEventListener(type,"+
                "()=>{window.pickerResult=type},{once:true})");
        tap("#upload-preview");
        step="Android document picker";
        UiAutomation automation=getUiAutomation();
        long deadline=SystemClock.uptimeMillis()+12000;
        while (true) {
            android.view.accessibility.AccessibilityNodeInfo root=automation.getRootInActiveWindow();
            if (root!=null && root.getPackageName()!=null &&
                    root.getPackageName().toString().contains("documentsui")) break;
            if (SystemClock.uptimeMillis()>=deadline) throw new AssertionError(step);
            SystemClock.sleep(120);
        }
        automation.waitForIdle(300,5000);
        if (!automation.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK))
            throw new AssertionError("Could not cancel file selection");
        // Focus can still belong to our WebView while Android is opening DocumentsUI.
        // Wait for the actual file result before pressing Back in the gallery.
        expect("picker returned","window.pickerResult && document.hasFocus() && !document.hidden");
        automation.waitForIdle(300,5000);
        expect("draft after Android picker cancel","document.querySelector('#sheet[open] #albumTitle')?.value==='漫展试拍'");
        sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
        expect("dismiss draft normally","!document.querySelector('#sheet[open]') && document.querySelector('.hero')");
    }

    // Private pending rows stand in for three user-picked documents. Only this
    // test runner supplies the picker results. No hooks are added to the app.
    private Uri testDocument(ContentResolver resolver, String name, String type) {
        ContentValues fields = new ContentValues();
        fields.put(Media.DISPLAY_NAME, name);
        fields.put(Media.MIME_TYPE, type);
        fields.put(Media.IS_PENDING, 1);
        Uri row = resolver.insert(MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), fields);
        if (row == null) throw new AssertionError("Could not create test document");
        return row;
    }

    private void rawRoundTrip(Activity app) throws Exception {
        if (Build.VERSION.SDK_INT < 29) return;
        step = "DNG fixture";
        ContentResolver resolver = app.getContentResolver();
        String mime = "image/x-adobe-dng";
        Uri[] rows = new Uri[3];
        ActivityMonitor monitor = new ActivityMonitor() {
            @Override public ActivityResult onStartActivity(Intent intent) {
                if (Intent.ACTION_OPEN_DOCUMENT.equals(intent.getAction()) && "*/*".equals(intent.getType())
                        && intent.getBooleanExtra(Intent.EXTRA_ALLOW_MULTIPLE, false)) {
                    return new ActivityResult(Activity.RESULT_OK, new Intent().setData(rows[0]));
                }
                if (Intent.ACTION_CREATE_DOCUMENT.equals(intent.getAction())) {
                    String name = intent.getStringExtra(Intent.EXTRA_TITLE);
                    if (mime.equals(intent.getType()) && name != null && name.toLowerCase(java.util.Locale.ROOT).endsWith(".dng"))
                        return new ActivityResult(Activity.RESULT_OK, new Intent().setData(rows[1]));
                    if ("image/jpeg".equals(intent.getType()))
                        return new ActivityResult(Activity.RESULT_OK, new Intent().setData(rows[2]));
                }
                return null;
            }
        };
        try {
            rows[0] = testDocument(resolver,"Guangyu-input.DNG",mime);
            rows[1] = testDocument(resolver,"Guangyu-output.DNG",mime);
            rows[2] = testDocument(resolver,"Guangyu-output.jpg","image/jpeg");
            try (InputStream input = getContext().getAssets().open("test.dng");
                 OutputStream output = resolver.openOutputStream(rows[0],"wt")) {
                byte[] buf = new byte[65536];
                for (int n; (n=input.read(buf)) >= 0;) output.write(buf,0,n);
            }
            addMonitor(monitor);
            click("[data-action=import]");
            tap("#upload-preview");
            expect("Android RAW picker","document.querySelector('#upload-preview .raw-file')?.textContent==='DNG'");
            // Keep this test collection separate from the visible portfolio.
            evaluate("void (async()=>{const file=document.querySelector('#files').files[0];window.handleAndroidBack();"+
                    "window.dngAlbum=await library.save({title:'DNG',date:'2026-01-01',category:'test',tags:[]},[file]);"+
                    "photoExport.open(dngAlbum.photos)})().catch(error=>window.dngError=error.message)");
            expect("LibRaw DNG without embedded JPEG","window.dngAlbum?.photos[0].width===4100 && "+
                    "dngAlbum.photos[0].height===2160 && document.querySelector('[data-export=confirm]')");
            click("[data-export=confirm]");
            expect("DNG original document saved","document.querySelector('dialog.photo-export[data-saved=\"1\"] [data-export=done]')",45000);
            try (InputStream source = resolver.openInputStream(rows[0]);
                 DataInputStream copy = new DataInputStream(resolver.openInputStream(rows[1]))) {
                byte[] a = new byte[65536], b = new byte[65536];
                for (int n; (n=source.read(a)) >= 0;) {
                    copy.readFully(b,0,n);
                    if (!Arrays.equals(a,b)) throw new AssertionError("DNG bytes changed");
                }
                if (copy.read()!=-1) throw new AssertionError("DNG trailer changed");
            }
            report.append("DNG original bytes OK\n");
            click("[data-export=done]");
            evaluate("develop.open({photos:dngAlbum.photos,source:dngAlbum,date:dngAlbum.date})");
            expect("DNG editor","document.querySelector('.dv-shell [data-do=save]:enabled')");
            tap("[data-tool=recipe]");
            expect("Eight portrait styles plus four themes","document.querySelectorAll('[data-look]').length===12");
            tap("[data-look=\"9\"]");
            expect("DNG portrait preset","document.querySelector('[data-field=portraitAmount]')?.value==='100' && "+
                    "document.querySelector('.dv-shell [data-do=save]:enabled')");
            tap("[data-tool=color]");
            tap("[data-color=grade]");
            expect("Three grading wheels","document.querySelectorAll('[data-wheel]').length===3 && "+
                    "document.querySelector('[data-field=shadeSat]')?.value==='49'");
            tap("[data-scope=expand]");
            expect("Preview histogram","document.querySelector('.dv-scope-body canvas')?.clientWidth>0");
            tap("[data-scope=highlight]");
            expect("Clipping overlay","document.querySelector('.dv-clipping')?.width===document.querySelector('.dv-edited').width");
            tap("[data-zone=light]");
            expect("Highlight wheel","document.querySelector('[data-field=lightSat]')?.value==='36'");
            expect("DNG preview rendered","document.querySelector('.dv-shell [data-do=save]:enabled')");
            click("[data-do=save]");
            click("[data-do=file]");
            expect("DNG to JPEG export","document.querySelector('.dv-tip')?.textContent.includes('JPEG 已保存')",45000);
            BitmapFactory.Options info = new BitmapFactory.Options();
            info.inJustDecodeBounds = true;
            try (InputStream input = resolver.openInputStream(rows[2])) {
                BitmapFactory.decodeStream(input,null,info);
            }
            if (!"image/jpeg".equals(info.outMimeType) || info.outWidth!=4100 || info.outHeight!=2160)
                throw new AssertionError("DNG export dimensions "+info.outWidth+" x "+info.outHeight);
            report.append("Original-resolution DNG to 4100 x 2160 JPEG OK\n");
            click("[data-do=back]");
            evaluate("void library.remove(dngAlbum.id).then(()=>{delete window.dngAlbum})");
            expect("DNG test collection removed","!window.dngAlbum && document.querySelector('.hero')");
        } finally {
            removeMonitor(monitor);
            for (Uri row : rows) if (row!=null) resolver.delete(row,null,null);
        }
    }

    private void lightRoom(Activity app) throws Exception {
        expect("light bridge", "window.lightRoom && window.GuangyuLight && "+
                "Number.isInteger(JSON.parse(window.GuangyuLight.device()).battery)");
        WindowState before=windowState(app);
        click("[data-action=light]");
        expect("light editor","document.querySelector('.lt-shell[open] [data-l=start]')");
        click("[data-l=start]");
        expect("full-screen light", "document.querySelector('.lt-output:not([hidden]) canvas')?.width>1 && "+
                "document.querySelector('.lt-output canvas').height>1");
        expectWindow(app, "light brightness and wake flag", new WindowState(.4f, true));
        sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
        expect("back to light editor","document.querySelector('.lt-shell[open] .lt-editor:not([hidden])')");
        expectWindow(app, "restored window", before);
        sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
        expect("close light editor","!document.querySelector('.lt-shell') && document.querySelector('.hero')");
    }

    private static Method method(Class<?> type,String name,Class<?>... args) throws Exception {
        Method method=type.getDeclaredMethod(name,args);
        method.setAccessible(true);
        return method;
    }

    // A disposable AVD has no second physical network endpoint. Bind *only* to
    // loopback on a random port. Inject the resulting lamp session in the test
    // process, without relaxing the production LAN address policy or adding a
    // test entry point to the installed APK. Both peers run production TLS code.
    private void lightLoopback(Activity app) throws Exception {
        if (!"ranchu".equals(Build.HARDWARE) && !"goldfish".equals(Build.HARDWARE)) {
            report.append("Light loopback skipped on non-AVD hardware\n");
            return;
        }
        step="AndroidKeyStore light identity";
        ClassLoader loader=app.getClassLoader();
        Class<?> identity=loader.loadClass("com.guangyu.gallery.PeerIdentity");
        Class<?> type=loader.loadClass("com.guangyu.gallery.LightLink");
        String fingerprint=(String)method(identity,"fingerprint").invoke(null);
        SSLContext tls=(SSLContext)method(identity,"context").invoke(null);
        Field field=app.getClass().getDeclaredField("lightRoom");
        field.setAccessible(true);
        Object bridge=field.get(app);
        Field session=bridge.getClass().getDeclaredField("link");
        session.setAccessible(true);
        if (session.get(bridge)!=null) throw new AssertionError("Lamp did not release session");
        Object sample=method(bridge.getClass(),"sample").invoke(bridge);
        Constructor<?> create=type.getDeclaredConstructor(Supplier.class);
        create.setAccessible(true);
        Supplier<Object> readings=()->sample;
        InetAddress local=InetAddress.getByName("127.0.0.1");
        String pin="009317";
        try (Closeable lamp=(Closeable)create.newInstance(readings);
             Closeable phone=(Closeable)create.newInstance(readings)) {
            step="start local light listener";
            int port=(int)method(type,"listen",InetAddress.class,int.class,SSLContext.class,
                    String.class,Predicate.class).invoke(lamp,local,0,tls,pin,(Predicate<InetAddress>)local::equals);
            session.set(bridge,lamp);
            Method connect=method(type,"connect",InetAddress.class,int.class,
                    String.class,String.class,InetAddress.class);
            Method status=method(type,"status");
            FutureTask<Boolean> dial=new FutureTask<>(()->{
                connect.invoke(phone,local,port,fingerprint,pin,local);
                return true;
            });
            new Thread(dial,"LightLoopback").start();
            step="TLS handshake and PIN";
            long end=SystemClock.uptimeMillis()+12000;
            while (!"pending".equals(status.invoke(lamp))) {
                if (dial.isDone()) dial.get();
                if (SystemClock.uptimeMillis()>end) throw new AssertionError("Pairing timeout");
                SystemClock.sleep(60);
            }
            // Intercept only the negative request IDs dedicated to these probes.
            evaluate("window._probe={reply:lumenLink.reply};"+
                    "lumenLink.reply=(id,raw)=>{if(id<0)_probe[-id]=JSON.parse(raw);else _probe.reply(id,raw)};"+
                    "GuangyuLight.request(-1,'approve',JSON.stringify({allow:true}))");
            expect("Android TLS approval","window._probe[1]?.value===true");
            dial.get(10,TimeUnit.SECONDS);
            String data="{\"action\":\"update\",\"run\":1,\"payload\":{\"brightness\":37,\"label\":\"樱花\"}}";
            step="TLS light command";
            if (!(boolean)method(type,"send",String.class).invoke(phone,data))
                throw new AssertionError("Controller could not queue command");
            Method config=method(type,"config");
            awaitConfig(config,lamp,data);
            evaluate("GuangyuLight.request(-2,'state','{}')");
            expect("Android TLS to WebView", "_probe[2]?.value?.status==='connected' && "+
                    "JSON.parse(_probe[2].value.config).payload.brightness===37 && "+
                    "JSON.parse(_probe[2].value.config).payload.label==='樱花' && "+
                    "Number.isInteger(_probe[2].value.device.battery)");
            step="WebView to Android TLS";
            if (!"true".equals(evaluate("GuangyuLight.send(JSON.stringify({action:'off',run:1}))")))
                throw new AssertionError("Lamp could not queue response");
            awaitConfig(config,phone,"{\"action\":\"off\",\"run\":1}");
            report.append("WebView to Android TLS OK\n");
        } finally {
            evaluate("GuangyuLight.stop();if(window._probe){lumenLink.reply=_probe.reply;delete window._probe}");
        }
    }

    private void awaitConfig(Method config,Object endpoint,String data) throws Exception {
        long end=SystemClock.uptimeMillis()+6000;
        while (SystemClock.uptimeMillis()<end) {
            synchronized (endpoint) { if (data.equals(config.invoke(endpoint))) return; }
            SystemClock.sleep(50);
        }
        throw new AssertionError("Command not received");
    }

    private static byte[] bytes(InputStream source) throws IOException {
        if (source==null) throw new IOException("Cannot open photo");
        try (InputStream in=source; ByteArrayOutputStream out=new ByteArrayOutputStream()) {
            byte[] chunk=new byte[8192];
            int n;
            while ((n=in.read(chunk))!=-1) out.write(chunk,0,n);
            return out.toByteArray();
        }
    }

    // Compare only published, app-owned images in the destination album.
    private static Map<Uri,String> publishedPhotos(Activity app,String mime) {
        Uri collection=Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
        Map<Uri,String> rows=new HashMap<>();
        String where=Media.OWNER_PACKAGE_NAME+"=? AND "+Media.IS_PENDING+"=0 AND "+
                Media.MIME_TYPE+"=? AND "+Media.RELATIVE_PATH+" IN (?,?)";
        String[] args={app.getPackageName(),mime,"Pictures/Guangyu/","Pictures/Guangyu"};
        try (Cursor c=app.getContentResolver().query(collection,
                new String[]{Media._ID,Media.DISPLAY_NAME},where,args,null)) {
            if (c==null) throw new AssertionError("MediaStore query failed");
            while (c.moveToNext()) rows.put(ContentUris.withAppendedId(collection,c.getLong(0)),c.getString(1));
        }
        return rows;
    }

    private void exportOriginal(Activity app,byte[] original,boolean fromViewer) throws Exception {
        if (Build.VERSION.SDK_INT<29) return;
        expect("system album bridge","window.photoExport && window.GuangyuPhotos?.album()");
        String mime=fromViewer?"image/webp":"image/jpeg";
        String extension=fromViewer?".webp":".jpg";
        ContentResolver resolver=app.getContentResolver();
        Map<Uri,String> before=publishedPhotos(app,mime), created=new HashMap<>();
        try {
            for (int copy=1;copy<=2;copy++) {
                if (fromViewer) tap(".viewer-save");
                else click("[data-action=batch-save]");
                expect("save original prompt","document.querySelector('dialog.photo-export[open] [data-export=confirm]:enabled')");
                click("[data-export=confirm]");
                expect("saved original "+copy,"document.querySelector('dialog.photo-export[data-saved=\"1\"] [data-export=done]:enabled')");
                step="published "+mime+" copy "+copy;
                Map<Uri,String> rows=publishedPhotos(app,mime);
                if (!rows.entrySet().containsAll(before.entrySet()) || !rows.entrySet().containsAll(created.entrySet()))
                    throw new AssertionError("Export replaced a previous file");
                rows.keySet().removeAll(before.keySet());
                rows.keySet().removeAll(created.keySet());
                if (rows.size()!=1) throw new AssertionError("Expected one new "+mime+" in Pictures/Guangyu, found "+rows.size());
                Uri photo=rows.keySet().iterator().next();
                if (!Arrays.equals(original,bytes(resolver.openInputStream(photo))))
                    throw new AssertionError("Exported bytes differ from the original");
                String name=rows.get(photo);
                boolean duplicateName=created.containsValue(name) || before.containsValue(name);
                created.put(photo,name);
                if (duplicateName || !name.endsWith(extension)) throw new AssertionError("Unexpected filename "+name);
                click("[data-export=done]");
                String target=fromViewer?".viewer-shell[open]":"[data-action=batch-save]:enabled";
                expect("return after export","!document.querySelector('dialog.photo-export[open]') && document.querySelector('"+target+"')");
            }
            report.append("MediaStore ").append(mime).append(" original bytes and same-name copies OK\n");
        } finally {
            // Never delete a pre-existing image or an unverified row.
            for (Uri uri:created.keySet()) resolver.delete(uri,null,null);
        }
        if (!publishedPhotos(app,mime).equals(before)) throw new AssertionError("Test album cleanup failed");
        report.append("MediaStore test copy cleanup OK\n");
    }

    private void bubbleFilter() throws Exception {
        String ready = "document.querySelector('.dv-shell [data-do=save]:enabled')";
        // Count changed pixels in the preview itself, excluding the temporary placement marker.
        // A single tap at the centre must leave the rest of the photo untouched.
        String changes = "(()=>{const a=document.querySelector('.dv-original'),b=document.querySelector('.dv-edited');"+
                "const w=a.width,h=a.height;if(b.width!==w || b.height!==h)return -1;"+
                "const read=c=>c.getContext('2d').getImageData(0,0,w,h).data;"+
                "const src=read(a),dst=read(b),limit=Math.max(w,h)*.15;let count=0;"+
                "for(let i=0;i<src.length;i+=4){"+
                "if(src[i]===dst[i] && src[i+1]===dst[i+1] && src[i+2]===dst[i+2])continue;"+
                "if(Math.abs(i/4%w-w/2)>limit || Math.abs(Math.floor(i/4/w)-h/2)>limit)return -1;"+
                "count++}return count})()";
        tap("[data-tool=bubble]");
        expect("bubble bokeh controls","document.querySelector('[data-field=bubbleBright]') && "+
                "document.querySelector('[data-field=bubble]')?.value==='0'");
        tap(".dv-photo");
        expect("bubble bokeh placed",ready+" && document.querySelector('.dv-panel [data-do=auto]') && "+
                "document.querySelector('[data-field=bubble]').value>0");
        expect("bubble bokeh local pixel change",changes+">100");
        click(".dv-panel [data-do=section]");
        expect("bubble bokeh reset",ready+" && document.querySelector('[data-field=bubbleBright]') && "+
                "document.querySelector('[data-field=bubble]').value==='0' && "+changes+"===0");
        click("[data-tool=black]");
    }

    private void creativeFilter() throws Exception {
        // Let the existing black mist adjustment finish so only the G'MIC step can change these pixels.
        String ready = "document.querySelector('.dv-shell [data-do=save]:enabled')";
        expect("black mist preview",ready);
        tap("[data-tool=creative]");
        String choice = ".dv-shell [data-creative]:not([data-creative=none])";
        expect("G'MIC filter thumbnail","document.querySelector('"+choice+" img')?.naturalWidth>0");
        String sample = "(()=>{const c=document.querySelector('.dv-edited');"+
                "const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;"+
                "const rgb=[];for(let i=0;i<data.length;i+=4*113)rgb.push(data[i],data[i+1],data[i+2]);return rgb})()";
        evaluate("window.gmicBefore="+sample+";void 0");
        try {
            tap(choice);
            expect("G'MIC preview ready",ready+" && document.querySelector('"+choice+"').getAttribute('aria-pressed')==='true'");
            step="G'MIC preview pixels";
            String value=evaluate("(()=>{const after="+sample+";if(after.length!==gmicBefore.length)return null;"+
                    "return after.reduce((total,v,i)=>total+Math.abs(v-gmicBefore[i]),0)/after.length})()");
            if ("null".equals(value) || !(Double.parseDouble(value)>1))
                throw new AssertionError("Missing creative effect, mean RGB change "+value);
            report.append("G'MIC preview pixels OK, mean RGB change ").append(value).append("\n");
        } finally {
            evaluate("delete window.gmicBefore");
        }
    }

    // Exercise renderer loss only in the disposable emulator. A new WebView
    // must reach the offline library again without terminating the host.
    private void recoverRenderer(Activity app) throws Exception {
        if (Build.VERSION.SDK_INT<29) return;
        step="renderer termination";
        ActivityMonitor monitor=addMonitor("com.guangyu.gallery.MainActivity",null,false);
        try {
            FutureTask<Boolean> terminate=new FutureTask<>(()->web.getWebViewRenderProcess()!=null
                    && web.getWebViewRenderProcess().terminate());
            runOnMainSync(terminate);
            if (!terminate.get()) throw new AssertionError("No separate renderer");
            step="native recovery screen";
            long deadline=SystemClock.uptimeMillis()+15000;
            boolean[] clicked={false};
            while (!clicked[0] && SystemClock.uptimeMillis()<deadline) {
                SystemClock.sleep(150);
                runOnMainSync(()->{
                    View root=app.getWindow().getDecorView();
                    View retry=root.findViewWithTag("restart-gallery");
                    if (retry!=null && find(root)==null) clicked[0]=retry.performClick();
                });
            }
            if (!clicked[0]) throw new AssertionError("Missing recovery action");
            Activity restarted=monitor.waitForActivityWithTimeout(15000);
            if (restarted==null || restarted==app) throw new AssertionError("Activity did not restart");
            runOnMainSync(()->web=find(restarted.getWindow().getDecorView()));
            if (web==null) throw new AssertionError("No replacement WebView");
            expect("renderer recovery","document.querySelector('.hero h1') && window.GuangyuPhotos && window.GuangyuJpeg");
            if (saved!=null) {
                evaluate("void library.full('"+saved+"').then(createImageBitmap.bind(window)).then(img=>{"+
                    "window.recoveredOriginal=img.width>0 && img.height>0;img.close()})");
                expect("original after renderer recovery","window.recoveredOriginal");
            }
        } finally {
            removeMonitor(monitor);
        }
    }

    private void runChecks() throws Exception {
        step = "launch";
        // Process-local fault injection. Android re-enables the sole system
        // provider on some images. Never change the device's installed apps.
        if (noWebView) {
            if (Build.VERSION.SDK_INT<28) throw new AssertionError("Requires Android 9");
            WebView.disableWebView();
        }
        Intent launch = new Intent(Intent.ACTION_MAIN)
            .setClassName("com.guangyu.gallery","com.guangyu.gallery.MainActivity")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        Activity app = startActivitySync(launch);
        runOnMainSync(()->web=find(app.getWindow().getDecorView()));
        if (noWebView) {
            step="WebView unavailable recovery";
            FutureTask<Boolean> retry=new FutureTask<>(()->{
                View button=app.getWindow().getDecorView().findViewWithTag("restart-gallery");
                return web==null && button!=null && button.isEnabled() && button.isShown();
            });
            runOnMainSync(retry);
            if (!retry.get()) throw new AssertionError("Expected native recovery action");
            report.append("WebView unavailable recovery screen OK\n");
            return;
        }
        if (web==null) throw new AssertionError("Missing WebView");
        expect("home","document.querySelector('.hero h1')");
        report.append("CSS size ").append(evaluate("[innerWidth,innerHeight]")).append("\n");
        if (saved != null) {
            if (!saved.matches("photo-[a-zA-Z0-9-]+")) throw new AssertionError("Invalid photo ID");
            evaluate("void (async()=>{const p=(await library.load()).flatMap(a=>a.photos).find(p=>p.id==='"+
                    saved+"'); if(!p)return;const img=new Image();img.src=p.thumb;await img.decode();"+
                    "const original=await createImageBitmap(await library.full(p.id));"+
                    "window.verifiedCopy=img.naturalWidth>0 && original.width===p.width && original.height===p.height;"+
                    "original.close()})()");
            expect("cold start thumbnail and JPEG decode","window.verifiedCopy");
            if (Build.VERSION.SDK_INT>=29) {
                // Save the actual JPEG from the app's persistent library, independently of bundled examples.
                evaluate("void (async()=>{const id='"+saved+"';const reader=new FileReader();"+
                        "window.savedAlbum=(await library.load()).find(a=>a.photos.some(p=>p.id===id)).id;"+
                        "reader.onload=()=>{window.jpeg64=reader.result.split(',')[1]};"+
                        "reader.readAsDataURL(await library.full(id))})()");
                expect("JPEG in library","window.jpeg64");
                String album=new JSONArray("["+evaluate("window.savedAlbum")+"]").getString(0);
                String jpeg=new JSONArray("["+evaluate("window.jpeg64")+"]").getString(0);
                click(".desktop-nav [data-page=albums]");
                click("[data-album="+album+"]");
                click("[data-action=manage]");
                click("[data-action=batch]");
                click("[data-select-photo="+saved+"]");
                exportOriginal(app,java.util.Base64.getDecoder().decode(jpeg),false);
            }
            recoverRenderer(app);
            return;
        }
        expect("offline Android bridges","window.GuangyuJpeg && window.GuangyuBackup && " +
                "typeof window.GuangyuLight?.finishScan === 'function' && !window.GuangyuWireless");
        cancelPicker();
        rawRoundTrip(app);
        lightRoom(app);
        lightLoopback(app);
        tap(".avatar");
        expect("settings","document.querySelector('.dev-link')");
        tap(".dev-link");
        expect("developer","document.querySelector('.dev-cover h2')?.textContent==='雨夜' && "+
                "document.querySelector('#dev-wechat')?.value==='hellworld001'");
        tap("[data-action=copy-wechat]");
        expect("copy status","document.querySelector('#dev-hint.copied')");
        runOnMainSync(()->{
            ClipboardManager clipboard=app.getSystemService(ClipboardManager.class);
            ClipData clip=clipboard.getPrimaryClip();
            if (clip!=null && clip.getItemCount()==1 && "hellworld001".contentEquals(clip.getItemAt(0).getText()))
                report.append("clipboard exact match OK\n");
        });
        if (!report.toString().contains("clipboard exact match OK")) throw new AssertionError("Clipboard mismatch");
        int width=Integer.parseInt(evaluate("innerWidth"));
        step = "rotation";
        getUiAutomation().setRotation(UiAutomation.ROTATION_FREEZE_90);
        expect("rotated developer","innerWidth!=="+width+" && document.querySelector('#dev-wechat') && "+
            "document.documentElement.scrollWidth<=innerWidth+1 && "+
            "document.querySelector('#dev-wechat').scrollWidth<=document.querySelector('#dev-wechat').clientWidth+1");
        report.append("CSS size ").append(evaluate("[innerWidth,innerHeight]")).append("\n");
        sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
        expect("Android Back","document.querySelector('.about .dev-link')");
        sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
        expect("home again","document.querySelector('.hero')");
        click(".desktop-nav [data-page=albums]");
        click("[data-album=p1]");
        click(".open-photo");
        expect("viewer","document.querySelector('.viewer-image')?.naturalWidth>0");
        expect("sample original","document.querySelector('.viewer-image').src.endsWith('/assets/photos/p1-1.webp')");
        // The sample crosses the 192 KiB bridge chunk boundary.
        exportOriginal(app,bytes(app.getAssets().open("assets/photos/p1-1.webp")),true);
        click(".viewer-edit");
        expect("editor","document.querySelector('.dv-shell [data-do=save]:enabled')");
        bubbleFilter();
        click("[data-do=suggest]");
        creativeFilter();
        click("[data-do=save]");
        click("[data-do=copy]");
        expect("JPEG copy","document.querySelector('.dv-tip')?.textContent.includes('已保存 1 张')");
        evaluate("void library.load().then(albums=>{window.savedCopy=albums[0].photos[0].id})");
        expect("saved copy ID","window.savedCopy");
        report.append("PHOTO ").append(new JSONArray("["+evaluate("window.savedCopy")+"]").getString(0)).append("\n");
        sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
        expect("return to viewer","!document.querySelector('.dv-shell') && document.querySelector('.viewer-shell')");
    }

    @Override public void onStart() {
        Bundle result=new Bundle();
        boolean ok=false;
        try {
            runChecks();
            ok=true;
        } catch(Throwable problem) {
            while ((problem instanceof java.lang.reflect.InvocationTargetException ||
                    problem instanceof java.util.concurrent.ExecutionException) && problem.getCause()!=null)
                problem=problem.getCause();
            report.append("FAIL at ").append(step).append(" ").append(problem).append("\n");
        } finally {
            getUiAutomation().setRotation(UiAutomation.ROTATION_UNFREEZE);
        }
        result.putString("stream","\n"+report+(ok?"Guangyu smoke PASS\n":""));
        finish(ok?Activity.RESULT_OK:Activity.RESULT_CANCELED,result);
    }
}
