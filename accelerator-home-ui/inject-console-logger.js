#!/usr/bin/env node

/**
 * Post-build hook for Lightning.js apps
 * Injects the console logger script into build/index.html BEFORE other scripts
 * 
 * Usage:
 * - Add to package.json scripts:
 *   "build": "lng build && node inject-console-logger.js"
 * 
 * Configuration:
 * - Edit the SERVER_IP and SERVER_PORT directly in console-logger-injector.js
 */

const fs = require('fs');
const path = require('path');

const sourceScript = path.join(__dirname, 'console-logger-injector.js');

// Target configurations: { htmlPath, scriptDir, name }
const targets = [
  { htmlPath: 'build/index.html', scriptDir: 'build', name: 'build' },
  { htmlPath: 'dist/es6/index.html', scriptDir: 'dist/es6', name: 'dist/es6' },
];

function injectConsoleLogger(htmlPath, name) {
  if (!fs.existsSync(htmlPath)) {
    return false; // Target doesn't exist
  }

  try {
    let content = fs.readFileSync(htmlPath, 'utf-8');

    // Create injection code
    const injectionCode = `
        <script src="./console-logger-injector.js"></script>`;

    // Check if already injected
    if (content.includes('console-logger-injector.js')) {
      console.log(`⚠️  Console logger already injected in ${name}/index.html. Skipping.`);
      return true;
    }

    // Insert BEFORE first script tag so it loads first
    if (content.includes('<script')) {
      content = content.replace('<script', injectionCode + '\n        <script');
    } else if (content.includes('</body>')) {
      // Fallback to before closing body tag
      content = content.replace('</body>', injectionCode + '\n    </body>');
    } else {
      content += injectionCode;
    }

    // Write back
    fs.writeFileSync(htmlPath, content, 'utf-8');

    console.log(`✅ Console logger injected into ${name}/index.html`);
    return true;
  } catch (error) {
    console.error(`❌ Error injecting console logger into ${name}:`, error.message);
    return false;
  }
}

function copyInjectorScript(scriptDir, name) {
  const targetScript = path.join(scriptDir, 'console-logger-injector.js');

  if (!fs.existsSync(sourceScript)) {
    console.error(`❌ Error: ${sourceScript} not found.`);
    process.exit(1);
  }

  // Ensure target directory exists
  if (!fs.existsSync(scriptDir)) {
    return false; // Target directory doesn't exist
  }

  try {
    fs.copyFileSync(sourceScript, targetScript);
    console.log(`✅ Copied console-logger-injector.js to ${name}/`);
    return true;
  } catch (error) {
    console.error(`❌ Error copying injector script to ${name}:`, error.message);
    return false;
  }
}

// Run for all targets
console.log('🔧 Running post-build injection hook...');

let injectedAny = false;

targets.forEach(target => {
  const htmlPath = path.join(__dirname, target.htmlPath);
  const scriptDir = path.join(__dirname, target.scriptDir);
  
  if (copyInjectorScript(scriptDir, target.name)) {
    if (injectConsoleLogger(htmlPath, target.name)) {
      injectedAny = true;
    }
  }
});

if (injectedAny) {
  console.log('✨ Done!');
} else {
  console.log('⚠️  No build output found. Make sure to run "npm run build" or "npm run dist" first.');
  process.exit(1);
}




