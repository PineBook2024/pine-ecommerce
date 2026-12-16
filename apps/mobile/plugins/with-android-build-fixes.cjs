const fs = require("node:fs/promises");
const path = require("node:path");
const { withDangerousMod } = require("expo/config-plugins");

const marker = "// Pine: short Windows native build directories";
const gradleBlock = `${marker}
if (System.getProperty("os.name").toLowerCase().contains("windows")) {
  subprojects { nativeProject ->
    ["com.android.library", "com.android.application"].each { androidPlugin ->
      nativeProject.pluginManager.withPlugin(androidPlugin) {
        nativeProject.android.externalNativeBuild.cmake.buildStagingDirectory =
          rootProject.file(".cxx/" + nativeProject.name)
      }
    }
  }
}
// End Pine Windows native build directories

`;

async function applyNativeBuildFixes(projectRoot) {
  const android = path.join(projectRoot, "android");
  const appGradle = await fs.readFile(
    path.join(android, "app/build.gradle"),
    "utf8",
  );
  const namespace = appGradle.match(/namespace\s+["']([^"']+)["']/)?.[1];
  if (!namespace) throw new Error("Android app namespace was not found.");
  async function alignEntryPackages(folder) {
    for (const entry of await fs.readdir(folder, { withFileTypes: true })) {
      const file = path.join(folder, entry.name);
      if (entry.isDirectory()) await alignEntryPackages(file);
      else if (["MainActivity.kt", "MainApplication.kt"].includes(entry.name)) {
        const source = await fs.readFile(file, "utf8");
        const aligned = source.replace(
          /^package\s+[\w.]+/m,
          `package ${namespace}`,
        );
        if (aligned !== source) await fs.writeFile(file, aligned);
      }
    }
  }
  await alignEntryPackages(path.join(android, "app/src/main/java"));
  const buildFile = path.join(android, "build.gradle");
  const gradle = await fs.readFile(buildFile, "utf8");
  if (!gradle.includes(marker)) {
    const anchor = 'apply plugin: "expo-root-project"';
    if (!gradle.includes(anchor))
      throw new Error("Expected Expo root Gradle plugin was not found.");
    await fs.writeFile(buildFile, gradle.replace(anchor, gradleBlock + anchor));
  }
  // Older generated native folders can reference a splash drawable that was
  // never emitted. Keep the fallback out of the way of Expo-generated images.
  const res = path.join(android, "app/src/main/res");
  const colorsFile = path.join(res, "values/colors.xml");
  const colors = await fs.readFile(colorsFile, "utf8");
  if (!/name=["']iconBackground["']/.test(colors)) {
    await fs.writeFile(
      colorsFile,
      colors.replace(
        "</resources>",
        '  <color name="iconBackground">#182239</color>\n</resources>',
      ),
    );
  }
  const entries = await fs.readdir(res, { withFileTypes: true });
  let splashExists = false;
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith("drawable")) continue;
    if (
      (await fs.readdir(path.join(res, entry.name))).some((file) =>
        /^splashscreen_logo\./.test(file),
      )
    )
      splashExists = true;
  }
  if (!splashExists) {
    const drawable = path.join(res, "drawable");
    const nodpi = path.join(res, "drawable-nodpi");
    await fs.mkdir(drawable, { recursive: true });
    await fs.mkdir(nodpi, { recursive: true });
    await fs.copyFile(
      path.join(projectRoot, "assets/images/pine-book-logo.webp"),
      path.join(nodpi, "pine_boot_logo.webp"),
    );
    await fs.writeFile(
      path.join(drawable, "splashscreen_logo.xml"),
      `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
  <item><shape><solid android:color="#087f78" /></shape></item>
  <item android:width="110dp" android:height="48dp" android:gravity="center">
    <bitmap android:src="@drawable/pine_boot_logo" android:gravity="fill" />
  </item>
</layer-list>
`,
    );
  }
}

module.exports = function withAndroidBuildFixes(config) {
  return withDangerousMod(config, [
    "android",
    async (mod) => {
      await applyNativeBuildFixes(mod.modRequest.projectRoot);
      return mod;
    },
  ]);
};
module.exports.applyNativeBuildFixes = applyNativeBuildFixes;
