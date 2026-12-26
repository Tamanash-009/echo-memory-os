package com.chakrabortyenterprise.echo;
import android.app.*;
import android.content.*;
import android.net.Uri;
import android.graphics.Insets;
import android.os.*;
import android.util.Base64;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.util.*;

public final class MainActivity extends Activity {
  private static final String HOST="appassets.androidplatform.net";
  private WebView view;
  private ValueCallback<Uri[]> pending;
  private byte[] exporting;
  private final int OPEN=12, SAVE=13;
  private void message(String s){runOnUiThread(()->Toast.makeText(this,s,Toast.LENGTH_LONG).show());}
  private static boolean local(Uri url){
    return "https".equals(url.getScheme())&&HOST.equals(url.getHost())&&url.getPort()==-1;
  }
  private static String type(String name){
    if(name.endsWith(".html"))return "text/html";
    if(name.endsWith(".js")||name.endsWith(".mjs"))return "text/javascript";
    if(name.endsWith(".css"))return "text/css";
    if(name.endsWith(".wasm"))return "application/wasm";
    if(name.endsWith(".json")||name.endsWith(".webmanifest"))return "application/json";
    if(name.endsWith(".svg"))return "image/svg+xml";
    if(name.endsWith(".png"))return "image/png";
    if(name.endsWith(".woff2"))return "font/woff2";
    return "application/octet-stream";
  }
  protected void onCreate(Bundle b){
    super.onCreate(b);
    FrameLayout frame=new FrameLayout(this);
    frame.setBackgroundColor(0xff101110);
    if(Build.VERSION.SDK_INT>=30){
      getWindow().setDecorFitsSystemWindows(false);
      frame.setOnApplyWindowInsetsListener((v,in)->{
        Insets padding=in.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
        v.setPadding(padding.left,padding.top,padding.right,padding.bottom);
        return WindowInsets.CONSUMED;
      });
    }
    view=new WebView(this);
    view.setBackgroundColor(0xff101110);
    frame.addView(view,new FrameLayout.LayoutParams(-1,-1));setContentView(frame);
    WebSettings s=view.getSettings();
    s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    s.setUserAgentString(s.getUserAgentString()+" EchoAndroid/3");
    view.addJavascriptInterface(new Export(), "EchoExport");
    view.setWebViewClient(new WebViewClient(){
      public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest req){
        Uri u=req.getUrl();
        String p=u.getPath();
        if(local(u)&&p!=null&&!p.contains("..")&&!p.contains("\\")&&p.startsWith("/")){
          if(p.equals("/"))p="/index.html";
          try{
            String mime=type(p);
            Map<String,String> headers=new HashMap<>();
            headers.put("X-Content-Type-Options","nosniff");
            headers.put("Content-Security-Policy","default-src 'self' blob: data:; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-src 'none'; base-uri 'none'");
            return new WebResourceResponse(mime,mime.startsWith("text")?"UTF-8":null,200,"OK",headers,getAssets().open("echo"+p));
          }catch(IOException e){}
        }
        return new WebResourceResponse("text/plain","UTF-8",404,"Unavailable",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
      }
      public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest req){
        Uri u=req.getUrl();
        if(local(u)&&"/".equals(u.getPath()))return false;
        if(req.isForMainFrame()&&req.hasGesture()&&("https".equals(u.getScheme())||"http".equals(u.getScheme()))){
          try{startActivity(new Intent(Intent.ACTION_VIEW,u).addCategory(Intent.CATEGORY_BROWSABLE));}
          catch(ActivityNotFoundException ex){message("Install a browser to open this bookmark.");}
        }
        return true;
      }
    });
    view.setWebChromeClient(new WebChromeClient(){
      public boolean onShowFileChooser(WebView w,ValueCallback<Uri[]> cb,FileChooserParams spec){
        if(pending!=null)pending.onReceiveValue(null);
        pending=cb;
        Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
        try{startActivityForResult(i,OPEN);}catch(ActivityNotFoundException e){pending=null;cb.onReceiveValue(null);message("File picker unavailable.");}
        return true;
      }
    });
    view.loadUrl("https://"+HOST+"/");
  }
  public final class Export {
    @JavascriptInterface public void save(String title,String data){
      if(data==null||data.length()>84*1024*1024){message("File too large to export.");return;}
      try{
        byte[] bytes=Base64.decode(data,Base64.DEFAULT);
        runOnUiThread(()->{
          if(exporting!=null)return;
          exporting=bytes;
          Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/octet-stream");
          i.putExtra(Intent.EXTRA_TITLE,new File(title).getName());
          try{startActivityForResult(i,SAVE);}catch(Exception e){exporting=null;message("File picker unavailable.");}
        });
      }catch(Exception e){message("Could not export file.");}
    }
  }
  protected void onActivityResult(int code,int result,Intent intent){
    super.onActivityResult(code,result,intent);
    Uri uri=result==RESULT_OK&&intent!=null?intent.getData():null;
    if(uri!=null&&!"content".equals(uri.getScheme()))uri=null;
    if(code==OPEN&&pending!=null){pending.onReceiveValue(uri==null?null:new Uri[]{uri});pending=null;}
    if(code==SAVE&&exporting!=null){
      final Uri dest=uri;final byte[] bytes=exporting;exporting=null;
      if(dest!=null)new Thread(()->{
        try(OutputStream out=getContentResolver().openOutputStream(dest)){out.write(bytes);message("File saved.");}
        catch(Exception ignored){message("Saving failed.");}
      }).start();
    }
  }
  @Override public void onBackPressed(){
    view.evaluateJavascript("window.dispatchEvent(new Event('echo-back',{cancelable:true}))",v->{if(!"false".equals(v))moveTaskToBack(true);});
  }
  protected void onDestroy(){
    if(pending!=null)pending.onReceiveValue(null);
    view.removeJavascriptInterface("EchoExport");view.destroy();super.onDestroy();
  }
}
