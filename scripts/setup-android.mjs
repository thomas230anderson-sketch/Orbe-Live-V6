import fs from 'node:fs';
import path from 'node:path';

const useSdk33 = process.argv.includes('--sdk33');

// 1. Add GPS permissions to AndroidManifest.xml
const manifestPath = path.resolve('android/app/src/main/AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let xml = fs.readFileSync(manifestPath, 'utf8');
  if (!xml.includes('ACCESS_FINE_LOCATION')) {
    xml = xml.replace(
      '<uses-permission android:name="android.permission.INTERNET" />',
      [
        '<uses-permission android:name="android.permission.INTERNET" />',
        '    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />',
        '    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />',
      ].join('\n')
    );
    fs.writeFileSync(manifestPath, xml, 'utf8');
    console.log('Permissões de GPS adicionadas em AndroidManifest.xml');
  }
}

// 2. Optionally pin compileSdkVersion / targetSdkVersion to 33 (for Android SDK 33 local builds)
if (useSdk33) {
  const varsPath = path.resolve('android/variables.gradle');
  if (fs.existsSync(varsPath)) {
    let vars = fs.readFileSync(varsPath, 'utf8');
    vars = vars
      .replace(/compileSdkVersion\s*=\s*\d+/, 'compileSdkVersion = 33')
      .replace(/targetSdkVersion\s*=\s*\d+/, 'targetSdkVersion = 33');
    fs.writeFileSync(varsPath, vars, 'utf8');
    console.log('variables.gradle ajustado para SDK 33');
  }
}
