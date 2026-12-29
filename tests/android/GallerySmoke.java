package com.guangyu.smoke;

import android.app.Activity;
import android.app.Instrumentation;
import android.app.UiAutomation;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;

import org.json.JSONArray;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;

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
            report.append("FAIL at ").append(step).append(" ").append(problem).append("\n");
        } finally {
            getUiAutomation().setRotation(UiAutomation.ROTATION_UNFREEZE);
        }
        result.putString("stream","\n"+report+(ok?"Guangyu smoke PASS\n":""));
        finish(ok?Activity.RESULT_OK:Activity.RESULT_CANCELED,result);
    }
}
