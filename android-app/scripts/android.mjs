// Prepara o projeto Android gerado pelo Capacitor. Uso: node scripts/android.mjs <config|patch|plugins|verify>
// config: escreve o capacitor.config.json | patch: tela cheia, paisagem, ícones, splash, google-services | verify: confere tudo
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = process.cwd();
const APP_ID = process.env.APP_ID || "com.streetdetours.game";
const SITE_URL = process.env.SITE_URL || "";
const BG = "#0a0612";
const A = (...p) => path.join(ROOT, "android", ...p);
const die = (m) => { console.error(`::error::${m}`); process.exit(1); };
const read = (f) => fs.readFileSync(f, "utf8");

function sha1OfKeystore() {
  const out = execFileSync("keytool", ["-list", "-v", "-keystore", path.join(ROOT, "signing", "debug.keystore"), "-storepass", "android", "-alias", "androiddebugkey"], { encoding: "utf8" });
  const m = /SHA1:\s*([0-9A-F:]+)/i.exec(out);
  if (!m) die("Não consegui ler o SHA-1 do keystore.");
  return m[1].replace(/:/g, "").toLowerCase();
}

function config() {
  if (!/^https:\/\//.test(SITE_URL)) die("SITE_URL precisa começar com https://");
  const cfg = {
    appId: APP_ID, appName: "Street Detours", webDir: "www", backgroundColor: BG,
    server: { url: SITE_URL, cleartext: false, androidScheme: "https", errorPath: "offline.html" },
    android: { allowMixedContent: false, backgroundColor: BG, webContentsDebuggingEnabled: false },
    // skipNativeAuth: o plugin só pega o ID token do Google; quem cria a sessão é o Firebase do site (a mesma conta da web)
    plugins: { FirebaseAuthentication: { skipNativeAuth: true, providers: ["google.com"] } },
  };
  fs.writeFileSync(path.join(ROOT, "capacitor.config.json"), JSON.stringify(cfg, null, 2));
  console.log("capacitor.config.json ok ->", SITE_URL);
}

function mainActivity() {
  return `package ${APP_ID};

import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

/** Street Detours: tela cheia imersiva (sem barra de status nem de navegação), tela sempre acesa e fundo da marca. */
public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    getWindow().getDecorView().setBackgroundColor(Color.parseColor("${BG}"));
    enterImmersive();
    // se o jogador deslizar a borda e as barras aparecerem, escondemos de novo
    getWindow().getDecorView().setOnSystemUiVisibilityChangeListener(visibility -> {
      if ((visibility & View.SYSTEM_UI_FLAG_FULLSCREEN) == 0) enterImmersive();
    });
  }

  private void enterImmersive() {
    Window window = getWindow();
    WindowCompat.setDecorFitsSystemWindows(window, false);
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      WindowManager.LayoutParams lp = window.getAttributes();
      lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
      window.setAttributes(lp);
    }
    window.setStatusBarColor(Color.TRANSPARENT);
    window.setNavigationBarColor(Color.TRANSPARENT);
    WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
    if (controller != null) {
      controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
      controller.hide(WindowInsetsCompat.Type.statusBars() | WindowInsetsCompat.Type.navigationBars());
    }
  }

  @Override
  public void onResume() {
    super.onResume();
    enterImmersive();
  }

  @Override
  public void onWindowFocusChanged(boolean hasFocus) {
    super.onWindowFocusChanged(hasFocus);
    if (hasFocus) enterImmersive();
  }
}
`;
}

function walk(dir, fn) { if (!fs.existsSync(dir)) return; for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p, fn); else fn(p); } }

function patch() {
  if (!fs.existsSync(A())) die("Pasta android/ não existe. Rode 'npx cap add android' antes.");
  // 1) Orientação: SEMPRE horizontal (as duas direções), nunca vertical
  const mf = A("app", "src", "main", "AndroidManifest.xml");
  let xml = read(mf);
  const act = /<activity\b[^>]*MainActivity[^>]*>/s.exec(xml);
  if (!act) die("Não achei a MainActivity no AndroidManifest.xml.");
  let tag = act[0].replace(/\s+android:screenOrientation="[^"]*"/, "");
  tag = tag.replace(/<activity\b/, '<activity\n            android:screenOrientation="sensorLandscape"');
  if (!/android:configChanges="[^"]*orientation[^"]*"/.test(tag)) tag = tag.replace(/<activity\b/, '<activity\n            android:configChanges="orientation|screenSize|smallestScreenSize|screenLayout|keyboard|keyboardHidden|uiMode|locale"');
  xml = xml.replace(act[0], tag);
  fs.writeFileSync(mf, xml);
  // 2) Tela cheia imersiva
  const pkgDir = A("app", "src", "main", "java", ...APP_ID.split("."));
  fs.mkdirSync(pkgDir, { recursive: true });
  fs.writeFileSync(path.join(pkgDir, "MainActivity.java"), mainActivity());
  // 3) Ícones oficiais (da imagem enviada) em todas as densidades; remove versões .webp do modelo para não duplicar
  const res = A("app", "src", "main", "res");
  walk(res, (f) => { if (/mipmap-.*[\\/]ic_launcher(_round|_foreground)?\.webp$/.test(f)) fs.unlinkSync(f); });
  const src = path.join(ROOT, "res");
  for (const d of fs.readdirSync(src).filter((n) => n.startsWith("mipmap-"))) {
    fs.mkdirSync(path.join(res, d), { recursive: true });
    for (const f of fs.readdirSync(path.join(src, d))) fs.copyFileSync(path.join(src, d, f), path.join(res, d, f));
  }
  fs.mkdirSync(path.join(res, "values"), { recursive: true });
  fs.writeFileSync(path.join(res, "values", "ic_launcher_background.xml"), `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${read(path.join(src, "ic_launcher_background.hex")).trim()}</color>\n</resources>\n`);
  // 4) Splash nativo com a marca (no lugar do logotipo do Capacitor)
  let n = 0; walk(res, (f) => { if (/drawable[^\\/]*[\\/]splash\.png$/.test(f)) { fs.copyFileSync(path.join(src, "splash.png"), f); n++; } });
  if (!n) { fs.mkdirSync(path.join(res, "drawable"), { recursive: true }); fs.copyFileSync(path.join(src, "splash.png"), path.join(res, "drawable", "splash.png")); }
  // 5) google-services.json (login Google nativo)
  const gs = process.env.GOOGLE_SERVICES_JSON_PATH;
  if (!gs || !fs.existsSync(gs)) die("google-services.json não encontrado (veja ANDROID-LOGIN.md).");
  fs.copyFileSync(gs, A("app", "google-services.json"));
  // O plugin Google Services precisa estar declarado no Gradle do projeto e aplicado ao app.
  const rootGradle = A("build.gradle");
  let rootBuild = read(rootGradle);
  const googlePlugin = "id 'com.google.gms.google-services' version '4.4.2' apply false";
  if (!rootBuild.includes("com.google.gms.google-services")) {
    const pluginsBlock = /plugins\s*\{/.exec(rootBuild);
    if (pluginsBlock) {
      const at = pluginsBlock.index + pluginsBlock[0].length;
      rootBuild = rootBuild.slice(0, at) + `\n    ${googlePlugin}` + rootBuild.slice(at);
    } else {
      rootBuild = `plugins {\n    ${googlePlugin}\n}\n\n` + rootBuild;
    }
    fs.writeFileSync(rootGradle, rootBuild);
  }
  const appGradle = A("app", "build.gradle");
  let appBuild = read(appGradle);
  if (!appBuild.includes("com.google.gms.google-services")) {
    appBuild += "\n\napply plugin: 'com.google.gms.google-services'\n";
    fs.writeFileSync(appGradle, appBuild);
  }
  console.log("patch ok: google-services.json e Gradle configurados");
}

const PLUGIN_NAME = "FirebaseAuthentication";
const PLUGIN_PKG_DIR = "@capacitor-firebase/authentication";

/** Acha a classe nativa do plugin em Java OU Kotlin. O pacote 7.x pode distribuir a implementação Kotlin. */
function findPluginClass() {
  const src = path.join(ROOT, "node_modules", PLUGIN_PKG_DIR, "android", "src", "main");
  let found = null;
  walk(src, (f) => {
    if (found || !/FirebaseAuthenticationPlugin\.(java|kt)$/.test(f)) return;
    const code = read(f);
    const pkg = /^\s*package\s+([\w.]+)/m.exec(code)?.[1];
    if (pkg) found = `${pkg}.FirebaseAuthenticationPlugin`;
  });
  return found;
}

/** O erro \"FirebaseAuthentication plugin is not implemented on android\" = o plugin não estava registrado no app nativo. Aqui garantimos isso. */
function plugins() {
  const file = A("app", "src", "main", "assets", "capacitor.plugins.json");
  if (!fs.existsSync(file)) die("capacitor.plugins.json não existe. Rode 'npx cap sync android' antes.");
  const cls = findPluginClass();
  if (!cls) die(`Não achei o código nativo de ${PLUGIN_PKG_DIR} em node_modules. Rode 'npm install' em android-app/.`);
  let list = [];
  try { list = JSON.parse(read(file)); } catch { die("capacitor.plugins.json inválido."); }
  const entry = list.find((p) => p.pkg === PLUGIN_PKG_DIR || /FirebaseAuthenticationPlugin$/.test(p.classpath || ""));
  if (!entry) { list.push({ pkg: PLUGIN_PKG_DIR, classpath: cls }); console.log(`plugin ${PLUGIN_NAME} NÃO estava registrado: adicionado (${cls})`); }
  else if (entry.classpath !== cls) { entry.classpath = cls; console.log(`plugin ${PLUGIN_NAME}: classpath corrigido (${cls})`); }
  else console.log(`plugin ${PLUGIN_NAME} já registrado (${cls})`);
  fs.writeFileSync(file, JSON.stringify(list, null, "\t") + "\n");
  // o código do plugin também precisa estar no gradle (cap sync faz isso; conferimos)
  const settings = read(A("capacitor.settings.gradle"));
  if (!/capacitor-firebase-authentication/.test(settings)) die("capacitor.settings.gradle não inclui o módulo capacitor-firebase-authentication (o cap sync não instalou o plugin).");
  const appBuild = read(A("app", "capacitor.build.gradle"));
  if (!/capacitor-firebase-authentication/.test(appBuild)) die("app/capacitor.build.gradle não depende de capacitor-firebase-authentication.");
  if (!/google-services/.test(read(A("app", "build.gradle")))) die("app/build.gradle não aplica o plugin google-services (o login Google não acharia o client id).");
  console.log("plugins ok: Google nativo registrado no Android");
}

function verify() {
  const errors = [];
  const xml = read(A("app", "src", "main", "AndroidManifest.xml"));
  if (!/android:screenOrientation="sensorLandscape"/.test(xml)) errors.push("AndroidManifest sem screenOrientation=sensorLandscape");
  if (/screenOrientation="(portrait|sensorPortrait|reversePortrait|userPortrait|unspecified|user|sensor|fullSensor|nosensor|behind)"/.test(xml)) errors.push("AndroidManifest ainda permite orientação vertical");
  if (!/enterImmersive/.test(read(path.join(A("app", "src", "main", "java", ...APP_ID.split(".")), "MainActivity.java")))) errors.push("MainActivity sem modo imersivo");
  let g; try { g = JSON.parse(read(A("app", "google-services.json"))); } catch { errors.push("google-services.json inválido"); }
  if (g) {
    const client = (g.client || []).find((c) => c.client_info?.android_client_info?.package_name === APP_ID);
    if (!client) errors.push(`google-services.json não tem o app Android "${APP_ID}". Adicione esse app no Firebase (Configurações do projeto) e baixe o arquivo de novo.`);
    else {
      const oauth = client.oauth_client || [];
      if (!oauth.some((o) => o.client_type === 3)) errors.push("google-services.json sem cliente Web (client_type 3). Ative o login Google em Authentication > Método de login e baixe o arquivo de novo.");
      const sha = sha1OfKeystore();
      const ok = oauth.some((o) => o.client_type === 1 && String(o.android_info?.certificate_hash || "").toLowerCase() === sha && o.android_info?.package_name === APP_ID);
      if (!ok && process.env.SKIP_GOOGLE_CHECK !== "true") errors.push(`O SHA-1 desta chave (${sha.match(/../g).join(":").toUpperCase()}) NÃO está registrado no Firebase para ${APP_ID}. Registre o SHA-1 e o SHA-256 de android-app/SHA-FINGERPRINTS.txt, baixe o google-services.json novo e atualize o segredo GOOGLE_SERVICES_JSON.`);
    }
  }
  const cfg = JSON.parse(read(path.join(ROOT, "capacitor.config.json")));
  if (cfg.appId !== APP_ID) errors.push("appId do Capacitor diferente do esperado");
  if (errors.length) { for (const e of errors) console.error(`::error::${e}`); process.exit(1); }
  console.log("verify ok: orientação, tela cheia, google-services e SHA-1 conferem");
}

({ config, patch, plugins, verify }[process.argv[2]] || (() => die("Use: config | patch | verify")))();
