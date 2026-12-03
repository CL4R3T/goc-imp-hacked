'use strict';

const {digest}=require('./model.cjs');
function predictorFingerprint(source) {
  // Ignore only the existing one-line literal build allowlist and its build
  // comment. Expressions or extra statements on the line are NOT stripped.
  const normalized=String(source).replace(/\r\n/g,'\n')
    .replace(/^const SUPPORTED_BUILDS = Object\.freeze\(\[(?:\s*(?:'[^'\\\r\n]*'|"[^"\\\r\n]*")\s*,?)*\]\);$/m,'const SUPPORTED_BUILDS = Object.freeze([]);')
    .replace(/^\/\/ Verified against [^\r\n]*$/m,'// Verified build metadata.');
  return digest(normalized);
}
module.exports={predictorFingerprint};
