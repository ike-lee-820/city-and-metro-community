// 为 CI 中 `npx cap add android` 生成的工程注入「前台服务 + 唤醒锁 + 常驻通知」。
// 目的：切到后台后应用进程保持前台优先级，WebView 的 rAF 主循环不被系统暂停 / 回收，
// 游戏时间、模拟与自动存档照常推进。不改动任何游戏逻辑与地图数据。
// 只使用 Android 原生 API，不引入 AndroidX 依赖；包名从生成工程动态读取。
import { readFile, writeFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const android = path.join(root, 'android');
const manifestPath = path.join(android, 'app/src/main/AndroidManifest.xml');
const gradlePath = path.join(android, 'app/build.gradle');

async function findJava(pkgDir) {
  const base = path.join(android, 'app/src/main/java');
  const out = [];
  async function walk(dir) {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const f = path.join(dir, e.name);
      if (e.isDirectory()) await walk(f);
      else if (e.name.endsWith('.java')) out.push(f);
    }
  }
  await walk(base);
  return out;
}

const gradle = await readFile(gradlePath, 'utf8');
const ns = gradle.match(/namespace\s+["']([^"']+)["']/) || gradle.match(/applicationId\s+["']([^"']+)["']/);
if (!ns) throw Error('无法从 build.gradle 读取包名');
const pkg = ns[1];
const pkgDir = path.join(android, 'app/src/main/java', ...pkg.split('.'));
const files = await findJava();
const main = files.find(f => /MainActivity\.java$/.test(f));
if (!main) throw Error('找不到 MainActivity.java');
let mainSrc = await readFile(main, 'utf8');

// 1) 前台服务类，与 MainActivity 同包
const service = `package ${pkg};

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

/** 社区版后台保活：前台服务 + PARTIAL_WAKE_LOCK，让 WebView 的模拟主循环在后台继续运行。 */
public class KeepAliveService extends Service {
    private static final String CHANNEL = "city-metro-keepalive";
    private static final int NOTIFICATION_ID = 1001;
    private PowerManager.WakeLock wakeLock;

    @Override
    public void onCreate() {
        super.onCreate();
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel channel = new NotificationChannel(CHANNEL, "游戏后台运行", NotificationManager.IMPORTANCE_LOW);
                channel.setDescription("保持城市与地铁在后台继续模拟");
                nm.createNotificationChannel(channel);
            }
            Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
            PendingIntent pi = PendingIntent.getActivity(this, 0, launch == null ? new Intent() : launch,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
            Notification n = b.setContentTitle("城市与地铁 · 社区修改版")
                .setContentText("游戏正在后台运行，点击返回")
                .setSmallIcon(getApplicationInfo().icon)
                .setContentIntent(pi)
                .setOngoing(true)
                .setCategory(Notification.CATEGORY_SERVICE)
                .build();
            startForeground(NOTIFICATION_ID, n);
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "CityMetro:simulation");
            wakeLock.setReferenceCounted(false);
            wakeLock.acquire();
        } catch (Throwable t) {
            // 通知或唤醒锁不可用时不影响游戏正常启动
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) { return START_STICKY; }

    @Override
    public void onDestroy() {
        try { if (wakeLock != null && wakeLock.isHeld()) wakeLock.release(); } catch (Throwable t) {}
        try { stopForeground(true); } catch (Throwable t) {}
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
`;
await writeFile(path.join(pkgDir, 'KeepAliveService.java'), service);

// 2) MainActivity：启动服务并申请 Android 13+ 通知权限
if (!mainSrc.includes('CM_COMMUNITY_KEEPALIVE')) {
  const hook = `
    // CM_COMMUNITY_KEEPALIVE · 后台保活（不影响游戏逻辑）
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        try {
            if (android.os.Build.VERSION.SDK_INT >= 33 &&
                checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 1001);
            }
            android.content.Intent keep = new android.content.Intent(this, KeepAliveService.class);
            if (android.os.Build.VERSION.SDK_INT >= 26) startForegroundService(keep); else startService(keep);
        } catch (Throwable t) {}
    }
`;
  const at = mainSrc.lastIndexOf('}');
  mainSrc = mainSrc.slice(0, at) + hook + mainSrc.slice(at);
  await writeFile(main, mainSrc);
}

// 3) Manifest：权限、前台服务声明、硬件加速
let mf = await readFile(manifestPath, 'utf8');
const perms = [
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_SPECIAL_USE',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.WAKE_LOCK',
  'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
];
for (const p of perms) {
  if (!mf.includes(p)) mf = mf.replace(/<manifest[^>]*>/, m => m + '\n    <uses-permission android:name="' + p + '" />');
}
if (!mf.includes('KeepAliveService')) {
  const svc = `        <service
            android:name=".KeepAliveService"
            android:exported="false"
            android:foregroundServiceType="specialUse">
            <property
                android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE"
                android:value="保持单机模拟游戏在后台继续运行" />
        </service>
`;
  mf = mf.replace('</application>', svc + '    </application>');
}
if (!/<application[^>]*android:hardwareAccelerated=/.test(mf)) {
  mf = mf.replace(/<application\s/, '<application android:hardwareAccelerated="true" ');
}
await writeFile(manifestPath, mf);

// 4) 明确输出便于 CI 校验
console.log('Android 后台保活注入完成：package=' + pkg + ', service=KeepAliveService');
