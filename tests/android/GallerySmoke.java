package com.guangyu.smoke;

import android.app.Activity;
import android.app.Instrumentation;
import android.app.UiAutomation;
import android.accessibilityservice.AccessibilityService;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.os.Bundle;
import android.os.Build;
import android.os.SystemClock;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.WebView;

import org.json.JSONArray;
import java.io.Closeable;
import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.net.InetAddress;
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
    private final StringBuilder report = new StringBuilder();

    @Override public void onCreate(Bundle args) {
        super.onCreate(args);
        saved = args == null ? null : args.getString("reopen");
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
        step = label;
        long deadline = SystemClock.uptimeMillis()+18000;
        do {
            if ("true".equals(evaluate("Boolean("+script+")"))) {
                report.append(label).append(" OK\n");
                return;
            }
            SystemClock.sleep(150);
        } while (SystemClock.uptimeMillis()<deadline);
        throw new AssertionError("Failed "+label+" "+evaluate("[innerWidth,innerHeight,document.readyState,document.hasFocus(),!!document.querySelector('.hero h1')]"));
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

    private void runChecks() throws Exception {
        step = "launch";
        Intent launch = new Intent(Intent.ACTION_MAIN)
            .setClassName("com.guangyu.gallery","com.guangyu.gallery.MainActivity")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        Activity app = startActivitySync(launch);
        runOnMainSync(()->web=find(app.getWindow().getDecorView()));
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
            return;
        }
        expect("offline Android bridges","window.GuangyuJpeg && window.GuangyuWireless && window.GuangyuBackup");
        cancelPicker();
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
        click("[data-album=p4]");
        click(".open-photo");
        expect("viewer","document.querySelector('.viewer-image')?.naturalWidth>0");
        click(".viewer-edit");
        expect("editor","document.querySelector('.dv-shell [data-do=save]:enabled')");
        click("[data-do=suggest]");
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
