'use strict';

const contentSecurityPolicy = [
  "default-src 'none'", "base-uri 'none'", "object-src 'none'",
  "script-src 'self'", "script-src-attr 'none'",
  "style-src 'self'", "style-src-attr 'none'",
  "img-src 'self'", "font-src 'self'", "connect-src 'none'",
  "frame-src 'none'", "worker-src 'none'", "media-src 'none'",
  "manifest-src 'none'", "form-action 'none'",
].join('; ');

module.exports = Object.freeze({
  contentSecurityPolicy,
  publicFiles: Object.freeze([
    'index.html', 'styles.css', 'app.js', 'armor-preview.js',
    'enchantment-stats.js', 'enchantment-text.js', 'vanilla-enchantments.js',
    'prices.js', 'trim-data.js',
    'verify.html', 'verify.css', 'verify.js', 'order-verifier.js',
  ]),
  publicAssets: Object.freeze(require('./public-assets.json')),
});
